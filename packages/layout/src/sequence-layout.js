import { estimateLineWidth, measureTextBox } from './metrics.js'

export function layoutSequence(doc, theme) {
  const count = doc.participants.length
  const headY = 24
  const headBoxes = doc.participants.map(participant => {
    const token = theme.roles[participant.role] ?? theme.roles.service
    const measured = measureTextBox(participant.label, {
      fontSize: token.fontSize,
      paddingX: 20,
      paddingY: 12,
      minWidth: 126,
      minHeight: 50,
      maxWidth: 220,
      role: participant.role,
    })
    return { participant, width: measured.width, height: measured.height }
  })
  const headHeight = Math.max(54, ...headBoxes.map(b => b.height))

  const indexOf = new Map(doc.participants.map((p, idx) => [p.id, idx]))
  const gaps = new Array(Math.max(0, count - 1)).fill(110)
  const SELF_LOOP_W = 54

  const maxLabelLineWidth = text => {
    const lines = String(text ?? '').split(/\r?\n/u)
    return lines.reduce((max, line) => Math.max(max, estimateLineWidth(line, theme.edge.fontSize)), 0)
  }

  for (let i = 0; i < count - 1; i += 1) {
    const minPairGap = Math.ceil((headBoxes[i].width + headBoxes[i + 1].width) / 2 + 44)
    gaps[i] = Math.max(gaps[i], minPairGap)
  }

  for (const msg of doc.messages) {
    const fi = indexOf.get(msg.from)
    const ti = indexOf.get(msg.to)
    if (fi === undefined || ti === undefined) continue
    const labelW = maxLabelLineWidth(msg.label)
    if (fi === ti || msg.kind === 'self') {
      if (fi < count - 1) {
        const needed = Math.ceil(SELF_LOOP_W + labelW + 40)
        gaps[fi] = Math.max(gaps[fi], needed)
      }
      continue
    }
    const left = Math.min(fi, ti)
    const right = Math.max(fi, ti)
    const labelNeeded = labelW + 56
    const currentSpan = gaps.slice(left, right).reduce((sum, g) => sum + g, 0)
    if (labelNeeded > currentSpan) {
      const add = Math.ceil((labelNeeded - currentSpan) / (right - left))
      for (let i = left; i < right; i += 1) gaps[i] += add
    }
  }

  const centers = []
  let cursor = Math.ceil(headBoxes[0].width / 2)
  centers.push(cursor)
  for (let i = 0; i < count - 1; i += 1) {
    cursor += gaps[i]
    centers.push(cursor)
  }

  const nodes = headBoxes.map((box, idx) => ({
    id: box.participant.id,
    label: box.participant.label,
    role: box.participant.role,
    x: Math.round(centers[idx] - box.width / 2),
    y: headY,
    width: box.width,
    height: headHeight,
  }))

  const centerMap = new Map(doc.participants.map((p, idx) => [p.id, centers[idx]]))
  const messageStartY = headY + headHeight + 48
  const messageYs = []
  let y = messageStartY

  const edges = doc.messages.map(msg => {
    const fx = centerMap.get(msg.from)
    const tx = centerMap.get(msg.to)
    const isSelf = msg.from === msg.to || msg.kind === 'self'
    if (isSelf) {
      const loopW = SELF_LOOP_W
      const loopH = 34
      const startPoint = { x: fx, y }
      const endPoint = { x: fx, y: y + loopH }
      const points = [
        { x: fx + loopW, y },
        { x: fx + loopW, y: y + loopH },
      ]
      messageYs.push({ id: msg.id, groupId: msg.groupId, top: y - 16, bottom: y + loopH + 16, fx, tx: fx + loopW })
      y += loopH + 46
      return {
        id: msg.id,
        source: msg.from,
        target: msg.to,
        label: msg.label,
        kind: 'self',
        lineStyle: 'solid',
        startPoint,
        endPoint,
        points,
        freeEdge: true,
      }
    }
    const startPoint = { x: fx, y }
    const endPoint = { x: tx, y }
    messageYs.push({ id: msg.id, groupId: msg.groupId, top: y - 22, bottom: y + 18, fx, tx })
    y += 58
    return {
      id: msg.id,
      source: msg.from,
      target: msg.to,
      label: msg.label,
      kind: msg.kind,
      lineStyle: msg.kind === 'reply' ? 'dashed' : 'solid',
      startPoint,
      endPoint,
      points: [],
      freeEdge: true,
    }
  })

  const lifelineBottom = Math.max(messageStartY + 100, y + 16)
  const lifelines = doc.participants.map((participant, idx) => ({
    id: `lifeline-${participant.id}`,
    participantId: participant.id,
    x: centers[idx],
    y1: headY + headHeight,
    y2: lifelineBottom,
  }))

  const groups = doc.groups.map(group => {
    const members = messageYs.filter(m => m.groupId === group.id)
    if (members.length === 0) {
      return {
        ...group,
        x: Math.max(0, centers[0] - 80),
        y: headY + headHeight + 24,
        width: (centers.at(-1) - centers[0]) + 160,
        height: 90,
      }
    }
    const minX = Math.min(...members.map(m => Math.min(m.fx, m.tx))) - 46
    const maxX = Math.max(...members.map(m => Math.max(m.fx, m.tx))) + 46
    const minY = Math.min(...members.map(m => m.top)) - 26
    const maxY = Math.max(...members.map(m => m.bottom)) + 16
    return {
      ...group,
      x: Math.round(minX),
      y: Math.round(minY),
      width: Math.round(maxX - minX),
      height: Math.round(maxY - minY),
    }
  })

  return { groups, nodes, edges, lifelines }
}
