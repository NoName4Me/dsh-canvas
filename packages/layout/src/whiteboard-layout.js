import { measureTextBox } from './metrics.js'

function rectOverlaps(a, b, gap = 8) {
  return !(
    a.x + a.width + gap <= b.x
    || b.x + b.width + gap <= a.x
    || a.y + a.height + gap <= b.y
    || b.y + b.height + gap <= a.y
  )
}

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

function groupDepth(group, groupMap, seen = new Set()) {
  if (!group.parentId || !groupMap.has(group.parentId) || seen.has(group.id)) return 0
  seen.add(group.id)
  return 1 + groupDepth(groupMap.get(group.parentId), groupMap, seen)
}

function shiftSubtree(item, dx, dy, groupChildrenMap, groupMemberMap) {
  item.x += dx
  item.y += dy
  if (item._isGroup) {
    for (const childGroup of groupChildrenMap.get(item.id) ?? []) {
      shiftSubtree(childGroup, dx, dy, groupChildrenMap, groupMemberMap)
    }
    for (const member of groupMemberMap.get(item.id) ?? []) {
      member.x += dx
      member.y += dy
    }
  }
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
      x: Number.isFinite(node.x) ? Math.round(node.x) : undefined,
      y: Number.isFinite(node.y) ? Math.round(node.y) : undefined,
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
      x: Number.isFinite(note.x) ? Math.round(note.x) : undefined,
      y: Number.isFinite(note.y) ? Math.round(note.y) : undefined,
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
      _isGroup: true,
    }
    groupMap.set(group.id, item)
    return item
  })

  const groupChildrenMap = new Map()
  const groupMemberMap = new Map()
  for (const group of groups) {
    if (group.parentId && groupMap.has(group.parentId)) {
      if (!groupChildrenMap.has(group.parentId)) groupChildrenMap.set(group.parentId, [])
      groupChildrenMap.get(group.parentId).push(group)
    }
    const memberNodes = sizedNodes.filter(n => n.groupId === group.id)
    const memberNotes = sizedNotes.filter(n => n.groupId === group.id && !n.targetId)
    groupMemberMap.set(group.id, [...memberNodes, ...memberNotes])
  }

  const zonePadX = 28
  const zonePadTop = 48
  const zonePadBottom = 28

  // Process deepest groups first so nested frames wrap their child groups properly
  const bottomUpGroups = [...groups].sort((a, b) => groupDepth(b, groupMap) - groupDepth(a, groupMap))

  for (const group of bottomUpGroups) {
    const childGroups = groupChildrenMap.get(group.id) ?? []
    const members = groupMemberMap.get(group.id) ?? []
    const allDirect = [...childGroups, ...members]
    const explicitDirect = allDirect.filter(m => m.explicit)
    const unpositionedDirect = allDirect.filter(m => !m.explicit)

    if (unpositionedDirect.length > 0) {
      let packStartX = zonePadX
      let packStartY = zonePadTop
      if (explicitDirect.length > 0) {
        if (group.explicit) {
          const maxLocalBottom = Math.max(...explicitDirect.map(m => (m.y - group.y) + m.height))
          packStartY = Math.max(zonePadTop, maxLocalBottom + 24)
        } else {
          const minLocalX = Math.min(...explicitDirect.map(m => m.x))
          const maxLocalBottom = Math.max(...explicitDirect.map(m => m.y + m.height))
          packStartX = Math.max(zonePadX, minLocalX)
          packStartY = Math.max(zonePadTop, maxLocalBottom + 24)
        }
      }
      const cols = Math.min(2, Math.max(1, Math.ceil(Math.sqrt(unpositionedDirect.length))))
      const prevPositions = unpositionedDirect.map(m => ({ x: m.x ?? 0, y: m.y ?? 0 }))
      packGrid(unpositionedDirect, { startX: packStartX, startY: packStartY, columns: cols, gapX: 24, gapY: 22 })
      for (let i = 0; i < unpositionedDirect.length; i += 1) {
        const item = unpositionedDirect[i]
        if (item._isGroup) {
          const dx = item.x - prevPositions[i].x
          const dy = item.y - prevPositions[i].y
          item.x = prevPositions[i].x
          item.y = prevPositions[i].y
          shiftSubtree(item, dx, dy, groupChildrenMap, groupMemberMap)
        }
      }
    }

    if (allDirect.length > 0) {
      if (group.explicit) {
        // Explicit group members remain in absolute coords; unpositioned were packed relative to group origin
        const minShiftX = unpositionedDirect.length > 0 ? group.x : 0
        const minShiftY = unpositionedDirect.length > 0 ? group.y : 0
        for (const item of unpositionedDirect) {
          shiftSubtree(item, minShiftX, minShiftY, groupChildrenMap, groupMemberMap)
        }
        const maxRight = Math.max(...allDirect.map(m => m.x + m.width))
        const maxBottom = Math.max(...allDirect.map(m => m.y + m.height))
        group.width = Math.max(group.width, (maxRight - group.x) + zonePadX)
        group.height = Math.max(group.height, (maxBottom - group.y) + zonePadBottom)
      } else {
        // Unpositioned group stores its members relative to its own origin until placed
        const minX = Math.min(...allDirect.map(m => m.x))
        const minY = Math.min(...allDirect.map(m => m.y))
        const maxRight = Math.max(...allDirect.map(m => m.x + m.width))
        const maxBottom = Math.max(...allDirect.map(m => m.y + m.height))
        if (explicitDirect.length > 0) {
          group.x = minX - zonePadX
          group.y = minY - zonePadTop
          group.width = Math.max(group.width, (maxRight - group.x) + zonePadX)
          group.height = Math.max(group.height, (maxBottom - group.y) + zonePadBottom)
        } else {
          group.width = Math.max(group.width, maxRight + zonePadX)
          group.height = Math.max(group.height, maxBottom + zonePadBottom)
          group.x = 0
          group.y = 0
        }
      }
    } else if (!group.explicit) {
      group.x = 0
      group.y = 0
    }
  }

  // Place top-level unpositioned groups without colliding with explicit items
  let maxExplicitBottom = 0
  for (const group of groups) {
    if (group.explicit && (!group.parentId || !groupMap.has(group.parentId))) {
      maxExplicitBottom = Math.max(maxExplicitBottom, group.y + group.height)
    }
  }
  for (const node of sizedNodes) {
    if (node.explicit && !node.groupId) {
      maxExplicitBottom = Math.max(maxExplicitBottom, node.y + node.height)
    }
  }

  let cursorY = maxExplicitBottom > 0 ? maxExplicitBottom + 48 : 0
  const topUnpositionedGroups = groups.filter(g => !g.explicit && (!g.parentId || !groupMap.has(g.parentId)))
  if (topUnpositionedGroups.length > 0) {
    const cols = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(topUnpositionedGroups.length))))
    const prevTopPos = topUnpositionedGroups.map(g => ({ x: g.x ?? 0, y: g.y ?? 0 }))
    const packed = packGrid(topUnpositionedGroups, { startX: 0, startY: cursorY, columns: cols, gapX: 36, gapY: 36 })
    for (let i = 0; i < topUnpositionedGroups.length; i += 1) {
      const group = topUnpositionedGroups[i]
      const dx = group.x - prevTopPos[i].x
      const dy = group.y - prevTopPos[i].y
      group.x = prevTopPos[i].x
      group.y = prevTopPos[i].y
      shiftSubtree(group, dx, dy, groupChildrenMap, groupMemberMap)
    }
    cursorY += packed.height + 44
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
    const packed = packGrid(looseNotes, { startX: 0, startY: cursorY, columns: cols, gapX: 28, gapY: 24 })
    cursorY += packed.height + 40
  }

  // Build obstacles list for collision-aware placement of targetId-attached notes
  const obstacles = [
    ...sizedNodes.map(n => ({ x: n.x, y: n.y, width: n.width, height: n.height })),
    ...sizedNotes
      .filter(n => (n.explicit || !n.targetId) && Number.isFinite(n.x) && Number.isFinite(n.y))
      .map(n => ({ x: n.x, y: n.y, width: n.width, height: n.height })),
  ]
  const nodeMap = new Map(sizedNodes.map(n => [n.id, n]))
  let stripX = 0
  let stripY = cursorY
  if (obstacles.length > 0) {
    stripY = Math.max(stripY, Math.max(...obstacles.map(o => o.y + o.height)) + 40)
  }

  for (const note of sizedNotes) {
    if (note.explicit || !note.targetId) continue
    const target = nodeMap.get(note.targetId) ?? groupMap.get(note.targetId)
    if (!target) {
      note.x = Math.round(stripX)
      note.y = Math.round(stripY)
      stripX += note.width + 24
      obstacles.push({ x: note.x, y: note.y, width: note.width, height: note.height })
      continue
    }
    const candidates = [
      { x: Math.round(target.x + target.width + 24), y: Math.round(target.y) },
      { x: Math.round(target.x - note.width - 24), y: Math.round(target.y) },
      { x: Math.round(target.x), y: Math.round(target.y + target.height + 24) },
      { x: Math.round(target.x), y: Math.round(target.y - note.height - 24) },
    ]
    let placed = false
    for (const pos of candidates) {
      const candidate = { x: pos.x, y: pos.y, width: note.width, height: note.height }
      if (!obstacles.some(obs => rectOverlaps(candidate, obs))) {
        note.x = candidate.x
        note.y = candidate.y
        obstacles.push(candidate)
        placed = true
        break
      }
    }
    if (!placed) {
      note.x = Math.round(stripX)
      note.y = Math.round(stripY)
      stripX += note.width + 24
      obstacles.push({ x: note.x, y: note.y, width: note.width, height: note.height })
    }
  }

  return {
    groups: groups.map(({ explicit, _isGroup, ...rest }) => rest),
    nodes: sizedNodes.map(({ explicit, ...rest }) => rest),
    edges: doc.edges.map(edge => ({ ...edge, points: [] })),
    lifelines: [],
    notes: sizedNotes.map(({ explicit, ...rest }) => rest),
  }
}
