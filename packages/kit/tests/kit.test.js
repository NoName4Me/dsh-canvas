import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  atomicWriteJson,
  checkNotModified,
  createLockManager,
  createSessionBoardStore,
  createStaticAssetHandler,
  explicitlyForbidsDrawing,
  getActiveEngine,
  readJson,
  recordActiveEngine,
  requireOwnerPeer,
  sameOriginMutationGuard,
  sendJson,
  shouldInjectDesignContext,
} from '../src/index.js'

function mockRes() {
  return {
    status: 0,
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) {
      this.headers[String(name).toLowerCase()] = value
    },
    writeHead(status, headers = {}) {
      this.status = status
      this.statusCode = status
      this.headers = headers
      return this
    },
    end(chunk = '') {
      if (this.status === 0 && this.statusCode !== 0) this.status = this.statusCode
      this.body += String(chunk)
      return this
    },
  }
}

test('atomicWriteJson and readJson round-trip safely', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-canvas-kit-'))
  try {
    const file = join(dir, 'nested', 'state.json')
    assert.equal(await readJson(file, null), null)
    await atomicWriteJson(file, { hello: 'world', rev: 2 })
    assert.deepEqual(await readJson(file), { hello: 'world', rev: 2 })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('lock manager serializes operations on the same key', async () => {
  const withLock = createLockManager()
  const order = []
  await Promise.all([
    withLock('k', async () => {
      order.push('a-start')
      await new Promise(r => setTimeout(r, 20))
      order.push('a-end')
    }),
    withLock('k', async () => {
      order.push('b-start')
      order.push('b-end')
    }),
  ])
  assert.deepEqual(order, ['a-start', 'a-end', 'b-start', 'b-end'])
})

test('sameOriginMutationGuard rejects missing header and cross-origin requests, allows desktop dsh-app on loopback', () => {
  const guard = sameOriginMutationGuard('x-dsh-test')
  const r1 = mockRes()
  assert.equal(guard({ headers: { host: 'localhost:3000' } }, r1), false)
  assert.equal(r1.status, 403)

  const r2 = mockRes()
  assert.equal(guard({
    headers: { host: 'localhost:3000', 'x-dsh-test': '1', origin: 'https://evil.example' },
  }, r2), false)
  assert.equal(r2.status, 403)

  const r3 = mockRes()
  assert.equal(guard({
    headers: { host: 'localhost:3000', 'x-dsh-test': '1', origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' },
  }, r3), true)

  const r4 = mockRes()
  assert.equal(guard({
    headers: { host: '127.0.0.1:54321', 'x-dsh-test': '1', origin: 'dsh-app://app', 'sec-fetch-site': 'same-origin' },
  }, r4), true)

  const r5 = mockRes()
  assert.equal(guard({
    headers: { host: 'example.com', 'x-dsh-test': '1', origin: 'dsh-app://app' },
  }, r5), false)
  assert.equal(r5.status, 403)
})

test('requireOwnerPeer enforces authenticated owner peer for DSH 0.3.0 routes', () => {
  const r1 = mockRes()
  assert.equal(requireOwnerPeer(r1, undefined), false)
  assert.equal(r1.status, 401)

  const r2 = mockRes()
  assert.equal(requireOwnerPeer(r2, { principal: { kind: 'guest' } }), false)
  assert.equal(r2.status, 403)

  const r3 = mockRes()
  assert.equal(requireOwnerPeer(r3, { principal: { kind: 'owner' } }), true)
  assert.equal(r3.status, 0)
})

test('static asset handler blocks path traversal', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-canvas-static-'))
  try {
    await writeFile(join(dir, 'index.html'), '<h1>ok</h1>')
    const serve = createStaticAssetHandler({ rootDir: dir })
    const r = mockRes()
    await serve({ method: 'GET' }, r, '../secret.txt')
    assert.equal(r.status, 404)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('explicitlyForbidsDrawing detects Chinese and English opt-outs', () => {
  assert.equal(explicitlyForbidsDrawing('不用画图，直接文字解释就行'), true)
  assert.equal(explicitlyForbidsDrawing('不要画白板，给我步骤'), true)
  assert.equal(explicitlyForbidsDrawing('please do not sketch anything'), true)
  assert.equal(explicitlyForbidsDrawing('帮我画个微服务架构图'), false)
})

test('session board store enforces ownership and resolves active board', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-canvas-store-'))
  try {
    const store = createSessionBoardStore({ dataRoot: dir })
    await store.initialize()
    const boardId = '11111111-1111-4111-8111-111111111111'
    await store.writeBoard({
      boardId,
      sessionId: 'sess-1',
      createdAt: '2026-12-23T00:00:00.000Z',
    })
    await store.setActive('sess-1', boardId)
    const found = await store.resolveBoard('sess-1')
    assert.equal(found.boardId, boardId)
    await assert.rejects(() => store.resolveBoard('sess-2', boardId), /不属于当前会话/u)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('sendJson honors HEAD and etag; checkNotModified returns 304 on match', () => {
  const rHead = mockRes()
  sendJson(rHead, 200, { ok: true }, { head: true, etag: '"rev-1"' })
  assert.equal(rHead.status, 200)
  assert.equal(rHead.headers.etag, '"rev-1"')
  assert.equal(rHead.headers['cache-control'], 'no-cache')
  assert.equal(rHead.body, '')

  const r304 = mockRes()
  assert.equal(checkNotModified({ headers: { 'if-none-match': '"rev-1"' } }, r304, '"rev-1"'), true)
  assert.equal(r304.status, 304)

  const rMiss = mockRes()
  assert.equal(checkNotModified({ headers: { 'if-none-match': '"rev-0"' } }, rMiss, '"rev-1"'), false)
})

test('recordActiveEngine, getActiveEngine, and shouldInjectDesignContext coordinate dual engines', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-canvas-engine-'))
  try {
    assert.equal(shouldInjectDesignContext({ activeEngine: undefined, engine: 'drawio' }), true)
    await recordActiveEngine('sess-e', 'excalidraw', 'board-1', '2026-12-25T00:00:00.000Z', { dataRoot: dir })
    const active = await getActiveEngine('sess-e', { dataRoot: dir })
    assert.equal(active?.engine, 'excalidraw')
    assert.equal(shouldInjectDesignContext({ activeEngine: active, engine: 'excalidraw' }), true)
    assert.equal(shouldInjectDesignContext({ activeEngine: active, engine: 'drawio' }), false)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
