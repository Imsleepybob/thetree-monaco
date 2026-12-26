<template>
  <div class="thetree-monaco" :class="{ fullscreen, dark: isDark }" @click="onRootClick">
    <div class="toolbar" role="toolbar" aria-label="편집 도구">
      <div
        v-for="(group, groupIndex) in toolbarGroups"
        :key="groupIndex"
        class="toolbar-group"
        :class="{ 'toolbar-group-last': groupIndex === toolbarGroups.length - 1 }"
      >
        <template v-for="button in group" :key="button.name">
          <div v-if="button.menu" class="dropdown">
            <button
              type="button"
              class="toolbar-button"
              :title="button.title"
              :aria-label="button.title"
              aria-haspopup="menu"
              :aria-expanded="openMenu === button.menu ? 'true' : 'false'"
              @click.stop="toggleMenu(button.menu)"
            >
              <svg class="toolbar-icon" :viewBox="iconOf(button.icon).viewBox" aria-hidden="true">
                <path :d="iconOf(button.icon).path"/>
              </svg>
              <svg v-if="button.chevron" class="toolbar-chevron" viewBox="0 0 512 512" aria-hidden="true">
                <path :d="chevronPath"/>
              </svg>
            </button>
            <div
              v-if="openMenu === button.menu"
              class="dropdown-menu"
              role="menu"
              :aria-label="button.title"
              @click.stop
            >
              <div v-if="button.menu === 'color'" class="color-menu">
                <input v-model="colorValue" type="color" class="color-input" aria-label="글자색 선택">
                <button type="button" class="dropdown-item color-apply" @click="applyColor">적용</button>
              </div>
              <template v-else>
                <button
                  v-for="item in menuItems(button.menu)"
                  :key="item.label"
                  type="button"
                  class="dropdown-item"
                  role="menuitem"
                  @click="applyMenuItem(item)"
                >{{ item.label }}</button>
              </template>
            </div>
          </div>
          <button
            v-else
            type="button"
            class="toolbar-button"
            :title="button.title"
            :aria-label="button.title"
            @click="onButtonClick(button.name)"
          >
            <svg class="toolbar-icon" :viewBox="iconOf(button.icon).viewBox" aria-hidden="true">
              <path :d="iconOf(button.icon).path"/>
            </svg>
          </button>
        </template>
      </div>
      <div class="toolbar-group toolbar-group-right">
        <button
          type="button"
          class="toolbar-button compare-button"
          :class="{ 'is-active': compare }"
          title="비교"
          aria-label="비교"
          :aria-pressed="compare"
          @click="toggleCompare"
        >
          <svg class="toolbar-icon" :viewBox="iconOf('compare').viewBox" aria-hidden="true">
            <path :d="iconOf('compare').path"/>
          </svg>
          <span>비교</span>
        </button>
        <button
          type="button"
          class="toolbar-button fullscreen-toggle"
          :title="fullscreen ? '전체화면 종료' : '전체화면'"
          :aria-label="fullscreen ? '전체화면 종료' : '전체화면'"
          :aria-pressed="fullscreen"
          @click="toggleFullscreen"
        >
          <svg v-if="fullscreen" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4"/>
          </svg>
          <svg v-else width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"/>
          </svg>
        </button>
      </div>
    </div>

    <div class="editor-box">
      <div v-show="!compare" ref="div" class="editor"/>
      <div v-show="compare" ref="diff" class="editor diff-editor"/>
    </div>

    <div class="statusbar">
      <div class="statusbar-group"><span>줄 {{ cursor.line }}, 열 {{ cursor.column }}</span></div>
      <div class="statusbar-group"><span>글자 수: {{ stats.characters }} <span title="공백 미포함">({{ stats.charactersWithoutWhitespace }})</span></span></div>
      <div class="statusbar-group"><span>줄 수: {{ stats.lines }}</span></div>
    </div>

    <div v-if="draftPrompt" class="draft-prompt" role="dialog" aria-label="임시 저장 복원">
      <p class="draft-prompt-title">저장하지 않은 편집 내용이 있습니다. 복원하시겠습니까?</p>
      <p v-for="warning in draftPrompt.warnings" :key="warning" class="draft-prompt-warning">{{ warning }}</p>
      <div class="draft-prompt-actions">
        <button type="button" class="draft-prompt-restore" @click="restoreDraft">복원</button>
        <button type="button" class="draft-prompt-discard" @click="discardDraft">삭제</button>
      </div>
    </div>
  </div>
