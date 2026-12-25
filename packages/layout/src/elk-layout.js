import ELK from 'elkjs/lib/elk.bundled.js'
import { measureTextBox } from './metrics.js'

const elk = new ELK()

const DIRECTION_MAP = {
  TB: 'DOWN',
  LR: 'RIGHT',
  BT: 'UP',
  RL: 'LEFT',
}

function sizeNode(node, theme) {
  const token = theme.roles[node.role] ?? theme.roles.process
  const measured = measureTextBox(node.label, {
    fontSize: token.fontSize,
    role: node.role,
  })
  return {
    width: Math.round(node.width ?? measured.width),
    height: Math.round(node.height ?? measured.height),
  }
}

function groupDepth(group, groupMap, seen = new Set()) {
  if (!group.parentId || !groupMap.has(group.parentId) || seen.has(group.id)) return 0
  seen.add(group.id)
  return 1 + groupDepth(groupMap.get(group.parentId), groupMap, seen)
}

function layoutExplicitCoordinates(doc, theme) {
  const nodes = doc.nodes.map(node => {
    const sized = sizeNode(node, theme)
    return {
      ...node,
      x: Math.round(node.x ?? 0),
      y: Math.round(node.y ?? 0),
      width: sized.width,
      height: sized.height,
    }
  })
  const groupInputMap = new Map(doc.groups.map(group => [group.id, group]))
  const resolvedGroups = new Map()
  // Process deepest child groups first so parent groups wrap child groups cleanly
  const sortedGroups = [...doc.groups].sort(
    (a, b) => groupDepth(b, groupInputMap) - groupDepth(a, groupInputMap),
  )
  for (const group of sortedGroups) {
    if (group.x !== undefined && group.y !== undefined && group.width !== undefined && group.height !== undefined) {
      resolvedGroups.set(group.id, {
        ...group,
        x: Math.round(group.x),
        y: Math.round(group.y),
        width: Math.round(group.width),
        height: Math.round(group.height),
      })
      continue
    }
    const memberNodes = nodes.filter(node => node.groupId === group.id)
    const childGroups = doc.groups
      .filter(g => g.parentId === group.id)
      .map(g => resolvedGroups.get(g.id))
      .filter(Boolean)
    const members = [...memberNodes, ...childGroups]
    if (members.length === 0) {
      resolvedGroups.set(group.id, {
        ...group,
        x: Math.round(group.x ?? 0),
        y: Math.round(group.y ?? 0),
        width: 240,
        height: 140,
      })
      continue
    }
    const minX = Math.min(...members.map(m => m.x))
    const minY = Math.min(...members.map(m => m.y))
    const maxX = Math.max(...members.map(m => m.x + m.width))
    const maxY = Math.max(...members.map(m => m.y + m.height))
    resolvedGroups.set(group.id, {
      ...group,
      x: minX - 28,
      y: minY - 46,
      width: (maxX - minX) + 56,
      height: (maxY - minY) + 74,
    })
  }
  const groups = doc.groups.map(group => resolvedGroups.get(group.id))
  const edges = doc.edges.map(edge => ({
    ...edge,
    points: [],
    startPoint: undefined,
    endPoint: undefined,
  }))
  return { groups, nodes, edges, lifelines: [] }
}

function collectGroupChildren(groups, nodes) {
  const childGroups = new Map()
  const childNodes = new Map()
  for (const group of groups) {
    const key = group.parentId ?? '__root__'
    if (!childGroups.has(key)) childGroups.set(key, [])
    childGroups.get(key).push(group)
  }
  for (const node of nodes) {
    const key = node.groupId ?? '__root__'
    if (!childNodes.has(key)) childNodes.set(key, [])
    childNodes.get(key).push(node)
  }
  return { childGroups, childNodes }
}

function buildElkChildren(parentKey, childGroups, childNodes, nodeSizes, groupDirection) {
  const children = []
  for (const group of childGroups.get(parentKey) ?? []) {
    const nested = buildElkChildren(group.id, childGroups, childNodes, nodeSizes, groupDirection)
    const labelWidth = Math.ceil(measureTextBox(group.label, {
      fontSize: 13,
      paddingX: 28,
      paddingY: 8,
      minWidth: 180,
      minHeight: 32,
      maxWidth: 480,
    }).width)
    children.push({
      id: group.id,
      labels: group.label ? [{ text: group.label, width: labelWidth - 24, height: 22 }] : [],
      layoutOptions: {
        'elk.direction': groupDirection,
        'elk.padding': '[top=46,left=28,bottom=28,right=28]',
        'elk.spacing.nodeNode': '36',
        'elk.layered.spacing.nodeNodeBetweenLayers': '52',
        'elk.nodeSize.constraints': 'MINIMUM_SIZE',
        'elk.nodeSize.minimum': `(${labelWidth},110)`,
      },
      children: nested,
    })
  }
  for (const node of childNodes.get(parentKey) ?? []) {
    const size = nodeSizes.get(node.id)
    children.push({
      id: node.id,
      width: size.width,
      height: size.height,
    })
  }
  return children
}

