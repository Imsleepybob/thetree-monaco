<template>
  <div class="insert-form" @keydown.enter="onEnter">
    <template v-if="menu === 'macro'">
      <label class="field">종류
        <select v-model="fields.type">
          <option v-for="type in macros" :key="type">{{ type }}</option>
        </select>
      </label>
      <template v-if="fields.type === 'include'">
        <label class="field">문서명<input v-model.trim="fields.href" list="monaco-documents" form="monaco-insert" required></label>
        <div class="subheading">매개변수</div>
        <div v-if="availableParameters.length" class="include-parameters" role="group" aria-label="사용 가능한 매개변수">
          <button v-for="name in availableParameters" :key="name" type="button"
            @click="addParameter(name)">{{ name }}</button>
        </div>
        <div v-for="(param, index) in fields.params" :key="index" class="control-row">
          <input form="monaco-insert" v-model="param.key" placeholder="변수명" aria-label="변수명">
          <span>=</span>
          <input form="monaco-insert" ref="parameterValues" v-model="param.value" placeholder="값" aria-label="값">
          <button type="button" @click="fields.params.splice(index, 1)">삭제</button>
        </div>
        <button type="button" @click="fields.params.push({key:'', value:''})">추가</button>
      </template>
      <label v-if="['age','dday'].includes(fields.type)" class="field">날짜
        <input v-model="fields.date" type="date" form="monaco-insert" required>
      </label>
      <label v-if="fields.type === '목차'" class="check"><input v-model="fields.hide" type="checkbox">접기</label>
    </template>
    <label v-if="menu === 'syntax'" class="field">언어
      <select v-model="fields.language" form="monaco-insert" required>
        <option disabled value="">구문 강조에 사용할 언어</option>
        <option v-for="lang in languages" :key="lang">{{ lang }}</option>
      </select>
    </label>
    <label v-if="menu === 'image'" class="field">파일 문서명
      <input v-model.trim="fields.src" form="monaco-insert" list="monaco-documents" required>
    </label>
    <label v-if="menu === 'video'" class="field">주소<input v-model.trim="fields.href" form="monaco-insert" required></label>
    <div v-if="menu === 'color'" class="field">
      <label for="textColorInput">기본 색상</label>
      <div id="textColorInput" class="color-widget">
        <input type="color" name="color" v-model="fields.color" aria-label="기본 색상">
        <span class="color-hex" @click="openPicker($event)">{{ fields.color }}</span>
      </div>
    </div>
    <template v-if="menu === 'hyperlink'">
      <div v-for="opt in options" :key="opt.key" class="field">
        <label class="check">
          <input v-if="!opt.fixed" v-model="fields.enabled[opt.key]" type="checkbox">
          {{ opt.label }}
        </label>
        <div class="control-row">
          <input v-model="fields[opt.key]" :aria-label="opt.label"
            :disabled="opt.fixed || !fields.enabled[opt.key]"
            :list="opt.key === 'href' ? 'monaco-documents' : null"
            form="monaco-insert" required>
        </div>
      </div>
      <div class="spacer" aria-hidden="true"></div>
    </template>
    <div v-else class="options" :class="{ single: menu === 'color' }">
      <div v-for="opt in options" :key="opt.key" class="field">
        <label class="check">
          <input v-if="!opt.fixed" v-model="fields.enabled[opt.key]" type="checkbox">
          {{ opt.label }}
        </label>
        <div class="control-row">
          <div v-if="opt.type === 'color'" class="color-widget" :class="{ disabled: !fields.enabled[opt.key] }">
            <input type="color" :name="opt.key" :value="fields[opt.key]" :disabled="!fields.enabled[opt.key]"
              @input="fields[opt.key] = $event.target.value" :aria-label="opt.label">
            <span class="color-hex" @click="openPicker($event)">{{ fields.enabled[opt.key] ? fields[opt.key] : '' }}</span>
          </div>
          <select v-else-if="opt.values" v-model="fields[opt.key]" :disabled="!fields.enabled[opt.key]" :aria-label="opt.label">
            <option v-for="[value, label] in opt.values" :key="value" :value="value">{{ label }}</option>
          </select>
          <input v-else v-model="fields[opt.key]" :type="opt.type || 'text'" :aria-label="opt.label"
            :disabled="opt.fixed || !fields.enabled[opt.key]" :list="opt.key === 'href' ? 'monaco-documents' : null"
            form="monaco-insert" :min="opt.type === 'number' ? 1 : null" required>
          <select v-if="opt.unit" v-model="fields[opt.key + 'Unit']" :aria-label="opt.label + ' 단위'" :disabled="!fields.enabled[opt.key]">
            <option>px</option><option>%</option>
          </select>
        </div>
      </div>
    </div>
    <label v-if="menu === 'image'" class="check"><input v-model="fields.pixelated" type="checkbox">안티에일리어싱 비활성</label>
    <small v-if="menu === 'video'">네이버 TV, 니코니코 동화, Vimeo, YouTube 주소를 지원합니다.</small>
    <datalist id="monaco-documents">
      <option v-for="name in suggestions" :key="name" :value="name"/>
    </datalist>
    <span v-if="error" role="alert">{{ error }}</span>
    <div class="form__row--buttons">
      <button class="apply" type="button" @click="apply">삽입</button>
    </div>
  </div>
