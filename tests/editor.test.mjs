import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { mock } from 'node:test'
import { fileURLToPath } from 'node:url'
import { describeInsertion } from '../namu/toolbar/insert.js'
import { DESCRIBERS, MENUS } from '../namu/toolbar/actions.js'
import { registerProviders } from '../namu/vs/languages/providers.js'
import {
  DRAFT_SAVE_DEBOUNCE,
  buildDraft,
  clearDraft,
  evaluateDraft,
  getLocalStorage,
  hashContent,
  markPendingSubmit,
  readDraft,
  writeDraft
} from '../namu/editor/draft.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const layoutSource = fs.readFileSync(path.join(root, 'layout.vue'), 'utf8')

function loadEditorComponent() {
  const match = layoutSource.match(/<script>([\s\S]*?)<\/script>/)
  assert.ok(match, 'layout.vue script block')
  const script = match[1]
    .replace(/^import[\s\S]*?from\s+['"][^'"]+['"]\s*$/gm, '')
    .replace(/export\s*\{\s*BRACKETS\s*\}/, '')
    .replace(/export\s+function\s+computeTextStats/, 'function computeTextStats')
    .replace(/export\s+const\s+SHORTCUTS/, 'const SHORTCUTS')
    .replace(/export\s+default\s*\{/, 'return {')
  const names = [
    'markRaw', 'preview', 'InsertForm', 'namumarkRegister', 'isParagraphLine', 'useDocumentLookup',
    'QuickAccess', 'BRACKETS', 'DESCRIBERS', 'MENUS', 'TOOLBAR_GROUPS', 'CHEVRON_PATH', 'iconOf',
    'DRAFT_SAVE_DEBOUNCE', 'buildDraft', 'clearDraft', 'evaluateDraft', 'getLocalStorage', 'hashContent',
    'readDraft', 'writeDraft'
  ]
  const values = [
    value => value, {}, {}, () => {}, () => false, () => {},
    class {}, {}, {}, {}, [], '', () => '',
    DRAFT_SAVE_DEBOUNCE, buildDraft, clearDraft, evaluateDraft, getLocalStorage, hashContent,
    readDraft, writeDraft
  ]
  return new Function(...names, script)(...values)
}

function memoryStorage() {
  const map = new Map()
  return {
    getItem: key => map.has(key) ? map.get(key) : null,
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: key => { map.delete(key) },
    clear: () => map.clear()
  }
}

function fakeEditor(value) {
  return {
    value,
    position: null,
    focused: false,
    getValue() { return this.value },
    setValue(next) { this.value = next },
    getModel() { return null },
    setPosition(position) { this.position = position },
    focus() { this.focused = true }
  }
}

function createEditorVm({ initialContent = '원본 문서', pathname = '/edit/테스트', body = {} } = {}) {
  const component = loadEditorComponent()
  const store = {
    state: {
      viewData: { content: initialContent },
      page: { data: { body } },
      currentTheme: 'light'
    }
  }
  const vm = component.data.call({ $store: store })
  Object.assign(vm, component.methods)
  vm.$store = store
  vm.getDraftPath = () => pathname
  component.created.call(vm)
  Object.defineProperty(vm, 'initialContent', { get() { return this.baseline } })
  vm.editor = fakeEditor(initialContent)
  return vm
}

function withDraftEnv(storage, confirm, run) {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'window', {
    value: confirm === undefined ? {} : { confirm },
    configurable: true,
    writable: true
  })
  try {
    return run()
  } finally {
    if(previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage)
    else delete globalThis.localStorage
    if(previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
    else delete globalThis.window
  }
}

function draftMessage(savedAt) {
  return `${new Date(savedAt).toLocaleString('ko-KR')}에 작성하던 내용이 남아 있습니다.\n이 내용을 불러오시겠습니까?\n\n확인을 누르면 내용을 불러오고, 취소를 누르면 삭제합니다.`
}

const PATH = '/edit/테스트'
const SAVED_AT = new Date('2026-12-27T15:39:06+09:00').getTime()

test('List indentation and font size order', () => {
  assert.equal(DESCRIBERS.list.prefix, ' * ')
  assert.equal(DESCRIBERS.numberedList.prefix, ' 1. ')
  assert.deepEqual(MENUS.size.items.map(item => item.describer.bracket.open),
    ['{{{-2 ', '{{{-1 ', '{{{+1 ', '{{{+2 '])
})

test('Selected link text and dark mode color', () => {
  const fields = {enabled: {href: true, darkColor: true}, href: '문서', color: '#000000', darkColor: '#ffffff'}
  assert.deepEqual(describeInsertion('hyperlink', fields, '표시').bracket, {open: '[[문서|', close: ']]'})
  assert.equal(describeInsertion('color', fields).bracket.open, '{{{#000000,#ffffff ')
})

test('Include arguments and folded contents', () => {
  const fields = {type: 'include', href: '틀:예시', params: [{key: '키', value: '가,나'}]}
  const action = describeInsertion('macro', fields)
  assert.equal(action.text, '[include(틀:예시, 키=가\\,나)]')
  assert.equal(action.append, true)
  assert.equal(describeInsertion('macro', {type: '목차', hide: true}).text, '[목차(hide)]')
})

test('Image options and video addresses', () => {
  const fields = {enabled: {width: true, theme: true}, width: 50, widthUnit: '%', theme: 'dark', src: '파일:예시.png'}
  assert.equal(describeInsertion('image', fields).text, '[[파일:예시.png|width=50%&theme=dark]]')
  for(const [href, macro] of [
    ['https://youtu.be/abc?t=32', 'youtube(abc, start=32'],
    ['https://www.youtube.com/shorts/abc', 'youtube(abc'],
    ['https://vimeo.com/12', 'vimeo(12'],
    ['https://tv.naver.com/v/12', 'navertv(12'],
    ['https://www.nicovideo.jp/watch/sm12', 'nicovideo(sm12']
  ]) assert.equal(describeInsertion('video', {...fields, href}).text, '[' + macro + ', width=50%)]')
  assert.throws(() => describeInsertion('video', {...fields, href: 'https://example.com'}))
})

test('Document index and completion ranges', async () => {
  const providers = {}
  class Range {
    constructor(startLineNumber, startColumn, endLineNumber, endColumn) {
      Object.assign(this, {startLineNumber, startColumn, endLineNumber, endColumn})
    }
  }
  const languages = new Proxy({SymbolKind: {Module: 1}, CompletionItemKind: {EnumMember: 2}, CompletionItemInsertTextRule: {InsertAsSnippet: 4}}, {
    get(target, key) {
      return key.startsWith('register') ? (_, provider) => Object.assign(providers, provider) : target[key]
    }
  })
  registerProviders({Range, languages, editor: {onDidCreateModel() {}}, MarkerSeverity: {Warning: 4}})
  const lines = ['== 예시 ==', '{{{#fff,#123456 내용}}}', '@이름@ @이름@', '[[파일:그림|align=']
  const model = {getVersionId: () => 1, getLineCount: () => lines.length, getLineContent: n => lines[n - 1]}
  assert.equal(providers.provideDocumentSymbols(model)[0].name, '예시')
  assert.equal(providers.provideDocumentColors(model).length, 2)
  assert.equal(providers.provideLinkedEditingRanges(model, {lineNumber: 3, column: 2}).ranges.length, 2)
  const result = await providers.provideCompletionItems(model, {lineNumber: 4, column: lines[3].length + 1})
  assert.deepEqual(result.suggestions.map(item => item.label), ['left', 'center', 'middle', 'right'])
})

test('Draft prompt keeps stored draft until confirm is answered', () => {
  const storage = memoryStorage()
  writeDraft(storage, PATH, buildDraft({ content: '초안 내용', savedAt: SAVED_AT }))
  let vm = null
  let calls = 0
  let inside = null
  const confirm = message => {
    calls++
    assert.ok(message)
    const before = {
      prompt: Boolean(vm.draftPrompt),
      value: vm.editor.getValue()
    }
    vm.saveDraftNow()
    const afterSave = readDraft(storage, PATH)?.content ?? null
    vm.finalizeDraftOnUnmount()
    const afterFinalize = readDraft(storage, PATH)?.content ?? null
    vm.persistDraft(vm.editor.getValue())
    const afterPersist = readDraft(storage, PATH)?.content ?? null
    inside = {...before, afterSave, afterFinalize, afterPersist}
    return false
  }
  withDraftEnv(storage, confirm, () => {
    vm = createEditorVm({ pathname: PATH })
    vm.loadDraftOnMount()
  })
  assert.equal(calls, 1)
  assert.deepEqual(inside, {
    prompt: true,
    value: '원본 문서',
    afterSave: '초안 내용',
    afterFinalize: '초안 내용',
    afterPersist: '초안 내용'
  })
  assert.equal(vm.draftPrompt, null)
  assert.equal(readDraft(storage, PATH), null)
})

test('Draft debounce save keeps unanswered draft', () => {
  const storage = memoryStorage()
  writeDraft(storage, PATH, buildDraft({ content: '초안 내용', savedAt: SAVED_AT }))
  const vm = createEditorVm({ pathname: PATH })
  withDraftEnv(storage, undefined, () => vm.loadDraftOnMount())
  assert.ok(vm.draftPrompt)
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    vm.scheduleDraftSave()
    mock.timers.tick(DRAFT_SAVE_DEBOUNCE + 1)
  } finally {
    mock.timers.reset()
  }
  assert.ok(vm.draftPrompt)
  assert.equal(readDraft(storage, PATH)?.content, '초안 내용')
})

