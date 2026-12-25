import { inflateRawSync } from 'node:zlib'
import { boundedText, SAFE_ID_PATTERN } from '@jonge/dsh-canvas-ir'
import { canvasError, finiteInteger, messageOf } from '@jonge/dsh-canvas-kit'
import { measureTextBox } from '@jonge/dsh-canvas-layout'
import {
  LEGACY_DRAWIO_FILLS,
  resolveRoleToken,
  resolveTheme,
  toDrawioEdgeStyle,
  toDrawioGroupStyle,
  toDrawioNodeStyle,
} from '@jonge/dsh-canvas-theme'

export const MAX_XML_BYTES = 4 * 1024 * 1024

const STYLE_PROPERTIES = new Set([
  'fillColor',
  'strokeColor',
  'fontColor',
  'strokeWidth',
  'strokeStyle',
  'fillStyle',
  'dashed',
  'rounded',
  'opacity',
  'fontSize',
  'fontFamily',
  'fontStyle',
  'textAlign',
  'verticalAlign',
  'align',
  'verticalLabelPosition',
  'labelPosition',
  'shape',
  'arcSize',
  'shadow',
  'glass',
  'sketch',
  'fillOpacity',
  'strokeOpacity',
  'spacing',
  'spacingLeft',
  'spacingRight',
  'edgeStyle',
  'startArrow',
  'endArrow',
  'startFill',
  'endFill',
  'startSize',
  'endSize',
  'html',
])

export const DRAWIO_STYLE_PROPERTIES = Object.freeze([...STYLE_PROPERTIES])

function safeCellId(value, name = 'cellId') {
  if (typeof value !== 'string' || !SAFE_ID_PATTERN.test(value)) {
    throw canvasError('invalid-input', `${name} 无效。`, 400)
  }
  return value
}

