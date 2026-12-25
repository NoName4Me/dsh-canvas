export const IR_VERSION = 1

export const DIAGRAM_TYPES = Object.freeze([
  'flowchart',
  'architecture',
  'sequence',
  'mindmap',
  'whiteboard',
])

export const NODE_ROLES = Object.freeze([
  'start',
  'end',
  'process',
  'decision',
  'outcome',
  'warning',
  'note',
  'service',
  'storage',
  'queue',
  'client',
  'gateway',
  'external',
  'actor',
  'topic',
  'subtopic',
  'sticky',
  'frame',
])

export const DIRECTIONS = Object.freeze(['TB', 'LR', 'BT', 'RL'])

export const EDGE_LINE_STYLES = Object.freeze(['solid', 'dashed', 'dotted'])

export const MESSAGE_KINDS = Object.freeze(['sync', 'async', 'reply', 'self'])

export const VISUAL_THEMES = Object.freeze(['auto', 'editorial', 'technical', 'warm', 'monochrome'])

export const SAFE_ID_PATTERN = /^[A-Za-z0-9_.:@-]{1,512}$/u

const DIAGRAM_TYPE_SET = new Set(DIAGRAM_TYPES)
const NODE_ROLE_SET = new Set(NODE_ROLES)
const DIRECTION_SET = new Set(DIRECTIONS)
const EDGE_LINE_STYLE_SET = new Set(EDGE_LINE_STYLES)
const MESSAGE_KIND_SET = new Set(MESSAGE_KINDS)
const VISUAL_THEME_SET = new Set(VISUAL_THEMES)

function irError(code, message, status = 400, details) {
  return Object.assign(new Error(message), { code, status, details })
}

export function boundedText(value, name, maximum = 2_000, { empty = false } = {}) {
  if (typeof value !== 'string') {
    throw irError('invalid-input', `${name} 必须是字符串。`)
  }
  const text = value.trim()
  if ((!empty && text === '') || text.length > maximum
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text)) {
    throw irError('invalid-input', `${name} 长度或字符无效。`)
  }
  return text
}

export function assertSafeId(value, name = 'id') {
  if (typeof value !== 'string' || !SAFE_ID_PATTERN.test(value)) {
    throw irError('invalid-id', `${name} 必须是 1 至 512 个安全字符（字母、数字、_.:@-）。`)
  }
  return value
}

function optionalFiniteNumber(value, name) {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw irError('invalid-input', `${name} 必须是有限数字。`)
  }
  return value
}

function optionalPositiveNumber(value, name) {
  const num = optionalFiniteNumber(value, name)
  if (num !== undefined && num <= 0) {
    throw irError('invalid-input', `${name} 必须大于 0。`)
  }
  return num
}

export function inferNodeRole(input = {}, diagramType = 'flowchart') {
  if (typeof input.role === 'string' && NODE_ROLE_SET.has(input.role)) {
    return input.role
  }
  const label = String(input.label ?? input.text ?? '').trim()
  if (diagramType === 'sequence') {
    if (/用户|客户|终端|浏览器|user|client|actor/iu.test(label)) return 'actor'
    if (/数据库|存储|缓存|db|database|redis|mysql|postgres|s3|storage/iu.test(label)) return 'storage'
    if (/队列|消息|kafka|rabbit|mq|queue|bus/iu.test(label)) return 'queue'
    if (/网关|gateway|ingress|cdn|lb/iu.test(label)) return 'gateway'
    if (/第三方|外部|external|stripe|oauth/iu.test(label)) return 'external'
    return 'service'
  }
  if (diagramType === 'mindmap') {
    return input.parentId ? 'subtopic' : 'topic'
  }
  if (diagramType === 'whiteboard') {
    if (/说明|备注|批注|note|todo|想法/iu.test(label)) return 'sticky'
    return 'process'
  }
  if (diagramType === 'architecture') {
    if (/用户|客户端|前端|app|web|browser|client/iu.test(label)) return 'client'
    if (/网关|代理|路由|gateway|ingress|nginx|bff/iu.test(label)) return 'gateway'
    if (/数据库|存储|缓存|对象|db|database|postgres|mysql|redis|mongo|s3|storage/iu.test(label)) return 'storage'
    if (/队列|事件|消息|kafka|rabbit|sqs|mq|queue|topic/iu.test(label)) return 'queue'
    if (/第三方|外部|支付|external|vendor|saas/iu.test(label)) return 'external'
    if (/说明|备注|note/iu.test(label)) return 'note'
    return 'service'
  }
  if (/^(?:开始|起点|输入)|^(?:start|begin)\b/iu.test(label)) return 'start'
  if (/^(?:结束|终点|完成|项目落地)|^(?:end|finish|done)\b/iu.test(label)) return 'end'
  if (/是否|能否|可否|判断|决策|卡口|\?|？|\bdecision\b|\bif\b/iu.test(label)) return 'decision'
  if (/通过|完成|成功|归档|落地|approved|success|passed/iu.test(label)) return 'outcome'
  if (/退回|驳回|失败|终止|异常|放弃|error|fail|reject|warning/iu.test(label)) return 'warning'
  if (/说明|备注|图例|note|comment/iu.test(label)) return 'note'
  return 'process'
}