</template>

<script>
import Common from '@/mixins/common'
import { describeInsertion, languages, macros } from './insert'

const size = [
  {key: 'width', label: '너비', type: 'number', unit: true},
  {key: 'height', label: '높이', type: 'number', unit: true}
]

export default {
  mixins: [Common],
  props: {menu: String, selected: String, lookupParameters: Function},
  emits: ['insert'],
  data() {
    return {
      languages, macros, error: '', suggestions: [], parameterNames: [],
      fields: {
        enabled: {}, params: [], type: 'include', language: '', href: '', src: '',
        content: this.selected, widthUnit: 'px', heightUnit: 'px',
        color: '#000000', darkColor: '#f0f0f0', bgcolor: '#ffffff',
        alignment: 'left', objectFit: 'contain', theme: 'light'
      }
    }
  },
  computed: {
    availableParameters() {
      const used = new Set(this.fields.params.map(param => param.key.trim()))
      return this.parameterNames.filter(name => !used.has(name))
    },
    options() {
      switch(this.menu) {
        case 'hyperlink': return [
          {key: 'href', label: '목적지'}, {key: 'content', label: '내용', fixed: !!this.selected}
        ]
        case 'video': return size
        case 'image': return [
          ...size,
          {key: 'alignment', label: '정렬', values: [['left','왼쪽'], ['center','가운데'], ['right','오른쪽']]},
          {key: 'objectFit', label: '크기 맞춤', values: ['contain','cover','fill','none','scale-down'].map(v => [v, v])},
          {key: 'bgcolor', label: '배경색', type: 'color'},
          {key: 'borderRadius', label: '모서리 곡률', type: 'number'},
          {key: 'theme', label: '특정 테마에서만 표시', values: [['light','라이트 모드'], ['dark','다크 모드']]}
        ]
        case 'color': return [{key: 'darkColor', label: '다크 모드 색상', type: 'color'}]
        default: return []
      }
    },
    query() {
      if(this.menu === 'image' && this.fields.src) return '파일:' + this.fields.src.replace(/^파일:/, '')
      if((this.menu === 'macro' && this.fields.type === 'include') ||
        (this.menu === 'hyperlink' && this.fields.enabled.href)) return this.fields.href
      return ''
    }
  },
  watch: {
    query(value) {
      this.cancelSuggestions()
      this.suggestions = []
      this.parameterNames = []
      if(!value || /^https?:\/\//i.test(value)) return
      if(this.menu === 'macro' && this.fields.type === 'include' && this.lookupParameters) {
        this._parameterTimer = setTimeout(async () => {
          const controller = new AbortController()
          this._parameterRequest = controller
          const names = await this.lookupParameters(value, controller.signal)
          if(!controller.signal.aborted && value === this.query) this.parameterNames = names
        }, 500)
      }
      this._timer = setTimeout(async () => {
        const controller = new AbortController()
        this._request = controller
        try {
          const result = await this.internalRequest('/Complete?q=' + encodeURIComponent(value), {
            noProgress: true, signal: controller.signal
          })
          if(controller.signal.aborted) return
          const items = Object.values(result ?? {}).filter(item => typeof item === 'string')
          this.suggestions = this.menu === 'image' ? items.slice(0, 8).map(item => item.replace(/^파일:/, '')) : items.slice(0, 5)
        } catch {
          if(!controller.signal.aborted) this.suggestions = []
        }
      }, 250)
    }
  },
  beforeUnmount() {
    this.cancelSuggestions()
  },
  methods: {
    addParameter(name) {
      let index = this.fields.params.findIndex(param => !param.key && !param.value)
      if(index === -1) index = this.fields.params.push({key: name, value: ''}) - 1
      else this.fields.params[index].key = name
      this.$nextTick(() => this.$refs.parameterValues?.[index]?.focus())
    },
    cancelSuggestions() {
      clearTimeout(this._parameterTimer)
      this._parameterRequest?.abort()
      clearTimeout(this._timer)
      this._request?.abort()
    },
    openPicker(event) {
      const input = event?.currentTarget?.closest?.('.color-widget')?.querySelector('input[type="color"]')
      if(!input || input.disabled) return
      input.focus?.()
      input.click()
    },
    onEnter(event) {
      if(event.isComposing || event.target.tagName !== 'INPUT') return
      event.preventDefault()
      this.apply()
    },
    apply() {
      for(const input of this.$el.querySelectorAll('[required]')) {
        if(!input.reportValidity()) return
      }
      try {
        this.$emit('insert', describeInsertion(this.menu, this.fields, this.selected))
      } catch(error) {
        this.error = error.message
      }
    }
  }
}
</script>

<style scoped>
.insert-form {
  display: flex;
  flex-direction: column;
  gap: .75rem;
  width: min(22rem, calc(100vw - 2rem));
  max-width: 100%;
  max-height: 30rem;
  overflow-y: auto;
  flex: none;
  font-size: .9rem;
  padding: .5rem 1rem;
  box-sizing: border-box;
  --if-bg: #fff;
  --if-bg-disabled: #f0f0f0;
  --if-border: #dfe1e2;
  --if-border-disabled: #e6e6e6;
  --if-color: #212529;
  --if-color-disabled: #adadad;
  --if-hover: #e6e6e6;
  --if-hover-border: #adadad;
  --if-check: #bcbcbc;
  --if-highlight: var(--laurel-ns-bg-color, #ffead5);
  --if-highlight-text: var(--text-color, #212529);
  accent-color: var(--if-highlight);
  --if-checkmark: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 448 512%27%3E%3Cpath d=%27M438.6 105.4c12.5 12.5 12.5 32.8 0 45.3l-256 256c-12.5 12.5-32.8 12.5-45.3 0l-128-128c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0L160 338.7l233.4-233.3c12.5-12.5 32.8-12.5 45.3 0z%27 style=%27fill:%23fff%27/%3E%3C/svg%3E");
  --if-select-arrow: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 512 512%27%3E%3Cpath fill=%27%23d5d5d5%27 d=%27M233.4 406.6c12.5 12.5 32.8 12.5 45.3 0l192-192c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0L256 338.7 86.6 169.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3l192 192z%27/%3E%3C/svg%3E");
}

.thetree-monaco.dark .insert-form,
.theseed-dark-mode .insert-form {
  --if-bg: #1c1d1f;
  --if-bg-disabled: #2e2e2e;
  --if-border: #5c5c5c;
  --if-border-disabled: #454545;
  --if-color: #e0e0e0;
  --if-color-disabled: #5c5c5c;
  --if-hover: #5c5c5c;
  --if-hover-border: #5c5c5c;
  --if-check: #2e3033;
  --if-highlight: var(--laurel-ns-bg-color, #383b40);
  --if-highlight-text: var(--text-color, #e0e0e0);
  --if-select-arrow: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 512 512%27%3E%3Cpath fill=%27%23434343%27 d=%27M233.4 406.6c12.5 12.5 32.8 12.5 45.3 0l192-192c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0L256 338.7 86.6 169.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3l192 192z%27/%3E%3C/svg%3E");
}

.include-parameters {
  display: flex;
  flex-wrap: wrap;
  gap: .25rem;
  max-height: 8rem;
  overflow: auto;
}

.insert-form .include-parameters button {
  min-width: 0;
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}

.insert-form .field {
  display: flex;
  flex-direction: column;
  gap: .25rem;
  min-width: 0;
  width: 100%;
}
.insert-form label {
  display: flex;
  flex-direction: column;
  gap: .25rem;
  margin: 0;
  line-height: 1.5;
}
.insert-form .check {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 0;
  margin: 0;
  line-height: 1.5;
}
.insert-form .control-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: .25rem;
  min-width: 0;
  width: 100%;
}
.insert-form .control-row > span,
.insert-form .control-row > button {
  flex: none;
}
.insert-form input:not([type="checkbox"]):not([type="color"]),
.insert-form select {
  box-sizing: border-box;
  font-family: inherit;
  min-width: 0;
  margin: 0;
  border: 1px solid var(--if-border) !important;
  border-radius: 4px !important;
  background-color: var(--if-bg) !important;
  color: var(--if-color) !important;
}
.insert-form input:not([type="checkbox"]):not([type="color"]) {
  appearance: none;
  -webkit-appearance: none;
  display: block;
  width: 100%;
  padding: .2rem .45rem !important;
  font-size: .85rem;
  line-height: 1.5;
  height: auto;
}
.insert-form select {
  appearance: none !important;
  -webkit-appearance: none !important;
  -moz-appearance: none !important;
  display: block !important;
  width: 100%;
  min-width: 4rem;
  padding: .3rem 2rem .3rem .75rem !important;
  font-size: .9rem !important;
  line-height: 1.5 !important;
  background-image: var(--if-select-arrow) !important;
  background-position: right .5rem center !important;
  background-repeat: no-repeat !important;
  background-size: 1rem .75rem !important;
}
.insert-form input:not([type="checkbox"]):not([type="color"]):disabled,
.insert-form select:disabled {
  background-color: var(--if-bg-disabled) !important;
  border-color: var(--if-border-disabled) !important;
  color: var(--if-color-disabled) !important;
  cursor: not-allowed;
}
.insert-form .control-row > input:not([type="checkbox"]):not([type="color"]) {
  flex: 1 1 0;
  width: 0;
  min-width: 0;
}
.insert-form .control-row > select:not(:only-child) {
  flex: none;
  width: 4rem;
  min-width: 4rem;
}
.insert-form .control-row > select:only-child {
  flex: 1 1 0;
  width: 100%;
}
.insert-form button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  min-width: 4rem;
  margin: 0;
  padding: .3rem .75rem !important;
  border: 1px solid var(--if-border) !important;
  border-radius: 4px !important;
  background-color: var(--if-bg) !important;
  color: var(--if-color) !important;
  font-family: inherit;
  font-size: .9rem;
  line-height: 1.4;
  white-space: nowrap;
  cursor: pointer;
  box-sizing: border-box;
}
.insert-form button:hover {
  background-color: var(--if-hover) !important;
  border-color: var(--if-hover-border) !important;
}
.insert-form input[type="checkbox"] {
  appearance: none;
  -webkit-appearance: none;
  -moz-appearance: none;
  display: inline-block;
  flex: none;
  width: 1.2rem;
  height: 1.2rem;
  min-width: 1.2rem;
  min-height: 1.2rem;
  margin: 0 .5rem 0 0;
  padding: 0;
  border: 1px solid var(--if-border);
  border-radius: 4px;
  background-color: var(--if-bg);
  transition: background-color .1s ease-in-out, border-color .1s ease-in-out;
  cursor: pointer;
  box-sizing: border-box;
}
.insert-form input[type="checkbox"]::before {
  content: "";
  display: inline-block;
  width: calc(100% - 2px);
  height: calc(100% - 2px);
  margin: 1px 0 0 1px;
  border-radius: 3px;
  background-color: var(--if-check);
  background-image: var(--if-checkmark);
  background-position: 50%;
  background-repeat: no-repeat;
  background-size: 65%;
  opacity: 0;
  transition: opacity .07s ease-in-out;
}
.insert-form input[type="checkbox"]:checked::before {
  opacity: 1;
}
.insert-form input[type="checkbox"]:disabled {
  background-color: var(--if-bg-disabled);
  border-color: var(--if-border-disabled);
  cursor: not-allowed;
}
.color-widget {
  display: flex;
  width: 100%;
  height: 1.9rem;
  min-width: 0;
}
.color-widget input[type="color"] {
  appearance: none;
  -webkit-appearance: none;
  -moz-appearance: none;
  flex: none;
  width: 1.9rem;
  height: 100%;
  margin: 0;
  padding: 0 !important;
  border: 1px solid var(--if-border) !important;
  border-right: 0 !important;
  border-radius: 4px 0 0 4px !important;
  background-color: var(--if-bg) !important;
  cursor: pointer;
  box-sizing: border-box;
}
.color-widget input[type="color"]::-webkit-color-swatch-wrapper {
  padding: 0;
}
.color-widget input[type="color"]::-webkit-color-swatch {
  border: none;
  border-radius: 3px 0 0 3px;
}
.color-widget input[type="color"]::-moz-color-swatch {
  border: none;
}
.color-widget .color-hex {
  flex: 1 1 0;
  min-width: 0;
  height: 100%;
  display: flex;
  align-items: center;
  padding: .2rem .45rem;
  border: 1px solid var(--if-border);
  border-radius: 0 4px 4px 0;
  background-color: var(--if-bg);
  color: var(--if-color);
  font-size: .85rem;
  line-height: 1.5;
  user-select: none;
  cursor: pointer;
  box-sizing: border-box;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.color-widget.disabled input[type="color"] {
  background-color: var(--if-bg-disabled) !important;
  border-color: var(--if-border-disabled) !important;
  cursor: not-allowed;
}
.color-widget.disabled .color-hex {
  background-color: var(--if-bg-disabled);
  border-color: var(--if-border-disabled);
  color: var(--if-color-disabled);
  cursor: not-allowed;
}
.options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: .5rem;
}
.options:empty {
  display: none;
}
.options > :last-child:nth-child(odd) {
  grid-column: 1 / -1;
}
.options .color-widget {
  width: 8rem;
}
.options.single .color-widget {
  width: 100%;
}
.insert-form .spacer {
  height: 6rem;
}
.insert-form .form__row--buttons {
  display: flex;
  justify-content: flex-end;
  margin: .25rem 0 0;
}
.insert-form ::selection {
  background-color: var(--if-highlight);
  color: var(--if-highlight-text);
}
.insert-form option:checked {
  background-color: var(--if-highlight);
  color: var(--if-highlight-text);
}
[role=alert] {
  color: #c33;
}
</style>