</template>
<script>
import { markRaw } from 'vue'
import namumarkRegister, { isParagraphLine } from './namu/vs/languages/namumark'
import { QuickAccess } from './namu/toolbar/quickaccess'
import { BRACKETS, DESCRIBERS, MENUS, TOOLBAR_GROUPS } from './namu/toolbar/actions'
import { CHEVRON_PATH, iconOf } from './namu/toolbar/icons'
import {
  DRAFT_SAVE_DEBOUNCE,
  buildDraft,
  clearDraft,
  evaluateDraft,
  getLocalStorage,
  hashContent,
  readDraft,
  writeDraft
} from './namu/editor/draft'
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'

export { BRACKETS }

export function computeTextStats(text, lineCount) {
  const value = typeof text === 'string' ? text : ''
  let charactersWithoutWhitespace = 0
  for(let i = 0; i < value.length; i++) {
    if(!/\s/.test(value[i])) charactersWithoutWhitespace++
  }
  return {
    characters: value.length,
    charactersWithoutWhitespace,
    lines: lineCount ?? (value === '' ? 1 : value.split(/\r\n|\r|\n/).length)
  }
}

export const SHORTCUTS = [
  { name: 'bold', label: '굵게', keybinding: 'CtrlCmd+KeyB' },
  { name: 'italic', label: '기울임', keybinding: 'CtrlCmd+KeyI' }
]

