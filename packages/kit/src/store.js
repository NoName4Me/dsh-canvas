import { createHash } from 'node:crypto'
import { mkdir, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { atomicWriteJson, readJson } from './atomic.js'
import { boundedIdentifier, canvasError } from './errors.js'

export const DEFAULT_BOARD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u

export function dshHome() {
  const configured = String(process.env.DSH_HOME ?? '').trim()
  return configured === '' ? join(homedir(), '.dsh') : configured
}

export function sessionHash(sessionId) {
  return createHash('sha256').update(sessionId).digest('hex')
}

function activeEnginePath(sessionId, dataRoot) {
  return join(dataRoot, 'active-engines', `${sessionHash(sessionId)}.json`)
}

export async function recordActiveEngine(
  sessionId,
  engine,
  boardId,
  updatedAt = new Date().toISOString(),
  { dataRoot = join(dshHome(), 'dsh-canvas') } = {},
) {
  const owner = boundedIdentifier(sessionId, 'sessionId')
  const record = {
    schemaVersion: 1,
    sessionId: owner,
    engine: boundedIdentifier(engine, 'engine'),
    boardId: boundedIdentifier(boardId, 'boardId'),
    updatedAt,
  }
  await atomicWriteJson(activeEnginePath(owner, dataRoot), record)
  return record
}

export async function getActiveEngine(
  sessionId,
  { dataRoot = join(dshHome(), 'dsh-canvas') } = {},
) {
  if (typeof sessionId !== 'string' || sessionId.length === 0 || sessionId.length > 512) {
    return undefined
  }
  const record = await readJson(activeEnginePath(sessionId, dataRoot))
  if (record?.sessionId !== sessionId || typeof record?.engine !== 'string') return undefined
  return record
}

export function createLockManager() {
  const locks = new Map()
  return async function withLock(key, operation) {
    const previous = locks.get(key) ?? Promise.resolve()
    let release
    const gate = new Promise(resolve => { release = resolve })
    const queued = previous.then(() => gate)
    locks.set(key, queued)
    await previous
    try {
      return await operation()
    } finally {
      release()
      if (locks.get(key) === queued) locks.delete(key)
    }
  }
}

export function createSessionBoardStore({
  dataRoot,
  boardIdPattern = DEFAULT_BOARD_ID,
  isValidBoard = board => typeof board === 'object' && board !== null,
  noBoardMessage = '当前会话还没有画板。',
}) {
  const boardsRoot = join(dataRoot, 'boards')
  const sessionsRoot = join(dataRoot, 'sessions')
  const withLock = createLockManager()

  const boardPath = boardId => {
    if (typeof boardId !== 'string' || !boardIdPattern.test(boardId)) {
      throw canvasError('unknown-board', '画板 ID 无效。', 404)
    }
    return join(boardsRoot, `${boardId}.json`)
  }

  const activePath = sessionId => join(sessionsRoot, `${sessionHash(sessionId)}.json`)

  const assertOwner = (board, sessionId) => {
    if (board.sessionId !== sessionId) {
      throw canvasError('board-session-mismatch', '画板不属于当前会话。', 403)
    }
  }

  return {
    boardsRoot,
    sessionsRoot,
    withLock,
    assertOwner,
    async initialize() {
      await mkdir(boardsRoot, { recursive: true })
      await mkdir(sessionsRoot, { recursive: true })
    },
    async readBoard(boardId) {
      const board = await readJson(boardPath(boardId))
      if (board === undefined || board.boardId !== boardId || !isValidBoard(board)) {
        throw canvasError('unknown-board', '画布不存在。', 404)
      }
      return board
    },
    async writeBoard(board) {
      await atomicWriteJson(boardPath(board.boardId), board)
      return board
    },
    async setActive(sessionId, boardId, updatedAt = new Date().toISOString()) {
      await atomicWriteJson(activePath(sessionId), {
        schemaVersion: 1,
        sessionId,
        boardId,
        updatedAt,
      })
    },
    async resolveBoard(sessionId, requestedBoardId, now = () => new Date().toISOString()) {
      const owner = boundedIdentifier(sessionId, 'sessionId')
      if (requestedBoardId !== undefined) {
        const board = await this.readBoard(requestedBoardId)
        assertOwner(board, owner)
        return board
      }
      const active = await readJson(activePath(owner))
      if (active?.boardId !== undefined) {
        try {
          const board = await this.readBoard(active.boardId)
          assertOwner(board, owner)
          return board
        } catch (error) {
          if (error?.code !== 'unknown-board') throw error
        }
      }
      const names = (await readdir(boardsRoot)).filter(name => name.endsWith('.json'))
      const boards = []
      for (const name of names) {
        try {
          const board = await readJson(join(boardsRoot, name))
          if (board?.sessionId === owner && isValidBoard(board)) boards.push(board)
        } catch {
          // Ignore interrupted sibling writes.
        }
      }
      boards.sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt))
        || String(right.boardId).localeCompare(String(left.boardId)))
      if (boards[0] === undefined) {
        throw canvasError('no-board', noBoardMessage, 404)
      }
      await this.setActive(owner, boards[0].boardId, now())
      return boards[0]
    },
  }
}
