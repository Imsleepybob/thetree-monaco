/*
 * QuickAccess for monaco/namumark
 * Copyright (C) 2019 umanle S.R.L.
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */
function getValue(TargetEditor) {
    let model = TargetEditor.getModel();
    return model && typeof model.getValue === 'function' ? model.getValue() : '';
}

function lineStarts(text) {
    let starts = [0];
    for(let index = 0; index < text.length; index++) {
        if(text.charCodeAt(index) === 10) starts.push(index + 1);
    }
    return starts;
}

function positionToOffset(starts, lineNumber, column) {
    let index = Math.min(Math.max(lineNumber, 1), starts.length) - 1;
    return starts[index] + Math.max(column - 1, 0);
}

function offsetToPosition(starts, text, offset) {
    let clamped = Math.max(0, Math.min(offset, text.length));
    let low = 0;
    let high = starts.length - 1;
    while(low < high) {
        let mid = Math.ceil((low + high) / 2);
        if(starts[mid] <= clamped) low = mid;
        else high = mid - 1;
    }
    return {
        lineNumber: low + 1,
        column: clamped - starts[low] + 1
    };
}

function selectionBounds(selection, starts) {
    /*
     * Monaco Selection extends Range: startLineNumber/startColumn/endLineNumber/endColumn are
     * normalized regardless of drag direction. selectionStartLineNumber/Column is the raw anchor,
     * which is after the cursor for a backward selection (drag bottom to top, Shift+ArrowUp).
     */
    return {
        start: positionToOffset(starts, selection.startLineNumber, selection.startColumn),
        end: positionToOffset(starts, selection.endLineNumber, selection.endColumn)
    };
}

function applyEditsToText(text, edits) {
    let sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end);
    let delta = 0;
    let cursor = 0;
    let last = 0;
    let output = '';
    let prepared = [];
    for(let edit of sorted) {
        if(edit.start < cursor) throw new Error('Overlapping edits');
        prepared.push({...edit, deltaBefore: delta, finalStart: edit.start + delta});
        output += text.slice(last, edit.start) + edit.text;
        last = edit.end;
        cursor = edit.end;
        delta += edit.text.length - (edit.end - edit.start);
    }
    output += text.slice(last);
    return {
        prepared: prepared,
        finalText: output
    };
}

function mapOffset(offset, prepared, bias) {
    let delta = 0;
    for(let edit of prepared) {
        let originalLength = edit.end - edit.start;
        let newLength = edit.text.length;
        if(offset < edit.start) break;
        if(offset === edit.start) {
            if(originalLength === 0) {
                if(bias === 'right') delta += newLength;
                break;
            }
            return edit.finalStart;
        }
        if(offset < edit.end) {
            return edit.finalStart + Math.min(offset - edit.start, newLength);
        }
        delta += newLength - originalLength;
    }
    return offset + delta;
}

function normalizeBracket(bracket) {
    if(typeof bracket === 'string') return {open: bracket, close: bracket};
    if(bracket && typeof bracket === 'object') {
        return {
            open: String(bracket.open ?? ''),
            close: String(bracket.close ?? '')
        };
    }
    throw new Error('Missing bracket describer');
}