export default {
  pluginInfo: {
    name: 'thetree-monaco',
    label: '편집기',
    buttons: []
  },
  data() {
    return {
      editor: null,
      monaco: null,
      quickaccess: null,
      fullscreen: false,
      compare: false,
      diffEditor: null,
      originalModel: null,
      paragraphDecorations: null,
      openMenu: null,
      colorValue: '#000000',
      draftPrompt: null,
      cursor: {
        line: 1,
        column: 1
      },
      stats: {
        characters: 0,
        charactersWithoutWhitespace: 0,
        lines: 1
      }
    }
  },
  computed: {
    theme() {
      return this.$store.state.currentTheme === 'dark' ? 'vs-dark' : 'vs'
    },
    isDark() {
      return this.theme === 'vs-dark'
    },
    initialContent() {
      return this.$store.state.viewData?.content ?? ''
    },
    toolbarGroups() {
      return TOOLBAR_GROUPS
    },
    chevronPath() {
      return CHEVRON_PATH
    }
  },
  watch: {
    theme(newValue) {
      this.monaco.editor.setTheme(newValue)
    }
  },
  created() {
    this._unmounted = false
    this._paragraphKey = ''
    this._submitIntent = false
    this._formEl = null
    this._formSubmit = null
    this._pageHide = null
    this._visibilityChange = null
    this._fullscreenRequest = null
    this._documentKeydown = null
  },
  async mounted() {
    const monaco = await import('monaco-editor')
    if(this._unmounted) return

    namumarkRegister(monaco)

    self.MonacoEnvironment = {
      getWorker(_, label) {
        return new editorWorker()
      }
    }

    this.monaco = markRaw(monaco)
    this.editor = markRaw(monaco.editor.create(this.$refs.div, {
      language: 'namumark',
      automaticLayout: true,
      wordWrap: true,
      renderWhitespace: 'none',
      folding: true,
      fontFamily: 'D2Coding, Consolas, "나눔고딕코딩", "Courier New", monospace',
      value: this.$store.state.viewData.content,
      minimap: {
        enabled: false
      },
      theme: this.theme
    }))
    this._ownsModel = true
    if(this._unmounted) {
      this.disposeEditor()
      return
    }

    this.quickaccess = new QuickAccess(this.editor, this.monaco)

    this.shortcutDisposables = SHORTCUTS.map(({ name, label, keybinding }) => {
      const modifiers = keybinding.split('+').slice(0, -1).reduce((value, key) => value | monaco.KeyMod[key], 0)
      const keyCode = monaco.KeyCode[keybinding.split('+').slice(-1)[0]]
      return this.editor.addAction({
        id: `thetree-monaco.${name}`,
        label,
        keybindings: [modifiers | keyCode],
        run: () => {
          this.onButtonClick(name)
        }
      })
    })

    const position = this.editor.getPosition()
    this.cursor = {
      line: position?.lineNumber ?? 1,
      column: position?.column ?? 1
    }
    this.updateStats()

    if(typeof this.editor.createDecorationsCollection === 'function') {
      this.paragraphDecorations = this.editor.createDecorationsCollection([])
      this.updateParagraphDecorations()
    }

    this.contentDisposables = [
      this.editor.onDidChangeModelContent(() => {
        clearTimeout(this.statsTimer)
        this.statsTimer = setTimeout(() => {
          this.statsTimer = null
          this.updateStats()
          this.updateParagraphDecorations()
        }, 150)
        this.scheduleDraftSave()
      }),
      this.editor.onDidChangeCursorPosition(event => {
        this.cursor = {
          line: event.position.lineNumber,
          column: event.position.column
        }
      })
    ]

    this.bindFormSubmit()
    this.bindDocumentEvents()
    this.loadDraftOnMount()
  },
  beforeUnmount() {
    this._unmounted = true
    clearTimeout(this.statsTimer)
    this.statsTimer = null
    clearTimeout(this.draftTimer)
    this.draftTimer = null
    this.finalizeDraftOnUnmount()
    this.setFullscreen(false)
    this.closeCompare()
    if(this.paragraphDecorations) {
      this.paragraphDecorations.dispose?.()
      this.paragraphDecorations = null
    }
    this.unbindFormSubmit()
    this.unbindDocumentEvents()
    this.disposeEditor()
  },
  methods: {
    iconOf,
    disposeEditor() {
      for(const disposable of [...(this.shortcutDisposables ?? []), ...(this.contentDisposables ?? [])]) {
        disposable?.dispose?.()
      }
      this.shortcutDisposables = []
      this.contentDisposables = []

      const editor = this.editor
      this.editor = null
      if(!editor) return
      const model = editor.getModel?.()
      editor.dispose?.()
      if(this._ownsModel && model && !model.isDisposed?.()) model.dispose?.()
      this._ownsModel = false
    },
    getValue() {
      return this.editor.getValue()
    },
    setValue(value) {
      this.editor.setValue(value)
    },
    onButtonClick(name) {
      if(!this.quickaccess) return
      if(name === 'compare') {
        this.toggleCompare()
        return
      }
      const describer = DESCRIBERS[name]
      if(!describer) return
      this.quickaccess.apply(describer)
    },
    toggleMenu(name) {
      this.openMenu = this.openMenu === name ? null : name
    },
    closeMenu() {
      this.openMenu = null
    },
    onRootClick() {
      if(this.openMenu) this.openMenu = null
    },
    menuItems(name) {
      return MENUS[name]?.items ?? []
    },
    applyMenuItem(item) {
      this.openMenu = null
      if(item?.describer) this.quickaccess?.apply(item.describer)
    },
    applyColor() {
      const raw = String(this.colorValue || '').trim().replace(/^#/, '')
      const color = /^[0-9a-fA-F]{6}$/.test(raw) ? raw : '000000'
      this.openMenu = null
      this.quickaccess?.apply({
        type: 'bracket',
        bracket: {
          open: `{{{#${color} `,
          close: `}}}`
        }
      })
    },
    updateStats() {
      const model = this.editor.getModel()
      const value = this.editor.getValue()
      this.stats = computeTextStats(value, model ? model.getLineCount() : undefined)
    },
    updateParagraphDecorations() {
      if(!this.editor || !this.monaco || !this.paragraphDecorations) return
      if(typeof this.monaco.Range !== 'function') return
      const model = this.editor.getModel?.()
      if(!model || typeof model.getLineCount !== 'function' || typeof model.getLineContent !== 'function') return
      const lines = []
      const count = model.getLineCount()
      for(let line = 1; line <= count; line++) {
        if(isParagraphLine(model.getLineContent(line))) lines.push(line)
      }
      const key = lines.join(',')
      if(key === this._paragraphKey) return
      this._paragraphKey = key
      const ranges = lines.map(line => ({
        range: new this.monaco.Range(line, 1, line, 1),
        options: {
          isWholeLine: true,
          className: 'thetree-monaco-paragraph-line',
          shouldHideInOverviewRuler: true,
          description: 'namu-paragraph-line'
        }
      }))
      this.paragraphDecorations.set(ranges)
    },
    toggleCompare() {
      if(this.compare) this.closeCompare()
      else this.openCompare()
    },
    async openCompare() {
      if(!this.editor || !this.monaco || this.diffEditor) return
      this.compare = true
      const tick = this.$nextTick ? this.$nextTick() : Promise.resolve()
      await tick
      if(this._unmounted || !this.compare || !this.editor) return
      const diffContainer = this.$refs.diff
      if(!diffContainer) return
      const original = this.monaco.editor.createModel(this.initialContent, 'namumark')
      this.originalModel = markRaw(original)
      this.diffEditor = markRaw(this.monaco.editor.createDiffEditor(diffContainer, {
        readOnly: true,
        originalEditable: false,
        automaticLayout: true,
        renderSideBySide: true,
        minimap: { enabled: false },
        renderWhitespace: 'none',
        wordWrap: 'on',
        theme: this.theme,
        renderOverviewRuler: false
      }))
      this.diffEditor.setModel({
        original: original,
        modified: this.editor.getModel()
      })
    },
    closeCompare() {
      if(this.diffEditor) {
        this.diffEditor.dispose?.()
        this.diffEditor = null
      }
      if(this.originalModel) {
        if(!this.originalModel.isDisposed?.()) this.originalModel.dispose?.()
        this.originalModel = null
      }
      this.compare = false
    },
    bindFormSubmit() {
      const form = this.$el?.closest?.('form')
      if(!form || typeof form.addEventListener !== 'function') return
      this._formEl = form
      this._formSubmit = () => {
        this._submitIntent = true
      }
      form.addEventListener('submit', this._formSubmit, true)
    },
    unbindFormSubmit() {
      if(this._formEl && this._formSubmit) {
        this._formEl.removeEventListener?.('submit', this._formSubmit, true)
      }
      this._formEl = null
      this._formSubmit = null
    },
    bindDocumentEvents() {
      if(typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        this._documentKeydown = event => {
          if(event.key === 'Escape' && this.openMenu) this.openMenu = null
        }
        document.addEventListener('keydown', this._documentKeydown)
        this._visibilityChange = () => {
          if(document.visibilityState === 'hidden') this.saveDraftNow()
        }
        document.addEventListener('visibilitychange', this._visibilityChange)
      }
      if(typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        this._pageHide = () => this.saveDraftNow()
        window.addEventListener('pagehide', this._pageHide)
        this._fullscreenRequest = event => {
          const detail = event?.detail || {}
          if(detail.toggle) this.toggleFullscreen()
          else if(typeof detail.fullscreen === 'boolean') this.setFullscreen(detail.fullscreen)
        }
        window.addEventListener('thetree-monaco:fullscreen-request', this._fullscreenRequest)
      }
    },
    unbindDocumentEvents() {
      if(typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        if(this._documentKeydown) document.removeEventListener('keydown', this._documentKeydown)
        if(this._visibilityChange) document.removeEventListener('visibilitychange', this._visibilityChange)
      }
      if(typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        if(this._pageHide) window.removeEventListener('pagehide', this._pageHide)
        if(this._fullscreenRequest) window.removeEventListener('thetree-monaco:fullscreen-request', this._fullscreenRequest)
      }
      this._documentKeydown = null
      this._visibilityChange = null
      this._pageHide = null
      this._fullscreenRequest = null
    },
    getDraftPath() {
      return typeof location !== 'undefined' && location ? location.pathname : ''
    },
    readBaseValue(name) {
      let value = ''
      const form = this._formEl ?? this.$el?.closest?.('form')
      if(form && typeof form.querySelector === 'function') {
        const input = form.querySelector(`[name="${name}"]`)
        if(input && typeof input.value === 'string') value = input.value
      }
      if(!value) {
        const body = this.$store.state.page?.data?.body
        if(body && body[name] != null) value = String(body[name])
      }
      return value
    },
    persistDraft(content, pendingSubmit) {
      const storage = getLocalStorage()
      if(!storage) return
      const pathname = this.getDraftPath()
      if(typeof content !== 'string' || content === this.initialContent) {
        clearDraft(storage, pathname)
        return
      }
      const draft = buildDraft({
        content: content,
        baseRev: this.readBaseValue('baserev'),
        baseUuid: this.readBaseValue('baseuuid'),
        savedAt: Date.now()
      })
      if(pendingSubmit) {
        draft.pendingSubmit = {
          hash: hashContent(content),
          at: Date.now()
        }
      }
      writeDraft(storage, pathname, draft)
    },
    saveDraftNow() {
      if(!this.editor) return
      this.persistDraft(this.editor.getValue(), this._submitIntent)
    },
    scheduleDraftSave() {
      clearTimeout(this.draftTimer)
      this.draftTimer = setTimeout(() => {
        this.draftTimer = null
        this.saveDraftNow()
      }, DRAFT_SAVE_DEBOUNCE)
    },
    finalizeDraftOnUnmount() {
      if(!this.editor) return
      const value = this.editor.getValue()
      if(typeof value !== 'string') return
      this.persistDraft(value, this._submitIntent)
    },
    loadDraftOnMount() {
      const storage = getLocalStorage()
      if(!storage) return
      const pathname = this.getDraftPath()
      const draft = readDraft(storage, pathname)
      if(!draft) return
      const result = evaluateDraft(draft, this.initialContent, {
        baseRev: this.readBaseValue('baserev'),
        baseUuid: this.readBaseValue('baseuuid')
      })
      if(result.action === 'delete') {
        clearDraft(storage, pathname)
        return
      }
      if(result.action === 'prompt') {
        this.draftPrompt = {
          content: draft.content,
          savedAt: draft.savedAt ?? null,
          warnings: result.warnings
        }
      }
    },
    restoreDraft() {
      const prompt = this.draftPrompt
      if(!prompt) return
      this.draftPrompt = null
      if(!this.editor) return
      this.editor.setValue(prompt.content)
      this.editor.setPosition?.({ lineNumber: 1, column: 1 })
      this.cursor = { line: 1, column: 1 }
      this.updateStats()
      this.updateParagraphDecorations()
      this.editor.focus?.()
    },
    discardDraft() {
      const storage = getLocalStorage()
      if(storage) clearDraft(storage, this.getDraftPath())
      this.draftPrompt = null
    },
    toggleFullscreen() {
      this.setFullscreen(!this.fullscreen)
    },
    setFullscreen(value) {
      if(this.fullscreen === value) return
      this.fullscreen = value
      if(typeof document !== 'undefined') {
        if(value) document.addEventListener('keydown', this.onFullscreenKeydown, true)
        else document.removeEventListener('keydown', this.onFullscreenKeydown, true)
      }
      if(typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('thetree-monaco:fullscreen-change', { detail: { fullscreen: value } }))
      }
      this.$nextTick?.(() => this.editor?.layout?.())
    },
    hasOpenEditorWidget() {
      const root = this.$refs.div
      if(!root?.querySelector) return false
      return Boolean(
        root.querySelector('.find-widget.visible')
        || root.querySelector('.suggest-widget.visible')
        || root.querySelector('.suggest-details.visible')
        || root.querySelector('.parameter-hints-widget.visible')
        || root.querySelector('.rename-box.visible')
        || root.querySelector('[aria-expanded="true"]')
      )
    },
    onFullscreenKeydown(event) {
      if(event.key !== 'Escape') return
      if(event.defaultPrevented || event.isComposing) return
      if(this.openMenu) {
        this.openMenu = null
        return
      }
      if(this.hasOpenEditorWidget()) return
      this.setFullscreen(false)
    }
  }
}
</script>
<style scoped>
.thetree-monaco {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 36.875rem;
  width: 100%;
  --vscode-editorCodeLens-lineHeight: 16px;
  --vscode-editorCodeLens-fontSize: 12px;
  --vscode-editorCodeLens-fontFeatureSettings: "liga" off, "calt" off;
}

