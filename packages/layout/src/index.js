import { normalizeDiagram } from '@jonge/dsh-canvas-ir'
import { resolveTheme } from '@jonge/dsh-canvas-theme'
import { layoutWithElk } from './elk-layout.js'
import { measureTextBox } from './metrics.js'
import { layoutMindmap } from './mindmap-layout.js'
import { layoutSequence } from './sequence-layout.js'
import { layoutWhiteboard } from './whiteboard-layout.js'

export { measureTextBox }

function computeRawBounds(groups, nodes, lifelines, notes) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  const include = (x, y, w, h) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x + (w ?? 0))
    maxY = Math.max(maxY, y + (h ?? 0))
  }

  for (const g of groups) include(g.x, g.y, g.width, g.height)
  for (const n of nodes) include(n.x, n.y, n.width, n.height)
  for (const l of lifelines) include(l.x, Math.min(l.y1, l.y2), 2, Math.abs(l.y2 - l.y1))
  for (const note of notes) include(note.x, note.y, note.width, note.height)

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 400, maxY: 200, width: 400, height: 200 }
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY }
}

function rectOverlaps(a, b, gap = 8) {
  return !(
    a.x + a.width + gap <= b.x
    || b.x + b.width + gap <= a.x
    || a.y + a.height + gap <= b.y
    || b.y + b.height + gap <= a.y
  )
}

function edgeObstacleRects(edges = [], inflate = 12) {
  const rects = []
  for (const edge of edges) {
    const pts = []
    if (edge.startPoint) pts.push(edge.startPoint)
    for (const p of edge.points ?? []) pts.push(p)
    if (edge.endPoint) pts.push(edge.endPoint)
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = pts[i]
      const b = pts[i + 1]
      const x = Math.min(a.x, b.x) - inflate
      const y = Math.min(a.y, b.y) - inflate
      const width = Math.max(1, Math.abs(b.x - a.x)) + inflate * 2
      const height = Math.max(1, Math.abs(b.y - a.y)) + inflate * 2
      rects.push({ x, y, width, height })
    }
  }
  return rects
}

function placeExternalNotes(doc, groups, nodes, edges = []) {
  const rawBounds = computeRawBounds(groups, nodes, [], [])
  const nodeMap = new Map(nodes.map(n => [n.id, n]))
  const groupMap = new Map(groups.map(g => [g.id, g]))
  const obstacles = [
    ...nodes.map(n => ({ x: n.x, y: n.y, width: n.width, height: n.height })),
    ...edgeObstacleRects(edges, 12),
  ]
  let stripX = rawBounds.minX
  const stripY = rawBounds.maxY + 44
  let stripTopX = rawBounds.minX

  return doc.notes.map(note => {
    const measured = measureTextBox(note.text, { fontSize: 13, role: note.role ?? 'sticky', minWidth: 180, maxWidth: 260 })
    const width = Math.round(note.width ?? measured.width)
    const height = Math.round(note.height ?? measured.height)
    if (Number.isFinite(note.x) && Number.isFinite(note.y)) {
      const placed = { ...note, x: Math.round(note.x), y: Math.round(note.y), width, height }
      obstacles.push(placed)
      return placed
    }
    if (doc.type === 'mindmap') {
      const placed = {
        ...note,
        x: Math.round(stripTopX),
        y: Math.round(rawBounds.minY - height - 32),
        width,
        height,
      }
      stripTopX += width + 24
      obstacles.push(placed)
      return placed
    }
    if (note.targetId) {
      const target = nodeMap.get(note.targetId) ?? groupMap.get(note.targetId)
      if (target) {
        const candidates = [
          { x: Math.round(target.x + target.width + 26), y: Math.round(target.y) },
          { x: Math.round(target.x - width - 26), y: Math.round(target.y) },
          { x: Math.round(target.x), y: Math.round(target.y + target.height + 24) },
          { x: Math.round(target.x), y: Math.round(target.y - height - 24) },
        ]
        for (const pos of candidates) {
          const candidate = { x: pos.x, y: pos.y, width, height }
          if (!obstacles.some(obs => rectOverlaps(candidate, obs))) {
            obstacles.push(candidate)
            return { ...note, ...candidate }
          }
        }
      }
    }
    const placed = { ...note, x: Math.round(stripX), y: Math.round(stripY), width, height }
    stripX += width + 24
    obstacles.push(placed)
    return placed
  })
}

export async function layoutDiagram(input, { margin = 40 } = {}) {
  const doc = normalizeDiagram(input)
  const theme = resolveTheme(doc.theme, doc.type)

  let raw
  if (doc.type === 'sequence') {
    raw = layoutSequence(doc, theme)
  } else if (doc.type === 'mindmap') {
    raw = layoutMindmap(doc, theme)
  } else if (doc.type === 'whiteboard') {
    raw = layoutWhiteboard(doc, theme)
  } else {
    raw = await layoutWithElk(doc, theme)
  }

  const notes = raw.notes ?? placeExternalNotes(doc, raw.groups, raw.nodes, raw.edges)
  const bounds = computeRawBounds(raw.groups, raw.nodes, raw.lifelines, notes)
  const dx = Math.round(margin - bounds.minX)
  const dy = Math.round(margin - bounds.minY)

  const shiftPoint = p => (p ? { x: Math.round(p.x + dx), y: Math.round(p.y + dy) } : undefined)

  const groups = raw.groups.map(g => ({ ...g, x: g.x + dx, y: g.y + dy }))
  const nodes = raw.nodes.map(n => ({ ...n, x: n.x + dx, y: n.y + dy }))
  const lifelines = raw.lifelines.map(l => ({ ...l, x: l.x + dx, y1: l.y1 + dy, y2: l.y2 + dy }))
  const shiftedNotes = notes.map(n => ({ ...n, x: n.x + dx, y: n.y + dy }))
  const edges = raw.edges.map(e => ({
    ...e,
    startPoint: shiftPoint(e.startPoint),
    endPoint: shiftPoint(e.endPoint),
    points: (e.points ?? []).map(shiftPoint),
  }))

  const finalWidth = Math.round(bounds.width + margin * 2)
  const finalHeight = Math.round(bounds.height + margin * 2)

  return {
    version: doc.version,
    type: doc.type,
    title: doc.title,
    description: doc.description,
    theme: theme.name,
    direction: doc.direction,
    bounds: { x: 0, y: 0, width: finalWidth, height: finalHeight },
    groups,
    nodes,
    edges,
    lifelines,
    notes: shiftedNotes,
  }
}
