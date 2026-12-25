import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import plugin, { apply, inject, name } from '../src/plugin.js'
import { DrawioCanvasService } from '../src/service.js'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

test('@jonge/dsh-drawio exports both named and default Cordis plugin metadata', async () => {
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  assert.equal(pkg.name, '@jonge/dsh-drawio')
  assert.equal(name, '@jonge/dsh-drawio')
  assert.equal(plugin.name, '@jonge/dsh-drawio')
  assert.equal(typeof apply, 'function')
  assert.equal(typeof plugin.apply, 'function')
  assert.deepEqual(inject, ['tools', 'agents'])

  const yml = await readFile(join(root, 'cordis.patch.yml'), 'utf8')
  const client = await readFile(join(root, 'src', 'client.js'), 'utf8')
  const server = await readFile(join(root, 'src', 'plugin.js'), 'utf8')
  assert.match(yml, /@jonge\/dsh-drawio/)
  assert.doesNotMatch(yml, /dsh-cc-/)
  assert.doesNotMatch(client, /dsh-cc-drawio/)
  assert.doesNotMatch(client, /x-dsh-cc/)
  assert.doesNotMatch(server, /requestRejection/)
  assert.match(server, /auth:\s*'required'/)
  assert.match(server, /requireOwnerPeer/)
})

