export const THEME_NAMES = Object.freeze(['editorial', 'technical', 'warm', 'monochrome'])

export const LEGACY_DRAWIO_FILLS = new Map([
  ['#dae8fc', ['#F4F7FA', '#7790A8', '#24384B']],
  ['#d5e8d4', ['#F3F7F2', '#7C9A7F', '#263A2A']],
  ['#e1d5e7', ['#F6F2F7', '#8E7A97', '#392C3D']],
  ['#fff2cc', ['#FBF6E9', '#B3985E', '#483A20']],
  ['#f8cecc', ['#FCF1EE', '#BE7F73', '#512E28']],
])

function token(fill, stroke, text, shape = 'rect', opts = {}) {
  return Object.freeze({
    fill,
    stroke,
    text,
    shape,
    dashed: opts.dashed === true,
    bold: opts.bold === true,
    fontSize: opts.fontSize ?? 14,
    strokeWidth: opts.strokeWidth ?? 1.25,
    roundness: opts.roundness ?? (shape === 'pill' ? 'pill' : shape === 'rect' ? 'rounded' : 'none'),
  })
}

export const THEMES = Object.freeze({
  editorial: Object.freeze({
    name: 'editorial',
    background: '#FAFAF8',
    gridColor: '#E7E5E0',
    group: Object.freeze({
      fill: '#F3F2EE',
      stroke: '#C7C2B9',
      text: '#44403C',
      dashed: true,
      strokeWidth: 1.2,
      fontSize: 13,
    }),
    edge: Object.freeze({
      stroke: '#7C746C',
      text: '#57534E',
      labelBackground: '#FAFAF8',
      fontSize: 12,
      strokeWidth: 1.35,
    }),
    lifeline: Object.freeze({
      stroke: '#A8A29E',
      strokeWidth: 1.1,
      dashed: true,
    }),
    roles: Object.freeze({
      start: token('#1F2933', '#1F2933', '#FFFFFF', 'pill', { bold: true }),
      end: token('#1F2933', '#1F2933', '#FFFFFF', 'pill', { bold: true }),
      process: token('#FFFDF8', '#A8A29E', '#1C1917', 'rect'),
      decision: token('#FFF7E5', '#B99A5B', '#3F321D', 'diamond'),
      outcome: token('#F1F7F4', '#78978A', '#1F3B31', 'rect'),
      warning: token('#FFF4F0', '#C47C6B', '#5B2C24', 'rect'),
      note: token('#F8F7F3', '#B7B1A7', '#57534E', 'rect', { dashed: true, fontSize: 13 }),
      service: token('#FFFDF8', '#8F887E', '#1C1917', 'rect'),
      storage: token('#F3F6F4', '#6E887B', '#1F332B', 'cylinder'),
      queue: token('#FBF6EA', '#B39456', '#3F321D', 'rect'),
      client: token('#F2F4F7', '#7A8694', '#1F2933', 'pill'),
      gateway: token('#EEF2F3', '#5E747E', '#1D2D34', 'rect', { bold: true }),
      external: token('#F6F5F2', '#9C968D', '#44403C', 'rect', { dashed: true }),
      actor: token('#1F2933', '#1F2933', '#FFFFFF', 'pill', { bold: true }),
      topic: token('#1F2933', '#1F2933', '#FFFFFF', 'pill', { bold: true, fontSize: 16 }),
      subtopic: token('#FFFDF8', '#A8A29E', '#1C1917', 'rect'),
      sticky: token('#FDF6DC', '#D4B96A', '#423618', 'rect', { fontSize: 13 }),
      frame: token('#F3F2EE', '#C7C2B9', '#44403C', 'rect', { dashed: true, fontSize: 13 }),
    }),
  }),
  technical: Object.freeze({
    name: 'technical',
    background: '#F7F9FC',
    gridColor: '#E2E8F0',
    group: Object.freeze({
      fill: '#EFF4FA',
      stroke: '#B6C5D8',
      text: '#334155',
      dashed: true,
      strokeWidth: 1.2,
      fontSize: 13,
    }),
    edge: Object.freeze({
      stroke: '#64748B',
      text: '#475569',
      labelBackground: '#F7F9FC',
      fontSize: 12,
      strokeWidth: 1.35,
    }),
    lifeline: Object.freeze({
      stroke: '#94A3B8',
      strokeWidth: 1.1,
      dashed: true,
    }),
    roles: Object.freeze({
      start: token('#0F172A', '#0F172A', '#FFFFFF', 'pill', { bold: true }),
      end: token('#0F172A', '#0F172A', '#FFFFFF', 'pill', { bold: true }),
      process: token('#FFFFFF', '#94A3B8', '#0F172A', 'rect'),
      decision: token('#ECFEFF', '#0891B2', '#164E63', 'diamond'),
      outcome: token('#EFF6FF', '#60A5FA', '#1E3A8A', 'rect'),
      warning: token('#FFF1F2', '#FB7185', '#881337', 'rect'),
      note: token('#F8FAFC', '#CBD5E1', '#475569', 'rect', { dashed: true, fontSize: 13 }),
      service: token('#FFFFFF', '#64748B', '#0F172A', 'rect'),
      storage: token('#F0FDFA', '#14B8A6', '#134E4A', 'cylinder'),
      queue: token('#FEFCE8', '#CA8A04', '#713F12', 'rect'),
      client: token('#EFF6FF', '#3B82F6', '#1E3A8A', 'pill'),
      gateway: token('#0F172A', '#0F172A', '#FFFFFF', 'rect', { bold: true }),
      external: token('#F1F5F9', '#94A3B8', '#334155', 'rect', { dashed: true }),
      actor: token('#0F172A', '#0F172A', '#FFFFFF', 'pill', { bold: true }),
      topic: token('#0F172A', '#0F172A', '#FFFFFF', 'pill', { bold: true, fontSize: 16 }),
      subtopic: token('#FFFFFF', '#94A3B8', '#0F172A', 'rect'),
      sticky: token('#FEF9C3', '#EAB308', '#422006', 'rect', { fontSize: 13 }),
      frame: token('#EFF4FA', '#B6C5D8', '#334155', 'rect', { dashed: true, fontSize: 13 }),
    }),
  }),
  warm: Object.freeze({
    name: 'warm',
    background: '#FCFAF7',
    gridColor: '#EDE6DC',
    group: Object.freeze({
      fill: '#F6F0E8',
      stroke: '#D2C0AA',
      text: '#5C4838',
      dashed: true,
      strokeWidth: 1.2,
      fontSize: 13,
    }),
    edge: Object.freeze({
      stroke: '#8D6E5A',
      text: '#5F4A3D',
      labelBackground: '#FCFAF7',
      fontSize: 12,
      strokeWidth: 1.35,
    }),
    lifeline: Object.freeze({
      stroke: '#BFA792',
      strokeWidth: 1.1,
      dashed: true,
    }),
    roles: Object.freeze({
      start: token('#5B3A29', '#5B3A29', '#FFFFFF', 'pill', { bold: true }),
      end: token('#5B3A29', '#5B3A29', '#FFFFFF', 'pill', { bold: true }),
      process: token('#FFFDFC', '#C4A68D', '#3F2E24', 'rect'),
      decision: token('#FFF2DF', '#C98645', '#573418', 'diamond'),
      outcome: token('#F1F7EF', '#83A07A', '#294327', 'rect'),
      warning: token('#FCEFEB', '#C97C69', '#622F25', 'rect'),
      note: token('#FAF6F0', '#CBB8A6', '#5F5148', 'rect', { dashed: true, fontSize: 13 }),
      service: token('#FFFDFC', '#B89578', '#3F2E24', 'rect'),
      storage: token('#F1F7EF', '#7D9975', '#294327', 'cylinder'),
      queue: token('#FFF2DF', '#C98645', '#573418', 'rect'),
      client: token('#F5EFE8', '#9C7E66', '#3F2E24', 'pill'),
      gateway: token('#5B3A29', '#5B3A29', '#FFFFFF', 'rect', { bold: true }),
      external: token('#F7F2EC', '#B8A290', '#5C4838', 'rect', { dashed: true }),
      actor: token('#5B3A29', '#5B3A29', '#FFFFFF', 'pill', { bold: true }),
      topic: token('#5B3A29', '#5B3A29', '#FFFFFF', 'pill', { bold: true, fontSize: 16 }),
      subtopic: token('#FFFDFC', '#C4A68D', '#3F2E24', 'rect'),
      sticky: token('#FFF4D6', '#D9A441', '#543A10', 'rect', { fontSize: 13 }),
      frame: token('#F6F0E8', '#D2C0AA', '#5C4838', 'rect', { dashed: true, fontSize: 13 }),
    }),
  }),
  monochrome: Object.freeze({
    name: 'monochrome',
    background: '#F8F8F7',
    gridColor: '#E4E4E0',
    group: Object.freeze({
      fill: '#F1F1EE',
      stroke: '#B5B5B0',
      text: '#3A3A36',
      dashed: true,
      strokeWidth: 1.2,
      fontSize: 13,
    }),
    edge: Object.freeze({
      stroke: '#74746F',
      text: '#52524D',
      labelBackground: '#F8F8F7',
      fontSize: 12,
      strokeWidth: 1.35,
    }),
    lifeline: Object.freeze({
      stroke: '#9E9E98',
      strokeWidth: 1.1,
      dashed: true,
    }),
    roles: Object.freeze({
      start: token('#252523', '#252523', '#FFFFFF', 'pill', { bold: true }),
      end: token('#252523', '#252523', '#FFFFFF', 'pill', { bold: true }),
      process: token('#FFFFFF', '#8C8C88', '#20201E', 'rect'),
      decision: token('#F1F1EE', '#6B6B66', '#252523', 'diamond'),
      outcome: token('#EFEFEC', '#777772', '#252523', 'rect'),
      warning: token('#F4F0EE', '#927B70', '#473832', 'rect'),
      note: token('#F4F4F1', '#A3A39E', '#4F4F4A', 'rect', { dashed: true, fontSize: 13 }),
      service: token('#FFFFFF', '#787874', '#20201E', 'rect'),
      storage: token('#EFEFEC', '#666662', '#20201E', 'cylinder'),
      queue: token('#F5F5F2', '#7A7A75', '#20201E', 'rect'),
      client: token('#EDEDEA', '#6E6E6A', '#20201E', 'pill'),
      gateway: token('#252523', '#252523', '#FFFFFF', 'rect', { bold: true }),
      external: token('#F4F4F1', '#9A9A95', '#3A3A36', 'rect', { dashed: true }),
      actor: token('#252523', '#252523', '#FFFFFF', 'pill', { bold: true }),
      topic: token('#252523', '#252523', '#FFFFFF', 'pill', { bold: true, fontSize: 16 }),
      subtopic: token('#FFFFFF', '#8C8C88', '#20201E', 'rect'),
      sticky: token('#F0F0EC', '#8C8C86', '#262624', 'rect', { fontSize: 13 }),
      frame: token('#F1F1EE', '#B5B5B0', '#3A3A36', 'rect', { dashed: true, fontSize: 13 }),
    }),
  }),
})

