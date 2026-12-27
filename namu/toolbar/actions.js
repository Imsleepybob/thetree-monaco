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
    prefix: ` * `
  },
  numberedList: {
    type: 'linePrefix',
    prefix: ` 1. `
  },
  comment: {
    type: 'linePrefix',
    prefix: `## `
  },
  hyperlink: BRACKETS.link,
  image: BRACKETS.file
}

export const MENUS = {
  size: {
    title: '글자 크기',
    items: ['더 작게 (-2)', '작게 (-1)', '크게 (+1)', '더 크게 (+2)'].map(label => ({
      label, describer: { bracket: { open: '{{{' + label.slice(-3, -1) + ' ', close: '}}}' } }
    }))
  }
}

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
