import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { normalizeDiagram } from '../packages/ir/src/index.js'
import { layoutDiagram } from '../packages/layout/src/index.js'
import { layoutToMxfile } from '../plugins/dsh-drawio/src/mxfile.js'
import { layoutToExcalidrawScene } from '../plugins/dsh-excalidraw/src/excalidraw-convert.js'

const fixturesDir = dirname(fileURLToPath(import.meta.url))
const FIXTURES = ['flowchart', 'architecture', 'sequence', 'mindmap', 'whiteboard']

function overlaps(a, b) {
  return !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y)
}

for (const name of FIXTURES) {
  test(`fixture "${name}" passes IR -> Layout -> draw.io & Excalidraw regression`, async () => {
    const raw = JSON.parse(await readFile(join(fixturesDir, `${name}.json`), 'utf8'))
    const doc = normalizeDiagram(raw)
    const laid = await layoutDiagram(doc)

    assert.ok(Number.isFinite(laid.bounds.width) && laid.bounds.width > 0)
    assert.ok(Number.isFinite(laid.bounds.height) && laid.bounds.height > 0)

    // Verify no sibling node overlaps
    for (let i = 0; i < laid.nodes.length; i += 1) {
      for (let j = i + 1; j < laid.nodes.length; j += 1) {
        if ((laid.nodes[i].groupId ?? '') !== (laid.nodes[j].groupId ?? '')) continue
        assert.equal(
          overlaps(laid.nodes[i], laid.nodes[j]),
          false,
          `[${name}] sibling overlap between ${laid.nodes[i].id} and ${laid.nodes[j].id}`,
        )
      }
    }

    // Verify no note overlaps any node
    for (const note of laid.notes ?? []) {
      for (const node of laid.nodes) {
        assert.equal(
          overlaps(note, node),
          false,
          `[${name}] note ${note.id} overlaps node ${node.id}`,
        )
      }
    }

    // draw.io conversion
    const xml = layoutToMxfile(laid, { pageId: `page-${name}`, pageName: doc.title })
    assert.match(xml, /^<mxfile\b/u)
    assert.match(xml, /<\/mxfile>$/u)
    for (const node of laid.nodes) {
      assert.match(xml, new RegExp(`id="${node.id}"`, 'u'))
    }

    // Excalidraw conversion
    const scene = layoutToExcalidrawScene(laid)
    assert.equal(scene.type, 'excalidraw')
    assert.equal(scene.version, 2)
    assert.ok(Array.isArray(scene.elements) && scene.elements.length > 0)
    for (const node of laid.nodes) {
      const shape = scene.elements.find(el => el.id === node.id)
      assert.ok(shape, `[${name}] missing Excalidraw node ${node.id}`)
      const boundText = scene.elements.find(el => el.type === 'text' && el.containerId === node.id)
      assert.ok(boundText, `[${name}] missing bound text for Excalidraw node ${node.id}`)
    }
  })
}
