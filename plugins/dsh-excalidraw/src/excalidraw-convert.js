import { SAFE_ID_PATTERN, boundedText } from '@jonge/dsh-canvas-ir'
import { canvasError } from '@jonge/dsh-canvas-kit'
import {
  resolveRoleToken,
  resolveTheme,
  toExcalidrawEdgeStyle,
  toExcalidrawGroupStyle,
  toExcalidrawNodeStyle,
} from '@jonge/dsh-canvas-theme'

export const MAX_SCENE_BYTES = 4 * 1024 * 1024

let seedCounter = 1
function nextSeed(id = '') {
  let hash = seedCounter++ * 2654435761
  for (let i = 0; i < id.length; i += 1) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 16777619)
  }
  return Math.abs(hash) % 2147483647 || 1
}

function baseElement(overrides) {
  return {
    id: overrides.id,
    type: overrides.type,
    x: Math.round(overrides.x ?? 0),
    y: Math.round(overrides.y ?? 0),
    width: Math.max(1, Math.round(overrides.width ?? 100)),
    height: Math.max(1, Math.round(overrides.height ?? 50)),
    angle: 0,
    strokeColor: overrides.strokeColor ?? '#1e1e1e',
    backgroundColor: overrides.backgroundColor ?? 'transparent',
    fillStyle: overrides.fillStyle ?? 'solid',
    strokeWidth: overrides.strokeWidth ?? 1.25,
    strokeStyle: overrides.strokeStyle ?? 'solid',
    roughness: overrides.roughness ?? 1,
    opacity: overrides.opacity ?? 100,
    groupIds: overrides.groupIds ?? [],
    frameId: null,
    index: overrides.index ?? null,
    roundness: overrides.roundness ?? null,
    seed: nextSeed(overrides.id),
    version: 1,
    versionNonce: nextSeed(`${overrides.id}:v`),
    isDeleted: false,
    boundElements: overrides.boundElements ?? [],
    updated: Date.now(),
    link: null,
    locked: false,
  }
}

function boundTextElement({ id, text, x, y, width, height, color, fontSize, fontFamily, containerId, textAlign = 'center', verticalAlign = 'middle' }) {
  const safeText = String(text ?? '')
  const lines = safeText.split(/\r?\n/u)
  const lineHeight = 1.35
  return {
    ...baseElement({
      id,
      type: 'text',
      x,
      y,
      width: Math.max(20, width),
      height: Math.max(fontSize * lineHeight, height),
      strokeColor: color,
      backgroundColor: 'transparent',
      strokeWidth: 1,
      roughness: 0,
    }),
    text: safeText,
    originalText: safeText,
    fontSize,
    fontFamily,
    textAlign,
    verticalAlign,
    containerId,
    autoResize: true,
    lineHeight,
  }
}

function rectAnchor(rect, toward) {
  const cx = rect.x + rect.width / 2
  const cy = rect.y + rect.height / 2
  const dx = toward.x - cx
  const dy = toward.y - cy
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return { x: cx, y: cy }
  const sx = dx === 0 ? Infinity : Math.abs((rect.width / 2) / dx)
  const sy = dy === 0 ? Infinity : Math.abs((rect.height / 2) / dy)
  const scale = Math.min(sx, sy)
  return {
    x: Math.round(cx + dx * scale),
    y: Math.round(cy + dy * scale),
  }
}

function nodeShapeWithText(node, style, label) {
  const shapeId = node.id
  const textId = `${shapeId}__text`
  const padX = style.type === 'diamond' ? 20 : 12
  const padY = style.type === 'diamond' ? 16 : 8
  const shapeEl = baseElement({
    id: shapeId,
    type: style.type,
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
    strokeColor: style.strokeColor,
    backgroundColor: style.backgroundColor,
    fillStyle: style.fillStyle,
    strokeWidth: style.strokeWidth,
    strokeStyle: style.strokeStyle,
    roughness: style.roughness,
    roundness: style.roundness,
    boundElements: [{ id: textId, type: 'text' }],
  })
  const textEl = boundTextElement({
    id: textId,
    text: label,
    x: node.x + padX,
    y: node.y + padY,
    width: node.width - padX * 2,
    height: node.height - padY * 2,
    color: style.textColor,
    fontSize: style.fontSize,
    fontFamily: style.fontFamily,
    containerId: shapeId,
  })
  return { shapeEl, textEl }
}

