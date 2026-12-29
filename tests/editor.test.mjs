import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { mock } from 'node:test'
import { fileURLToPath } from 'node:url'
import { describeInsertion } from '../namu/toolbar/insert.js'
import { DESCRIBERS, MENUS, TOOLBAR_GROUPS } from '../namu/toolbar/actions.js'
import { CHEVRON_PATH, ICONS } from '../namu/toolbar/icons.js'
import { registerProviders, includeParameters, useDocumentLookup } from '../namu/vs/languages/providers.js'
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
const insertFormSource = fs.readFileSync(path.join(root, 'namu/toolbar/InsertForm.vue'), 'utf8')
const previewSource = fs.readFileSync(path.join(root, 'namu/editor/preview.js'), 'utf8')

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
    'LocalDate', 'markRaw', 'preview', 'InsertForm', 'namumarkRegister', 'isParagraphLine', 'useDocumentLookup',
    'QuickAccess', 'BRACKETS', 'DESCRIBERS', 'MENUS', 'TOOLBAR_GROUPS', 'CHEVRON_PATH', 'iconOf',
    'DRAFT_SAVE_DEBOUNCE', 'buildDraft', 'clearDraft', 'evaluateDraft', 'getLocalStorage', 'hashContent',
    'readDraft', 'writeDraft'
  ]
  const values = [
    {}, value => value, {}, {}, () => {}, () => false, () => {},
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

test('Toolbar icons use original sprite viewBoxes and paths', () => {
  assert.equal(ICONS.subscript.viewBox, '0 0 576 512')
  assert.equal(ICONS.subscript.path, 'M96 64C78.3 64 64 78.3 64 96s14.3 32 32 32l15.3 0 89.6 128-89.6 128-15.3 0c-17.7 0-32 14.3-32 32s14.3 32 32 32l32 0c10.4 0 20.2-5.1 26.2-13.6L240 311.8 325.8 434.4c6 8.6 15.8 13.6 26.2 13.6l32 0c17.7 0 32-14.3 32-32s-14.3-32-32-32l-15.3 0-89.6-128 89.6-128 15.3 0c17.7 0 32-14.3 32-32s-14.3-32-32-32l-32 0c-10.4 0-20.2 5.1-26.2 13.6L240 200.2 154.2 77.6C148.2 69.1 138.4 64 128 64L96 64zM544 320c0-11.1-5.7-21.4-15.2-27.2s-21.2-6.4-31.1-1.4l-32 16c-15.8 7.9-22.2 27.1-14.3 42.9 5.6 11.2 16.9 17.7 28.6 17.7l0 80c-17.7 0-32 14.3-32 32s14.3 32 32 32l64 0c17.7 0 32-14.3 32-32s-14.3-32-32-32l0-128z')
  assert.equal(ICONS.superscript.viewBox, '0 0 576 512')
  assert.equal(ICONS.superscript.path, 'M544 32c0-11.1-5.7-21.4-15.2-27.2s-21.2-6.4-31.1-1.4l-32 16C449.9 27.3 443.5 46.5 451.4 62.3 457 73.5 468.3 80 480 80l0 80c-17.7 0-32 14.3-32 32s14.3 32 32 32l64 0c17.7 0 32-14.3 32-32s-14.3-32-32-32l0-128zM96 64C78.3 64 64 78.3 64 96s14.3 32 32 32l15.3 0 89.6 128-89.6 128-15.3 0c-17.7 0-32 14.3-32 32s14.3 32 32 32l32 0c10.4 0 20.2-5.1 26.2-13.6L240 311.8 325.8 434.4c6 8.6 15.8 13.6 26.2 13.6l32 0c17.7 0 32-14.3 32-32s-14.3-32-32-32l-15.3 0-89.6-128 89.6-128 15.3 0c17.7 0 32-14.3 32-32s-14.3-32-32-32l-32 0c-10.4 0-20.2 5.1-26.2 13.6L240 200.2 154.2 77.6C148.2 69.1 138.4 64 128 64L96 64z')
  assert.equal(ICONS.underline.viewBox, '0 0 384 512')
  assert.equal(ICONS.underline.path, 'M0 32C0 14.3 14.3 0 32 0L96 0c17.7 0 32 14.3 32 32S113.7 64 96 64l0 160c0 53 43 96 96 96s96-43 96-96l0-160c-17.7 0-32-14.3-32-32S270.3 0 288 0l64 0c17.7 0 32 14.3 32 32s-14.3 32-32 32l0 160c0 88.4-71.6 160-160 160S32 312.4 32 224L32 64C14.3 64 0 49.7 0 32zM0 480c0-17.7 14.3-32 32-32l320 0c17.7 0 32 14.3 32 32s-14.3 32-32 32L32 512c-17.7 0-32-14.3-32-32z')
  assert.equal(ICONS.comment.viewBox, '0 0 512 512')
  assert.equal(ICONS.comment.path, 'M214.7 .7c17.3 3.7 28.3 20.7 24.6 38l-19.1 89.3 126.5 0 22-102.7C372.4 8 389.4-3 406.7 .7s28.3 20.7 24.6 38L412.2 128 480 128c17.7 0 32 14.3 32 32s-14.3 32-32 32l-81.6 0-27.4 128 67.8 0c17.7 0 32 14.3 32 32s-14.3 32-32 32l-81.6 0-22 102.7c-3.7 17.3-20.7 28.3-38 24.6s-28.3-20.7-24.6-38l19.1-89.3-126.5 0-22 102.7c-3.7 17.3-20.7 28.3-38 24.6s-28.3-20.7-24.6-38L99.8 384 32 384c-17.7 0-32-14.3-32-32s14.3-32 32-32l81.6 0 27.4-128-67.8 0c-17.7 0-32-14.3-32-32s14.3-32 32-32l81.6 0 22-102.7C180.4 8 197.4-3 214.7 .7zM206.4 192l-27.4 128 126.5 0 27.4-128-126.5 0z')
  assert.equal(ICONS.caret.viewBox, '0 0 320 512')
  assert.equal(ICONS.caret.path, 'M137.4 374.6c12.5 12.5 32.8 12.5 45.3 0l128-128c9.2-9.2 11.9-22.9 6.9-34.9s-16.6-19.8-29.6-19.8L32 192c-12.9 0-24.6 7.8-29.6 19.8s-2.2 25.7 6.9 34.9l128 128z')
  assert.equal(CHEVRON_PATH, ICONS.caret.path)
  assert.equal(ICONS.caret.path.includes('182.6 470.6'), false)
  for(const button of TOOLBAR_GROUPS.flat()) {
    assert.ok(ICONS[button.icon]?.path, button.icon)
    assert.ok(ICONS[button.icon]?.viewBox, button.icon)
  }
  assert.equal(TOOLBAR_GROUPS.flat().length, 17)
})

test('Toolbar sizing and spacing follow original measurements', () => {
  const toolbarRule = layoutSource.match(/\.thetree-monaco \.toolbar \{([^}]*)\}/)[1]
  assert.match(toolbarRule, /font-size: \.9rem/)
  const buttonRule = layoutSource.match(/\.thetree-monaco \.toolbar-button \{([^}]*)\}/)[1]
  assert.match(buttonRule, /gap: \.4rem/)
  assert.match(buttonRule, /height: 1\.75rem/)
  const iconRule = layoutSource.match(/\.thetree-monaco \.toolbar-icon \{([^}]*)\}/)[1]
  assert.match(iconRule, /height: \.85rem/)
  assert.match(iconRule, /width: 1rem/)
  const chevronRule = layoutSource.match(/\.thetree-monaco \.toolbar-chevron \{([^}]*)\}/)[1]
  assert.match(chevronRule, /height: \.85rem/)
  assert.match(chevronRule, /width: 1rem/)
})

