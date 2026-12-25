import { randomUUID } from 'node:crypto'
import { canvasError } from './errors.js'

export function explicitlyForbidsDrawing(text) {
  return /(?:不要|不用|无需|不必|别|禁止)[^，。！？\n]{0,14}(?:画|绘制|制图|绘图|draw\.?io|excalidraw|白板)|\b(?:do not|don't|no need to)\s+(?:draw|diagram|sketch|whiteboard)\b/iu.test(text)
}

export function executionSession(exec) {
  const sessionId = exec?.agent?.id
  if (typeof sessionId !== 'string' || sessionId.trim() === ''
    || sessionId.length > 512 || /[\u0000-\u001f\u007f]/u.test(sessionId)) {
    throw canvasError('session-required', '工具执行缺少可信的会话绑定。', 403)
  }
  return sessionId
}

export function createSelectionContextMessage({
  kind,
  sectionName,
  selection,
  idKey = 'cellIds',
  listKey = 'selectedCellIds',
  verifyTool,
  editTool,
  visualGuidance = '',
}) {
  const selected = Array.isArray(selection?.selection?.[idKey])
    ? selection.selection[idKey]
    : []
  if (!selected.length) return undefined
  const visibleIds = selected.slice(0, 64)
  const payload = JSON.stringify({
    boardId: selection.boardId,
    revision: selection.revision,
    pageId: selection.pageId,
    [listKey]: visibleIds,
    omittedSelectedCount: Math.max(0, selected.length - visibleIds.length),
  })
  const text = `Current same-origin ${kind} selection context:\n`
    + `${payload}\n${listKey}=${visibleIds.join(',')}\n`
    + `Call ${verifyTool} with this boardId to verify the board and revision before ${editTool}. `
    + 'Use the IDs captured for this message. A later selection must not replace them.'
    + (visualGuidance ? `\n\n${visualGuidance}` : '')
  const sections = Object.freeze([{ name: sectionName, text }])
  return Object.freeze({
    id: randomUUID(),
    role: 'user',
    content: Object.freeze([{ type: 'text', text }]),
    source: Object.freeze({
      kind,
      form: 'snapshot',
      selectedCellCount: selected.length,
      sections,
    }),
  })
}

export function shouldInjectDesignContext({ activeEngine, engine } = {}) {
  if (!activeEngine || typeof activeEngine.engine !== 'string') return true
  return activeEngine.engine === engine
}

export function createDesignContextMessage({
  kind,
  sectionName,
  selection,
  visualGuidance,
}) {
  if (typeof selection?.boardId !== 'string' || typeof selection?.pageId !== 'string') return undefined
  const payload = JSON.stringify({
    boardId: selection.boardId,
    revision: selection.revision,
    pageId: selection.pageId,
  })
  const text = `Current same-origin ${kind} board context:\n${payload}\n\n${visualGuidance}`
  const sections = Object.freeze([{ name: sectionName, text }])
  return Object.freeze({
    id: randomUUID(),
    role: 'user',
    content: Object.freeze([{ type: 'text', text }]),
    source: Object.freeze({
      kind,
      form: 'guideline',
      sections,
    }),
  })
}
