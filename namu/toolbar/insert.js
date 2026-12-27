export const languages = 'basic cpp csharp css diff erlang go html java javascript json kotlin lisp lua markdown objectivec patch perl php powershell protobuf python ruby rust sh shell sql svg swift thrift typescript xml'.split(' ')
export const macros = ['include', 'age', 'date', 'dday', '목차', '각주', 'br', 'clearfix']

function videoSource(href) {
  let url
  try { url = new URL(href) } catch { return }
  const {host, pathname, searchParams} = url
  if(!['http:', 'https:'].includes(url.protocol)) return
  const services = {
    'tv.naver.com': ['navertv', /^\/v\/(\d+)$/],
    'www.nicovideo.jp': ['nicovideo', /^\/watch\/(sm\d+)$/],
    'vimeo.com': ['vimeo', /^\/(\d+)$/]
  }
  if(Object.hasOwn(services, host)) {
    const [type, pattern] = services[host]
    const id = pattern.exec(pathname)?.[1]
    if(id) return {type, id}
  }
  if(!['youtube.com', 'www.youtube.com', 'youtu.be'].includes(host)) return
  const id = host === 'youtu.be' ? pathname.split('/')[1]
    : pathname === '/watch' ? searchParams.get('v') : /^\/shorts\/([^/]+)/.exec(pathname)?.[1]
  if(!id || !/^[\w-]+$/.test(id)) return
  return {type: 'youtube', id, start: searchParams.get('start') || searchParams.get('t'), end: searchParams.get('end')}
}

const wrap = (open, close, placeholder) => ({bracket: {open, close}, placeholder})
const append = text => ({type: 'insert', text, append: true})
const comma = value => String(value).replace(/,/g, '\\,')
const args = entries => entries.filter(([key, value]) => key && value)
  .map(([key, value]) => ', ' + comma(key) + '=' + comma(value)).join('')

// 메뉴에서 선택한 옵션만 나무마크에 포함합니다.
export function describeInsertion(menu, fields, selected = '') {
  const {type, href, language, color, darkColor, enabled, params} = fields
  const dimension = key => enabled[key] ? fields[key] + (fields[key + 'Unit'] === '%' ? '%' : '') : ''
  switch(menu) {
    case 'color':
      return wrap('{{{' + color + (enabled.darkColor ? ',' + darkColor : '') + ' ', '}}}')
    case 'syntax':
      return wrap('{{{#!syntax ' + language + '\n', '\n}}}')
    case 'macro':
      if(type === 'include') return append('[include(' + comma(href) + args(params.map(p => [p.key, p.value])) + ')]')
      if(type === 'age' || type === 'dday') return append('[' + type + '(' + fields.date + ')]')
      if(type === '목차' && fields.hide) return append('[목차(hide)]')
      return append('[' + type + ']')
    case 'hyperlink': {
      const target = enabled.href ? href.replace(/[#|\]]/g, '\\$&') : ''
      const label = enabled.content ? fields.content.replace(/\]/g, '\\]') : ''
      if(selected) return wrap('[[' + (target ? target + '|' : ''), ']]')
      if(target && label) return wrap('[[' + target + '|', ']]', label)
      return wrap('[[' + (target || label), ']]', target || label ? '' : '내용')
    }
    case 'image': {
      const opts = {width: dimension('width'), height: dimension('height')}
      for(const [key, prop] of Object.entries({
        alignment: 'align', objectFit: 'object-fit', bgcolor: 'bgcolor', borderRadius: 'border-radius', theme: 'theme'
      })) if(enabled[key]) opts[prop] = fields[key]
      if(fields.pixelated) opts.rendering = 'pixelated'
      const options = Object.entries(opts).filter(([, value]) => value).map(pair => pair.join('=')).join('&')
      return append('[[파일:' + fields.src.replace(/^파일:/, '') + (options ? '|' + options : '') + ']]')
    }
    case 'video': {
      const video = videoSource(href)
      if(!video) throw Error(href ? '지원되지 않는 주소 형식입니다.' : '주소를 입력하세요.')
      const options = args([['start', video.start], ['end', video.end], ['width', dimension('width')], ['height', dimension('height')]])
      return append('[' + video.type + '(' + video.id + options + ')]')
    }
  }
}
