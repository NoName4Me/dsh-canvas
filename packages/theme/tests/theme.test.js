import assert from 'node:assert/strict'
import test from 'node:test'
import {
  THEME_NAMES,
  refineLegacyDrawioStyle,
  resolveRoleToken,
  resolveTheme,
  resolveThemeName,
  toDrawioEdgeStyle,
  toDrawioGroupStyle,
  toDrawioNodeStyle,
  toExcalidrawEdgeStyle,
  toExcalidrawNodeStyle,
} from '../src/index.js'

test('all themes cover core roles and resolve diagram defaults', () => {
  assert.deepEqual(THEME_NAMES, ['editorial', 'technical', 'warm', 'monochrome'])
  assert.equal(resolveThemeName('auto', 'flowchart'), 'editorial')
  assert.equal(resolveThemeName('auto', 'architecture'), 'technical')
  assert.equal(resolveThemeName('auto', 'whiteboard'), 'warm')

  for (const name of THEME_NAMES) {
    const theme = resolveTheme(name)
    for (const role of ['start', 'end', 'process', 'decision', 'service', 'storage', 'topic', 'sticky', 'frame']) {
      const token = resolveRoleToken(name, role)
      assert.match(token.fill, /^#[0-9a-f]{6}$/iu)
      assert.match(token.stroke, /^#[0-9a-f]{6}$/iu)
      assert.match(token.text, /^#[0-9a-f]{6}$/iu)
    }
    assert.ok(theme.background.startsWith('#'))
  }
})

test('refines legacy draw.io pastel fills', () => {
  const refined = refineLegacyDrawioStyle('fillColor=#dae8fc;strokeColor=#6c8ebf;')
  assert.doesNotMatch(refined, /#dae8fc/iu)
  assert.match(refined, /fillColor=#F4F7FA/iu)
})

test('maps role tokens to draw.io and Excalidraw styles', () => {
  const theme = resolveTheme('technical')
  const decision = resolveRoleToken('technical', 'decision')
  const drawio = toDrawioNodeStyle(decision)
  assert.match(drawio, /shape=rhombus;/u)
  assert.match(toDrawioEdgeStyle(theme, { lineStyle: 'dashed' }), /dashed=1;/u)

  const exSketch = toExcalidrawNodeStyle(decision, { sketchStyle: 'sketch' })
  assert.equal(exSketch.type, 'diamond')
  assert.equal(exSketch.roughness, 1)

  const exClean = toExcalidrawNodeStyle(decision, { sketchStyle: 'clean' })
  assert.equal(exClean.roughness, 0)
  assert.equal(toExcalidrawEdgeStyle(theme, { kind: 'reply' }).strokeStyle, 'dashed')
})

test('layers partial customStyle on top of draw.io role and group defaults', () => {
  const theme = resolveTheme('technical')
  const decision = resolveRoleToken('technical', 'decision')
  const layeredNode = toDrawioNodeStyle(decision, 'strokeWidth=2;fillColor=#dae8fc;')
  assert.match(layeredNode, /shape=rhombus;/u)
  assert.match(layeredNode, /strokeWidth=2;/u)
  assert.doesNotMatch(layeredNode, /#dae8fc/iu)
  assert.match(layeredNode, /fillColor=#F4F7FA/iu)

  const layeredGroup = toDrawioGroupStyle(theme, 'strokeWidth=2;')
  assert.match(layeredGroup, new RegExp(`fillColor=${theme.group.fill}`, 'iu'))
  assert.match(layeredGroup, /strokeWidth=2;/u)
})