function extractPositions(elkNode, offsetX, offsetY, outGroups, outNodes, groupIds) {
  const absX = offsetX + (elkNode.x ?? 0)
  const absY = offsetY + (elkNode.y ?? 0)
  if (elkNode.id !== '__root__') {
    const rect = {
      x: Math.round(absX),
      y: Math.round(absY),
      width: Math.round(elkNode.width ?? 120),
      height: Math.round(elkNode.height ?? 60),
    }
    if (groupIds.has(elkNode.id)) outGroups.set(elkNode.id, rect)
    else outNodes.set(elkNode.id, rect)
  }
  for (const child of elkNode.children ?? []) {
    extractPositions(child, absX, absY, outGroups, outNodes, groupIds)
  }
}

export async function layoutWithElk(doc, theme) {
  const allExplicit = doc.nodes.length > 0
    && doc.nodes.every(node => Number.isFinite(node.x) && Number.isFinite(node.y))
  if (allExplicit) {
    return layoutExplicitCoordinates(doc, theme)
  }

  const direction = DIRECTION_MAP[doc.direction] ?? 'DOWN'
  const nodeSizes = new Map(doc.nodes.map(node => [node.id, sizeNode(node, theme)]))
  const groupIds = new Set(doc.groups.map(group => group.id))
  const { childGroups, childNodes } = collectGroupChildren(doc.groups, doc.nodes)

  const graph = {
    id: '__root__',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction,
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.spacing.nodeNodeBetweenLayers': doc.type === 'architecture' ? '76' : '62',
      'elk.spacing.nodeNode': '42',
      'elk.spacing.edgeNode': '26',
      'elk.spacing.edgeEdge': '18',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
      'elk.padding': '[top=24,left=24,bottom=24,right=24]',
    },
    children: buildElkChildren('__root__', childGroups, childNodes, nodeSizes, direction),
    edges: doc.edges.map(edge => ({
      id: edge.id,
      sources: [edge.source],
      targets: [edge.target],
      labels: edge.label
        ? [{
            text: edge.label,
            width: Math.max(36, Math.ceil(measureTextBox(edge.label, {
              fontSize: theme.edge.fontSize,
              paddingX: 8,
              paddingY: 4,
              minWidth: 32,
              minHeight: 18,
              maxWidth: 180,
            }).width)),
            height: 20,
          }]
        : [],
    })),
  }

  const laid = await elk.layout(graph)
  const groupRects = new Map()
  const nodeRects = new Map()
  extractPositions(laid, 0, 0, groupRects, nodeRects, groupIds)

  const groups = doc.groups.map(group => ({
    ...group,
    ...(groupRects.get(group.id) ?? { x: 0, y: 0, width: 220, height: 120 }),
  }))
  const nodes = doc.nodes.map(node => ({
    ...node,
    ...(nodeRects.get(node.id) ?? { x: 0, y: 0, ...nodeSizes.get(node.id) }),
  }))

  // Map container coordinate origin so ELK edge sections become absolute coordinates
  const edgeMap = new Map()
  const collectEdges = (container, ox, oy) => {
    const cx = ox + (container.x ?? 0)
    const cy = oy + (container.y ?? 0)
    for (const edge of container.edges ?? []) {
      const section = edge.sections?.[0]
      if (!section) {
        edgeMap.set(edge.id, { points: [], startPoint: undefined, endPoint: undefined })
        continue
      }
      const startPoint = {
        x: Math.round(cx + section.startPoint.x),
        y: Math.round(cy + section.startPoint.y),
      }
      const endPoint = {
        x: Math.round(cx + section.endPoint.x),
        y: Math.round(cy + section.endPoint.y),
      }
      const bends = (section.bendPoints ?? []).map(p => ({
        x: Math.round(cx + p.x),
        y: Math.round(cy + p.y),
      }))
      edgeMap.set(edge.id, { startPoint, endPoint, points: bends })
    }
    for (const child of container.children ?? []) collectEdges(child, cx, cy)
  }
  collectEdges(laid, 0, 0)

  const edges = doc.edges.map(edge => ({
    ...edge,
    ...(edgeMap.get(edge.id) ?? { points: [] }),
  }))

  return { groups, nodes, edges, lifelines: [] }
}