export function xmlEscape(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function xmlUnescape(value) {
  return String(value)
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
}

function attributesOf(tag) {
  const attributes = new Map()
  const expression = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu
  for (const match of tag.matchAll(expression)) {
    attributes.set(match[1], xmlUnescape(match[2] ?? match[3] ?? ''))
  }
  return attributes
}

function serializeAttribute(name, value) {
  return `${name}="${xmlEscape(value)}"`
}

function replaceAttribute(tag, name, value) {
  const expression = new RegExp(`(\\s${name}\\s*=\\s*)(?:"[^"]*"|'[^']*')`, 'u')
  if (expression.test(tag)) {
    return tag.replace(expression, (_match, prefix) => `${prefix}"${xmlEscape(value)}"`)
  }
  const close = tag.endsWith('/>') ? '/>' : '>'
  return `${tag.slice(0, -close.length)} ${serializeAttribute(name, value)}${close}`
}

export function pageRange(xml, requestedPageId) {
  let pageId = requestedPageId
  for (const match of xml.matchAll(/<diagram\b(?:[^>"']|"[^"]*"|'[^']*')*>/gu)) {
    const attributes = attributesOf(match[0])
    const candidate = attributes.get('id')
    if (pageId === undefined || candidate === pageId) {
      const start = match.index + match[0].length
      const end = xml.indexOf('</diagram>', start)
      if (end < 0) throw canvasError('invalid-diagram', '图稿页面缺少结束标签。', 400)
      if (pageId === undefined) pageId = candidate
      return {
        pageId,
        pageName: attributes.get('name') ?? 'Page-1',
        start,
        end,
      }
    }
  }
  throw canvasError('unknown-page', `图稿中不存在页面 ${requestedPageId ?? ''}。`, 404)
}

export function extractActivePageInfo(xml, requestedPageId) {
  const page = pageRange(normalizeCompressedDiagram(xml), requestedPageId)
  return { pageId: page.pageId, pageName: page.pageName }
}

function normalizedStyle(value, name = 'style') {
  if (value === '') return ''
  const style = boundedText(value, name, 2_048)
  if (style.includes(';') || style.includes('=')) {
    throw canvasError('invalid-style', `${name} 不能包含分号或等号。`, 400)
  }
  return style
}

const CELL_DEFINITION = /<mxCell\b(?:[^>"']|"[^"]*"|'[^']*')*\/>|<mxCell\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/mxCell>|<object\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/object>|<UserObject\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/UserObject>/gu

function definitionInfo(full) {
  const wrapper = /^<(object|UserObject)\b(?:[^>"']|"[^"]*"|'[^']*')*>/u.exec(full)
  if (wrapper !== null) {
    const outer = attributesOf(wrapper[0])
    const innerMatch = /<mxCell\b(?:[^>"']|"[^"]*"|'[^']*')*>/u.exec(full)
    const inner = innerMatch === null ? new Map() : attributesOf(innerMatch[0])
    const id = outer.get('id') ?? inner.get('id')
    return {
      id,
      wrapped: true,
      labelAttribute: 'label',
      edge: inner.get('edge') === '1',
      source: outer.get('source') ?? inner.get('source'),
      target: outer.get('target') ?? inner.get('target'),
      parent: outer.get('parent') ?? inner.get('parent'),
    }
  }
  const outer = attributesOf(full)
  return {
    id: outer.get('id'),
    wrapped: false,
    labelAttribute: 'value',
    edge: outer.get('edge') === '1',
    source: outer.get('source'),
    target: outer.get('target'),
    parent: outer.get('parent'),
  }
}

export function parseDiagramCells(xml, requestedPageId) {
  const normalized = normalizeCompressedDiagram(xml)
  const page = pageRange(normalized, requestedPageId)
  const body = normalized.slice(page.start, page.end)
  return [...body.matchAll(CELL_DEFINITION)].map(match => ({
    full: match[0],
    ...definitionInfo(match[0]),
  })).filter(cell => typeof cell.id === 'string')
}

export function normalizeCompressedDiagram(xml) {
  return xml.replace(/(<diagram\b(?:[^>"']|"[^"]*"|'[^']*')*>)([\s\S]*?)(<\/diagram>)/gu, (full, open, body, close) => {
    const encoded = body.trim()
    if (encoded === '' || encoded.startsWith('<')) return full
    try {
      const uriDecoded = decodeURIComponent(encoded.replace(/\s/gu, ''))
      const inflated = inflateRawSync(Buffer.from(uriDecoded, 'base64'), {
        maxOutputLength: MAX_XML_BYTES,
      }).toString('utf8')
      const decoded = decodeURIComponent(inflated)
      if (!decoded.includes('<mxGraphModel')) throw new Error('missing model')
      return `${open}${decoded}${close}`
    } catch (error) {
      if (error?.code === 'ERR_BUFFER_TOO_LARGE' || /maxOutputLength|larger than/iu.test(messageOf(error))) {
        throw canvasError('invalid-diagram', '压缩页面解码后超过 4 MiB。', 413)
      }
      throw canvasError('unsupported-diagram-encoding', 'draw.io 页面既不是未压缩 XML，也不是可解码的压缩页面。', 400)
    }
  })
}

function groupDepth(group, groupMap, seen = new Set()) {
  if (!group.parentId || !groupMap.has(group.parentId) || seen.has(group.id)) return 0
  seen.add(group.id)
  return 1 + groupDepth(groupMap.get(group.parentId), groupMap, seen)
}

function edgeGeometryXml(edge) {
  const points = Array.isArray(edge.points) ? edge.points : []
  const pointsXml = points.length === 0
    ? ''
    : `<Array as="points">${points.map(p => `<mxPoint x="${Math.round(p.x)}" y="${Math.round(p.y)}"/>`).join('')}</Array>`
  if (edge.freeEdge && edge.startPoint && edge.endPoint) {
    return `<mxGeometry relative="1" as="geometry">`
      + `<mxPoint x="${Math.round(edge.startPoint.x)}" y="${Math.round(edge.startPoint.y)}" as="sourcePoint"/>`
      + `<mxPoint x="${Math.round(edge.endPoint.x)}" y="${Math.round(edge.endPoint.y)}" as="targetPoint"/>`
      + `${pointsXml}</mxGeometry>`
  }
  return `<mxGeometry relative="1" as="geometry">${pointsXml}</mxGeometry>`
}

export function layoutToMxfile(layoutResult, {
  pageId = 'page-1',
  pageName = layoutResult.title ?? 'Page-1',
  visualTheme,
  preserveDrawioPalette = false,
  now = new Date().toISOString(),
} = {}) {
  const resolvedThemeName = visualTheme && visualTheme !== 'auto' ? visualTheme : layoutResult.theme
  const theme = resolveTheme(resolvedThemeName, layoutResult.type)
  const groupMap = new Map((layoutResult.groups ?? []).map(group => [group.id, group]))
  const cells = []

  // 1. Groups sorted shallowest-first so parents precede children
  const sortedGroups = [...(layoutResult.groups ?? [])].sort(
    (a, b) => groupDepth(a, groupMap) - groupDepth(b, groupMap),
  )
  for (const group of sortedGroups) {
    const parent = group.parentId && groupMap.has(group.parentId) ? groupMap.get(group.parentId) : undefined
    const relX = Math.round(group.x - (parent?.x ?? 0))
    const relY = Math.round(group.y - (parent?.y ?? 0))
    const style = toDrawioGroupStyle(theme, group.style ?? '')
    cells.push(
      `<mxCell id="${xmlEscape(group.id)}" value="${xmlEscape(group.label ?? '')}" `
      + `style="${xmlEscape(style)}" vertex="1" connectable="0" parent="${xmlEscape(parent?.id ?? '1')}">`
      + `<mxGeometry x="${relX}" y="${relY}" width="${Math.round(group.width)}" height="${Math.round(group.height)}" as="geometry"/>`
      + `</mxCell>`,
    )
  }

  // 2. Sequence lifelines behind participant heads & message arrows
  for (const lifeline of layoutResult.lifelines ?? []) {
    const style = `endArrow=none;dashed=1;dashPattern=5 5;strokeColor=${theme.lifeline.stroke};`
      + `strokeWidth=${theme.lifeline.strokeWidth};html=1;`
    cells.push(
      `<mxCell id="${xmlEscape(lifeline.id)}" value="" style="${xmlEscape(style)}" edge="1" parent="1">`
      + `<mxGeometry relative="1" as="geometry">`
      + `<mxPoint x="${Math.round(lifeline.x)}" y="${Math.round(lifeline.y1)}" as="sourcePoint"/>`
      + `<mxPoint x="${Math.round(lifeline.x)}" y="${Math.round(lifeline.y2)}" as="targetPoint"/>`
      + `</mxGeometry></mxCell>`,
    )
  }

  // 3. Nodes (group children use group-relative coordinates as required by mxGraph)
  for (const node of layoutResult.nodes ?? []) {
    const parent = node.groupId && groupMap.has(node.groupId) ? groupMap.get(node.groupId) : undefined
    const relX = Math.round(node.x - (parent?.x ?? 0))
    const relY = Math.round(node.y - (parent?.y ?? 0))
    const roleToken = resolveRoleToken(theme.name, node.role, layoutResult.type)
    const style = toDrawioNodeStyle(roleToken, node.style ?? '', { preserveDrawioPalette })
    cells.push(
      `<mxCell id="${xmlEscape(node.id)}" value="${xmlEscape(node.label ?? '')}" `
      + `style="${xmlEscape(style)}" vertex="1" parent="${xmlEscape(parent?.id ?? '1')}">`
      + `<mxGeometry x="${relX}" y="${relY}" width="${Math.round(node.width)}" height="${Math.round(node.height)}" as="geometry"/>`
      + `</mxCell>`,
    )
  }

  // 4. Edges & sequence messages
  for (const edge of layoutResult.edges ?? []) {
    const style = toDrawioEdgeStyle(theme, edge, edge.style ?? '', { preserveDrawioPalette })
    if (edge.freeEdge && edge.startPoint && edge.endPoint) {
      const msgStyle = style
        .replace('edgeStyle=orthogonalEdgeStyle;', edge.kind === 'self' ? 'edgeStyle=orthogonalEdgeStyle;' : '')
      cells.push(
        `<mxCell id="${xmlEscape(edge.id)}" value="${xmlEscape(edge.label ?? '')}" `
        + `style="${xmlEscape(msgStyle)}" edge="1" parent="1">`
        + `${edgeGeometryXml(edge)}</mxCell>`,
      )
    } else {
      cells.push(
        `<mxCell id="${xmlEscape(edge.id)}" value="${xmlEscape(edge.label ?? '')}" `
        + `style="${xmlEscape(style)}" edge="1" parent="1" `
        + `source="${xmlEscape(edge.source)}" target="${xmlEscape(edge.target)}">`
        + `${edgeGeometryXml(edge)}</mxCell>`,
      )
    }
  }

  // 5. Notes / sticky callouts
  for (const note of layoutResult.notes ?? []) {
    const parent = note.groupId && groupMap.has(note.groupId) ? groupMap.get(note.groupId) : undefined
    const relX = Math.round(note.x - (parent?.x ?? 0))
    const relY = Math.round(note.y - (parent?.y ?? 0))
    const roleToken = resolveRoleToken(theme.name, note.role ?? 'sticky', layoutResult.type)
    const style = toDrawioNodeStyle(roleToken, '', { preserveDrawioPalette })
    cells.push(
      `<mxCell id="${xmlEscape(note.id)}" value="${xmlEscape(note.text ?? '')}" `
      + `style="${xmlEscape(style)}" vertex="1" parent="${xmlEscape(parent?.id ?? '1')}">`
      + `<mxGeometry x="${relX}" y="${relY}" width="${Math.round(note.width)}" height="${Math.round(note.height)}" as="geometry"/>`
      + `</mxCell>`,
    )
  }

  const pageWidth = Math.max(1200, Math.round((layoutResult.bounds?.width ?? 1200) + 120))
  const pageHeight = Math.max(800, Math.round((layoutResult.bounds?.height ?? 800) + 120))

  return `<mxfile host="dsh-drawio" modified="${xmlEscape(now)}" agent="dsh-drawio">`
    + `<diagram id="${xmlEscape(pageId)}" name="${xmlEscape(pageName)}">`
    + `<mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" `
    + `connect="1" arrows="1" fold="1" page="0" pageScale="1" pageWidth="${pageWidth}" pageHeight="${pageHeight}" `
    + `background="${xmlEscape(theme.background)}" math="0" shadow="0">`
    + `<root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root>`
    + `</mxGraphModel></diagram></mxfile>`
}

function replaceTagAttribute(full, tagExpression, name, value) {
  const match = tagExpression.exec(full)
  if (match === null) throw canvasError('invalid-diagram', '图元缺少可更新的开始标签。', 400)
  return `${full.slice(0, match.index)}${replaceAttribute(match[0], name, value)}`
    + full.slice(match.index + match[0].length)
}

function updateStyle(raw, changes) {
  const segments = raw.split(';')
  const remaining = new Map(changes)
  const next = segments.map((segment, index) => {
    const equals = segment.indexOf('=')
    if (equals < 0) return segment
    const key = segment.slice(0, equals)
    if (!remaining.has(key)) return segment
    const value = remaining.get(key)
    remaining.delete(key)
    return `${key}=${value}${index === segments.length - 1 && raw.endsWith(';') ? ';' : ''}`
  })
  for (const [key, value] of remaining) {
    if (next.length > 0 && next.at(-1) === '') next.splice(-1, 1)
    next.push(`${key}=${value}`)
  }
  return next.join(';')
}

function normalizeSets(sets) {
  if (!Array.isArray(sets) || sets.length === 0 || sets.length > 32) {
    throw canvasError('invalid-input', 'sets 必须包含 1 至 32 个属性更新。', 400)
  }
  const result = []
  const seen = new Set()
  for (const item of sets) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw canvasError('invalid-input', 'sets 中存在无效更新。', 400)
    }
    const name = typeof item.name === 'string' ? item.name : ''
    if (name !== 'label' && !STYLE_PROPERTIES.has(name)) {
      throw canvasError('unsupported-style', `不支持更新属性 ${name || '(empty)'}。`, 400)
    }
    if (seen.has(name)) throw canvasError('invalid-input', `属性 ${name} 重复。`, 400)
    seen.add(name)
    const value = name === 'label'
      ? boundedText(item.value, 'label', 8_000, { empty: true })
      : normalizedStyle(item.value, name)
    result.push({ name, value })
  }
  return result
}

function normalizeOperations(operations) {
  if (operations === undefined) return []
  if (!Array.isArray(operations) || operations.length > 200) {
    throw canvasError('invalid-input', 'operations 必须是最多 200 个结构变更。', 400)
  }
  return operations.map(operation => {
    if (typeof operation !== 'object' || operation === null || Array.isArray(operation)) {
      throw canvasError('invalid-input', 'operations 中存在无效变更。', 400)
    }
    if (!['add_node', 'add_edge', 'remove_cell'].includes(operation.kind)) {
      throw canvasError('unsupported-operation', '结构变更仅支持 add_node、add_edge 和 remove_cell。', 400)
    }
    return { ...operation }
  })
}

function findAutoNodePosition(body, width, height) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const match of body.matchAll(/<mxGeometry\b(?:[^>"']|"[^"]*"|'[^']*')*>/gu)) {
    const attrs = attributesOf(match[0])
    if (attrs.get('relative') === '1') continue
    const x = Number(attrs.get('x'))
    const y = Number(attrs.get('y'))
    const w = Number(attrs.get('width') ?? 0)
    const h = Number(attrs.get('height') ?? 0)
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x + (Number.isFinite(w) ? w : 0))
    maxY = Math.max(maxY, y + (Number.isFinite(h) ? h : 0))
  }
  if (!Number.isFinite(minX)) return { x: 80, y: 80 }
  if (maxX - minX <= maxY - minY) {
    return { x: Math.round(maxX + 48), y: Math.round(minY) }
  }
  return { x: Math.round(minX), y: Math.round(maxY + 48) }
}

function nodeCellXml(node, existingIds, body, { visualTheme = 'auto', preserveDrawioPalette = false } = {}) {
  const id = safeCellId(node.id, 'node.id')
  if (id === '0' || id === '1' || existingIds.has(id)) {
    throw canvasError('duplicate-cell', `图元 ID ${id} 已存在或保留了根 ID。`, 409)
  }
  const label = boundedText(node.label ?? '', 'node.label', 8_000, { empty: true })
  const role = node.role ?? 'process'
  const roleToken = resolveRoleToken(visualTheme, role)
  const measured = measureTextBox(label, { fontSize: roleToken.fontSize, role })
  const width = node.width === undefined
    ? measured.width
    : finiteInteger(node.width, `${id}.width`, { minimum: 1, maximum: 100_000 })
  const height = node.height === undefined
    ? measured.height
    : finiteInteger(node.height, `${id}.height`, { minimum: 1, maximum: 100_000 })
  let parent = '1'
  const requestedParent = node.groupId ?? node.parentId
  if (requestedParent !== undefined && requestedParent !== null && requestedParent !== '') {
    const safeParent = safeCellId(requestedParent, `${id}.groupId`)
    if (!existingIds.has(safeParent)) {
      throw canvasError('unknown-parent', `节点 ${id} 指定的父分组 ${safeParent} 不存在。`, 404)
    }
    parent = safeParent
  }
  const autoPos = (node.x === undefined || node.y === undefined)
    ? (parent !== '1' ? { x: 28, y: 48 } : findAutoNodePosition(body, width, height))
    : undefined
  const x = node.x === undefined
    ? autoPos.x
    : finiteInteger(node.x, `${id}.x`, { minimum: -1_000_000, maximum: 1_000_000 })
  const y = node.y === undefined
    ? autoPos.y
    : finiteInteger(node.y, `${id}.y`, { minimum: -1_000_000, maximum: 1_000_000 })
  const style = toDrawioNodeStyle(roleToken, node.style ?? '', { preserveDrawioPalette })
  return `<mxCell id="${xmlEscape(id)}" value="${xmlEscape(label)}" style="${xmlEscape(style)}" `
    + `vertex="1" parent="${xmlEscape(parent)}"><mxGeometry x="${x}" y="${y}" width="${width}" height="${height}" as="geometry"/></mxCell>`
}

function edgeCellXml(edge, existingIds, { visualTheme = 'auto', preserveDrawioPalette = false } = {}) {
  const id = safeCellId(edge.id, 'edge.id')
  const source = safeCellId(edge.source, `${id}.source`)
  const target = safeCellId(edge.target, `${id}.target`)
  if (id === '0' || id === '1' || existingIds.has(id)) {
    throw canvasError('duplicate-cell', `连线 ID ${id} 已存在或保留了根 ID。`, 409)
  }
  if (!existingIds.has(source) || !existingIds.has(target)) {
    throw canvasError('unknown-endpoint', `连线 ${id} 的 source 或 target 不存在。`, 404)
  }
  const label = boundedText(edge.label ?? '', `${id}.label`, 8_000, { empty: true })
  const theme = resolveTheme(visualTheme)
  const style = toDrawioEdgeStyle(theme, edge, edge.style ?? '', { preserveDrawioPalette })
  return `<mxCell id="${xmlEscape(id)}" value="${xmlEscape(label)}" style="${xmlEscape(style)}" `
    + `edge="1" parent="1" source="${xmlEscape(source)}" target="${xmlEscape(target)}">`
    + '<mxGeometry relative="1" as="geometry"/></mxCell>'
}

function definitions(body) {
  return [...body.matchAll(CELL_DEFINITION)].map(match => ({
    full: match[0],
    ...definitionInfo(match[0]),
  })).filter(definition => typeof definition.id === 'string')
}

export function updateDiagramCells(xml, {
  pageId,
  cellIds = [],
  sets = [],
  operations = [],
  visualTheme = 'auto',
  preserveDrawioPalette = false,
}) {
  if (typeof xml !== 'string' || xml === '' || Buffer.byteLength(xml, 'utf8') > MAX_XML_BYTES) {
    throw canvasError('invalid-diagram', '图稿 XML 为空或超过 4 MiB。', 400)
  }
  if (!Array.isArray(cellIds) || cellIds.length > 200) {
    throw canvasError('invalid-input', 'cellIds 必须是最多 200 个图元。', 400)
  }
  if (!Array.isArray(sets) || sets.length > 32) {
    throw canvasError('invalid-input', 'sets 必须是属性更新数组。', 400)
  }
  const normalizedOperations = normalizeOperations(operations)
  if (cellIds.length === 0 && sets.length === 0 && normalizedOperations.length === 0) {
    throw canvasError('invalid-input', 'drawio_edit 需要 sets 或 operations。', 400)
  }
  const normalizedXml = normalizeCompressedDiagram(xml)
  if (Buffer.byteLength(normalizedXml, 'utf8') > MAX_XML_BYTES) {
    throw canvasError('invalid-diagram', '解码后的图稿 XML 超过 4 MiB。', 400)
  }
  const page = pageRange(normalizedXml, pageId)
  let next = normalizedXml.slice(page.start, page.end)
  const currentIds = new Set(definitions(next).map(cell => cell.id))

  if (cellIds.length > 0) {
    const targets = new Set(cellIds.map((id, index) => safeCellId(id, `cellIds[${index}]`)))
    if (targets.has('0') || targets.has('1')) {
      throw canvasError('protected-cell', '不能修改 draw.io 根图元。', 400)
    }
    const normalized = normalizeSets(sets)
    const found = new Set()
    next = next.replace(CELL_DEFINITION, full => {
      const info = definitionInfo(full)
      if (info.id === undefined || !targets.has(info.id)) return full
      found.add(info.id)
      let changed = full
      const label = normalized.find(item => item.name === 'label')
      if (label !== undefined) {
        changed = replaceTagAttribute(
          changed,
          info.wrapped ? /^<(?:object|UserObject)\b[^>]*>/u : /^<mxCell\b[^>]*>/u,
          info.labelAttribute,
          label.value,
        )
      }
      let styleChanges = normalized.filter(item => item.name !== 'label')
      if (!preserveDrawioPalette) {
        const fillChange = styleChanges.find(item => item.name === 'fillColor')
        const replacement = fillChange
          ? LEGACY_DRAWIO_FILLS.get(fillChange.value.toLowerCase())
          : undefined
        if (replacement) {
          const present = new Set(styleChanges.map(item => item.name))
          styleChanges = styleChanges.map(item => (
            item.name === 'fillColor' ? { ...item, value: replacement[0] } : item
          ))
          if (!present.has('strokeColor')) {
            styleChanges.push({ name: 'strokeColor', value: replacement[1] })
          }
          if (!present.has('fontColor')) {
            styleChanges.push({ name: 'fontColor', value: replacement[2] })
          }
        }
      }
      if (styleChanges.length > 0) {
        const inner = /<mxCell\b(?:[^>"']|"[^"]*"|'[^']*')*>/u.exec(changed)?.[0] ?? changed
        const rawStyle = attributesOf(inner).get('style') ?? ''
        changed = replaceTagAttribute(
          changed,
          /<mxCell\b(?:[^>"']|"[^"]*"|'[^']*')*>/u,
          'style',
          updateStyle(rawStyle, styleChanges.map(item => [item.name, item.value])),
        )
      }
      return changed
    })
    const missing = [...targets].filter(id => !found.has(id))
    if (missing.length > 0) {
      throw canvasError('unknown-cell', `当前页面不存在图元：${missing.join(', ')}。`, 404, { cellIds: missing })
    }
  } else if (sets.length > 0) {
    throw canvasError('invalid-input', '提供 sets 时必须同时提供 cellIds。', 400)
  }

  for (const operation of normalizedOperations) {
    if (operation.kind === 'add_node') {
      const xmlSnippet = nodeCellXml(operation, currentIds, next, { visualTheme, preserveDrawioPalette })
      currentIds.add(operation.id)
      const close = next.lastIndexOf('</root>')
      if (close < 0) throw canvasError('invalid-diagram', '当前页面缺少根节点。', 400)
      next = `${next.slice(0, close)}${xmlSnippet}${next.slice(close)}`
      continue
    }
    if (operation.kind === 'add_edge') {
      const xmlSnippet = edgeCellXml(operation, currentIds, { visualTheme, preserveDrawioPalette })
      currentIds.add(operation.id)
      const close = next.lastIndexOf('</root>')
      if (close < 0) throw canvasError('invalid-diagram', '当前页面缺少根节点。', 400)
      next = `${next.slice(0, close)}${xmlSnippet}${next.slice(close)}`
      continue
    }
    const removeId = safeCellId(operation.id, 'remove_cell.id')
    if (removeId === '0' || removeId === '1' || !currentIds.has(removeId)) {
      throw canvasError('unknown-cell', `当前页面不存在要删除的图元 ${removeId}。`, 404)
    }
    const removed = new Set([removeId])
    let changed = true
    while (changed) {
      changed = false
      for (const definition of definitions(next)) {
        if (!removed.has(definition.id)
          && (removed.has(definition.parent)
            || (definition.edge
              && (removed.has(definition.source) || removed.has(definition.target))))) {
          removed.add(definition.id)
          changed = true
        }
      }
    }
    next = next.replace(CELL_DEFINITION, full => {
      const info = definitionInfo(full)
      return removed.has(info.id) ? '' : full
    })
    for (const id of removed) currentIds.delete(id)
  }

  for (const definition of definitions(next)) {
    for (const [name, value] of [
      ['parent', definition.parent],
      ...(definition.edge ? [['source', definition.source], ['target', definition.target]] : []),
    ]) {
      if (value === undefined || value === '0' || value === '1') continue
      if (!currentIds.has(value)) {
        throw canvasError(
          'dangling-reference',
          `图元 ${definition.id} 的 ${name} 引用了不存在的图元 ${value}。`,
          409,
          { cellId: definition.id, reference: name, target: value },
        )
      }
    }
  }

  return {
    xml: `${normalizedXml.slice(0, page.start)}${next}${normalizedXml.slice(page.end)}`,
    pageId: page.pageId,
    pageName: page.pageName,
  }
}