.thetree-monaco.fullscreen {
  position: fixed;
  inset: 0;
  z-index: 10000;
  height: auto;
  background: #fffffe;
}

.thetree-monaco.fullscreen.dark {
  background: #1e1e1e;
}

.thetree-monaco .toolbar {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  min-height: 2.375rem;
  padding: .25rem .5rem;
  border: 1px solid #dfe1e2;
  border-bottom: 0;
  border-radius: .25rem .25rem 0 0;
  background: #f6f6f6;
  color: rgba(33, 37, 41, .749);
  box-sizing: border-box;
}

.thetree-monaco.dark .toolbar {
  background: #2e2e2e;
  border-color: #5c5c5c;
  color: #e0e0e0;
}

.thetree-monaco .toolbar-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: .15rem;
  margin: 0 .5rem 0 0;
  padding: 0 .5rem 0 0;
  position: relative;
}

.thetree-monaco .toolbar-group::before {
  content: "";
  position: absolute;
  top: 15%;
  right: -1px;
  width: 2px;
  height: 70%;
  background: #dfe1e2;
}

.thetree-monaco.dark .toolbar-group::before {
  background: #5c5c5c;
}

.thetree-monaco .toolbar-group-last {
  margin: 0;
  padding: 0;
}

.thetree-monaco .toolbar-group-last::before {
  display: none;
}