test('Compare overview ruler is enabled', () => {
  assert.ok(layoutSource.includes('renderOverviewRuler: true'))
  assert.equal(layoutSource.includes('renderOverviewRuler: false'), false)
})

test('InsertForm controls, color widget and highlight match the original', () => {
  assert.ok(insertFormSource.includes("darkColor: '#f0f0f0'"))
  assert.ok(insertFormSource.includes('class="control-row"'))
  assert.equal(insertFormSource.includes('class="row"'), false)
  const buttonRule = insertFormSource.match(/\.insert-form button \{([^}]*)\}/)[1]
  assert.match(buttonRule, /min-width: 4rem/)
  assert.match(buttonRule, /padding: \.3rem \.75rem/)
  assert.match(insertFormSource, /\.form__row--buttons \{\s*display: flex;\s*justify-content: flex-end;/)
  const rowRule = insertFormSource.match(/\.insert-form \.control-row \{([^}]*)\}/)[1]
  assert.match(rowRule, /min-width: 0/)
  assert.match(rowRule, /width: 100%/)
  const rowInputRule = insertFormSource.match(/\.insert-form \.control-row > input:not\(\[type="checkbox"\]\):not\(\[type="color"\]\) \{([^}]*)\}/)[1]
  assert.match(rowInputRule, /flex: 1 1 0/)
  assert.match(rowInputRule, /width: 0/)
  assert.match(rowInputRule, /min-width: 0/)
  const selectRule = insertFormSource.match(/\.insert-form select \{\s*appearance: none !important;([^}]*)\}/)[1]
  assert.match(selectRule, /min-width: 4rem/)
  assert.match(selectRule, /padding: \.3rem 2rem \.3rem \.75rem/)
  assert.match(selectRule, /font-size: \.9rem/)
  const checkboxRule = insertFormSource.match(/\.insert-form input\[type="checkbox"\] \{([^}]*)\}/)[1]
  assert.match(checkboxRule, /width: 1\.2rem/)
  assert.match(checkboxRule, /height: 1\.2rem/)
  assert.match(checkboxRule, /margin: 0 \.5rem 0 0/)
  assert.match(checkboxRule, /border-radius: 4px/)
  const widgetRule = insertFormSource.match(/\.color-widget \{([^}]*)\}/)[1]
  assert.match(widgetRule, /height: 1\.9rem/)
  const colorInputRule = insertFormSource.match(/\.color-widget input\[type="color"\] \{([^}]*)\}/)[1]
  assert.match(colorInputRule, /width: 1\.9rem/)
  const hexRule = insertFormSource.match(/\.color-widget \.color-hex \{([^}]*)\}/)[1]
  assert.match(hexRule, /user-select: none/)
  assert.match(insertFormSource, /\.insert-form \.spacer \{\s*height: 6rem;/)
  assert.ok(insertFormSource.includes('--if-highlight: var(--laurel-ns-bg-color, #ffead5)'))
  assert.match(insertFormSource, /\.insert-form ::selection \{\s*background-color: var\(--if-highlight\);/)
  assert.match(insertFormSource, /\.insert-form option:checked \{\s*background-color: var\(--if-highlight\);/)
  assert.ok(insertFormSource.includes('@click="openPicker($event)"'))
  assert.ok(insertFormSource.includes('input.click()'))
  assert.ok(insertFormSource.includes(':disabled="!fields.enabled[opt.key]"'))
  assert.ok(insertFormSource.includes("fields.enabled[opt.key] ? fields[opt.key] : ''"))
})

test('Preview mixin syncs editor choice and preview state', () => {
  assert.ok(previewSource.includes("'laurel:default-editor-change'"))
  assert.ok(previewSource.includes("window.addEventListener('laurel:default-editor-change'"))
  assert.ok(previewSource.includes("window.removeEventListener('laurel:default-editor-change'"))
  assert.match(previewSource, /localConfig: \{\s*deep: true,\s*handler\(config\) \{\s*this\.syncFromConfig\(config\)/)
  assert.ok(previewSource.includes('normalizeEditorChoice(value)'))
  assert.ok(previewSource.includes('persistEditorChoice(value)'))
  assert.ok(previewSource.includes("this.$store.state.localConfigSetValue?.('laurel.default_editor', value)"))
})

test('Table flags, transparent colors and wiki anchors', () => {
  const source = fs.readFileSync(path.join(root, 'namu/vs/languages/namumark.js'), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace('export default function(monaco)', 'function register(monaco)')
    .replaceAll('export ', '')
  const location = {origin: 'https://example.org', pathname: '/edit/Test'}
  const register = new Function('window', 'registerProviders', 'registerEmbedded', source + '\nreturn register')
  let links, rules
  const languages = {
    register() {}, setLanguageConfiguration() {}, registerFoldingRangeProvider() {},
    registerLinkProvider(_, provider) { links = provider },
    setMonarchTokensProvider(_, definition) { rules = definition.tokenizer.root }
  }
  class Range {}
  register({location}, () => {}, () => {})({languages, Range})
  for(const flag of ['<nopad>', '<keepall>', '<table sortable>']) {
    const rule = rules.find(([re]) => re.test(flag) && re.exec(flag)[0] === flag)
    assert.equal(rule[1][1], 'attribute.name')
  }
  const line = '[[문서#앵커|표시]] [[#local]] [[C\\#]] [[:파일:A#B]] [[https://a.test/#x]] [[https://b.test/#y]]'
  const result = links.provideLinks({getLineCount: () => 1, getLineContent: () => line})
  assert.deepEqual(result.links.map(link => decodeURI(link.url)), [
    'https://example.org/w/문서#앵커', 'https://example.org/w/Test#local',
    'https://example.org/w/C%23', 'https://example.org/w/파일%3AA#B',
    'https://a.test/#x', 'https://b.test/#y'
  ])
  const providerSource = fs.readFileSync(path.join(root, 'namu/vs/languages/providers.js'), 'utf8')
  const scan = new Function(providerSource.replaceAll('export ', '') + '\nreturn scan')()
  const lines = ['||<nopad><bgcolor=transparent><rowcolor = Transparent,#fff> 예시 ||',
    '[[파일:A|bgcolor=transparent]]', '||<tablebordercolor=notacolor> 오류 ||']
  const index = scan({getLineCount: () => lines.length, getLineContent: n => lines[n - 1]},
    {Range, MarkerSeverity: {Warning: 4}})
  assert.deepEqual(index.colors.map(item => item.color.alpha), [0, 0, 1, 0])
  assert.equal(index.markers.length, 1)
  assert.match(index.markers[0].message, /notacolor/)
  assert.match(layoutSource, /\.preview-switch input:checked \+ span \{ background: #FF8309\b/)
})

test('Include parameter completion and insertion', async () => {
  const names = includeParameters('@학교명@ @지역=서울@ @학교명@ @표시-색@\n## @주석@\n\\@문자@')
  assert.deepEqual(names, ['학교명', '지역', '표시-색'])
  let completion, line
  const languages = new Proxy({CompletionItemKind: {Property: 9}, CompletionItemInsertTextRule: {}}, {
    get(target, key) {
      if(key === 'registerCompletionItemProvider') return (_, value) => { completion = value }
      return key.startsWith('register') ? () => {} : target[key]
    }
  })
  class Range {
    constructor(row, startColumn) { this.startColumn = startColumn }
  }
  registerProviders({Range, languages, editor: {onDidCreateModel() {}}})
  assert.ok(completion.triggerCharacters.includes(','))
  const model = {getLineContent: () => line, onWillDispose() {}}
  const queries = []
  useDocumentLookup(model, null, async title => { queries.push(title); return names })
  async function suggest(text) {
    line = text + ')]'
    const list = await completion.provideCompletionItems(model, {lineNumber: 1, column: text.length + 1})
    return list?.suggestions.map(item => item.insertText) ?? []
  }
  assert.deepEqual(await suggest('[include(틀:학교,'), ['학교명=', '지역=', '표시-색='])
  assert.deepEqual(await suggest('[include(틀:학교, 학교명=양정, 지'), ['지역='])
  assert.deepEqual(await suggest('[include(틀:A\\,B, 지역=서울\\,목동, '), ['학교명=', '표시-색='])
  assert.deepEqual(await suggest('[include(틀:학교, 지역='), [])
  assert.deepEqual(await suggest('[include(틀:학교)] 문장,'), [])
  assert.deepEqual(queries, ['틀:학교', '틀:학교', '틀:A,B'])
  const fields = {type: 'include', href: '틀:학교', params: [{key: names[0], value: '양정'}]}
  assert.equal(describeInsertion('macro', fields).text, '[include(틀:학교, 학교명=양정)]')
})
