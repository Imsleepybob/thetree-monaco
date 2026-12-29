import Common from '@/mixins/common'
import WikiContent from '@/components/wiki/wikiContent'

// 빌드 시 분할 보기를 끄면 자동 모드에서도 전환 보기만 사용합니다.
export const splitEnabled = import.meta.env.VITE_MONACO_SPLIT_PREVIEW !== 'false'

export default {
  mixins: [Common],
  components: { WikiContent },
  data() {
    return {
      splitEnabled,
      editorModes: [
        {id: 'auto', label: '(자동)'}, {id: 'thetree-monaco', label: '편집기'}, {id: 'raw', label: 'Plain 편집기'}
      ],
      editorChoice: this.$store.state.localConfig?.['laurel.default_editor'] ?? 'auto',
      previewMode: 'auto',
      direction: 'auto',
      autoRefresh: false,
      previewOpen: false,
      previewWidth: 0,
      previewContent: null,
      testParams: [],
      previewLoading: false,
      previewFailed: false,
      splitPercent: 50,
      resizing: false,
      invert: false,
      refreshed: '',
      device: 0,
      devices: [
        {name: 'Default', icon: 'desktop'},
        {name: 'iPhone SE', icon: 'mobile-screen-button', width: '375px', height: '667px'},
        {name: 'iPhone 15', icon: 'mobile-screen-button', width: '393px', height: '852px'},
        {name: 'iPhone 15 Pro Max', icon: 'mobile-screen-button', width: '430px', height: '932px'},
        {name: 'iPad Mini', icon: 'tablet-screen-button', width: '768px', height: '1024px'}
      ]
    }
  },
  computed: {
    localConfig() {
      return this.$store.state.localConfig ?? {}
    },
    stacked() {
      return this.direction === 'vertical' || (this.direction === 'auto' && this.previewWidth < 1024)
    },
    splitMin() {
      return this.stacked ? 15 : 20
    },
    splitView() {
      return splitEnabled && this.previewOpen &&
        (this.previewMode === 'split' || (this.previewMode === 'auto' && this.fullscreen))
    },
    previewModes() {
      return [
        { id: 'auto', label: '(자동)' },
        ...(splitEnabled ? [{ id: 'split', label: '분할 보기' }] : []),
        { id: 'switch', label: '전환 보기' }
      ]
    }
  },
  watch: {
    splitView(value) {
      if(!value) {
        clearTimeout(this._previewTimer)
        this.resizing = false
        if(this.previewOpen && this.previewContent) this.refreshPreview()
      }
    },
    stacked() {
      this.setSplitPercent(this.splitPercent)
    },
    localConfig: {
      deep: true,
      handler(config) {
        this.syncFromConfig(config)
      }
    }
  },
  mounted() {
    const config = this.$store.state.localConfig ?? {}
    this.syncFromConfig(config)
    if(typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      this._defaultEditorChange = event => {
        const value = event?.detail?.value
        if(typeof value === 'string') this.editorChoice = this.normalizeEditorChoice(value)
      }
      window.addEventListener('laurel:default-editor-change', this._defaultEditorChange)
    }
    this._previewObserver = new ResizeObserver(([entry]) => {
      const visible = this.previewWidth > 0
      this.previewWidth = entry.contentRect.width
      if(!this.previewWidth) this.hidePreview()
      else if(!visible && this.previewOpen) this.refreshPreview()
    })
    this._previewObserver.observe(this.$el)
  },
  beforeUnmount() {
    this._previewObserver?.disconnect()
    this.cancelPreview()
    if(typeof window !== 'undefined' && typeof window.removeEventListener === 'function' && this._defaultEditorChange) {
      window.removeEventListener('laurel:default-editor-change', this._defaultEditorChange)
    }
    this._defaultEditorChange = null
  },
  methods: {
    normalizeEditorChoice(value) {
      if(value === 'editor') return 'thetree-monaco'
      return this.editorModes.some(item => item.id === value) ? value : 'auto'
    },
    syncFromConfig(config) {
      if(!config || typeof config !== 'object') return
      const editor = config['laurel.default_editor']
      if(typeof editor === 'string') this.editorChoice = this.normalizeEditorChoice(editor)
      const mode = config['wiki.edit_preview_mode']
      if(this.previewModes.some(item => item.id === mode)) this.previewMode = mode
      const direction = config['wiki.edit_group_direction']
      if(['auto', 'horizontal', 'vertical'].includes(direction)) this.direction = direction
      if(typeof config['wiki.auto_preview_refresh'] === 'boolean') {
        this.autoRefresh = splitEnabled && config['wiki.auto_preview_refresh']
      }
    },
    persistEditorChoice(value) {
      this.$store.state.localConfigSetValue?.('laurel.default_editor', value)
      if(typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('laurel:default-editor-change', {
          detail: { value: this.normalizeEditorChoice(value), source: 'monaco' }
        }))
      }
    },
    chooseEditor(id) {
      this.closeMenu()
      this.editorChoice = this.normalizeEditorChoice(id)
      this.hidePreview()
      const form = this.$el.closest('form')
      const bar = form?.previousElementSibling
      const item = bar?.matches('.laurel-modebar') && bar.querySelector('[data-choice="' + this.editorChoice + '"]')
      if(item) {
        this.setFullscreen(false)
        item.click()
        return
      }
      this.persistEditorChoice(this.editorChoice)
      if(id === 'raw' || (id === 'auto' && matchMedia('(pointer: coarse)').matches)) {
        const tabs = form?.querySelectorAll(':scope > ul > li:not(.editor-buttons) > button')
        const raw = tabs?.[tabs.length - 2]
        if(raw) {
          this.setFullscreen(false)
          raw.click()
        }
      }
    },
    choosePreview(mode) {
      this.closeMenu()
      if(!this.previewModes.some(item => item.id === mode)) return
      this.previewMode = mode
      this.$store.state.localConfigSetValue?.('wiki.edit_preview_mode', mode)
    },
    chooseDirection(direction) {
      this.direction = direction
      this.$store.state.localConfigSetValue?.('wiki.edit_group_direction', direction)
    },
    setAutoRefresh(checked) {
      this.autoRefresh = splitEnabled && checked
      this.$store.state.localConfigSetValue?.('wiki.auto_preview_refresh', this.autoRefresh)
      if(!this.autoRefresh) clearTimeout(this._previewTimer)
    },
    togglePreview() {
      this.closeMenu()
      if(this.previewOpen) return this.hidePreview()
      this.previewOpen = true
      this.refreshPreview()
    },
    hidePreview() {
      this.cancelPreview()
      this.previewOpen = false
      this.resizing = false
      this.refreshed = ''
      this.previewContent = null
      this.previewFailed = false
    },
    cancelPreview() {
      clearTimeout(this._previewTimer)
      this._previewController?.abort()
      this._previewController = null
      this.previewLoading = false
    },
    schedulePreview() {
      if(!this.splitView || !this.autoRefresh) return
      this.cancelPreview()
      this._previewTimer = setTimeout(() => this.refreshPreview(), 1000)
    },
    previewText() {
      const text = this.getValue()
      if(!this.testParams.length) return text
      // the tree의 미리보기 요청에 한해서만 명시한 틀 변수를 치환합니다.
      const values = new Map(this.testParams.filter(row => row.key).map(row => [row.key, row.value]))
      return text.replace(/(?<!\\)@([^@=\s]+)(?:=[^@\n]*)?@/g, (source, key) => values.get(key) ?? source)
    },
    async refreshPreview() {
      if(!this.previewOpen || !this.editor || this._unmounted) return
      this.cancelPreview()
      const controller = new AbortController()
      this._previewController = controller
      this.previewLoading = true
      this.previewFailed = false
      try {
        const url = this.doc_action_link(this.$store.state.viewData.document, 'preview')
        const result = await this.internalRequest(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({content: this.previewText()}).toString(),
          noProgress: true,
          signal: controller.signal
        })
        if(controller.signal.aborted) return
        if(typeof result?.contentHtml !== 'string') throw Error('preview')
        this.refreshed = Math.floor(Date.now() / 1000)
        this.previewContent = {content: result.contentHtml, categories: result.categories ?? []}
      } catch {
        if(!controller.signal.aborted) this.previewFailed = true
      } finally {
        if(this._previewController === controller) {
          this._previewController = null
          this.previewLoading = false
        }
      }
    },
    startResize(event) {
      if(!event.isPrimary || event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      this.resizing = true
    },
    resizePreview(event) {
      if(!this.resizing || !event.currentTarget.hasPointerCapture(event.pointerId)) return
      const rect = this.$refs.panes.getBoundingClientRect()
      const handle = event.currentTarget.getBoundingClientRect()
      const size = this.stacked ? rect.height - handle.height : rect.width - handle.width
      const pos = this.stacked ? event.clientY - rect.top - handle.height / 2
        : event.clientX - rect.left - handle.width / 2
      if(size > 0) this.setSplitPercent(Math.round(100 * pos / size))
    },
    setSplitPercent(percent) {
      this.splitPercent = Math.max(this.splitMin, Math.min(100 - this.splitMin, percent))
    },
    resizeKey(event) {
      const keys = this.stacked ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight']
      if(!keys.includes(event.key)) return
      event.preventDefault()
      this.setSplitPercent(this.splitPercent + (event.key === keys[0] ? -5 : 5))
    }
  }
}
