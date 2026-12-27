<template>
  <div class="thetree-monaco" :class="{ fullscreen, dark: isDark }" @click="onRootClick">
    <div class="toolbar modebar" role="toolbar" aria-label="편집 모드">
      <div class="toolbar-group">
        <div class="dropdown">
          <button type="button" class="toolbar-button" aria-haspopup="menu"
            :aria-expanded="openMenu === 'editor'" @click.stop="toggleMenu('editor')">
            <svg class="toolbar-icon" :viewBox="iconOf('editor').viewBox" aria-hidden="true">
              <path :d="iconOf('editor').path"/>
            </svg>
            편집기
            <svg class="toolbar-chevron" :viewBox="iconOf('caret').viewBox" aria-hidden="true"><path :d="chevronPath"/></svg>
          </button>
          <div v-if="openMenu === 'editor'" class="dropdown-menu" role="menu">
            <button v-for="item in editorModes" :key="item.id" type="button" class="dropdown-item"
              role="menuitemradio" :aria-checked="item.id === editorChoice" @click="chooseEditor(item.id)">
              {{ item.label }}
            </button>
          </div>
        </div>
      </div>
      <div class="toolbar-group preview-buttons">
        <button type="button" class="toolbar-button preview-button" :class="{ 'is-active': previewOpen }"
          :disabled="!editor" :aria-pressed="previewOpen" @click="togglePreview">
          <svg class="toolbar-icon" :viewBox="iconOf('preview').viewBox" aria-hidden="true">
            <path :d="iconOf('preview').path"/>
          </svg>
          미리보기
        </button>
        <div class="dropdown">
          <button type="button" class="toolbar-button preview-arrow" :class="{ 'is-active': previewOpen }" aria-label="미리보기 옵션" aria-haspopup="menu"
            :disabled="!editor" :aria-expanded="openMenu === 'preview'" @click.stop="toggleMenu('preview')">
            <svg class="toolbar-chevron" :viewBox="iconOf('caret').viewBox" aria-hidden="true"><path :d="chevronPath"/></svg>
          </button>
          <div v-if="openMenu === 'preview'" class="dropdown-menu" role="menu">
            <button v-for="item in previewModes" :key="item.id" type="button" class="dropdown-item"
              role="menuitemradio" :aria-checked="previewMode === item.id" @click="choosePreview(item.id)">
              {{ item.label }}
            </button>
            <template v-if="splitEnabled && previewMode === 'split'">
              <strong>배치 방향</strong>
              <button v-for="(label, key) in { auto: '(자동)', horizontal: '수평', vertical: '수직' }"
                :key="key" type="button" class="dropdown-item" role="menuitemradio"
                :aria-checked="direction === key" @click="chooseDirection(key)">{{ label }}</button>
            </template>
          </div>
        </div>
      </div>
      <div class="toolbar-group toolbar-group-right">
        <button
          type="button"
          class="toolbar-button maximize"
          :title="fullscreen ? '전체화면 종료' : '전체화면'"
          :aria-label="fullscreen ? '전체화면 종료' : '전체화면'"
          :aria-pressed="fullscreen"
          @click="toggleFullscreen"
        >
          <svg class="toolbar-icon" :viewBox="iconOf('expand').viewBox" aria-hidden="true">
            <path :d="iconOf(fullscreen ? 'compress' : 'expand').path"/>
          </svg>
        </button>
      </div>
    </div>

    <div ref="panes" class="panes" :class="{ stacked: stacked && splitView, resizing }">
      <div v-show="!previewOpen || splitView" class="edit-pane" :style="{ flexGrow: splitView ? splitPercent : 1 }">
        <div class="toolbar" role="toolbar" aria-label="편집 도구">
          <div
            v-for="(group, groupIndex) in toolbarGroups"
            :key="groupIndex"
            class="toolbar-group"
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
                  :disabled="!canEdit"
                  @click.stop="toggleMenu(button.menu)"
                >
                  <svg class="toolbar-icon" :viewBox="iconOf(button.icon).viewBox" aria-hidden="true">
                    <path :d="iconOf(button.icon).path"/>
                  </svg>
                  <svg v-if="button.chevron" class="toolbar-chevron" :viewBox="iconOf('caret').viewBox" aria-hidden="true">
                    <path :d="chevronPath"/>
                  </svg>
                </button>
                <div
                  v-if="openMenu === button.menu"
                  class="dropdown-menu"
                  :class="{ popup: button.menu !== 'size' }"
                  :role="button.menu === 'size' ? 'menu' : 'dialog'"
                  :aria-label="button.title"
                  @click.stop
                >
                  <InsertForm v-if="button.menu !== 'size'" :menu="button.menu" :selected="selectedText"
                    @insert="applyInsertion"/>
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
                :disabled="!canEdit"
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
          </div>
        </div>

        <div class="editor-box">
          <div v-show="!compare" ref="div" class="editor"/>
          <div v-show="compare" ref="diff" class="editor diff-editor"/>
        </div>

        <div class="statusbar">
          <div class="statusbar-group"><span>줄 {{ cursor.line }}, 열 {{ cursor.column }}</span></div>
          <div class="statusbar-group"><span>글자 수: {{ stats.characters.toLocaleString('ko-KR') }} <span title="공백 미포함">({{ stats.charactersWithoutWhitespace.toLocaleString('ko-KR') }})</span></span></div>
          <div class="statusbar-group"><span>줄 수: {{ stats.lines.toLocaleString('ko-KR') }}</span></div>
        </div>
      </div>
      <div v-if="splitView" class="separator" tabindex="0" role="separator" aria-label="분할 크기 조절"
        :aria-orientation="stacked ? 'horizontal' : 'vertical'" :aria-valuenow="splitPercent" :aria-valuemin="splitMin" :aria-valuemax="100 - splitMin"
        @pointerdown.prevent="startResize" @pointermove="resizePreview" @lostpointercapture="resizing = false"
        @keydown="resizeKey" @dblclick="setSplitPercent(50)">
        <span aria-hidden="true">⣿</span>
      </div>
      <section v-if="previewOpen" class="preview-pane" aria-label="미리보기" :style="{ flexGrow: 100 - splitPercent }">
        <div class="toolbar preview-tools">
          <div class="dropdown param-tools">
            <button type="button" class="toolbar-button" title="매개변수 시험"
              :aria-expanded="openMenu === 'params'" @click.stop="toggleMenu('params')">매개변수</button>
            <div v-if="openMenu === 'params'" class="dropdown-menu popup param-list" @click.stop @keydown.enter.prevent>
              <div v-for="(param, index) in testParams" :key="index">
                <input v-model.trim="param.key" form="monaco-insert" aria-label="변수명" placeholder="변수명">
                =
                <input v-model="param.value" form="monaco-insert" aria-label="값" placeholder="값">
                <button type="button" class="toolbar-button" @click="testParams.splice(index, 1)">삭제</button>
              </div>
              <button type="button" class="toolbar-button" @click="testParams.push({key:'',value:''})">추가</button>
              <button type="button" class="toolbar-button" @click="closeMenu(); refreshPreview()">새로고침</button>
            </div>
          </div>
          <button type="button" class="toolbar-button" :disabled="previewLoading" @click="refreshPreview">
            <svg class="toolbar-icon" :viewBox="iconOf('refresh').viewBox" aria-hidden="true">
              <path :d="iconOf('refresh').path"/>
            </svg>
            새로고침
          </button>
          <label v-if="splitView"><input type="checkbox" :checked="autoRefresh" @change="setAutoRefresh($event.target.checked)"> 자동 갱신</label>
          <label><input type="checkbox" v-model="invert"> 색상 반전</label>
        </div>
        <div class="preview-scroll" :class="{ sized: device }" :aria-busy="previewLoading">
          <div v-if="previewFailed" role="alert">미리보기를 불러오지 못했습니다. 새로고침을 눌러 다시 시도하세요.</div>
          <div v-else-if="previewContent" class="preview-document" :class="{ light: invert && isDark, 'theseed-dark-mode': invert ? !isDark : isDark }"
            :style="{ width: devices[device].width, height: devices[device].height }">
            <WikiContent v-bind="previewContent"/>
          </div>
        </div>
        <div class="statusbar">
          <strong>미리보기</strong>
          <select v-model="device" aria-label="미리보기 기기">
            <option v-for="(item, index) in devices" :key="item.name" :value="index">{{ item.name }}</option>
          </select>
          <span role="status">{{ previewLoading ? '갱신중' : refreshed ? '마지막 갱신: ' + refreshed : '' }}</span>
        </div>
      </section>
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
import preview from './namu/editor/preview'
import InsertForm from './namu/toolbar/InsertForm.vue'
import namumarkRegister, { isParagraphLine } from './namu/vs/languages/namumark'
import { useDocumentLookup } from './namu/vs/languages/providers'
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
    lines: value === '' ? 0 : lineCount ?? value.split(/\r\n|\r|\n/).length
  }
}