test('DrawioCanvasService creates all 5 diagram types without manual coordinates', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-drawio-test-'))
  try {
    const service = new DrawioCanvasService({ dataRoot: dir })
    await service.initialize()

    const cases = [
      {
        title: '报销流程',
        diagramType: 'flowchart',
        groups: [{ id: 'g1', label: '财务' }],
        nodes: [{ id: 'n1', label: '提交' }, { id: 'n2', label: '是否通过？', groupId: 'g1' }],
        edges: [{ id: 'e1', source: 'n1', target: 'n2' }],
      },
      {
        title: '微服务架构',
        diagramType: 'architecture',
        groups: [{ id: 'vpc', label: 'VPC' }],
        nodes: [{ id: 'gw', label: 'API Gateway', groupId: 'vpc' }, { id: 'db', label: 'PostgreSQL', groupId: 'vpc' }],
        edges: [{ id: 'e1', source: 'gw', target: 'db' }],
      },
      {
        title: 'OAuth 时序',
        diagramType: 'sequence',
        participants: [{ id: 'u', label: '用户' }, { id: 's', label: '服务' }],
        messages: [{ id: 'm1', from: 'u', to: 's', label: '登录' }, { id: 'm2', from: 's', to: 'u', label: 'token', kind: 'reply' }],
      },
      {
        title: '知识导图',
        diagramType: 'mindmap',
        nodes: [{ id: 'r', label: '核心主题' }, { id: 'c1', label: '分支 A', parentId: 'r' }],
      },
      {
        title: '自由白板',
        diagramType: 'whiteboard',
        notes: [{ id: 'note1', text: '测试便签' }],
      },
    ]

    for (const input of cases) {
      const created = await service.createBoard('sess-1', input)
      const diagram = await service.getDiagram('sess-1', { boardId: created.boardId })
      assert.equal(created.diagramType, input.diagramType)
      assert.match(diagram.xml, /<mxfile\b/u)
      assert.match(diagram.xml, /<mxGraphModel\b/u)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('DrawioCanvasService supports legacy explicit coords, selection, optimistic locking, and atomic edits', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-drawio-edit-'))
  try {
    const service = new DrawioCanvasService({ dataRoot: dir })
    await service.initialize()

    const created = await service.createBoard('sess-1', {
      title: '显式坐标流程',
      nodes: [
        { id: 'a', label: '开始', x: 100, y: 100, width: 120, height: 50 },
        { id: 'b', label: '处理', x: 300, y: 100, width: 120, height: 50 },
      ],
      edges: [{ id: 'e1', source: 'a', target: 'b' }],
    })
    assert.equal(created.revision, 1)

    await service.updateSelection({
      boardId: created.boardId,
      sessionId: 'sess-1',
      revision: 1,
      pageId: created.pageId,
      cells: [{ id: 'b', type: 'vertex', label: '处理' }],
    })

    const selection = await service.getSelection('sess-1', { boardId: created.boardId })
    assert.deepEqual(selection.selection.cellIds, ['b'])

    await assert.rejects(() => service.editBoard('sess-1', {
      boardId: created.boardId,
      expectedRevision: 99,
      pageId: created.pageId,
      cellIds: ['b'],
      sets: [{ name: 'label', value: '过期' }],
    }), /revision-conflict|修订/u)

    const edited = await service.editBoard('sess-1', {
      boardId: created.boardId,
      expectedRevision: 1,
      pageId: created.pageId,
      cellIds: ['b'],
      sets: [{ name: 'label', value: '核心处理' }],
      operations: [{ kind: 'add_node', id: 'c', label: '结束', x: 500, y: 100 }],
    })
    assert.equal(edited.revision, 2)

    const diagram = await service.getDiagram('sess-1', { boardId: created.boardId })
    assert.match(diagram.xml, /核心处理/u)
    assert.match(diagram.xml, /id="c"/u)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('dsh-drawio client matches DSH turn-tail and panel host contracts', async () => {
  const client = await readFile(join(root, 'src', 'client.js'), 'utf8')
  assert.match(client, /snapshot\.locations\.getTurn\(turn\)/u)
  assert.match(client, /snapshot\.nodes\.get\(/u)
  assert.match(client, /renderFactorySlot/u)
  assert.match(client, /retained\?\.release\(\)/u)
  assert.match(client, /useAutoCanvas/u)
  assert.match(client, /wasRunningRef/u)
  assert.match(client, /PRIMARY_CARD_TOOLS/u)
  assert.doesNotMatch(client, /data-drawio-header-action/u)
  assert.doesNotMatch(client, /conversation\.input\.dock/u)
  assert.match(client, /\[data-composer-card\]/u)
  assert.match(client, /data-drawio-selection-dock/u)
  assert.match(client, /createPortal/u)
  assert.match(client, /\[data-message-bubble\]/u)
  assert.match(client, /bubble\.prepend\(label\)/u)
  assert.match(client, /useClearSelectionOnSend/u)
  assert.match(client, /flushDeferredClearSync/u)
  assert.match(client, /clearSelection/u)
  assert.match(client, /if-none-match/u)
  assert.match(client, /visibilitychange/u)
  assert.match(client, /导出 SVG/u)
})

test('drawio_edit supports auto-placement, groupId parent, pastel purification, and HTTP ETag 304', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-drawio-adv-'))
  try {
    const service = new DrawioCanvasService({ dataRoot: dir })
    await service.initialize()

    const created = await service.createBoard('sess-adv', {
      title: '增强测试',
      diagramType: 'flowchart',
      groups: [{ id: 'g1', label: '分组一' }],
      nodes: [{ id: 'a', label: '节点A', groupId: 'g1' }],
    })

    const edited = await service.editBoard('sess-adv', {
      boardId: created.boardId,
      expectedRevision: 1,
      pageId: created.pageId,
      cellIds: ['a'],
      sets: [{ name: 'fillColor', value: '#dae8fc' }],
      operations: [
        { kind: 'add_node', id: 'b', label: '自动放置节点' },
        { kind: 'add_node', id: 'c', label: '组内节点', groupId: 'g1' },
      ],
    })
    assert.equal(edited.revision, 2)
    const diagram = await service.getDiagram('sess-adv', { boardId: created.boardId })
    assert.doesNotMatch(diagram.xml, /#dae8fc/iu)
    assert.match(diagram.xml, /#F4F7FA/iu)
    assert.match(diagram.xml, /id="b"/u)
    assert.match(diagram.xml, /id="c"[^>]*parent="g1"/u)

    // HTTP ETag / 304 check
    const makeRes = () => ({
      statusCode: 0,
      headers: {},
      body: '',
      setHeader(k, v) { this.headers[k.toLowerCase()] = v },
      end(chunk = '') { this.body += String(chunk) },
    })
    const url = new URL(`http://localhost/api/drawio/boards/${created.boardId}?session=sess-adv`)
    const r1 = makeRes()
    await service.handle({ method: 'GET', headers: {} }, r1, `/api/drawio/boards/${created.boardId}`, url)
    assert.equal(r1.statusCode, 200)
    assert.ok(r1.headers.etag)

    const r2 = makeRes()
    await service.handle(
      { method: 'GET', headers: { 'if-none-match': r1.headers.etag } },
      r2,
      `/api/drawio/boards/${created.boardId}`,
      url,
    )
    assert.equal(r2.statusCode, 304)
    assert.equal(r2.body, '')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('dsh-drawio pre-step suppresses design context when Excalidraw is active engine', async () => {
  const { recordActiveEngine } = await import('@jonge/dsh-canvas-kit')
  const dir = await mkdtemp(join(tmpdir(), 'dsh-drawio-prestep-'))
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  try {
    const service = new DrawioCanvasService({ dataRoot: join(dir, 'dsh-drawio') })
    await service.initialize()
    const created = await service.createBoard('sess-coexist', {
      title: 'Drawio Board',
      diagramType: 'flowchart',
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
      { agent: { id: 'sess-coexist' }, messages: [], step: 1, signal: new AbortController().signal },
      async () => ({ kind: 'continue', messages: [] }),
    )

    // Initially drawio is active -> injects design context
    const d1 = await callPreStep()
    assert.ok(d1.messages.some(m => m?.source?.kind === 'dsh-drawio' && m?.source?.form === 'guideline'))

    // Switch active engine to excalidraw -> drawio suppresses idle design context
    await recordActiveEngine('sess-coexist', 'excalidraw', created.boardId, new Date().toISOString(), {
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