function defaultDirectionFor(type) {
  if (type === 'architecture' || type === 'mindmap') return 'LR'
  return 'TB'
}

function normalizeGroup(raw, index) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw irError('invalid-input', `groups[${index}] 必须是对象。`)
  }
  const id = assertSafeId(raw.id, `groups[${index}].id`)
  const label = boundedText(raw.label ?? '', `groups[${index}].label`, 200, { empty: true })
  const group = {
    id,
    label,
    role: typeof raw.role === 'string' && NODE_ROLE_SET.has(raw.role) ? raw.role : 'frame',
  }
  if (raw.parentId !== undefined && raw.parentId !== null && raw.parentId !== '') {
    group.parentId = assertSafeId(raw.parentId, `groups[${index}].parentId`)
  }
  if (raw.style !== undefined && raw.style !== '') {
    group.style = boundedText(raw.style, `groups[${index}].style`, 2_048, { empty: true })
  }
  const x = optionalFiniteNumber(raw.x, `groups[${index}].x`)
  const y = optionalFiniteNumber(raw.y, `groups[${index}].y`)
  const width = optionalPositiveNumber(raw.width, `groups[${index}].width`)
  const height = optionalPositiveNumber(raw.height, `groups[${index}].height`)
  if (x !== undefined) group.x = x
  if (y !== undefined) group.y = y
  if (width !== undefined) group.width = width
  if (height !== undefined) group.height = height
  return group
}

function normalizeNode(raw, index, diagramType) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw irError('invalid-input', `nodes[${index}] 必须是对象。`)
  }
  const id = assertSafeId(raw.id, `nodes[${index}].id`)
  const label = boundedText(raw.label, `nodes[${index}].label`, 500)
  const node = {
    id,
    label,
    role: inferNodeRole({ ...raw, label }, diagramType),
  }
  if (raw.groupId !== undefined && raw.groupId !== null && raw.groupId !== '') {
    node.groupId = assertSafeId(raw.groupId, `nodes[${index}].groupId`)
  }
  if (raw.parentId !== undefined && raw.parentId !== null && raw.parentId !== '') {
    node.parentId = assertSafeId(raw.parentId, `nodes[${index}].parentId`)
  }
  const x = optionalFiniteNumber(raw.x, `nodes[${index}].x`)
  const y = optionalFiniteNumber(raw.y, `nodes[${index}].y`)
  const width = optionalPositiveNumber(raw.width, `nodes[${index}].width`)
  const height = optionalPositiveNumber(raw.height, `nodes[${index}].height`)
  if (x !== undefined) node.x = x
  if (y !== undefined) node.y = y
  if (width !== undefined) node.width = width
  if (height !== undefined) node.height = height
  if (raw.style !== undefined && raw.style !== '') {
    node.style = boundedText(raw.style, `nodes[${index}].style`, 2_048, { empty: true })
  }
  if (raw.metadata !== undefined) {
    if (typeof raw.metadata !== 'object' || raw.metadata === null || Array.isArray(raw.metadata)) {
      throw irError('invalid-input', `nodes[${index}].metadata 必须是对象。`)
    }
    node.metadata = raw.metadata
  }
  return node
}

function normalizeEdge(raw, index) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw irError('invalid-input', `edges[${index}] 必须是对象。`)
  }
  const id = assertSafeId(raw.id, `edges[${index}].id`)
  const source = assertSafeId(raw.source, `edges[${index}].source`)
  const target = assertSafeId(raw.target, `edges[${index}].target`)
  const edge = {
    id,
    source,
    target,
    lineStyle: EDGE_LINE_STYLE_SET.has(raw.lineStyle) ? raw.lineStyle : 'solid',
    bidirectional: raw.bidirectional === true,
  }
  if (raw.label !== undefined && raw.label !== null && raw.label !== '') {
    edge.label = boundedText(raw.label, `edges[${index}].label`, 200, { empty: true })
  }
  if (raw.kind !== undefined && raw.kind !== '') {
    edge.kind = boundedText(raw.kind, `edges[${index}].kind`, 64, { empty: true })
  }
  if (raw.style !== undefined && raw.style !== '') {
    edge.style = boundedText(raw.style, `edges[${index}].style`, 2_048, { empty: true })
  }
  return edge
}