export function QuickAccess(TargetEditor, monaco) {
    /* Private Properties */
    let QuickAccess = this;

    /* Private Methods */
    let commit = function(text, edits, selectionOffsets) {
        let starts = lineStarts(text);
        let operations = edits.map(edit => {
            let from = offsetToPosition(starts, text, edit.start);
            let to = offsetToPosition(starts, text, edit.end);
            return {
                range: new monaco.Selection(from.lineNumber, from.column, to.lineNumber, to.column),
                text: edit.text
            };
        });
        let result = applyEditsToText(text, edits);
        let finalStarts = lineStarts(result.finalText);
        TargetEditor.pushUndoStop();
        TargetEditor.executeEdits('quickaccess', operations);
        let selections = selectionOffsets.map(selection => {
            let from = offsetToPosition(finalStarts, result.finalText, selection.start);
            let to = offsetToPosition(finalStarts, result.finalText, selection.end);
            return new monaco.Selection(from.lineNumber, from.column, to.lineNumber, to.column);
        });
        TargetEditor.setSelections(selections);
        TargetEditor.pushUndoStop();
    };

    let execute = function(describer) {
        let text = getValue(TargetEditor);
        let starts = lineStarts(text);
        let selections = TargetEditor.getSelections() ?? [];
        TargetEditor.focus();

        /* if type is not provided */
        let type = describer.type;
        if(!type && describer.bracket) type = 'bracket';

        switch(type) {
            case 'bracket': {
                // 선택된 서식은 다시 누르면 해제하고, 빈 선택에는 편집할 내용을 표시합니다.
                const {open, close} = normalizeBracket(describer.bracket);
                const newline = TargetEditor.getModel().getEOL();
                const begin = open.replace(/\r?\n/g, newline);
                const end = close.replace(/\r?\n/g, newline);
                const edits = selections.map(selection => {
                    const range = selectionBounds(selection, starts);
                    const value = text.slice(range.start, range.end);
                    const wrapped = value.length >= begin.length + end.length
                        && value.startsWith(begin) && value.endsWith(end);
                    const content = value || (describer.placeholder ?? '내용');
                    return {
                        ...range,
                        text: wrapped ? value.slice(begin.length, value.length - end.length) : begin + content + end,
                        selectOffset: value ? 0 : begin.length,
                        selectLength: value ? null : content.length
                    };
                });
                const {prepared} = applyEditsToText(text, edits);
                commit(text, edits, prepared.map(edit => {
                    const start = edit.finalStart + edit.selectOffset;
                    return {start, end: start + (edit.selectLength ?? edit.text.length)};
                }));
                break;
            }
            case 'insert': {
                let inserted = String(describer.text ?? '');
                let cursorOffset = Math.min(0, Number(describer.cursorOffset) || 0);
                let bounds = selections.map(selection => selectionBounds(selection, starts))
                    .sort((a, b) => a.start - b.start || a.end - b.end);
                let edits = bounds.map(range => ({
                    start: describer.append ? range.end : range.start,
                    end: range.end,
                    text: inserted
                }));
                let prepared = applyEditsToText(text, edits).prepared;
                let selectionOffsets = bounds.map((range, index) => {
                    let cursor = Math.max(prepared[index].finalStart, prepared[index].finalStart + inserted.length + cursorOffset);
                    return {
                        start: cursor,
                        end: cursor
                    };
                });
                commit(text, edits, selectionOffsets);
                break;
            }
            case 'linePrefix': {
                /* Toggles the prefix at the first column of each selected line (or the cursor line) */
                let prefix = String(describer.prefix ?? '');
                if(!prefix) throw new Error('Missing linePrefix prefix');
                let skipEmpty = describer.skipEmpty === true;
                let covered = new Set();
                let edits = [];
                for(let selection of selections) {
                    let startLine = selection.startLineNumber;
                    let endLine = selection.endLineNumber;
                    let collapsed = selection.startLineNumber === selection.endLineNumber && selection.startColumn === selection.endColumn;
                    if(!collapsed && endLine > startLine && selection.endColumn === 1) endLine--;
                    for(let line = startLine; line <= endLine; line++) {
                        if(covered.has(line)) continue;
                        covered.add(line);
                        let lineStart = starts[line - 1];
                        let lineEnd = line < starts.length ? starts[line] - 1 : text.length;
                        let lineText = text.slice(lineStart, lineEnd);
                        if(skipEmpty && !collapsed && lineText.trim() === '') continue;
                        if(lineText.startsWith(prefix)) {
                            edits.push({start: lineStart, end: lineStart + prefix.length, text: ''});
                        } else {
                            edits.push({start: lineStart, end: lineStart, text: prefix});
                        }
                    }
                }
                // 혼합 선택에서는 접두사가 없는 줄에만 추가합니다.
                if(edits.some(edit => edit.text)) edits = edits.filter(edit => edit.text);
                if(!edits.length) return;
                let prepared = applyEditsToText(text, edits).prepared;
                let selectionOffsets = selections.map(selection => {
                    let range = selectionBounds(selection, starts);
                    return {
                        start: mapOffset(range.start, prepared, 'right'),
                        end: mapOffset(range.end, prepared, 'right')
                    };
                });
                commit(text, edits, selectionOffsets);
                break;
            }
            case 'lineWrap': {
                /*
                 * Wraps the whole first through last lines of each selection (P1_SPEC 4.1: a partial-line
                 * selection expands to its line boundaries so a namumark #! block starts at column 1),
                 * or every line when eachLine is set.
                 */
                let open = String(describer.open ?? '');
                let close = String(describer.close ?? '');
                let eachLine = Boolean(describer.eachLine);
                let bounds = selections.map(selection => selectionBounds(selection, starts))
                    .sort((a, b) => a.start - b.start || a.end - b.end);
                let edits = [];
                if(eachLine) {
                    let covered = new Set();
                    for(let range of bounds) {
                        let from = offsetToPosition(starts, text, range.start);
                        let to = offsetToPosition(starts, text, range.end);
                        let lastLine = to.lineNumber;
                        if(range.end > range.start && to.column === 1 && lastLine > from.lineNumber) lastLine--;
                        for(let line = from.lineNumber; line <= lastLine; line++) {
                            if(covered.has(line)) continue;
                            covered.add(line);
                            let lineStart = starts[line - 1];
                            let lineEnd = line < starts.length ? starts[line] - 1 : text.length;
                            edits.push({start: lineStart, end: lineStart, text: open});
                            edits.push({start: lineEnd, end: lineEnd, text: close});
                        }
                    }
                    let prepared = applyEditsToText(text, edits).prepared;
                    let selectionOffsets = bounds.map(range => ({
                        start: mapOffset(range.start, prepared, 'right'),
                        end: mapOffset(range.end, prepared, 'left')
                    }));
                    commit(text, edits, selectionOffsets);
                } else {
                    let ranges = bounds.map(range => {
                        let from = offsetToPosition(starts, text, range.start);
                        let to = offsetToPosition(starts, text, range.end);
                        let lastLine = to.lineNumber;
                        if(range.end > range.start && to.column === 1 && lastLine > from.lineNumber) lastLine--;
                        return {
                            start: starts[from.lineNumber - 1],
                            end: lastLine < starts.length ? starts[lastLine] - 1 : text.length,
                            original: range
                        };
                    });
                    /* Merge line ranges that overlap so each line block is opened once */
                    let merged = [];
                    for(let range of [...ranges].sort((a, b) => a.start - b.start || a.end - b.end)) {
                        let last = merged[merged.length - 1];
                        if(last && range.start <= last.end) {
                            last.end = Math.max(last.end, range.end);
                        } else {
                            merged.push({start: range.start, end: range.end});
                        }
                    }
                    for(let range of merged) {
                        if(range.start === range.end) {
                            edits.push({start: range.start, end: range.start, text: open + close});
                        } else {
                            edits.push({start: range.start, end: range.start, text: open});
                            edits.push({start: range.end, end: range.end, text: close});
                        }
                    }
                    let prepared = applyEditsToText(text, edits).prepared;
                    let selectionOffsets = ranges.map(range => {
                        let original = range.original;
                        let clamp = offset => Math.max(range.start, Math.min(range.end, offset));
                        if(original.start === original.end) {
                            let offset = clamp(original.start);
                            let cursor;
                            if(range.start === range.end) {
                                let empty = prepared.find(item => item.start === range.start && item.end === range.start && item.text === open + close);
                                cursor = empty ? empty.finalStart + open.length : mapOffset(range.start, prepared, 'right');
                            } else if(offset <= range.start) {
                                cursor = mapOffset(range.start, prepared, 'right');
                            } else if(offset >= range.end) {
                                cursor = mapOffset(range.end, prepared, 'left');
                            } else {
                                cursor = mapOffset(offset, prepared, 'right');
                            }
                            return {start: cursor, end: cursor};
                        }
                        let startOffset = clamp(original.start);
                        let endOffset = clamp(original.end);
                        return {
                            start: startOffset === endOffset
                                ? mapOffset(startOffset, prepared, 'left')
                                : mapOffset(startOffset, prepared, 'right'),
                            end: mapOffset(endOffset, prepared, 'left')
                        };
                    });
                    commit(text, edits, selectionOffsets);
                }
                break;
            }
            default:
                throw new Error(`Unknown describer type '${type}'`);
        }
    };

    /* Public Methods */
    QuickAccess.apply = function(event) {
        event?.preventDefault?.();
        if(!arguments[0]) throw new TypeError(`Failed to execute 'namu.QuickAccess::apply': at least 1 argument required, but only 0 present.`);
        if(typeof Event !== 'undefined' && arguments[0] instanceof Event) {
            if(!event || !event.target) throw new Error('Invalid event fired');
            let describer = JSON.parse(event.target.getAttribute('data-editor-job'));
            if(!describer) throw new Error('Event fired but no describer');
            execute(describer);
        } else if(typeof arguments[0] === 'object') {
            execute(arguments[0]);
        }
    };

    /* Constructor */
    if(!TargetEditor) throw new Error('Invalid target element');
}
