import { messages, keys } from './ko.messages'

// Monaco가 메뉴와 명령을 등록하기 전에 언어를 설정합니다.
globalThis._VSCODE_NLS_LANGUAGE = 'ko'
globalThis._VSCODE_NLS_MESSAGES = messages

function translate(value) {
  return value.replace(/^(.+?)( \(.+\))?$/, (full, label, shortcut) => {
    if(label === 'No quick fixes') return '빠른 수정 없음'
    if(!Object.hasOwn(keys, label)) return full
    return messages[keys[label]].replaceAll('&&', '') + (shortcut ?? '')
  })
}

// 문자열 키를 사용하는 ESM 빌드에서는 편집기 UI만 보완합니다.
const widgets = '.monaco-menu, .find-widget, .quick-input-widget, .monaco-hover .hover-row.status-bar'
const labels = '.action-label, .matchesCount, .quick-input-list .label-name, .monaco-button'
const attributes = ['title', 'placeholder', 'aria-label']

function localize(element) {
  if(element.matches(labels) && element.childNodes.length === 1 && element.firstChild.nodeType === 3) {
    const text = element.firstChild
    const translated = translate(text.data)
    if(translated !== text.data) text.data = translated
  }
  for(const attr of attributes) {
    const value = element.getAttribute(attr)
    if(!value) continue
    const translated = translate(value)
    if(translated !== value) element.setAttribute(attr, translated)
  }
}

export function observeEditorLanguage(root) {
  function update(element) {
    if(element.closest(widgets)) {
      localize(element)
      element.querySelectorAll('input, textarea, [title], [aria-label], ' + labels).forEach(localize)
    } else if(!element.closest('.view-lines, .margin-view-overlays')) {
      element.querySelectorAll(widgets).forEach(update)
    }
  }
  const observer = new MutationObserver(records => {
    for(const record of records) {
      if(record.target.nodeType === 1 && record.target.closest('.view-lines, .margin-view-overlays')) continue
      if(record.type === 'childList') {
        for(const node of record.addedNodes) {
          if(node.nodeType === 1) update(node)
          else if(node.parentElement?.closest(widgets)) localize(node.parentElement)
        }
      } else {
        const element = record.type === 'attributes' ? record.target : record.target.parentElement
        if(element?.closest(widgets)) localize(element)
      }
    }
  })
  observer.observe(root, {subtree: true, childList: true, characterData: true, attributeFilter: attributes})
  update(root)
  return {dispose: () => observer.disconnect()}
}
