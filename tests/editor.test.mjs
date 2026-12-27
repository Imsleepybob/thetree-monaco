import assert from 'node:assert/strict'
import test from 'node:test'
import { describeInsertion } from '../namu/toolbar/insert.js'
import { DESCRIBERS, MENUS } from '../namu/toolbar/actions.js'
import { registerProviders } from '../namu/vs/languages/providers.js'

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
