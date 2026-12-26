/*
 * Temporary localStorage draft helpers for thetree-monaco.
 * Drafts stay in the local browser storage only; nothing is sent to the server.
 *
 * Draft record: { v: 1, content, hash, baseRev, baseUuid, savedAt }
 * After a form submit capture the record is kept and marked with
 * pendingSubmit: { hash, at } instead of being deleted immediately.
 * The next edit load deletes it only when the draft content matches the
 * initial document content. Otherwise the draft is kept and the restore
 * prompt gets a warning.
 */
export const DRAFT_KEY_PREFIX = 'thetree_monaco.draft:'
export const DRAFT_VERSION = 1
export const DRAFT_SAVE_DEBOUNCE = 1000

export function draftKey(pathname) {
  return DRAFT_KEY_PREFIX + (pathname ?? '')
}

export function hashContent(content) {
  const value = typeof content === 'string' ? content : ''
  let h1 = 0xdeadbeef ^ value.length
  let h2 = 0x41c6ce57 ^ value.length
  for(let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(16, '0')
}

export function getLocalStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch(error) {
    return null
  }
}

export function readDraft(storage, pathname) {
  if(!storage) return null
  try {
    const raw = storage.getItem(draftKey(pathname))
    if(!raw) return null
    const draft = JSON.parse(raw)
    if(!draft || draft.v !== DRAFT_VERSION || typeof draft.content !== 'string') return null
    if(typeof draft.hash !== 'string') draft.hash = hashContent(draft.content)
    return draft
  } catch(error) {
    return null
  }
}

export function writeDraft(storage, pathname, draft) {
  if(!storage) return false
  try {
    storage.setItem(draftKey(pathname), JSON.stringify(draft))
    return true
  } catch(error) {
    return false
  }
}

export function clearDraft(storage, pathname) {
  if(!storage) return false
  try {
    storage.removeItem(draftKey(pathname))
    return true
  } catch(error) {
    return false
  }
}

export function buildDraft({ content, baseRev, baseUuid, savedAt }) {
  const value = typeof content === 'string' ? content : ''
  return {
    v: DRAFT_VERSION,
    content: value,
    hash: hashContent(value),
    baseRev: baseRev ?? '',
    baseUuid: baseUuid ?? '',
    savedAt: savedAt ?? Date.now()
  }
}

export function markPendingSubmit(draft, savedAt) {
  return {
    ...draft,
    pendingSubmit: {
      hash: hashContent(draft.content),
      at: savedAt ?? Date.now()
    }
  }
}

export function evaluateDraft(draft, initialContent, currentBase = {}) {
  if(!draft) return { action: 'none', warnings: [] }
  if(draft.content === initialContent) return { action: 'delete', warnings: [] }
  const warnings = []
  if(draft.pendingSubmit) {
    if(draft.pendingSubmit.hash === hashContent(draft.content)) {
      warnings.push('이전 저장이 문서에 반영되지 않았을 수 있습니다.')
    } else {
      warnings.push('이전 저장 시도 이후 내용이 바뀌어 저장 여부를 확인하지 못했습니다.')
    }
  }
  const baseChanged = (draft.baseUuid && currentBase.baseUuid && draft.baseUuid !== currentBase.baseUuid)
    || (draft.baseRev && currentBase.baseRev && String(draft.baseRev) !== String(currentBase.baseRev))
  if(baseChanged) {
    warnings.push('그사이 문서가 바뀌었습니다. 복원하면 현재 내용을 덮어쓸 수 있습니다.')
  }
  return { action: 'prompt', warnings }
}
