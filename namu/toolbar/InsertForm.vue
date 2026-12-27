<template>
  <div class="insert-form" @keydown.enter="onEnter">
    <template v-if="menu === 'macro'">
      <label>종류
        <select v-model="fields.type">
          <option v-for="type in macros" :key="type">{{ type }}</option>
        </select>
      </label>
      <template v-if="fields.type === 'include'">
        <label>문서명<input v-model.trim="fields.href" list="monaco-documents" form="monaco-insert" required></label>
        <div>매개변수</div>
        <div v-for="(param, index) in fields.params" :key="index" class="row">
          <input form="monaco-insert" v-model="param.key" placeholder="변수명" aria-label="변수명">
          <span>=</span>
          <input form="monaco-insert" v-model="param.value" placeholder="값" aria-label="값">
          <button type="button" @click="fields.params.splice(index, 1)">삭제</button>
        </div>
        <button type="button" @click="fields.params.push({key:'', value:''})">추가</button>
      </template>
      <label v-if="['age','dday'].includes(fields.type)">날짜
        <input v-model="fields.date" type="date" form="monaco-insert" required>
      </label>
      <label v-if="fields.type === '목차'" class="check"><input v-model="fields.hide" type="checkbox">접기</label>
    </template>
    <label v-if="menu === 'syntax'">언어
      <select v-model="fields.language" form="monaco-insert" required>
        <option disabled value="">구문 강조에 사용할 언어</option>
        <option v-for="lang in languages" :key="lang">{{ lang }}</option>
      </select>
    </label>
    <label v-if="menu === 'image'">파일 문서명
      <input v-model.trim="fields.src" form="monaco-insert" list="monaco-documents" required>
    </label>
    <label v-if="menu === 'video'">주소<input v-model.trim="fields.href" form="monaco-insert" required></label>
    <label v-if="menu === 'color'">기본 색상<input v-model="fields.color" type="color"></label>
    <div class="options">
      <div v-for="opt in options" :key="opt.key">
        <label class="check">
          <input v-if="!opt.fixed" v-model="fields.enabled[opt.key]" type="checkbox">
          {{ opt.label }}
        </label>
        <div class="row">
          <select v-if="opt.values" v-model="fields[opt.key]" :disabled="!fields.enabled[opt.key]" :aria-label="opt.label">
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
    <button class="apply" type="button" @click="apply">삽입</button>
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
  props: {menu: String, selected: String},
  emits: ['insert'],
  data() {
    return {
      languages, macros, error: '', suggestions: [],
      fields: {
        enabled: {}, params: [], type: 'include', language: '', href: '', src: '',
        content: this.selected, widthUnit: 'px', heightUnit: 'px',
        color: '#000000', darkColor: '#ffffff', bgcolor: '#ffffff',
        alignment: 'left', objectFit: 'contain', theme: 'light'
      }
    }
  },
  computed: {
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
      if(!value || /^https?:\/\//i.test(value)) return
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
    cancelSuggestions() {
      clearTimeout(this._timer)
      this._request?.abort()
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
}
.insert-form label { display: flex; flex-direction: column; gap: .25rem; margin: 0 }
.insert-form .check, .row { display: flex; flex-direction: row; align-items: center; gap: .25rem }
.options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem }
.options:empty { display: none }
.options > :last-child:nth-child(odd) { grid-column: 1/-1 }
.insert-form :is(input:not([type=checkbox]), select, button) {
  background: inherit;
  color: inherit;
  border: 1px solid #9998;
  border-radius: .25rem;
  font: inherit;
  min-height: 2rem;
  min-width: 0;
  padding: .2rem .4rem !important;
  box-sizing: border-box;
}
.row > input, .row > select:only-child { width: 100% }
.row > select:not(:only-child), .row > button { flex: none }
.insert-form :disabled { opacity: .45 }
.insert-form button { cursor: pointer; min-width: 4rem }
.insert-form button:hover { background: #9992 }
.apply { align-self: flex-end }
[role=alert] { color: #c33 }
</style>
