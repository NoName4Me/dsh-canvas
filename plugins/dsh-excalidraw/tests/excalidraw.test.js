import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import plugin, { apply, inject, name } from '../src/plugin.js'
import { ExcalidrawCanvasService } from '../src/service.js'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

test('@jonge/dsh-excalidraw exports both named and default Cordis plugin metadata', async () => {
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  assert.equal(pkg.name, '@jonge/dsh-excalidraw')
  assert.equal(name, '@jonge/dsh-excalidraw')
  assert.equal(plugin.name, '@jonge/dsh-excalidraw')
  assert.equal(typeof apply, 'function')
  assert.equal(typeof plugin.apply, 'function')
  assert.deepEqual(inject, ['tools', 'agents'])

  const yml = await readFile(join(root, 'cordis.patch.yml'), 'utf8')
  const server = await readFile(join(root, 'src', 'plugin.js'), 'utf8')
  assert.match(yml, /@jonge\/dsh-excalidraw/)
  assert.doesNotMatch(server, /requestRejection/)
  assert.match(server, /auth:\s*'required'/)
  assert.match(server, /requireOwnerPeer/)
})

test('ExcalidrawCanvasService creates valid v2 scenes for all 5 diagram types', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-excalidraw-test-'))
  try {
    const service = new ExcalidrawCanvasService({ dataRoot: dir })
    await service.initialize()

    const cases = [
      {
        title: '手绘审批流程',
        diagramType: 'flowchart',
        sketchStyle: 'sketch',
        nodes: [{ id: 'a', label: '提交' }, { id: 'b', label: '是否通过？' }],
        edges: [{ id: 'e1', source: 'a', target: 'b', label: '审核' }],
      },
      {
        title: '概念架构草图',
        diagramType: 'architecture',
        sketchStyle: 'clean',
        groups: [{ id: 'g1', label: '核心区' }],
        nodes: [{ id: 'gw', label: '网关', groupId: 'g1' }, { id: 'db', label: '数据库', groupId: 'g1' }],
        edges: [{ id: 'e1', source: 'gw', target: 'db' }],
      },
      {
        title: '登录时序草图',
        diagramType: 'sequence',
        participants: [{ id: 'u', label: '用户' }, { id: 'app', label: '应用' }],
        messages: [{ id: 'm1', from: 'u', to: 'app', label: '请求登录' }],
      },
      {
        title: '头脑风暴导图',
        diagramType: 'mindmap',
        nodes: [{ id: 'r', label: '主题' }, { id: 'c1', label: '想法一', parentId: 'r' }],
      },
      {
        title: '自由白板',
        diagramType: 'whiteboard',
        groups: [{ id: 'z1', label: '分区' }],
        nodes: [{ id: 'n1', label: '概念卡片', groupId: 'z1' }],
        notes: [{ id: 'note1', text: '便签备注', targetId: 'n1' }],
      },
    ]

    for (const input of cases) {
      const created = await service.createBoard('sess-ex', input)
      const compact = await service.getDiagram('sess-ex', { boardId: created.boardId })
      assert.equal(compact.scene, undefined)
      assert.ok(Array.isArray(compact.elements) && compact.elements.length > 0)

      const fetched = await service.getDiagram('sess-ex', { boardId: created.boardId, includeScene: true })
      assert.equal(fetched.scene.type, 'excalidraw')
      assert.equal(fetched.scene.version, 2)
      assert.ok(fetched.scene.elements.length > 0)
      assert.ok(fetched.elements.length > 0)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('ExcalidrawCanvasService supports selection sync, revision conflict, and atomic editBoard', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-excalidraw-edit-'))
  try {
    const service = new ExcalidrawCanvasService({ dataRoot: dir })
    await service.initialize()

    const created = await service.createBoard('sess-ex', {
      title: '概念板',
      diagramType: 'whiteboard',
      nodes: [{ id: 'c1', label: '初稿想法' }],
    })
    assert.equal(created.revision, 1)

    await service.updateSelection({
      boardId: created.boardId,
      sessionId: 'sess-ex',
      revision: 1,
      pageId: created.pageId,
      elements: [{ id: 'c1', type: 'rectangle', label: '初稿想法' }],
    })
    const sel = await service.getSelection('sess-ex', { boardId: created.boardId })
    assert.deepEqual(sel.selection.elementIds, ['c1'])

    await assert.rejects(() => service.editBoard('sess-ex', {
      boardId: created.boardId,
      expectedRevision: 99,
      elementIds: ['c1'],
      sets: [{ name: 'label', value: '过期' }],
    }), /revision-conflict|修订/u)

    const edited = await service.editBoard('sess-ex', {
      boardId: created.boardId,
      expectedRevision: 1,
      elementIds: ['c1'],
      sets: [{ name: 'label', value: '更新后的想法' }],
      operations: [{ kind: 'add_note', id: 'n2', text: '补充风险', x: 320, y: 80 }],
    })
    assert.equal(edited.revision, 2)

    const fetched = await service.getDiagram('sess-ex', { boardId: created.boardId })
    const summary = fetched.elements.find(el => el.id === 'c1')
    assert.equal(summary?.label, '更新后的想法')
    assert.ok(fetched.elements.some(el => el.id === 'n2'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('dsh-excalidraw client matches DSH turn-tail and panel host contracts', async () => {
  const client = await readFile(join(root, 'src', 'client.js'), 'utf8')
  assert.match(client, /snapshot\.locations\.getTurn\(turn\)/u)
  assert.match(client, /snapshot\.nodes\.get\(/u)
  assert.doesNotMatch(client, /snapshot\?\.items/u)
  assert.match(client, /renderFactorySlot/u)
  assert.match(client, /retained\?\.release\(\)/u)
  assert.match(client, /useAutoCanvas/u)
  assert.match(client, /wasRunningRef/u)
  assert.match(client, /PRIMARY_CARD_TOOLS/u)
  assert.doesNotMatch(client, /data-excalidraw-header-action/u)
  assert.match(client, /loadedRevisionRef/u)
  assert.match(client, /registerSelectionSyncController/u)
  assert.doesNotMatch(client, /conversation\.input\.dock/u)
  assert.match(client, /\[data-composer-card\]/u)
  assert.match(client, /data-excalidraw-selection-dock/u)
  assert.match(client, /createPortal/u)
  assert.match(client, /\[data-message-bubble\]/u)
  assert.match(client, /bubble\.prepend\(label\)/u)
  assert.match(client, /useClearSelectionOnSend/u)
  assert.match(client, /flushDeferredClearSync/u)
  assert.match(client, /clearSelection/u)
  assert.doesNotMatch(client, /selection:\s*fresh\.selection\?\.elements/u)
})

test('excalidraw_create accepts note label alias and edge kind', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-excalidraw-alias-'))
  try {
    const service = new ExcalidrawCanvasService({ dataRoot: dir })
    await service.initialize()
    const created = await service.createBoard('sess-alias', {
      title: '兼容别名测试',
      diagramType: 'whiteboard',
      nodes: [
        { id: 'a', label: '节点A' },
        { id: 'b', label: '节点B' },
      ],
      edges: [{ id: 'e1', source: 'a', target: 'b', kind: 'relates' }],
      notes: [{ id: 'n1', label: '便签使用 label 字段' }],
    })
    const fetched = await service.getDiagram('sess-alias', { boardId: created.boardId })
    assert.ok(fetched.elements.some(el => el.id === 'n1' && el.label === '便签使用 label 字段'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