.thetree-monaco .toolbar-group-right {
  justify-content: flex-end;
  margin: 0 0 0 auto;
  padding: 0 0 0 .5rem;
}

.thetree-monaco .toolbar-group-right::before {
  left: -1px;
  right: auto;
}

.thetree-monaco .dropdown {
  position: relative;
  display: inline-flex;
}

.thetree-monaco .toolbar-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .25rem;
  height: 1.75rem;
  /* The laurel skin forces button padding with !important, so the 55.css button padding needs !important too */
  padding: 0 .5rem !important;
  border: 0;
  border-radius: .25rem;
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: 1;
  cursor: pointer;
  white-space: nowrap;
}

.thetree-monaco .toolbar-button:hover {
  background: #e6e6e6;
}

.thetree-monaco .toolbar-button:active,
.thetree-monaco .toolbar-button.is-active {
  background: #dfe1e2;
}

.thetree-monaco.dark .toolbar-button:hover {
  background: #5c5c5c;
}

.thetree-monaco.dark .toolbar-button:active,
.thetree-monaco.dark .toolbar-button.is-active {
  background: #454545;
}

.thetree-monaco .toolbar-icon {
  height: 1rem;
  width: auto;
  fill: currentColor;
  flex: none;
}

.thetree-monaco .toolbar-chevron {
  height: .85rem;
  width: auto;
  fill: currentColor;
  flex: none;
}