export const SHORTCUTS = [
  { name: 'bold', label: '굵게', keybinding: 'CtrlCmd+KeyB' },
  { name: 'italic', label: '기울임', keybinding: 'CtrlCmd+KeyI' }
]

export default {
  mixins: [preview],
  components: { InsertForm },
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
      selectedText: '',
      originalFocused: false,
      baseline: this.$store.state.viewData?.content ?? '',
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
      return this.baseline
    },
    canEdit() {
      return !!this.editor && !this.originalFocused && (!this.compare || !!this.diffEditor)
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
      this.monaco?.editor.setTheme(newValue)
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
      async getWorker(_, label) {
        if(label === 'css' || label === 'scss' || label === 'less') {
          const { default: CSSWorker } = await import('monaco-editor/esm/vs/language/css/css.worker?worker')
          return new CSSWorker()
        }
        if(label === 'javascript' || label === 'typescript') {
          const { default: TSWorker } = await import('monaco-editor/esm/vs/language/typescript/ts.worker?worker')
          return new TSWorker()
        }
        return new editorWorker()
      }
    }

    this.monaco = markRaw(monaco)
    this.editor = markRaw(monaco.editor.create(this.$refs.div, {
      language: 'namumark',
      automaticLayout: true,
      wordWrap: 'on',
      renderWhitespace: 'boundary',
      scrollbar: { useShadows: false },
      guides: { indentation: false },
      linkedEditing: true,
      folding: true,
      fontFamily: 'monospace',
      fontSize: 14,
      lineHeight: 19,
      value: this.getValue(),
      minimap: {
        enabled: false
      },
      theme: this.theme
    }))
    this._pending = undefined
    this._ownsModel = true
    useDocumentLookup(this.editor.getModel(), this.lookupDocuments)
    if(this._unmounted) {
      this.disposeEditor()
      return
    }

    this.quickaccess = markRaw(new QuickAccess(this.editor, this.monaco))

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
      this.paragraphDecorations = markRaw(this.editor.createDecorationsCollection([]))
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
        this.schedulePreview()
      }),
      this.editor.onDidChangeCursorPosition(event => {
        if(this.compare) return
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
    this.originalModel?.dispose()
    this.originalModel = null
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
    async lookupDocuments(query, token) {
      const controller = new AbortController()
      const listener = token.onCancellationRequested(() => controller.abort())
      try {
        await new Promise(resolve => setTimeout(resolve, 250))
        if(this._unmounted || token.isCancellationRequested) return []
        const result = await this.internalRequest('/Complete?q=' + encodeURIComponent(query), {
          signal: controller.signal, noProgress: true
        })
        return Object.values(result ?? {}).filter(value => typeof value === 'string')
      } catch {
        return []
      } finally {
        listener.dispose()
      }
    },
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
      return this.editor?.getValue() ?? this._pending ?? this.$store.state.viewData?.content ?? ''
    },
    setValue(value) {
      if(!this.editor) this._pending = value
      else if(this.editor.getValue() !== value) this.editor.setValue(value)
    },
    onButtonClick(name) {
      if(!this.quickaccess) return
      if(name === 'compare') {
        this.toggleCompare()
        return
      }
      const describer = DESCRIBERS[name]
      if(!describer) return
      this.applyInsertion(describer)
    },
    toggleMenu(name) {
      if(this.openMenu === name) return this.closeMenu()
      const editor = this.diffEditor?.getModifiedEditor() ?? this.editor
      this.selectedText = editor?.getModel().getValueInRange(editor.getSelection()) ?? ''
      this.openMenu = name
      this.$nextTick(this.fitMenu)
    },
    fitMenu() {
      const menu = this.$el.querySelector('.dropdown-menu')
      if(!menu) return
      const rect = menu.getBoundingClientRect()
      const left = Math.max(8 - rect.left, Math.min(0, window.innerWidth - rect.right - 8))
      menu.style.left = left + 'px'
      const above = rect.top > window.innerHeight / 2
      if(above) {
        menu.style.top = 'auto'
        menu.style.bottom = '100%'
      }
      menu.style.maxHeight = Math.max(100, above ? rect.top - 44 : window.innerHeight - rect.top - 8) + 'px'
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
      this.applyInsertion(item?.describer)
    },
    applyInsertion(describer) {
      this.closeMenu()
      if(!this.canEdit || !describer) return
      const access = this.diffEditor
        ? new QuickAccess(this.diffEditor.getModifiedEditor(), this.monaco) : this.quickaccess
      access.apply(describer)
    },
    updateStats() {
      const model = this.editor.getModel()
      const value = this.editor.getValue()
      this.stats = computeTextStats(value, model?.getLineCount())
      if(model) this.stats.characters = model.getCharacterCountInRange(model.getFullModelRange())
    },
    updateParagraphDecorations() {
      if(!this.editor || !this.monaco || !this.paragraphDecorations) return
      if(typeof this.monaco.Range !== 'function') return
      const model = this.editor.getModel?.()
      if(!model || typeof model.getLineCount !== 'function' || typeof model.getLineContent !== 'function') return
      const lines = []
      const count = model.getLineCount()
      for(let line = 2; line <= count; line++) {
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
      // 비교 계산 중 원본이 사라지지 않도록 탭 간에 같은 모델을 사용합니다.
      this.originalModel ??= markRaw(this.monaco.editor.createModel(this.initialContent, 'namumark'))
      this.diffEditor = markRaw(this.monaco.editor.createDiffEditor(diffContainer, {
        readOnly: false,
        enableSplitViewResizing: false,
        occurrencesHighlight: 'off',
        renderGutterMenu: false,
        renderMarginRevertIcon: false,
        guides: { indentation: false },
        quickSuggestions: false,
        colorDecorators: false,
        fontFamily: 'monospace',
        fontSize: 14,
        lineHeight: 19,
        originalEditable: false,
        automaticLayout: true,
        renderSideBySide: true,
        minimap: { enabled: false },
        renderWhitespace: 'boundary',
        wordWrap: 'on',
        theme: this.theme,
        renderOverviewRuler: false
      }))
      this.diffEditor.setModel({
        original: this.originalModel,
        modified: this.editor.getModel()
      })
      const modified = this.diffEditor.getModifiedEditor()
      this.diffEditor.getOriginalEditor().onDidFocusEditorText(() => { this.originalFocused = true })
      modified.onDidFocusEditorText(() => { this.originalFocused = false })
      modified.onDidChangeCursorPosition(({position}) => {
        this.cursor = {line: position.lineNumber, column: position.column}
      })
      modified.setSelections(this.editor.getSelections())
      modified.focus()
    },
    closeCompare() {
      if(this.diffEditor) {
        this.diffEditor.dispose?.()
        this.diffEditor = null
      }
      this.originalFocused = false
      this.compare = false
      const position = this.editor?.getPosition()
      if(position) this.cursor = {line: position.lineNumber, column: position.column}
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
        this._outsideMenu = event => {
          if(this.openMenu && !this.$el.contains(event.target)) this.closeMenu()
        }
        document.addEventListener('pointerdown', this._outsideMenu, true)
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
        document.removeEventListener('pointerdown', this._outsideMenu, true)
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
  height: 40rem;
  gap: .75rem;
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

.thetree-monaco .modebar {
  border-radius: .25rem;
  font-size: .9rem;
}

.thetree-monaco .preview-button {
  border-radius: .25rem 0 0 .25rem;
  padding-right: .25rem !important;
}

.thetree-monaco .preview-arrow {
  border-radius: 0 .25rem .25rem 0;
  margin-left: -.15rem;
  padding: 0 .25rem 0 .1rem !important;
}

.thetree-monaco .dropdown-menu { overflow: hidden auto }
.thetree-monaco .dropdown-menu.popup { max-width: none }
.thetree-monaco .dropdown-menu strong { padding: .4rem 1rem; font-size: .8rem; border-top: 1px solid #9996 }
.thetree-monaco .dropdown-item[role=menuitemradio]::before { content: '✓'; display: inline-block; width: 1.25rem; visibility: hidden }
.thetree-monaco .dropdown-item[aria-checked=true]::before { visibility: visible }
.thetree-monaco .toolbar-button:disabled { opacity: .5; cursor: default }
.thetree-monaco.dark { color-scheme: dark }

.panes, .edit-pane, .preview-pane {
  display: flex;
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
}

.panes.stacked, .edit-pane, .preview-pane { flex-direction: column }
.edit-pane { position: relative }
.separator {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 .75rem;
  color: rgba(33,37,41,.75);
  cursor: ew-resize;
  touch-action: none;
  user-select: none;
}

.dark .separator { color: #e0e0e0bf }
.stacked .separator { cursor: ns-resize; flex-basis: 1rem }
.stacked .separator span { transform: rotate(90deg) }
.resizing { user-select: none }
.resizing .preview-scroll { pointer-events: none }
.preview-tools { gap: .5rem; justify-content: flex-end; font-size: .9rem }
.param-tools { margin-right: auto }
.thetree-monaco .param-list { width: min(22rem, calc(100vw - 2rem)); padding: .5rem; gap: .5rem }
.param-list > div { display: flex; align-items: center; gap: .25rem }
.param-list input { min-width: 0; padding: .25rem; background: inherit; color: inherit; border: 1px solid #9998 }
.preview-tools label { display: flex; align-items: center; gap: .2rem; margin: 0 }
.preview-scroll {
  flex: 1 1 0;
  min-height: 0;
  overflow: auto;
  border-inline: 1px solid #dfe1e2;
}
.dark .preview-scroll { border-color: #5c5c5c }
.preview-scroll.sized { background: #dfe1e2; padding: 1rem }
.preview-document {
  background: var(--article-background-color, #fff);
  color: var(--text-color, #212529);
  box-sizing: border-box;
  padding: .75rem;
  width: 100%;
  height: 100%;
  overflow: auto scroll;
}
.sized .preview-document { border: 1px solid #adadad; margin: 0 auto; overflow: auto }
.preview-document.light {
  background: var(--light-article-background-color, #fff);
  color: var(--light-text-color, #212529);
  color-scheme: light;
}
.preview-document.theseed-dark-mode {
  background: var(--dark-article-background-color, #1c1d1f);
  color: var(--dark-text-color, #e0e0e0);
  color-scheme: dark;
}
.preview-pane .statusbar { justify-content: space-between }
.preview-pane select { padding: 0 .35rem; font: inherit; color: inherit; background: inherit; border: 0 }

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
  min-width: 0;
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

<style>
/* Monaco 탭에서만 Laurel의 중복 모드 행을 숨깁니다. */
.laurel-modebar:has(+ form > .tabs > .active > .thetree-monaco) {
  display: none;
}
</style>
