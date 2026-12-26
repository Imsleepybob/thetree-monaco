/*
 * Toolbar actions for the namu-style namumark toolbar.
 * Describers follow the P1 quickaccess types: bracket, insert, linePrefix, lineWrap.
 */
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

export const DESCRIBERS = {
  ...BRACKETS,
  size: {
    bracket: {
      open: `{{{+1 `,
      close: `}}}`
    }
  },
  color: {
    bracket: {
      open: `{{{#000000 `,
      close: `}}}`
    }
  },
  list: {
    type: 'linePrefix',
    prefix: `* `
  },
  numberedList: {
    type: 'linePrefix',
    prefix: `1. `
  },
  comment: {
    type: 'linePrefix',
    prefix: `## `
  },
  macro: {
    type: 'insert',
    text: `[목차]`
  },
  syntax: {
    type: 'lineWrap',
    open: `{{{#!syntax js\n`,
    close: `\n}}}`
  },
  hyperlink: BRACKETS.link,
  image: BRACKETS.file,
  video: {
    type: 'insert',
    text: `[youtube()]`,
    cursorOffset: -2
  }
}

export const MENUS = {
  size: {
    title: '글자 크기',
    items: [
      { label: '매우 크게 (+2)', describer: { type: 'bracket', bracket: { open: `{{{+2 `, close: `}}}` } } },
      { label: '크게 (+1)', describer: { type: 'bracket', bracket: { open: `{{{+1 `, close: `}}}` } } },
      { label: '작게 (-1)', describer: { type: 'bracket', bracket: { open: `{{{-1 `, close: `}}}` } } },
      { label: '매우 작게 (-2)', describer: { type: 'bracket', bracket: { open: `{{{-2 `, close: `}}}` } } }
    ]
  },
  macro: {
    title: '매크로',
    items: [
      { label: '[목차]', describer: { type: 'insert', text: `[목차]` } },
      { label: '[각주]', describer: { type: 'insert', text: `[각주]` } },
      { label: '[date]', describer: { type: 'insert', text: `[date]` } },
      { label: '[br]', describer: { type: 'insert', text: `[br]` } },
      { label: '틀 (include)', describer: { type: 'bracket', bracket: { open: `[include(`, close: `)]` } } }
    ]
  },
  syntax: {
    title: '구문 강조',
    items: [
      { label: 'JavaScript', describer: { type: 'lineWrap', open: `{{{#!syntax js\n`, close: `\n}}}` } },
      { label: 'Python', describer: { type: 'lineWrap', open: `{{{#!syntax python\n`, close: `\n}}}` } },
      { label: 'HTML', describer: { type: 'lineWrap', open: `{{{#!html\n`, close: `\n}}}` } },
      { label: 'LaTeX', describer: { type: 'lineWrap', open: `{{{#!latex\n`, close: `\n}}}` } },
      { label: 'CSS (style)', describer: { type: 'lineWrap', open: `{{{#!style\n`, close: `\n}}}` } },
      { label: '위키 문법 (wiki)', describer: { type: 'lineWrap', open: `{{{#!wiki\n`, close: `\n}}}` } },
      { label: '접기 (folding)', describer: { type: 'lineWrap', open: `{{{#!folding\n`, close: `\n}}}` } }
    ]
  },
  hyperlink: {
    title: '하이퍼링크',
    items: [
      { label: '문서 링크 ([[문서]])', describer: { type: 'bracket', bracket: { open: `[[`, close: `]]` } } },
      { label: '표시 이름 링크 ([[문서|표시]])', describer: { type: 'insert', text: `[[|]]`, cursorOffset: -3 } },
      { label: '웹 링크 ([주소])', describer: { type: 'bracket', bracket: { open: `[`, close: `]` } } }
    ]
  },
  image: {
    title: '이미지',
    items: [
      { label: '파일 ([[파일:파일명]])', describer: { type: 'bracket', bracket: { open: `[[파일:`, close: `]]` } } },
      { label: '파일 옵션 ([[파일:파일명|옵션]])', describer: { type: 'insert', text: `[[파일:|]]`, cursorOffset: -3 } }
    ]
  },
  video: {
    title: '동영상',
    items: [
      { label: '유튜브 ([youtube(영상ID)])', describer: { type: 'insert', text: `[youtube()]`, cursorOffset: -2 } },
      { label: '니코니코동화 ([nicovideo(영상ID)])', describer: { type: 'insert', text: `[nicovideo()]`, cursorOffset: -2 } }
    ]
  }
}

/* Toolbar button order follows the namu.wiki editor DOM: groups 1 to 4 plus the right group. */
export const TOOLBAR_GROUPS = [
  [
    { name: 'size', icon: 'size', title: '글자 크기', menu: 'size', chevron: true },
    { name: 'color', icon: 'color', title: '글자색', menu: 'color' }
  ],
  [
    { name: 'bold', icon: 'bold', title: '굵게' },
    { name: 'italic', icon: 'italic', title: '기울임' },
    { name: 'strike', icon: 'strike', title: '취소선' },
    { name: 'subscript', icon: 'subscript', title: '아래첨자' },
    { name: 'superscript', icon: 'superscript', title: '위첨자' },
    { name: 'underline', icon: 'underline', title: '밑줄' }
  ],
  [
    { name: 'list', icon: 'list', title: '리스트' },
    { name: 'numberedList', icon: 'numberedList', title: '번호 있는 리스트' },
    { name: 'macro', icon: 'macro', title: '매크로', menu: 'macro' },
    { name: 'footnote', icon: 'footnote', title: '각주' },
    { name: 'comment', icon: 'comment', title: '주석' },
    { name: 'syntax', icon: 'syntax', title: '구문 강조', menu: 'syntax' }
  ],
  [
    { name: 'hyperlink', icon: 'hyperlink', title: '하이퍼링크', menu: 'hyperlink' },
    { name: 'image', icon: 'image', title: '이미지', menu: 'image' },
    { name: 'video', icon: 'video', title: '동영상', menu: 'video' }
  ]
]

export const DROPDOWN_MENUS = ['size', 'color', 'macro', 'syntax', 'hyperlink', 'image', 'video']