.thetree-monaco .dropdown-menu {
  position: absolute;
  top: 100%;
  left: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  min-width: 100%;
  width: max-content;
  max-width: 16rem;
  margin: .25rem 0 0;
  padding: .25rem 0;
  border: 1px solid #dfe1e2;
  border-radius: 6px;
  background: #fff;
  color: #212529;
  box-shadow: 0 10px 15px -3px rgba(0, 0, 0, .165), 0 4px 6px -4px rgba(0, 0, 0, .165);
  word-break: break-all;
}

.thetree-monaco.dark .dropdown-menu {
  background: #1c1d1f;
  border-color: #5c5c5c;
  color: #e0e0e0;
}

.thetree-monaco .dropdown-item {
  flex: 1;
  display: inline-block;
  justify-content: flex-start;
  margin: .125rem .25rem;
  /* The laurel skin forces button padding with !important, so the 55.css item padding needs !important too */
  padding: .2rem .75rem !important;
  border: 0;
  border-radius: .25rem;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.thetree-monaco .dropdown-item:hover {
  background: #e6e6e6;
}

.thetree-monaco.dark .dropdown-item:hover {
  background: #5c5c5c;
}

.thetree-monaco .color-menu {
  display: flex;
  flex-direction: column;
  gap: .25rem;
  padding: .25rem;
}

.thetree-monaco .color-input {
  width: 100%;
  height: 2rem;
  padding: 0;
  border: 1px solid #dfe1e2;
  border-radius: .25rem;
  background: transparent;
}

.thetree-monaco.dark .color-input {
  border-color: #5c5c5c;
}

.thetree-monaco .editor-box {
  flex: 1;
  min-height: 0;
  display: flex;
  border-left: 1px solid #dfe1e2;
  border-right: 1px solid #dfe1e2;
}

.thetree-monaco.dark .editor-box {
  border-color: #5c5c5c;
}

.thetree-monaco .editor {
  flex: 1;
  min-height: 0;
  width: 100%;
}

.thetree-monaco :deep(.monaco-editor .view-overlays .thetree-monaco-paragraph-line) {
  border-top: 1px solid #dfe1e2;
}

.thetree-monaco.dark :deep(.monaco-editor .view-overlays .thetree-monaco-paragraph-line) {
  border-top-color: #5c5c5c;
}

.thetree-monaco .statusbar {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  min-height: 2rem;
  padding: .25rem .5rem;
  border: 1px solid #dfe1e2;
  border-radius: 0 0 .25rem .25rem;
  background: #f6f6f6;
  color: rgba(33, 37, 41, .749);
  font-size: .85rem;
  font-family: monospace;
  box-sizing: border-box;
}

.thetree-monaco.dark .statusbar {
  background: #2e2e2e;
  border-color: #5c5c5c;
  color: #e0e0e0;
}

.thetree-monaco .statusbar-group {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  column-gap: .15rem;
  margin: 0 0 0 auto;
  padding: 0 0 0 .5rem;
  position: relative;
}

.thetree-monaco .statusbar-group + .statusbar-group {
  margin: 0 0 0 .5rem;
}

.thetree-monaco .statusbar-group::before {
  content: "";
  position: absolute;
  top: 15%;
  left: -1px;
  width: 2px;
  height: 70%;
  background: #dfe1e2;
}

.thetree-monaco .statusbar-group:first-child::before {
  display: none;
}

.thetree-monaco.dark .statusbar-group::before {
  background: #5c5c5c;
}

.thetree-monaco .draft-prompt {
  position: absolute;
  right: 1rem;
  bottom: 3rem;
  z-index: 20;
  max-width: 24rem;
  padding: .75rem;
  border: 1px solid #dfe1e2;
  border-radius: 6px;
  background: #fff;
  color: #212529;
  box-shadow: 0 10px 15px -3px rgba(0, 0, 0, .165), 0 4px 6px -4px rgba(0, 0, 0, .165);
}

.thetree-monaco.dark .draft-prompt {
  background: #1c1d1f;
  border-color: #5c5c5c;
  color: #e0e0e0;
}

.thetree-monaco .draft-prompt-title {
  margin: 0 0 .25rem;
}

.thetree-monaco .draft-prompt-warning {
  margin: 0 0 .25rem;
  color: #d83933;
  font-size: .9em;
}

.thetree-monaco.dark .draft-prompt-warning {
  color: #fdb8ae;
}

.thetree-monaco .draft-prompt-actions {
  display: flex;
  justify-content: flex-end;
  gap: .5rem;
  margin-top: .5rem;
}

.thetree-monaco .draft-prompt-actions button {
  height: 1.75rem;
  padding: 0 .75rem !important;
  border: 1px solid #dfe1e2;
  border-radius: .25rem;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.thetree-monaco.dark .draft-prompt-actions button {
  border-color: #5c5c5c;
}
</style>
