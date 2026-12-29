const langs = 'ko en ja zh zh-Hans zh-Hant de fr es ru it pt ar vi th id hi tr pl nl sv da no fi cs hu ro uk el he la mn ko-KR en-US en-GB ja-JP zh-CN zh-TW pt-BR'.split(' ')
const fileOptions = {
    width: 'dimension', height: 'dimension', bgcolor: 'color', align: ['left', 'center', 'middle', 'right'],
    theme: ['light', 'dark'], 'border-radius': 'number', rendering: ['pixelated'],
    'object-fit': ['fill', 'contain', 'cover', 'none', 'scale-down']
}
const colorNames = 'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato transparent turquoise violet wheat white whitesmoke yellow yellowgreen'.split(' ')
const names = new Map()
let canvas

function colorOf(value) {
    let hex = value.replace(/^#/, '').toLowerCase()
    if(hex === 'transparent') return {red: 0, green: 0, blue: 0, alpha: 0}
    if(/^[a-f\d]{3}$/.test(hex)) hex = hex.replace(/./g, '$&$&')
    if(!/^(?:[a-f\d]{6}|[a-f\d]{8})$/.test(hex)) {
        if(!/^[a-z]+$/.test(hex) || !globalThis.CSS?.supports('color', hex)
            || /^(inherit|initial|unset|revert|currentcolor)$/.test(hex)) return
        canvas ??= document.createElement('canvas').getContext('2d')
        canvas.fillStyle = hex
        if(!/^#[a-f\d]{6}$/i.test(canvas.fillStyle)) return
        names.set(canvas.fillStyle.slice(1), hex)
        hex = canvas.fillStyle.slice(1)
    }
    const [red, green, blue, alpha = 1] = hex.match(/../g).map(c => parseInt(c, 16) / 255)
    return {red, green, blue, alpha}
}

function scan(model, monaco) {
    const symbols = [], colors = [], markers = [], variables = new Map()
    const footnotes = new Map(), anchors = new Set(), classes = new Set()
    const range = (line, start, length) => new monaco.Range(line, start + 1, line, start + length + 1)
    const warn = (location, message) => markers.push({
        ...location, severity: monaco.MarkerSeverity.Warning, message
    })
    for(let n = 1; n <= model.getLineCount(); n++) {
        const line = model.getLineContent(n)
        const title = /^(={1,6})(#?)\s(.+?)\s\2\1\s*$/.exec(line)
        if(title) {
            const location = range(n, 0, line.length)
            symbols.push({
                name: title[3], detail: title[1], kind: monaco.languages.SymbolKind.Module,
                range: location, selectionRange: location, tags: []
            })
        }
        const source = line.split(/(?<!\\)##/, 1)[0]
        for(const match of source.matchAll(/(?<!\\)@([\w\u00c0-\uffff]+)@/g)) {
            const name = match[1]
            if(!variables.has(name)) variables.set(name, [])
            variables.get(name).push(range(n, match.index + 1, name.length))
        }
        for(const match of source.matchAll(/(?<!\\)\{\{\{#(\w+)(?:,#(\w+))?\s/g)) {
            const add = (value, offset) => {
                const color = colorOf(value)
                if(color) colors.push({color, range: range(n, offset, value.length)})
            }
            add(match[1], match.index + 4)
            if(match[2]) add(match[2], match.index + 6 + match[1].length)
        }
        for(const m of source.matchAll(/\[\*([^\s\]]+)\s+([^\]]+)\]/g)) footnotes.set(m[1], m[2])
        for(const m of source.matchAll(/\[anchor\(([^)]+)\)\]/gi)) anchors.add(m[1])
        for(const m of source.matchAll(/\.([a-z_][\w-]*)\s*\{/gi)) classes.add(m[1])
        for(const link of source.matchAll(/(?<!\\)\[\[파일:([^\]|]+)\|([^\]]*)\]\]/g)) {
            let start = link.index + 6 + link[1].length
            if(!link[2]) warn(range(n, start - 1, 1), '파일 속성이 비어 있습니다.')
            for(const option of link[2].split('&')) {
                const [key, value] = option.split('=')
                const type = Object.hasOwn(fileOptions, key) ? fileOptions[key] : null
                if(value != null && !type) warn(range(n, start, key.length), '알 수 없는 파일 속성입니다. ' + key)
                else if(value) {
                    const valid = Array.isArray(type) ? type.includes(value)
                        : type === 'number' ? /^\d+$/.test(value)
                        : type === 'dimension' ? /^\d+(\.\d+)?%?$/.test(value) : colorOf(value)
                    const location = range(n, start + key.length + 1, value.length)
                    if(!valid) warn(location, key + ' 값이 올바르지 않습니다.')
                    else if(type === 'color') colors.push({color: valid, range: location})
                }
                start += option.length + 1
            }
        }
        if(!/^\s*\|\|/.test(source)) continue
        for(const cell of source.matchAll(/\|\|((?:<[^<>]*>)+)/g)) {
            for(const attr of cell[1].matchAll(/<([^<>]*)>/g)) {
                const offset = cell.index + 3 + attr.index
                const [key, value] = attr[1].split('=').map(part => part.trim())
                const location = range(n, offset, attr[1].length)
                if(/^table ?align$/i.test(key) && !/^(left|center|right)$/i.test(value))
                    warn(location, '표 정렬은 left, center, right 중 하나를 지정하세요.')
                const explicit = /^(?:(?:table ?|col|row)?(?:bg)?color|table ?bordercolor)$/i.test(key)
                if(!explicit && !/^#?\w+(?:,#?\w+)?$/.test(attr[1])) continue
                const values = explicit ? value ?? '' : attr[1]
                if(explicit && values.split(',').length > 2) warn(location, '색상은 최대 두 개까지 지정할 수 있습니다.')
                for(const item of values.matchAll(/[^,\s]+/g)) {
                    const color = colorOf(item[0])
                    const start = offset + (explicit ? attr[1].indexOf(value, attr[1].indexOf('=') + 1) : 0) + item.index
                    if(color) colors.push({color, range: range(n, start, item[0].length)})
                    else if(explicit) warn(location, '잘못된 색상 값입니다. ' + item[0])
                }
            }
        }
    }
    return {symbols, colors, markers, variables, footnotes, anchors, classes}
}

// 문단·색상·변수 정보를 모델 버전별로 한 번만 수집합니다.
const lookups = new WeakMap()
export function includeParameters(source) {
    const names = new Set()
    for(const line of source.split(/\r?\n/)) {
        if(/^\s*##(?!@)/.test(line)) continue
        for(const match of line.matchAll(/(?<!\\)@([^@\s=,]+)(?:=[^@]+)?@/g)) {
            names.add(match[1])
        }
    }
    return [...names]
}

// 이스케이프된 쉼표는 문서명 또는 값에 포함됩니다.
function includeContext(before) {
    const start = before.toLowerCase().lastIndexOf('[include(')
    if(start < 0 || before[start - 1] === '\\' || /^\s*##/.test(before)) return
    const body = before.slice(start + 9)
    if(body.includes(')]')) return
    const parts = body.split(/(?<!\\),/)
    if(parts.length < 2) return
    const title = parts.shift().trim().replace(/\\,/g, ',')
    const prefix = parts.pop().trimStart()
    if(!title || /[=\]]/.test(prefix)) return
    const used = new Set(parts.map(part => part.split('=')[0].replaceAll(' ', '')))
    return {title, prefix, used}
}

export function useDocumentLookup(model, lookup, parameters) {
    lookups.set(model, {lookup, parameters})
    model.onWillDispose(() => lookups.delete(model))
}

export function registerProviders(monaco) {
    const {languages, editor, Range} = monaco
    const language = 'namumark'
    const cache = new WeakMap()
    function index(model) {
        const version = model.getVersionId()
        if(cache.get(model)?.version !== version) {
            cache.set(model, {version, ...scan(model, monaco)})
        }
        return cache.get(model)
    }
    function occurrences(model, position) {
        const line = model.getLineContent(position.lineNumber)
        for(const match of line.matchAll(/@([\w\u00c0-\uffff]+)@/g)) {
            if(position.column > match.index && position.column <= match.index + match[0].length)
                return index(model).variables.get(match[1]) ?? []
        }
        return []
    }
    languages.registerDocumentSymbolProvider(language, {
        provideDocumentSymbols: model => index(model).symbols
    })
    languages.registerDocumentHighlightProvider(language, {
        provideDocumentHighlights: (model, position) => occurrences(model, position)
            .map(range => ({range, kind: languages.DocumentHighlightKind.Text}))
    })
    languages.registerLinkedEditingRangeProvider(language, {
        provideLinkedEditingRanges(model, position) {
            const ranges = occurrences(model, position)
            return ranges.length > 1 ? {ranges, wordPattern: /[\w\u00c0-\uffff]+/} : null
        }
    })
    languages.registerColorProvider(language, {
        provideDocumentColors: model => index(model).colors,
        provideColorPresentations(model, {color, range}) {
            const hex = [color.red, color.green, color.blue]
                .map(v => Math.round(255 * v).toString(16).padStart(2, '0')).join('')
            const line = model.getLineContent(range.startLineNumber)
            const prefix = line[range.startColumn - 2] === '#' ? '' : '#'
            // 투명도 변경 시 불투명한 색으로 덮어쓰지 않습니다.
            if(color.alpha < 1) {
                const alpha = Math.round(color.alpha * 255).toString(16).padStart(2, '0')
                const rgba = {label: prefix + hex + alpha}
                return alpha === '00' && hex === '000000' ? [{label: 'transparent'}, rgba] : [rgba]
            }
            const choices = [{label: prefix + hex}]
            if(names.has(hex)) choices.push({label: names.get(hex)})
            return choices
        }
    })
    languages.registerCompletionItemProvider(language, {
        triggerCharacters: [',', ' ', '"', '@', '[', '*', '#', '!', '+', '-', '|', '&', '=', '(', ':'],
        async provideCompletionItems(model, {lineNumber, column}, context, token) {
            const before = model.getLineContent(lineNumber).slice(0, column - 1)
            const make = (part, items, kind, snippet = false) => ({
                suggestions: items.map(label => ({
                    label, kind, range: new Range(lineNumber, column - part.length, lineNumber, column),
                    insertText: snippet ? label + '="$0"' : label,
                    insertTextRules: snippet ? languages.CompletionItemInsertTextRule.InsertAsSnippet : 0,
                    command: snippet ? {id: 'editor.action.triggerSuggest', title: ''} : undefined
                }))
            })
            const kinds = languages.CompletionItemKind
            const snippet = languages.CompletionItemInsertTextRule.InsertAsSnippet
            const include = includeContext(before)
            if(include) {
                const {title, prefix, used} = include
                const controller = new AbortController()
                const listener = token?.onCancellationRequested?.(() => controller.abort())
                try {
                    const names = await lookups.get(model)?.parameters?.(title, controller.signal)
                    if(!names || token?.isCancellationRequested) return {suggestions: []}
                    const available = names.filter(name => !used.has(name) && name.startsWith(prefix))
                    const result = make(prefix, available, kinds.Property)
                    const hasEquals = model.getLineContent(lineNumber)[column - 1] === '='
                    for(const item of result.suggestions) {
                        if(!hasEquals) item.insertText += '='
                    }
                    return result
                } finally {
                    listener?.dispose()
                }
            }
            const directive = /\{\{\{#!(\w*)$/.exec(before)
            if(directive) return make(directive[1], ['wiki', 'html', 'syntax', 'folding', 'latex', 'if', 'style'], kinds.Keyword)
            if(/\{\{\{[+-]$/.test(before)) {
                const list = make('', ['1','2','3','4','5'], kinds.Value)
                for(const item of list.suggestions) {
                    item.insertText += ' $0}}}'
                    item.insertTextRules = snippet
                }
                return list
            }
            const color = /\{\{\{#(\w*)$/.exec(before)
            if(color) return make(color[1], colorNames, kinds.Color)
            const file = /\[\[파일:[^\]|]+\|([^\]]*)$/.exec(before)
            if(file) {
                const parts = file[1].split('&')
                const [key, value] = parts.pop().split('=')
                if(value != null) {
                    const type = fileOptions[key]
                    return make(value, Array.isArray(type) ? type : type === 'color' ? colorNames : [], kinds.EnumMember)
                }
                const options = Object.keys(fileOptions).filter(k => !parts.some(p => p.startsWith(k + '=')))
                const list = make(key, options, kinds.Property, true)
                for(const item of list.suggestions) item.insertText = item.label + '=$0'
                return list
            }
            const note = /\[\*([^\s\]]*)$/.exec(before)
            if(note) {
                const notes = index(model).footnotes
                const list = make(note[1], [...notes.keys()], kinds.Text)
                for(const item of list.suggestions) item.detail = notes.get(item.label)
                return list
            }
            if(/(?<!\[)\[$/.test(before)) {
                const insertions = ['[$0]', '* $0', 'date', 'br', '목차', '각주', 'pagecount', 'clearfix',
                    ...['include','age','dday','ruby','anchor','math','youtube','kakaotv','nicovideo','vimeo','navertv'].map(k => k + '($0)'),
                    ...[...index(model).footnotes.keys()].map(name => '*' + name)]
                const list = make('', insertions, kinds.Snippet)
                for(const item of list.suggestions) {
                    item.label = '[' + item.label.replace('$0', '') + ']'
                    item.insertTextRules = snippet
                }
                return list
            }
            const local = /\[\[#([^\]|]*)$/.exec(before)
            if(local) return make(local[1], [...index(model).anchors], kinds.Reference)
            const target = /(?:\[\[([^\]#|]*)|\[include\(([^,)]*))$/.exec(before)
            if(target) {
                const query = target[1] ?? target[2]
                if(!query || /^https?:\/\//i.test(query)) return {incomplete: true, suggestions: []}
                const docs = await lookups.get(model)?.lookup?.(query, token)
                return {incomplete: true, ...make(query, docs ?? [], kinds.File)}
            }
            const cls = /\bclass\s*=\s*"[^"]*?([\w-]*)$/.exec(before)
            if(cls) return make(cls[1], [...index(model).classes], kinds.Class)
            const variable = /(?:^|[^\w\u00c0-\uffff])@([\w\u00c0-\uffff]*)$/.exec(before)
            if(variable) {
                const close = model.getLineContent(lineNumber)[column - 1] === '@' ? '' : '@'
                return make(variable[1], [...index(model).variables.keys()].map(key => key + close), languages.CompletionItemKind.Variable)
            }
            const wiki = before.slice(before.lastIndexOf('{{{#!wiki'))
            if(!wiki.startsWith('{{{#!wiki ') || wiki.includes('}}}')) return
            const tag = /\blang\s*=\s*"([\w-]*)$/.exec(wiki)
            if(tag) return make(tag[1], langs, languages.CompletionItemKind.Value)
            if(wiki.split('"').length % 2 === 0) return
            return make(/[\w-]*$/.exec(wiki)[0], ['style', 'dark-style', 'class', 'lang'], languages.CompletionItemKind.Property, true)
        }
    })
    editor.onDidCreateModel(model => {
        if(model.getLanguageId() !== language) return
        let timer
        const update = () => {
            clearTimeout(timer)
            timer = setTimeout(() => {
                if(!model.isDisposed()) editor.setModelMarkers(model, 'namumark.table', index(model).markers)
            }, 350)
        }
        update()
        const change = model.onDidChangeContent(update)
        model.onWillDispose(() => {
            clearTimeout(timer)
            change.dispose()
            cache.delete(model)
        })
    })
}