function normalizeParticipant(raw, index) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw irError('invalid-input', `participants[${index}] 必须是对象。`)
  }
  const id = assertSafeId(raw.id, `participants[${index}].id`)
  const label = boundedText(raw.label, `participants[${index}].label`, 200)
  return {
    id,
    label,
    role: inferNodeRole({ ...raw, label }, 'sequence'),
  }
}

function normalizeMessage(raw, index) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw irError('invalid-input', `messages[${index}] 必须是对象。`)
  }
  const id = assertSafeId(raw.id, `messages[${index}].id`)
  const from = assertSafeId(raw.from, `messages[${index}].from`)
  const to = assertSafeId(raw.to, `messages[${index}].to`)
  const label = boundedText(raw.label ?? '', `messages[${index}].label`, 240, { empty: true })
  let kind = raw.kind
  if (!MESSAGE_KIND_SET.has(kind)) {
    kind = from === to ? 'self' : 'sync'
  }
  if (from === to) kind = 'self'
  const message = { id, from, to, label, kind }
  if (raw.groupId !== undefined && raw.groupId !== null && raw.groupId !== '') {
    message.groupId = assertSafeId(raw.groupId, `messages[${index}].groupId`)
  }
  return message
}

function normalizeNote(raw, index) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw irError('invalid-input', `notes[${index}] 必须是对象。`)
  }
  const id = assertSafeId(raw.id, `notes[${index}].id`)
  const text = boundedText(raw.text ?? raw.label, `notes[${index}].text`, 1_000)
  const note = {
    id,
    text,
    role: typeof raw.role === 'string' && NODE_ROLE_SET.has(raw.role) ? raw.role : 'sticky',
  }
  if (raw.targetId !== undefined && raw.targetId !== null && raw.targetId !== '') {
    note.targetId = assertSafeId(raw.targetId, `notes[${index}].targetId`)
  }
  if (raw.groupId !== undefined && raw.groupId !== null && raw.groupId !== '') {
    note.groupId = assertSafeId(raw.groupId, `notes[${index}].groupId`)
  }
  const x = optionalFiniteNumber(raw.x, `notes[${index}].x`)
  const y = optionalFiniteNumber(raw.y, `notes[${index}].y`)
  const width = optionalPositiveNumber(raw.width, `notes[${index}].width`)
  const height = optionalPositiveNumber(raw.height, `notes[${index}].height`)
  if (x !== undefined) note.x = x
  if (y !== undefined) note.y = y
  if (width !== undefined) note.width = width
  if (height !== undefined) note.height = height
  return note
}

function assertNoParentCycle(items, key, label) {
  const map = new Map(items.map(item => [item.id, item[key]]))
  for (const item of items) {
    const seen = new Set([item.id])
    let current = item[key]
    while (current !== undefined) {
      if (seen.has(current)) {
        throw irError('parent-cycle', `${label} 存在循环引用：${item.id} -> ${current}。`)
      }
      seen.add(current)
      current = map.get(current)
    }
  }
}

