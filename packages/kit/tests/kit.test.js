import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  atomicWriteJson,
  createLockManager,
  createSessionBoardStore,
  createStaticAssetHandler,
  explicitlyForbidsDrawing,
  readJson,
  sameOriginMutationGuard,
} from '../src/index.js'

function mockRes() {
  return {
    status: 0,
    headers: {},
    body: '',
    writeHead(status, headers = {}) {
      this.status = status
      this.headers = headers
      return this
    },
    end(chunk = '') {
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

test('sameOriginMutationGuard rejects missing header and cross-origin requests', () => {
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