test('Draft confirm true restores content, cursor and focus', () => {
  const storage = memoryStorage()
  writeDraft(storage, PATH, buildDraft({ content: '초안 내용', savedAt: SAVED_AT }))
  const calls = []
  let vm = null
  withDraftEnv(storage, message => { calls.push(message); return true }, () => {
    vm = createEditorVm({ pathname: PATH })
    vm.loadDraftOnMount()
  })
  assert.equal(calls.length, 1)
  assert.equal(calls[0], draftMessage(SAVED_AT))
  assert.equal(vm.editor.getValue(), '초안 내용')
  assert.deepEqual(vm.editor.position, {lineNumber: 1, column: 1})
  assert.deepEqual(vm.cursor, {line: 1, column: 1})
  assert.equal(vm.editor.focused, true)
  assert.equal(vm.draftPrompt, null)
  assert.equal(readDraft(storage, PATH)?.content, '초안 내용')
})

test('Draft confirm false deletes stored draft', () => {
  const storage = memoryStorage()
  writeDraft(storage, PATH, buildDraft({ content: '초안 내용', savedAt: SAVED_AT }))
  let vm = null
  withDraftEnv(storage, () => false, () => {
    vm = createEditorVm({ pathname: PATH })
    vm.loadDraftOnMount()
  })
  assert.equal(vm.editor.getValue(), '원본 문서')
  assert.equal(vm.draftPrompt, null)
  assert.equal(readDraft(storage, PATH), null)
})