export function layoutToExcalidrawScene(layoutResult, {
  visualTheme,
  sketchStyle = 'sketch',
} = {}) {
  const resolvedThemeName = visualTheme && visualTheme !== 'auto' ? visualTheme : layoutResult.theme
  const theme = resolveTheme(resolvedThemeName, layoutResult.type)
  const elements = []
  const elementById = new Map()
  const rectById = new Map()

  // 1. Groups (containers rendered first so they sit behind nodes)
  const groupStyle = toExcalidrawGroupStyle(theme, { sketchStyle })
  for (const group of layoutResult.groups ?? []) {
    const groupEl = baseElement({
      id: group.id,
      type: 'rectangle',
      x: group.x,
      y: group.y,
      width: group.width,
      height: group.height,
      ...groupStyle,
      boundElements: [],
    })
    elements.push(groupEl)
    elementById.set(group.id, groupEl)
    rectById.set(group.id, group)

    if (group.label) {
      elements.push(boundTextElement({
        id: `${group.id}__label`,
        text: group.label,
        x: group.x + 14,
        y: group.y + 10,
        width: Math.max(80, group.width - 28),
        height: 24,
        color: groupStyle.textColor,
        fontSize: groupStyle.fontSize,
        fontFamily: groupStyle.fontFamily,
        containerId: null,
        textAlign: 'left',
        verticalAlign: 'top',
      }))
    }
  }

  // 2. Sequence lifelines
  for (const lifeline of layoutResult.lifelines ?? []) {
    const height = Math.max(20, Math.round(lifeline.y2 - lifeline.y1))
    elements.push({
      ...baseElement({
        id: lifeline.id,
        type: 'line',
        x: lifeline.x,
        y: lifeline.y1,
        width: 1,
        height,
        strokeColor: theme.lifeline.stroke,
        backgroundColor: 'transparent',
        strokeWidth: theme.lifeline.strokeWidth,
        strokeStyle: 'dashed',
        roughness: sketchStyle === 'clean' ? 0 : 1,
      }),
      points: [[0, 0], [0, height]],
      startBinding: null,
      endBinding: null,
      startArrowhead: null,
      endArrowhead: null,
    })
  }

  // 3. Nodes
  for (const node of layoutResult.nodes ?? []) {
    const roleToken = resolveRoleToken(theme.name, node.role, layoutResult.type)
    const style = toExcalidrawNodeStyle(roleToken, { sketchStyle })
    const { shapeEl, textEl } = nodeShapeWithText(node, style, node.label)
    elements.push(shapeEl, textEl)
    elementById.set(node.id, shapeEl)
    rectById.set(node.id, node)
  }

  // 4. Edges & sequence messages
  for (const edge of layoutResult.edges ?? []) {
    const style = toExcalidrawEdgeStyle(theme, edge, { sketchStyle })
    const srcRect = rectById.get(edge.source)
    const dstRect = rectById.get(edge.target)

    let absPoints
    if (edge.startPoint && edge.endPoint) {
      absPoints = [edge.startPoint, ...(edge.points ?? []), edge.endPoint]
    } else if (srcRect && dstRect) {
      const dstCenter = { x: dstRect.x + dstRect.width / 2, y: dstRect.y + dstRect.height / 2 }
      const srcCenter = { x: srcRect.x + srcRect.width / 2, y: srcRect.y + srcRect.height / 2 }
      const start = rectAnchor(srcRect, edge.points?.[0] ?? dstCenter)
      const end = rectAnchor(dstRect, edge.points?.at(-1) ?? srcCenter)
      absPoints = [start, ...(edge.points ?? []), end]
    } else {
      continue
    }

    const origin = absPoints[0]
    const relPoints = absPoints.map(p => [Math.round(p.x - origin.x), Math.round(p.y - origin.y)])
    const xs = relPoints.map(p => p[0])
    const ys = relPoints.map(p => p[1])
    const width = Math.max(1, Math.max(...xs) - Math.min(...xs))
    const height = Math.max(1, Math.max(...ys) - Math.min(...ys))

    const bound = []
    let labelEl = null
    if (edge.label) {
      const textId = `${edge.id}__text`
      bound.push({ id: textId, type: 'text' })
      const mid = absPoints[Math.floor(absPoints.length / 2)]
      const estW = Math.max(48, edge.label.length * style.fontSize + 12)
      labelEl = boundTextElement({
        id: textId,
        text: edge.label,
        x: Math.round(mid.x - estW / 2),
        y: Math.round(mid.y - 12),
        width: estW,
        height: 22,
        color: style.textColor,
        fontSize: style.fontSize,
        fontFamily: style.fontFamily,
        containerId: edge.id,
      })
    }

    const bindNodes = !edge.freeEdge && elementById.has(edge.source) && elementById.has(edge.target)
    const arrowEl = {
      ...baseElement({
        id: edge.id,
        type: 'arrow',
        x: origin.x,
        y: origin.y,
        width,
        height,
        strokeColor: style.strokeColor,
        backgroundColor: 'transparent',
        strokeWidth: style.strokeWidth,
        strokeStyle: style.strokeStyle,
        roughness: style.roughness,
        boundElements: bound,
      }),
      points: relPoints,
      startBinding: bindNodes ? { elementId: edge.source, focus: 0, gap: 4 } : null,
      endBinding: bindNodes ? { elementId: edge.target, focus: 0, gap: 4 } : null,
      startArrowhead: style.startArrowhead,
      endArrowhead: style.endArrowhead,
      elbowed: false,
    }
    if (bindNodes) {
      elementById.get(edge.source).boundElements.push({ id: edge.id, type: 'arrow' })
      elementById.get(edge.target).boundElements.push({ id: edge.id, type: 'arrow' })
    }
    elements.push(arrowEl)
    if (labelEl) elements.push(labelEl)
  }

  // 5. Notes / sticky cards
  for (const note of layoutResult.notes ?? []) {
    const roleToken = resolveRoleToken(theme.name, note.role ?? 'sticky', layoutResult.type)
    const style = toExcalidrawNodeStyle(roleToken, { sketchStyle })
    const { shapeEl, textEl } = nodeShapeWithText(note, style, note.text)
    elements.push(shapeEl, textEl)
    elementById.set(note.id, shapeEl)
  }

  return {
    type: 'excalidraw',
    version: 2,
    source: 'dsh-excalidraw',
    elements,
    appState: {
      viewBackgroundColor: theme.background,
      gridSize: null,
    },
    files: {},
  }
}

