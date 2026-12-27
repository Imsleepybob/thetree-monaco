// 나무마크의 CSS와 조건식만 별도 모델로 전달합니다. 문서의 코드는 실행하지 않습니다.
export function registerEmbedded(monaco) {
    const {editor, languages, Range, Uri} = monaco
    const sessions = new WeakMap()

    function context(model, position) {
        const offset = model.getOffsetAt(position)
        const text = model.getValue()
        const start = text.lastIndexOf('{{{#!', offset)
        if(start < 0 || text.lastIndexOf('}}}', offset - 1) >= start) return
        const end = text.indexOf('}}}', start)
        const block = text.slice(start, end < 0 ? text.length : end)
        const header = block.split(/\r?\n/, 1)[0]
        const local = offset - start
        if(/^\{\{\{#!style\s*$/i.test(header) && local > header.length) {
            return {code: block.slice(header.length), cursor: local - header.length, type: 'css'}
        }
        if(local > header.length) return
        if(header.startsWith('{{{#!wiki ')) {
            for(const attr of header.matchAll(/\b(?:dark-)?style\s*=\s*"([^"]*)/g)) {
                const begin = attr.index + attr[0].indexOf('"') + 1
                if(local >= begin && local <= begin + attr[1].length)
                    return {code: 'body {' + attr[1] + '}', cursor: 6 + local - begin, type: 'css'}
            }
        }
        const condition = /^\{\{\{#!if\s+/.exec(header)
        if(condition && local >= condition[0].length) {
            const expression = header.slice(condition[0].length)
            const prefix = 'function check(){\n'
            return {code: prefix + expression + '\n}', cursor: prefix.length + local - condition[0].length, type: 'js'}
        }
    }

    async function request(model, position, token, hover) {
        const region = context(model, position)
        if(!region || token.isCancellationRequested) return
        const {code, cursor, type} = region
        const version = model.getVersionId()
        const current = () => !token.isCancellationRequested && !model.isDisposed() && model.getVersionId() === version
        let session = sessions.get(model)
        if(!session) {
            session = {}
            sessions.set(model, session)
            model.onWillDispose(() => {
                session.worker?.dispose()
                session.css?.dispose()
                session.js?.dispose()
                sessions.delete(model)
            })
        }
        const uri = Uri.parse('inmemory://namumark/' + model.id + '.' + type)
        const virtual = session[type] ??= editor.createModel(code, type === 'js' ? 'javascript' : 'plaintext', uri)
        if(virtual.getValue() !== code) virtual.setValue(code)
        const word = model.getWordUntilPosition(position)
        const range = new Range(position.lineNumber, word.startColumn, position.lineNumber, position.column)
        const kinds = languages.CompletionItemKind
        const file = uri.toString()
        if(type === 'js') {
            const factory = await languages.typescript.getJavaScriptWorker()
            if(!current()) return
            const worker = await factory(uri)
            if(!current()) return
            if(hover) {
                const info = await worker.getQuickInfoAtPosition(file, cursor)
                if(info?.displayParts && current()) return {contents: [{value: info.displayParts.map(p => p.text).join('')}]}
                return
            }
            const result = await worker.getCompletionsAtPosition(file, cursor, {})
            if(!current() || !result) return
            return {suggestions: result.entries.map(item => ({
                label: item.name, insertText: item.name, kind: kinds.Variable, range, detail: item.kind
            }))}
        }

        const client = session.worker ??= editor.createWebWorker({
            moduleId: 'vs/language/css/cssWorker', label: 'css',
            createData: {languageId: 'css', options: languages.css.cssDefaults.options}
        })
        const css = await client.withSyncedResources([uri])
        if(!current()) return
        const pos = virtual.getPositionAt(cursor)
        const at = {line: pos.lineNumber - 1, character: pos.column - 1}
        if(hover) {
            const info = await css.doHover(file, at)
            if(!info?.contents || !current()) return
            return {contents: [info.contents].flat().map(v => ({value: typeof v === 'string' ? v : v.value}))}
        }
        const result = await css.doComplete(file, at)
        if(!current() || !result) return
        return {suggestions: result.items.filter(item => !item.label.startsWith('@')).map(item => {
            const edit = item.textEdit
            const start = edit?.range?.start
            const delta = start?.line === at.line ? at.character - start.character : 0
            return {
                label: item.label, kind: kinds.Property, detail: item.detail,
                range: delta > 0 && delta < position.column
                    ? new Range(position.lineNumber, position.column - delta, position.lineNumber, position.column) : range,
                insertText: edit?.newText ?? item.insertText ?? item.label,
                insertTextRules: item.insertTextFormat === 2 ? languages.CompletionItemInsertTextRule.InsertAsSnippet : 0
            }
        })}
    }

    languages.registerCompletionItemProvider('namumark', {
        triggerCharacters: ['.', ':', ' ', '-', '/', '!', '@'],
        provideCompletionItems: (model, pos, _, token) => request(model, pos, token, false)
    })
    languages.registerHoverProvider('namumark', {
        provideHover: (model, pos, token) => request(model, pos, token, true)
    })
}
