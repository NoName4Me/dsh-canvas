import { measureTextBox } from './metrics.js'

function packGrid(items, { startX = 0, startY = 0, columns = 3, gapX = 32, gapY = 28 } = {}) {
  const cols = Math.max(1, Math.min(columns, items.length || 1))
  let rowY = startY
  for (let i = 0; i < items.length; i += cols) {
    const row = items.slice(i, i + cols)
    let x = startX
    let maxH = 0
    for (const item of row) {
      item.x = Math.round(x)
      item.y = Math.round(rowY)
      x += item.width + gapX
      maxH = Math.max(maxH, item.height)
    }
    rowY += maxH + gapY
  }
  const width = items.length === 0 ? 0 : Math.max(...items.map(it => it.x + it.width)) - startX
  const height = items.length === 0 ? 0 : rowY - gapY - startY
  return { width, height }
}

export function layoutWhiteboard(doc, theme) {
  const sizedNodes = doc.nodes.map(node => {
    const token = theme.roles[node.role] ?? theme.roles.process
    const measured = measureTextBox(node.label, {
      fontSize: token.fontSize,
      role: node.role,
      minWidth: 168,
      maxWidth: 260,
    })
    return {
      ...node,
      width: Math.round(node.width ?? measured.width),
      height: Math.round(node.height ?? measured.height),
      explicit: Number.isFinite(node.x) && Number.isFinite(node.y),
    }
  })

  const sizedNotes = doc.notes.map(note => {
    const measured = measureTextBox(note.text, {
      fontSize: 13,
      role: note.role ?? 'sticky',
      minWidth: 180,
      maxWidth: 250,
    })
    return {
      ...note,
      width: Math.round(note.width ?? measured.width),
      height: Math.round(note.height ?? measured.height),
      explicit: Number.isFinite(note.x) && Number.isFinite(note.y),
    }
  })

  const groupMap = new Map()
  const groups = doc.groups.map(group => {
    const item = {
      ...group,
      x: Number.isFinite(group.x) ? Math.round(group.x) : undefined,
      y: Number.isFinite(group.y) ? Math.round(group.y) : undefined,
      width: Math.round(group.width ?? 280),
      height: Math.round(group.height ?? 180),
      explicit: Number.isFinite(group.x) && Number.isFinite(group.y),
    }
    groupMap.set(group.id, item)
    return item
  })

  // Lay out unpositioned items inside each group first
  const zonePadX = 28
  const zonePadTop = 48
  const zonePadBottom = 28
  const unpositionedGroups = []
  let maxExplicitRight = 0
  let maxExplicitBottom = 0

  for (const group of groups) {
    const memberNodes = sizedNodes.filter(n => n.groupId === group.id)
    const memberNotes = sizedNotes.filter(n => n.groupId === group.id && !n.targetId)
    const allMembers = [...memberNodes, ...memberNotes]
    if (allMembers.length > 0 && allMembers.some(m => !m.explicit)) {
      const cols = Math.min(2, Math.max(1, Math.ceil(Math.sqrt(allMembers.length))))
      const packed = packGrid(allMembers, { startX: zonePadX, startY: zonePadTop, columns: cols, gapX: 24, gapY: 22 })
      group.width = Math.max(group.width, packed.width + zonePadX * 2)
      group.height = Math.max(group.height, packed.height + zonePadTop + zonePadBottom)
      group._localMembers = allMembers
    }
    if (group.explicit) {
      maxExplicitRight = Math.max(maxExplicitRight, group.x + group.width)
      maxExplicitBottom = Math.max(maxExplicitBottom, group.y + group.height)
    } else {
      unpositionedGroups.push(group)
    }
  }

  for (const node of sizedNodes) {
    if (node.explicit && !node.groupId) {
      maxExplicitRight = Math.max(maxExplicitRight, node.x + node.width)
      maxExplicitBottom = Math.max(maxExplicitBottom, node.y + node.height)
    }
  }

  let cursorY = maxExplicitBottom > 0 ? maxExplicitBottom + 48 : 0
  if (unpositionedGroups.length > 0) {
    const cols = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(unpositionedGroups.length))))
    const packed = packGrid(unpositionedGroups, { startX: 0, startY: cursorY, columns: cols, gapX: 36, gapY: 36 })
    cursorY += packed.height + 44
  }

  // Shift group members to absolute coordinates
  for (const group of groups) {
    if (group._localMembers) {
      for (const member of group._localMembers) {
        member.x += group.x
        member.y += group.y
      }
      delete group._localMembers
    }
  }

  // Loose ungrouped nodes
  const looseNodes = sizedNodes.filter(n => !n.groupId && !n.explicit)
  if (looseNodes.length > 0) {
    const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(looseNodes.length))))
    const packed = packGrid(looseNodes, { startX: 0, startY: cursorY, columns: cols, gapX: 32, gapY: 28 })
    cursorY += packed.height + 40
  }

  // Place ungrouped unattached notes in a neat strip below
  const looseNotes = sizedNotes.filter(n => !n.groupId && !n.targetId && !n.explicit)
  if (looseNotes.length > 0) {
    const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(looseNotes.length))))
    packGrid(looseNotes, { startX: 0, startY: cursorY, columns: cols, gapX: 28, gapY: 24 })
  }

  // Attached notes sit beside their target
  const nodeMap = new Map(sizedNodes.map(n => [n.id, n]))
  const attachedOffset = new Map()
  for (const note of sizedNotes) {
    if (note.explicit || !note.targetId) continue
    const target = nodeMap.get(note.targetId) ?? groupMap.get(note.targetId)
    if (!target) continue
    const idx = attachedOffset.get(note.targetId) ?? 0
    attachedOffset.set(note.targetId, idx + 1)
    note.x = Math.round(target.x + target.width + 24)
    note.y = Math.round(target.y + idx * (note.height + 14))
  }

  return {
    groups: groups.map(({ explicit, ...rest }) => rest),
    nodes: sizedNodes.map(({ explicit, ...rest }) => rest),
    edges: doc.edges.map(edge => ({ ...edge, points: [] })),
    lifelines: [],
    notes: sizedNotes.map(({ explicit, ...rest }) => rest),
  }
}