export function summarizeSceneElements(elements = []) {
  const active = elements.filter(el => el && el.isDeleted !== true)
  const textByContainer = new Map()
  for (const el of active) {
    if (el.type === 'text' && el.containerId) {
      textByContainer.set(el.containerId, el.text ?? '')
    }
  }
  return active
    .filter(el => !(el.type === 'text' && el.containerId))
    .map(el => ({
      id: el.id,
      type: el.type,
      label: el.type === 'text' ? (el.text ?? '') : (textByContainer.get(el.id) ?? ''),
      x: Math.round(el.x ?? 0),
      y: Math.round(el.y ?? 0),
      width: Math.round(el.width ?? 0),
      height: Math.round(el.height ?? 0),
    }))
}

const EDITABLE_PROPS = new Set([
  'label',
  'text',
  'backgroundColor',
  'strokeColor',
  'strokeStyle',
  'strokeWidth',
  'roughness',
  'opacity',
  'fontSize',
])

export function applySceneEdits(scene, {
  elementIds = [],
  sets = [],
  operations = [],
  visualTheme = 'auto',
  sketchStyle = 'sketch',
}) {
  if (!scene || !Array.isArray(scene.elements)) {
    throw canvasError('invalid-scene', 'Excalidraw 场景数据无效。', 400)
  }
  const elements = scene.elements.map(el => ({
    ...el,
    boundElements: Array.isArray(el.boundElements) ? [...el.boundElements] : [],
  }))
  const byId = new Map(elements.map(el => [el.id, el]))
  const changedIds = new Set()

  if (elementIds.length > 0 && sets.length > 0) {
    for (const item of sets) {
      if (!item || !EDITABLE_PROPS.has(item.name)) {
        throw canvasError('unsupported-style', `不支持更新属性 ${String(item?.name ?? '')}。`, 400)
      }
    }
    for (const rawId of elementIds) {
      if (typeof rawId !== 'string' || !SAFE_ID_PATTERN.test(rawId)) {
        throw canvasError('invalid-input', `elementId 无效：${String(rawId)}。`, 400)
      }
      const target = byId.get(rawId)
      if (!target || target.isDeleted) {
        throw canvasError('unknown-element', `场景中不存在元素 ${rawId}。`, 404)
      }
      changedIds.add(rawId)
      for (const { name, value } of sets) {
        if (name === 'label' || name === 'text') {
          const textVal = boundedText(String(value ?? ''), name, 8_000, { empty: true })
          if (target.type === 'text') {
            target.text = textVal
            target.originalText = textVal
          } else {
            const boundTextRef = target.boundElements.find(b => b.type === 'text')
            if (boundTextRef && byId.has(boundTextRef.id)) {
              const textEl = byId.get(boundTextRef.id)
              textEl.text = textVal
              textEl.originalText = textVal
              textEl.version = (textEl.version ?? 1) + 1
            } else {
              const textId = `${target.id}__text`
              const textEl = boundTextElement({
                id: textId,
                text: textVal,
                x: (target.x ?? 0) + 10,
                y: (target.y ?? 0) + 10,
                width: Math.max(40, (target.width ?? 120) - 20),
                height: Math.max(24, (target.height ?? 60) - 20),
                color: target.strokeColor ?? '#1e1e1e',
                fontSize: 14,
                fontFamily: sketchStyle === 'clean' ? 6 : 5,
                containerId: target.id,
              })
              elements.push(textEl)
              byId.set(textId, textEl)
              target.boundElements.push({ id: textId, type: 'text' })
            }
          }
        } else {
          target[name] = value
        }
      }
      target.version = (target.version ?? 1) + 1
      target.updated = Date.now()
    }
  }

  const theme = resolveTheme(visualTheme)
  for (const op of operations) {
    if (!op || !['add_node', 'add_edge', 'add_note', 'remove_element'].includes(op.kind)) {
      throw canvasError('unsupported-operation', '仅支持 add_node、add_edge、add_note 和 remove_element。', 400)
    }
    if (!SAFE_ID_PATTERN.test(op.id ?? '')) {
      throw canvasError('invalid-input', `操作元素 ID 无效：${String(op.id)}。`, 400)
    }
    if (op.kind === 'add_node' || op.kind === 'add_note') {
      if (byId.has(op.id) && !byId.get(op.id).isDeleted) {
        throw canvasError('duplicate-element', `元素 ID ${op.id} 已存在。`, 409)
      }
      const roleToken = resolveRoleToken(theme.name, op.role ?? (op.kind === 'add_note' ? 'sticky' : 'process'))
      const style = toExcalidrawNodeStyle(roleToken, { sketchStyle })
      const { shapeEl, textEl } = nodeShapeWithText(
        {
          id: op.id,
          x: op.x ?? 80,
          y: op.y ?? 80,
          width: op.width ?? 180,
          height: op.height ?? 72,
        },
        style,
        op.label ?? op.text ?? '',
      )
      elements.push(shapeEl, textEl)
      byId.set(shapeEl.id, shapeEl)
      byId.set(textEl.id, textEl)
      changedIds.add(shapeEl.id)
      continue
    }
    if (op.kind === 'add_edge') {
      const src = byId.get(op.source)
      const dst = byId.get(op.target)
      if (!src || src.isDeleted || !dst || dst.isDeleted) {
        throw canvasError('unknown-endpoint', `连线 ${op.id} 的端点不存在。`, 404)
      }
      const style = toExcalidrawEdgeStyle(theme, op, { sketchStyle })
      const start = rectAnchor(src, { x: dst.x + dst.width / 2, y: dst.y + dst.height / 2 })
      const end = rectAnchor(dst, { x: src.x + src.width / 2, y: src.y + src.height / 2 })
      const arrowEl = {
        ...baseElement({
          id: op.id,
          type: 'arrow',
          x: start.x,
          y: start.y,
          width: Math.max(1, Math.abs(end.x - start.x)),
          height: Math.max(1, Math.abs(end.y - start.y)),
          strokeColor: style.strokeColor,
          backgroundColor: 'transparent',
          strokeWidth: style.strokeWidth,
          strokeStyle: style.strokeStyle,
          roughness: style.roughness,
          boundElements: [],
        }),
        points: [[0, 0], [end.x - start.x, end.y - start.y]],
        startBinding: { elementId: src.id, focus: 0, gap: 4 },
        endBinding: { elementId: dst.id, focus: 0, gap: 4 },
        startArrowhead: style.startArrowhead,
        endArrowhead: style.endArrowhead,
      }
      src.boundElements.push({ id: arrowEl.id, type: 'arrow' })
      dst.boundElements.push({ id: arrowEl.id, type: 'arrow' })
      elements.push(arrowEl)
      byId.set(arrowEl.id, arrowEl)
      changedIds.add(arrowEl.id)
      continue
    }
    if (op.kind === 'remove_element') {
      const target = byId.get(op.id)
      if (!target || target.isDeleted) {
        throw canvasError('unknown-element', `场景中不存在要删除的元素 ${op.id}。`, 404)
      }
      target.isDeleted = true
      for (const el of elements) {
        if (el.containerId === op.id) el.isDeleted = true
        if (el.type === 'arrow' && (el.startBinding?.elementId === op.id || el.endBinding?.elementId === op.id)) {
          el.isDeleted = true
        }
      }
      changedIds.add(op.id)
    }
  }

  return {
    scene: {
      ...scene,
      elements,
    },
    changedElementIds: [...changedIds],
  }
}