test('Draft clears after restore when content matches original again', () => {
  const storage = memoryStorage()
  writeDraft(storage, PATH, buildDraft({ content: '초안 내용', savedAt: SAVED_AT }))
  let vm = null
  withDraftEnv(storage, () => true, () => {
    vm = createEditorVm({ pathname: PATH })
    vm.loadDraftOnMount()
    assert.equal(vm.editor.getValue(), '초안 내용')
    vm.editor.value = '원본 문서'
    vm.saveDraftNow()
    assert.equal(readDraft(storage, PATH), null)
  })
})

test('Draft saves edits after restore', () => {
  const storage = memoryStorage()
  writeDraft(storage, PATH, buildDraft({ content: '초안 내용', savedAt: SAVED_AT }))
  withDraftEnv(storage, () => true, () => {
    const vm = createEditorVm({ pathname: PATH })
    vm.loadDraftOnMount()
    vm.editor.value = '고친 내용'
    vm.saveDraftNow()
    assert.equal(readDraft(storage, PATH)?.content, '고친 내용')
  })
})

test('Draft confirm message matches original wording without warnings', () => {
  const storage = memoryStorage()
  const base = buildDraft({ content: '초안 내용', baseRev: '1', baseUuid: 'old', savedAt: SAVED_AT })
  const draft = markPendingSubmit(base, SAVED_AT)
  writeDraft(storage, PATH, draft)
  const warnings = evaluateDraft(draft, '원본 문서', {baseRev: '2', baseUuid: 'new'}).warnings
  assert.ok(warnings.length >= 2)
  let calls = 0
  let message = ''
  withDraftEnv(storage, text => { calls++; message = text; return false }, () => {
    const vm = createEditorVm({ pathname: PATH, body: {baserev: '2', baseuuid: 'new'} })
    vm.loadDraftOnMount()
  })
  assert.equal(calls, 1)
  const stamp = new Date(SAVED_AT).toLocaleString('ko-KR')
  assert.ok(stamp.length > 0)
  assert.equal(message, draftMessage(SAVED_AT))
  assert.ok(message.startsWith(stamp + '에 작성하던 내용이 남아 있습니다.\n이 내용을 불러오시겠습니까?\n\n확인을 누르면 내용을 불러오고, 취소를 누르면 삭제합니다.'))
  assert.equal(message.split('\n').length, 4)
  assert.equal(message.split('\n')[2], '')
  for(const warning of warnings) assert.ok(!message.includes(warning))
})

test('Draft stays stored when confirm is unavailable or throws', () => {
  for(const confirm of [undefined, () => { throw new Error('blocked') }]) {
    const storage = memoryStorage()
    writeDraft(storage, PATH, buildDraft({ content: '초안 내용', savedAt: SAVED_AT }))
    let vm = null
    withDraftEnv(storage, confirm, () => {
      vm = createEditorVm({ pathname: PATH })
      vm.loadDraftOnMount()
    })
    assert.ok(vm.draftPrompt)
    vm.saveDraftNow()
    vm.finalizeDraftOnUnmount()
    vm.persistDraft('원본 문서')
    assert.equal(readDraft(storage, PATH)?.content, '초안 내용')
  }
})

test('Draft prompt toast markup and styles are removed', () => {
  assert.equal(layoutSource.includes('draft-prompt'), false)
  assert.equal(layoutSource.includes('draftPrompt.warnings'), false)
})

