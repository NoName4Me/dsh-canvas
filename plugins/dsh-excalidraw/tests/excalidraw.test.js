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
  assert.match(client, /if-none-match/u)
  assert.match(client, /visibilitychange/u)
  assert.match(client, /keepalive:\s*true/u)
  assert.match(client, /导出 SVG/u)
  assert.match(client, /导出 PNG/u)
})

test('excalidraw_convert produces deterministic seeds, validates edits, supports edge labels & bound cleanup', async () => {
  const { layoutDiagram } = await import('@jonge/dsh-canvas-layout')
  const { applySceneEdits, layoutToExcalidrawScene } = await import('../src/excalidraw-convert.js')
  const laid = await layoutDiagram({
    type: 'whiteboard',
    title: '确定性',
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
  })
  const s1 = layoutToExcalidrawScene(laid, { now: 1000 })
  const s2 = layoutToExcalidrawScene(laid, { now: 1000 })
  assert.deepEqual(s1.elements, s2.elements)

  assert.throws(() => applySceneEdits(s1, {}), /invalid-input|需要/u)
  assert.throws(() => applySceneEdits(s1, { elementIds: ['a'] }), /sets/u)
  assert.throws(() => applySceneEdits(s1, {
    elementIds: ['a'],
    sets: [{ name: 'opacity', value: 999 }],
  }), /opacity/u)

  const edited = applySceneEdits(s1, {
    elementIds: ['a'],
    sets: [{ name: 'fontSize', value: 20 }],
    operations: [
      { kind: 'add_node', id: 'c', label: '自动尺寸且自动避让的新卡片' },
      { kind: 'add_edge', id: 'e1', source: 'a', target: 'b', label: '关联' },
    ],
    now: 2000,
  })
  const aText = edited.scene.elements.find(el => el.id === 'a__text')
  assert.equal(aText.fontSize, 20)
  assert.ok(edited.scene.elements.some(el => el.id === 'e1__text' && el.text === '关联'))
  assert.throws(() => applySceneEdits(edited.scene, {
    operations: [{ kind: 'add_edge', id: 'e1', source: 'a', target: 'b' }],
  }), /duplicate-element|已存在/u)

  const removed = applySceneEdits(edited.scene, {
    operations: [{ kind: 'remove_element', id: 'e1' }],
  })
  const aAfter = removed.scene.elements.find(el => el.id === 'a')
  assert.ok(!aAfter.boundElements.some(ref => ref.id === 'e1'))
})

test('excalidraw service supports HTTP ETag 304 and HEAD', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-excalidraw-etag-'))
  try {
    const service = new ExcalidrawCanvasService({ dataRoot: dir })
    await service.initialize()
    const created = await service.createBoard('sess-etag', {
      title: 'ETag 测试',
      diagramType: 'whiteboard',
      nodes: [{ id: 'n1', label: 'Hi' }],
    })
    const makeRes = () => ({
      statusCode: 0,
      headers: {},
      body: '',
      setHeader(k, v) { this.headers[k.toLowerCase()] = v },
      end(chunk = '') { this.body += String(chunk) },
    })
    const url = new URL(`http://localhost/api/excalidraw/boards/${created.boardId}?session=sess-etag`)
    const r1 = makeRes()
    await service.handle({ method: 'GET', headers: {} }, r1, `/api/excalidraw/boards/${created.boardId}`, url)
    assert.equal(r1.statusCode, 200)
    assert.ok(r1.headers.etag)

    const rHead = makeRes()
    await service.handle({ method: 'HEAD', headers: {} }, rHead, `/api/excalidraw/boards/${created.boardId}`, url)
    assert.equal(rHead.statusCode, 200)
    assert.equal(rHead.body, '')

    const r304 = makeRes()
    await service.handle(
      { method: 'GET', headers: { 'if-none-match': r1.headers.etag } },
      r304,
      `/api/excalidraw/boards/${created.boardId}`,
      url,
    )
    assert.equal(r304.statusCode, 304)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('dsh-excalidraw pre-step suppresses design context when draw.io is active engine', async () => {
  const { recordActiveEngine } = await import('@jonge/dsh-canvas-kit')
  const dir = await mkdtemp(join(tmpdir(), 'dsh-excalidraw-prestep-'))
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  try {
    const service = new ExcalidrawCanvasService({ dataRoot: join(dir, 'dsh-excalidraw') })
    await service.initialize()
    const created = await service.createBoard('sess-coexist-ex', {
      title: 'Excal Board',
      diagramType: 'whiteboard',
      nodes: [{ id: 'a', label: 'A' }],
    })

    let preStepHandler
    const mockCtx = {
      tools: { register: () => () => {} },
      on(event, handler) { if (event === 'agent/pre-step') preStepHandler = handler },
      inject() {},
      effect() {},
      logger: { warn() {} },
    }
    apply(mockCtx)
    assert.equal(typeof preStepHandler, 'function')

    const callPreStep = async () => preStepHandler(
      { agent: { id: 'sess-coexist-ex' }, messages: [], step: 1, signal: new AbortController().signal },
      async () => ({ kind: 'continue', messages: [] }),
    )

    const d1 = await callPreStep()
    assert.ok(d1.messages.some(m => m?.source?.kind === 'dsh-excalidraw' && m?.source?.form === 'guideline'))

    await recordActiveEngine('sess-coexist-ex', 'drawio', created.boardId, new Date().toISOString(), {
      dataRoot: join(dir, 'dsh-canvas'),
    })
    const d2 = await callPreStep()
    assert.equal(d2.messages.length, 0)
  } finally {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    await rm(dir, { recursive: true, force: true })
  }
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
