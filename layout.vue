<template>
  <div class="thetree-monaco" :class="{ fullscreen, dark: isDark }">
    <div ref="div" class="editor"/>
    <button
      type="button"
      class="fullscreen-toggle"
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
    <div class="statusbar" :class="isDark ? 'dark' : 'light'">
      <span>줄 {{ cursor.line }}, 열 {{ cursor.column }}</span>
      <span class="divider">|</span>
      <span>글자 수: {{ stats.characters }} ({{ stats.charactersWithoutWhitespace }})</span>
      <span class="divider">|</span>
      <span>줄 수: {{ stats.lines }}</span>
    </div>
  </div>
</template>
<script>
import { markRaw } from 'vue'
import { default as namumarkRegister } from './namu/vs/languages/namumark'
import { QuickAccess } from './namu/toolbar/quickaccess'
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'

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

export const BRACKETS = {
  bold: { bracket: `'''` },
  italic: { bracket: `''` },
  strike: { bracket: `~~` },
  link: {
    bracket: {
      open: `[[`,
      close: `]]`
    }
  },
  file: {
    bracket: {
      open: `[[파일:`,
      close: `]]`
    }
  },
  footnote: {
    bracket: {
      open: `[* `,
      close: `]`
    }
  },
  include: {
    bracket: {
      open: `[include(`,
      close: `)]`
    }
  },
  underline: { bracket: `__` },
  superscript: { bracket: `^^` },
  subscript: { bracket: `,,` }
}

export default {
  pluginInfo: {
    name: 'thetree-monaco',
    label: '편집기',
    buttons: [
      {
        name: 'bold',
        label: '굵게'
      },
      {
        name: 'italic',
        label: '기울임'
      },
      {
        name: 'strike',
        label: '취소선'
      },
      {
        name: 'subscript',
        label: '아래첨자'
      },
      {
        name: 'superscript',
        label: '위첨자'
      },
      {
        name: 'underline',
        label: '밑줄'
      },
      {
        name: 'link',
        label: '링크'
      },
      {
        name: 'file',
        label: '파일'
      },
      {
        name: 'footnote',
        label: '각주'
      },
      {
        name: 'include',
        label: '틀'
      }
    ]
  },
  data() {
    return {
      editor: null,
      monaco: null,
      quickaccess: null,
      fullscreen: false,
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
    }
  },
  watch: {
    theme(newValue) {
      this.monaco.editor.setTheme(newValue)
    }
  },
  created() {
    this._unmounted = false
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

    this.contentDisposables = [
      this.editor.onDidChangeModelContent(() => {
        clearTimeout(this.statsTimer)
        this.statsTimer = setTimeout(() => {
          this.statsTimer = null
          this.updateStats()
        }, 150)
      }),
      this.editor.onDidChangeCursorPosition(event => {
        this.cursor = {
          line: event.position.lineNumber,
          column: event.position.column
        }
      })
    ]
  },
  beforeUnmount() {
    this._unmounted = true
    clearTimeout(this.statsTimer)
    this.statsTimer = null
    this.setFullscreen(false)
    this.disposeEditor()
  },
  methods: {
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
      this.quickaccess.apply(BRACKETS[name])
    },
    updateStats() {
      const model = this.editor.getModel()
      const value = this.editor.getValue()
      this.stats = computeTextStats(value, model ? model.getLineCount() : undefined)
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
  height: 32.5rem;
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

.thetree-monaco .editor {
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
}

.thetree-monaco .fullscreen-toggle {
  position: absolute;
  top: 4px;
  right: 18px;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 3px;
  background: transparent;
  color: #6c757d;
  cursor: pointer;
  opacity: .75;
}

.thetree-monaco .fullscreen-toggle:hover,
.thetree-monaco .fullscreen-toggle:focus-visible {
  opacity: 1;
  border-color: #ced4da;
  background: rgba(255, 255, 255, .9);
}

.thetree-monaco.dark .fullscreen-toggle {
  color: #cccccc;
}

.thetree-monaco.dark .fullscreen-toggle:hover,
.thetree-monaco.dark .fullscreen-toggle:focus-visible {
  border-color: #4a4a4a;
  background: rgba(37, 37, 38, .9);
}

.thetree-monaco .statusbar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: .35rem;
  height: 20px;
  padding: 0 10px;
  font-size: 13px;
  line-height: 20px;
  white-space: nowrap;
}

.thetree-monaco .statusbar.light {
  background: #f6f6f6;
  border-top: 1px solid #dfe1e2;
  color: rgba(33, 37, 41, .75);
}

.thetree-monaco .statusbar.dark {
  background: #252526;
  border-top: 1px solid #3c3c3c;
  color: rgba(255, 255, 255, .75);
}

.thetree-monaco .statusbar .divider {
  opacity: .35;
}
</style>