export function resolveThemeName(value, diagramType = 'flowchart') {
  if (value === undefined || value === '' || value === 'auto') {
    if (diagramType === 'architecture') return 'technical'
    if (diagramType === 'whiteboard' || diagramType === 'mindmap') return 'warm'
    return 'editorial'
  }
  if (typeof value === 'string' && Object.hasOwn(THEMES, value)) return value
  throw Object.assign(
    new Error('visualTheme 必须是 auto、editorial、technical、warm 或 monochrome。'),
    { code: 'invalid-visual-theme', status: 400 },
  )
}

export function resolveTheme(name, diagramType = 'flowchart') {
  return THEMES[resolveThemeName(name, diagramType)]
}

export function resolveRoleToken(themeName, role = 'process', diagramType = 'flowchart') {
  const theme = resolveTheme(themeName, diagramType)
  return theme.roles[role] ?? theme.roles.process
}

function setDrawioStyleProp(style, name, value) {
  const expression = new RegExp(`(^|;)${name}=([^;]*)`, 'iu')
  if (expression.test(style)) return style.replace(expression, `$1${name}=${value}`)
  return `${style}${style === '' || style.endsWith(';') ? '' : ';'}${name}=${value};`
}

export function refineLegacyDrawioStyle(style) {
  const source = String(style ?? '')
  const fill = /(?:^|;)fillColor=(#[0-9a-f]{6})(?:;|$)/iu.exec(source)?.[1]?.toLowerCase()
  const replacement = fill === undefined ? undefined : LEGACY_DRAWIO_FILLS.get(fill)
  if (replacement === undefined) return source
  let refined = setDrawioStyleProp(source, 'fillColor', replacement[0])
  refined = setDrawioStyleProp(refined, 'strokeColor', replacement[1])
  refined = setDrawioStyleProp(refined, 'fontColor', replacement[2])
  return refined
}

function mergeDrawioStyle(base, overlay) {
  let result = String(base ?? '')
  for (const segment of String(overlay ?? '').split(';')) {
    const trimmed = segment.trim()
    if (trimmed === '') continue
    const eq = trimmed.indexOf('=')
    if (eq < 0) {
      if (!result.split(';').includes(trimmed)) {
        result = `${result}${result === '' || result.endsWith(';') ? '' : ';'}${trimmed};`
      }
      continue
    }
    const key = trimmed.slice(0, eq).trim()
    const value = trimmed.slice(eq + 1)
    result = setDrawioStyleProp(result, key, value)
  }
  return result
}

const DRAWIO_NODE_BASE = 'rounded=1;arcSize=12;whiteSpace=wrap;html=1;shadow=0;glass=0;sketch=0;'
  + 'strokeWidth=1.2;spacing=10;fontStyle=0;'
const DRAWIO_EDGE_BASE = 'edgeStyle=orthogonalEdgeStyle;rounded=1;html=1;endArrow=blockThin;endFill=1;'

export function toDrawioNodeStyle(roleToken, customStyle = '', { preserveDrawioPalette = false } = {}) {
  const parts = [DRAWIO_NODE_BASE]
  if (roleToken.shape === 'diamond') parts.push('shape=rhombus;')
  else if (roleToken.shape === 'cylinder') parts.push('shape=cylinder3;size=12;boundedLbl=1;backgroundOutline=1;')
  else if (roleToken.shape === 'pill') parts.push('rounded=1;arcSize=50;')
  if (roleToken.dashed) parts.push('dashed=1;')
  parts.push(`fillColor=${roleToken.fill};`)
  parts.push(`strokeColor=${roleToken.stroke};`)
  parts.push(`fontColor=${roleToken.text};`)
  parts.push(`fontSize=${roleToken.fontSize};`)
  if (roleToken.bold) parts.push('fontStyle=1;')
  const defaults = parts.join('')
  if (customStyle === '') return defaults
  const overlay = preserveDrawioPalette ? customStyle : refineLegacyDrawioStyle(customStyle)
  return mergeDrawioStyle(defaults, overlay)
}

export function toDrawioGroupStyle(theme, customStyle = '', { preserveDrawioPalette = false } = {}) {
  const base = 'rounded=1;arcSize=6;whiteSpace=wrap;html=1;container=1;collapsible=0;'
    + 'verticalAlign=top;align=left;spacingLeft=12;spacingTop=8;shadow=0;glass=0;sketch=0;'
  const g = theme.group
  const defaults = `${base}${g.dashed ? 'dashed=1;dashPattern=6 4;' : ''}fillColor=${g.fill};`
    + `strokeColor=${g.stroke};strokeWidth=${g.strokeWidth};fontColor=${g.text};fontSize=${g.fontSize};fontStyle=1;`
  if (customStyle === '') return defaults
  const overlay = preserveDrawioPalette ? customStyle : refineLegacyDrawioStyle(customStyle)
  return mergeDrawioStyle(defaults, overlay)
}

export function toDrawioEdgeStyle(theme, edge = {}, customStyle = '', { preserveDrawioPalette = false } = {}) {
  if (customStyle !== '') {
    return DRAWIO_EDGE_BASE + (preserveDrawioPalette ? customStyle : refineLegacyDrawioStyle(customStyle))
  }
  const e = theme.edge
  const parts = [DRAWIO_EDGE_BASE]
  if (edge.lineStyle === 'dashed') parts.push('dashed=1;dashPattern=6 4;')
  else if (edge.lineStyle === 'dotted') parts.push('dashed=1;dashPattern=2 3;')
  if (edge.kind === 'reply') parts.push('dashed=1;dashPattern=6 4;endArrow=open;endFill=0;')
  if (edge.kind === 'async') parts.push('endArrow=open;endFill=0;')
  if (edge.bidirectional) parts.push('startArrow=blockThin;startFill=1;')
  parts.push(`strokeColor=${e.stroke};strokeWidth=${e.strokeWidth};fontColor=${e.text};`)
  parts.push(`labelBackgroundColor=${e.labelBackground};fontSize=${e.fontSize};`)
  return parts.join('')
}

export function toExcalidrawNodeStyle(roleToken, { sketchStyle = 'sketch' } = {}) {
  const isSketch = sketchStyle !== 'clean'
  return {
    type: roleToken.shape === 'diamond' ? 'diamond' : 'rectangle',
    backgroundColor: roleToken.fill,
    strokeColor: roleToken.stroke,
    textColor: roleToken.text,
    fillStyle: 'solid',
    strokeWidth: roleToken.strokeWidth,
    strokeStyle: roleToken.dashed ? 'dashed' : 'solid',
    roughness: isSketch ? 1 : 0,
    fontFamily: isSketch ? 5 : 6,
    fontSize: roleToken.fontSize,
    roundness: roleToken.shape === 'diamond'
      ? { type: 2 }
      : roleToken.roundness === 'pill'
        ? { type: 3, value: 24 }
        : { type: 3, value: 10 },
  }
}

export function toExcalidrawGroupStyle(theme, { sketchStyle = 'sketch' } = {}) {
  const isSketch = sketchStyle !== 'clean'
  return {
    backgroundColor: theme.group.fill,
    strokeColor: theme.group.stroke,
    textColor: theme.group.text,
    fillStyle: 'solid',
    strokeWidth: theme.group.strokeWidth,
    strokeStyle: theme.group.dashed ? 'dashed' : 'solid',
    roughness: isSketch ? 1 : 0,
    fontFamily: isSketch ? 5 : 6,
    fontSize: theme.group.fontSize,
    roundness: { type: 3, value: 12 },
  }
}

export function toExcalidrawEdgeStyle(theme, edge = {}, { sketchStyle = 'sketch' } = {}) {
  const isSketch = sketchStyle !== 'clean'
  const dashed = edge.lineStyle === 'dashed' || edge.kind === 'reply'
  const dotted = edge.lineStyle === 'dotted'
  return {
    strokeColor: theme.edge.stroke,
    textColor: theme.edge.text,
    strokeWidth: theme.edge.strokeWidth,
    strokeStyle: dotted ? 'dotted' : dashed ? 'dashed' : 'solid',
    roughness: isSketch ? 1 : 0,
    fontFamily: isSketch ? 5 : 6,
    fontSize: theme.edge.fontSize,
    startArrowhead: edge.bidirectional ? 'arrow' : null,
    endArrowhead: edge.kind === 'async' || edge.kind === 'reply' ? 'arrow' : 'triangle',
  }
}