export function validateDiagram(doc) {
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) {
    throw irError('invalid-diagram', '图表 IR 必须是对象。')
  }
  if (!DIAGRAM_TYPE_SET.has(doc.type)) {
    throw irError('invalid-diagram-type', `不支持的图表类型：${String(doc.type)}。`)
  }
  const globalIds = new Set()
  const claimId = (id, kind) => {
    if (globalIds.has(id)) {
      throw irError('duplicate-id', `存在重复图元 ID（${kind}）：${id}。`)
    }
    globalIds.add(id)
  }

  const groupIds = new Set()
  for (const group of doc.groups) {
    claimId(group.id, 'group')
    groupIds.add(group.id)
  }
  const nodeIds = new Set()
  for (const node of doc.nodes) {
    claimId(node.id, 'node')
    nodeIds.add(node.id)
  }
  const participantIds = new Set()
  for (const participant of doc.participants) {
    claimId(participant.id, 'participant')
    participantIds.add(participant.id)
  }
  for (const note of doc.notes) {
    claimId(note.id, 'note')
  }

  const edgeIds = new Set()
  for (const edge of doc.edges) {
    if (edgeIds.has(edge.id) || globalIds.has(edge.id)) {
      throw irError('duplicate-id', `存在重复连线 ID：${edge.id}。`)
    }
    edgeIds.add(edge.id)
  }
  const messageIds = new Set()
  for (const message of doc.messages) {
    if (messageIds.has(message.id) || globalIds.has(message.id)) {
      throw irError('duplicate-id', `存在重复消息 ID：${message.id}。`)
    }
    messageIds.add(message.id)
  }

  for (const group of doc.groups) {
    if (group.parentId !== undefined && !groupIds.has(group.parentId)) {
      throw irError('unknown-reference', `分组 ${group.id} 的 parentId 不存在：${group.parentId}。`)
    }
  }
  assertNoParentCycle(doc.groups, 'parentId', 'groups')

  for (const node of doc.nodes) {
    if (node.groupId !== undefined && !groupIds.has(node.groupId)) {
      throw irError('unknown-reference', `节点 ${node.id} 的 groupId 不存在：${node.groupId}。`)
    }
    if (node.parentId !== undefined && !nodeIds.has(node.parentId)) {
      throw irError('unknown-reference', `节点 ${node.id} 的 parentId 不存在：${node.parentId}。`)
    }
  }
  assertNoParentCycle(doc.nodes, 'parentId', 'nodes')

  for (const edge of doc.edges) {
    if (!nodeIds.has(edge.source) && !groupIds.has(edge.source)) {
      throw irError('unknown-reference', `连线 ${edge.id} 的 source 不存在：${edge.source}。`)
    }
    if (!nodeIds.has(edge.target) && !groupIds.has(edge.target)) {
      throw irError('unknown-reference', `连线 ${edge.id} 的 target 不存在：${edge.target}。`)
    }
  }

  for (const message of doc.messages) {
    if (!participantIds.has(message.from)) {
      throw irError('unknown-reference', `消息 ${message.id} 的 from 不存在：${message.from}。`)
    }
    if (!participantIds.has(message.to)) {
      throw irError('unknown-reference', `消息 ${message.id} 的 to 不存在：${message.to}。`)
    }
    if (message.groupId !== undefined && !groupIds.has(message.groupId)) {
      throw irError('unknown-reference', `消息 ${message.id} 的 groupId 不存在：${message.groupId}。`)
    }
  }

  for (const note of doc.notes) {
    if (note.targetId !== undefined
      && !nodeIds.has(note.targetId)
      && !groupIds.has(note.targetId)
      && !participantIds.has(note.targetId)) {
      throw irError('unknown-reference', `批注 ${note.id} 的 targetId 不存在：${note.targetId}。`)
    }
    if (note.groupId !== undefined && !groupIds.has(note.groupId)) {
      throw irError('unknown-reference', `批注 ${note.id} 的 groupId 不存在：${note.groupId}。`)
    }
  }

  if (doc.type === 'sequence') {
    if (doc.participants.length === 0) {
      throw irError('invalid-diagram', '时序图至少需要 1 个 participants。')
    }
  } else if (doc.type === 'whiteboard') {
    if (doc.nodes.length === 0 && doc.groups.length === 0 && doc.notes.length === 0) {
      throw irError('invalid-diagram', '白板至少需要 1 个节点、分组或便签。')
    }
  } else if (doc.nodes.length === 0) {
    throw irError('invalid-diagram', `${doc.type} 至少需要 1 个 nodes。`)
  }

  return doc
}

export function normalizeDiagram(input) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw irError('invalid-input', '图表定义必须是对象。')
  }
  const type = input.type ?? input.diagramType ?? 'flowchart'
  if (!DIAGRAM_TYPE_SET.has(type)) {
    throw irError('invalid-diagram-type', `type 必须是 ${DIAGRAM_TYPES.join('、')} 之一。`)
  }
  const title = boundedText(input.title, 'title', 200)
  const description = input.description === undefined || input.description === ''
    ? ''
    : boundedText(input.description, 'description', 4_000, { empty: true })
  const rawTheme = typeof input.theme === 'string' && input.theme !== ''
    ? input.theme
    : (typeof input.visualTheme === 'string' && input.visualTheme !== '' ? input.visualTheme : 'auto')
  if (!VISUAL_THEME_SET.has(rawTheme)) {
    throw irError('invalid-visual-theme', `theme 必须是 ${VISUAL_THEMES.join('、')} 之一。`)
  }
  const theme = rawTheme
  const direction = DIRECTION_SET.has(input.direction)
    ? input.direction
    : defaultDirectionFor(type)

  const groups = (Array.isArray(input.groups) ? input.groups : []).map(normalizeGroup)
  const nodes = (Array.isArray(input.nodes) ? input.nodes : []).map((node, idx) => normalizeNode(node, idx, type))
  const edges = (Array.isArray(input.edges) ? input.edges : []).map(normalizeEdge)
  const participants = (Array.isArray(input.participants) ? input.participants : []).map(normalizeParticipant)
  const messages = (Array.isArray(input.messages) ? input.messages : []).map(normalizeMessage)
  const notes = (Array.isArray(input.notes) ? input.notes : []).map(normalizeNote)

  const doc = {
    version: IR_VERSION,
    type,
    title,
    description,
    theme,
    direction,
    groups,
    nodes,
    edges,
    participants,
    messages,
    notes,
  }
  return validateDiagram(doc)
}
