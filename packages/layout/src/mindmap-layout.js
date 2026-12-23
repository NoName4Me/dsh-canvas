import { measureTextBox } from './metrics.js'

export function layoutMindmap(doc, theme) {
  const nodeMap = new Map(doc.nodes.map(node => [node.id, node]))
  const childrenMap = new Map(doc.nodes.map(node => [node.id, []]))
  const hasParent = new Set()

  for (const node of doc.nodes) {
    if (node.parentId && nodeMap.has(node.parentId)) {
      childrenMap.get(node.parentId).push(node.id)
      hasParent.add(node.id)
    }
  }
  const treeEdges = []
  for (const edge of doc.edges) {
    if (nodeMap.has(edge.source) && nodeMap.has(edge.target) && !hasParent.has(edge.target)) {
      childrenMap.get(edge.source).push(edge.target)
      hasParent.add(edge.target)
      treeEdges.push(edge)
    }
  }

  const root = doc.nodes.find(node => !hasParent.has(node.id)) ?? doc.nodes[0]
  const sizes = new Map(doc.nodes.map(node => {
    const token = theme.roles[node.role] ?? theme.roles.subtopic
    const measured = measureTextBox(node.label, {
      fontSize: node.id === root.id ? Math.max(16, token.fontSize) : token.fontSize,
      role: node.id === root.id ? 'topic' : node.role,
      maxWidth: 220,
    })
    return [node.id, { width: Math.round(node.width ?? measured.width), height: Math.round(node.height ?? measured.height) }]
  }))

  const vGap = 24
  const hGap = 68
  const spanCache = new Map()
  const visiting = new Set()

  const computeSpan = id => {
    if (spanCache.has(id)) return spanCache.get(id)
    if (visiting.has(id)) return sizes.get(id).height
    visiting.add(id)
    const own = sizes.get(id).height
    const kids = childrenMap.get(id) ?? []
    if (kids.length === 0) {
      spanCache.set(id, own)
      visiting.delete(id)
      return own
    }
    const kidsSpan = kids.reduce((sum, kid, idx) => sum + computeSpan(kid) + (idx > 0 ? vGap : 0), 0)
    const total = Math.max(own, kidsSpan)
    spanCache.set(id, total)
    visiting.delete(id)
    return total
  }

  const positions = new Map()
  const placeSubtree = (id, anchorX, centerY, side) => {
    const size = sizes.get(id)
    const x = side >= 0 ? anchorX : anchorX - size.width
    const y = centerY - size.height / 2
    positions.set(id, { x: Math.round(x), y: Math.round(y), width: size.width, height: size.height, side })

    const kids = childrenMap.get(id) ?? []
    if (kids.length === 0) return
    const totalSpan = kids.reduce((sum, kid, idx) => sum + computeSpan(kid) + (idx > 0 ? vGap : 0), 0)
    let cursorY = centerY - totalSpan / 2
    const nextX = side >= 0 ? x + size.width + hGap : x - hGap
    for (const kid of kids) {
      const span = computeSpan(kid)
      placeSubtree(kid, nextX, cursorY + span / 2, side)
      cursorY += span + vGap
    }
  }

  const rootSize = sizes.get(root.id)
  const rootChildren = childrenMap.get(root.id) ?? []
  const balanced = doc.direction !== 'LR' && doc.direction !== 'RL' && rootChildren.length >= 2
  const singleSide = doc.direction === 'RL' ? -1 : 1

  const rightKids = []
  const leftKids = []
  if (balanced) {
    let rw = 0
    let lw = 0
    for (const kid of rootChildren) {
      const span = computeSpan(kid)
      if (rw <= lw) {
        rightKids.push(kid)
        rw += span + vGap
      } else {
        leftKids.push(kid)
        lw += span + vGap
      }
    }
  } else if (singleSide > 0) {
    rightKids.push(...rootChildren)
  } else {
    leftKids.push(...rootChildren)
  }

  positions.set(root.id, {
    x: 0,
    y: Math.round(-rootSize.height / 2),
    width: rootSize.width,
    height: rootSize.height,
    side: 0,
  })

  const placeSide = (kids, side) => {
    if (kids.length === 0) return
    const total = kids.reduce((sum, kid, idx) => sum + computeSpan(kid) + (idx > 0 ? vGap : 0), 0)
    let cursorY = -total / 2
    const anchorX = side > 0 ? rootSize.width + hGap : -hGap
    for (const kid of kids) {
      const span = computeSpan(kid)
      placeSubtree(kid, anchorX, cursorY + span / 2, side)
      cursorY += span + vGap
    }
  }
  placeSide(rightKids, 1)
  placeSide(leftKids, -1)

  // Place any disconnected nodes cleanly below the root
  let orphanY = Math.max(...[...positions.values()].map(p => p.y + p.height)) + 48
  for (const node of doc.nodes) {
    if (!positions.has(node.id)) {
      const size = sizes.get(node.id)
      positions.set(node.id, { x: 0, y: Math.round(orphanY), width: size.width, height: size.height, side: 1 })
      orphanY += size.height + vGap
    }
  }

  const nodes = doc.nodes.map(node => {
    const pos = positions.get(node.id)
    return {
      ...node,
      role: node.id === root.id && node.role === 'subtopic' ? 'topic' : node.role,
      x: pos.x,
      y: pos.y,
      width: pos.width,
      height: pos.height,
    }
  })

  const generatedEdges = []
  const seenEdgePairs = new Set()
  for (const edge of doc.edges) {
    seenEdgePairs.add(`${edge.source}->${edge.target}`)
    generatedEdges.push(edge)
  }
  for (const node of doc.nodes) {
    if (node.parentId && nodeMap.has(node.parentId)) {
      const key = `${node.parentId}->${node.id}`
      if (!seenEdgePairs.has(key)) {
        generatedEdges.push({
          id: `mm-${node.parentId}-${node.id}`,
          source: node.parentId,
          target: node.id,
          lineStyle: 'solid',
          bidirectional: false,
        })
      }
    }
  }
  void treeEdges

  const edges = generatedEdges.map(edge => {
    const s = positions.get(edge.source)
    const t = positions.get(edge.target)
    if (!s || !t) return { ...edge, points: [] }
    const goingRight = t.x >= s.x
    const startPoint = {
      x: goingRight ? s.x + s.width : s.x,
      y: Math.round(s.y + s.height / 2),
    }
    const endPoint = {
      x: goingRight ? t.x : t.x + t.width,
      y: Math.round(t.y + t.height / 2),
    }
    const midX = Math.round((startPoint.x + endPoint.x) / 2)
    return {
      ...edge,
      startPoint,
      endPoint,
      points: [{ x: midX, y: startPoint.y }, { x: midX, y: endPoint.y }],
    }
  })

  return { groups: [], nodes, edges, lifelines: [] }
}
