import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import {
  DIAGRAM_TYPES,
  DIRECTIONS,
  NODE_ROLES,
  SAFE_ID_PATTERN,
  boundedText,
} from '@jonge/dsh-canvas-ir'
import {
  DEFAULT_BOARD_ID,
  boundedIdentifier,
  canvasError,
  checkNotModified,
  createSessionBoardStore,
  executionSession,
  finiteInteger,
  messageOf,
  readJsonBody,
  recordActiveEngine,
  sendJson,
} from '@jonge/dsh-canvas-kit'
import { layoutDiagram } from '@jonge/dsh-canvas-layout'
import { THEME_NAMES } from '@jonge/dsh-canvas-theme'
import {
  MAX_SCENE_BYTES,
  applySceneEdits,
  layoutToExcalidrawScene,
  summarizeSceneElements,
} from './excalidraw-convert.js'

const MAX_SELECTION_ELEMENTS = 512
const TOOL_NAMES = [
  'excalidraw_create',
  'excalidraw_get_selection',
  'excalidraw_get_diagram',
  'excalidraw_edit',
  'excalidraw_open',
]

function outputSchema(properties, required = []) {
  return {
    type: 'object',
    properties,
    required,
    additionalProperties: false,
  }
}

const BOARD_PROPERTIES = {
  boardId: { type: 'string' },
  sessionId: { type: 'string' },
  revision: { type: 'integer' },
  pageId: { type: 'string' },
  pageName: { type: 'string' },
  title: { type: 'string' },
}

function renderJson(_args, value) {
  return [{ type: 'text', text: JSON.stringify(value, null, 2) }]
}

function boardMeta(value) {
  return {
    boardId: value.boardId,
    sessionId: value.sessionId,
    revision: value.revision,
    pageId: value.pageId,
    pageName: value.pageName,
    title: value.title,
  }
}

export class ExcalidrawCanvasService {
  constructor({
    dataRoot,
    activeEngineRoot = join(dataRoot, '..', 'dsh-canvas'),
    now = () => new Date().toISOString(),
    createId = randomUUID,
  }) {
    this.dataRoot = dataRoot
    this.activeEngineRoot = activeEngineRoot
    this.now = now
    this.createId = createId
    this.store = createSessionBoardStore({
      dataRoot: join(dataRoot, 'excalidraw'),
      boardIdPattern: DEFAULT_BOARD_ID,
      isValidBoard: board => board?.scene?.type === 'excalidraw' && Array.isArray(board.scene.elements),
      noBoardMessage: '当前会话还没有 Excalidraw 白板，请先调用 excalidraw_create。',
    })
  }

  async initialize() {
    await this.store.initialize()
  }

  clientBoard(board) {
    return {
      boardId: board.boardId,
      sessionId: board.sessionId,
      revision: board.revision,
      pageId: board.pageId,
      pageName: board.pageName,
      title: board.title,
      description: board.description,
      diagramType: board.diagramType ?? 'whiteboard',
      sketchStyle: board.sketchStyle ?? 'sketch',
      scene: board.scene,
      selection: board.selection,
      createdAt: board.createdAt,
      updatedAt: board.updatedAt,
    }
  }

  toolResult(board, extra = {}) {
    return {
      boardId: board.boardId,
      sessionId: board.sessionId,
      revision: board.revision,
      pageId: board.pageId,
      pageName: board.pageName,
      title: board.title,
      ...extra,
    }
  }

  async createBoard(sessionId, args) {
    const owner = boundedIdentifier(sessionId, 'sessionId')
    if (typeof args !== 'object' || args === null || Array.isArray(args)) {
      throw canvasError('invalid-input', '创建参数必须是对象。', 400)
    }
    const title = boundedText(args.title, 'title', 200)
    const description = args.description === undefined
      ? ''
      : boundedText(args.description, 'description', 4_000, { empty: true })
    const sketchStyle = args.sketchStyle === 'clean' ? 'clean' : 'sketch'

    const laid = await layoutDiagram({
      type: args.diagramType ?? args.type ?? 'whiteboard',
      title,
      description,
      theme: args.visualTheme ?? args.theme ?? 'auto',
      direction: args.direction,
      groups: args.groups ?? [],
      nodes: args.nodes ?? [],
      edges: args.edges ?? [],
      participants: args.participants ?? [],
      messages: args.messages ?? [],
      notes: args.notes ?? [],
    })

    return await this.store.withLock(`session:${owner}`, async () => {
      const boardId = this.createId()
      if (!DEFAULT_BOARD_ID.test(boardId)) {
        throw canvasError('invalid-board-id', '画板 ID 生成器返回了无效值。', 500)
      }
      const pageId = 'scene-1'
      const pageName = title
      const createdAt = this.now()
      const scene = layoutToExcalidrawScene(laid, {
        visualTheme: args.visualTheme ?? args.theme,
        sketchStyle,
      })
      const board = {
        schemaVersion: 1,
        boardId,
        sessionId: owner,
        title,
        description,
        diagramType: laid.type,
        sketchStyle,
        pageId,
        pageName,
        revision: 1,
        scene,
        selection: {
          elementIds: [],
          elements: [],
          selectedAt: null,
        },
        createdAt,
        updatedAt: createdAt,
      }
      await this.store.writeBoard(board)
      await this.store.setActive(owner, boardId, createdAt)
      await recordActiveEngine(owner, 'excalidraw', boardId, createdAt, { dataRoot: this.activeEngineRoot })
      return this.toolResult(board, { diagramType: laid.type, sketchStyle })
    })
  }

  async activateBoard(sessionId, boardId) {
    const owner = boundedIdentifier(sessionId, 'sessionId')
    const board = await this.store.readBoard(boardId)
    this.store.assertOwner(board, owner)
    return await this.store.withLock(`session:${owner}`, async () => {
      const updatedAt = this.now()
      await this.store.setActive(owner, board.boardId, updatedAt)
      await recordActiveEngine(owner, 'excalidraw', board.boardId, updatedAt, { dataRoot: this.activeEngineRoot })
      return this.toolResult(board)
    })
  }

  async getBoard(sessionId, args = {}) {
    if (typeof args !== 'object' || args === null || Array.isArray(args)) {
      throw canvasError('invalid-input', '参数必须是对象。', 400)
    }
    return this.clientBoard(await this.store.resolveBoard(sessionId, args.boardId, this.now))
  }

  async getDiagram(sessionId, args = {}) {
    const board = await this.store.resolveBoard(sessionId, args.boardId, this.now)
    const result = this.toolResult(board, {
      diagramType: board.diagramType ?? 'whiteboard',
      elements: summarizeSceneElements(board.scene.elements),
    })
    if (args.includeScene === true) {
      result.scene = board.scene
    }
    return result
  }

  async getSelection(sessionId, args = {}) {
    const board = await this.store.resolveBoard(sessionId, args?.boardId, this.now)
    return this.toolResult(board, {
      selection: board.selection ?? { elementIds: [], elements: [], selectedAt: null },
    })
  }

  async openBoard(sessionId, args = {}) {
    const board = await this.store.resolveBoard(sessionId, args?.boardId, this.now)
    return await this.activateBoard(sessionId, board.boardId)
  }

  async updateSelection({ boardId, sessionId, revision, pageId, elements }) {
    return await this.store.withLock(boardId, async () => {
      const board = await this.store.readBoard(boardId)
      this.store.assertOwner(board, sessionId)
      finiteInteger(revision, 'revision', { minimum: 1 })
      if (revision !== board.revision) {
        throw canvasError(
          'revision-conflict',
          `白板已从修订 ${revision} 更新到 ${board.revision}，请刷新后重试。`,
          409,
          { currentRevision: board.revision },
        )
      }
      if (pageId !== undefined && pageId !== board.pageId) {
        throw canvasError('unknown-page', '选区来自其他画板页，已拒绝写入。', 409, { pageId: board.pageId })
      }
      if (!Array.isArray(elements) || elements.length > MAX_SELECTION_ELEMENTS) {
        throw canvasError('invalid-selection', '选区必须是最多 512 个元素的数组。', 400)
      }
      const normalized = []
      const ids = new Set()
      for (const [index, el] of elements.entries()) {
        if (typeof el !== 'object' || el === null || Array.isArray(el)) {
          throw canvasError('invalid-selection', `elements[${index}] 无效。`, 400)
        }
        const id = typeof el.id === 'string' && SAFE_ID_PATTERN.test(el.id) ? el.id : undefined
        if (!id) throw canvasError('invalid-input', `elements[${index}].id 无效。`, 400)
        if (ids.has(id)) continue
        ids.add(id)
        normalized.push({
          id,
          type: typeof el.type === 'string' ? el.type.slice(0, 64) : 'rectangle',
          label: typeof el.label === 'string' ? el.label.slice(0, 8_000) : '',
        })
      }
      board.selection = {
        elementIds: normalized.map(el => el.id),
        elements: normalized,
        selectedAt: this.now(),
      }
      board.updatedAt = board.selection.selectedAt
      await this.store.writeBoard(board)
      return this.toolResult(board, { selection: board.selection })
    })
  }

  async saveBoard({ boardId, sessionId, expectedRevision, scene }) {
    return await this.store.withLock(boardId, async () => {
      const board = await this.store.readBoard(boardId)
      this.store.assertOwner(board, sessionId)
      finiteInteger(expectedRevision, 'expectedRevision', { minimum: 1 })
      if (expectedRevision !== board.revision) {
        throw canvasError(
          'revision-conflict',
          `白板已从修订 ${expectedRevision} 更新到 ${board.revision}，未覆盖较新的修改。`,
          409,
          { currentRevision: board.revision },
        )
      }
      if (!scene || scene.type !== 'excalidraw' || !Array.isArray(scene.elements)) {
        throw canvasError('invalid-scene', '场景必须是有效的 Excalidraw v2 JSON 对象。', 400)
      }
      if (Buffer.byteLength(JSON.stringify(scene), 'utf8') > MAX_SCENE_BYTES) {
        throw canvasError('invalid-scene', '场景数据超过 4 MiB。', 413)
      }
      board.scene = scene
      board.revision += 1
      board.updatedAt = this.now()
      await this.store.writeBoard(board)
      return this.clientBoard(board)
    })
  }

  async editBoard(sessionId, args) {
    if (typeof args !== 'object' || args === null || Array.isArray(args)) {
      throw canvasError('invalid-input', '编辑参数必须是对象。', 400)
    }
    const resolved = await this.store.resolveBoard(sessionId, args.boardId, this.now)
    return await this.store.withLock(resolved.boardId, async () => {
      const board = await this.store.readBoard(resolved.boardId)
      this.store.assertOwner(board, sessionId)
      finiteInteger(args.expectedRevision, 'expectedRevision', { minimum: 1 })
      if (args.expectedRevision !== board.revision) {
        throw canvasError(
          'revision-conflict',
          `白板已从修订 ${args.expectedRevision} 更新到 ${board.revision}，未写入任何修改。`,
          409,
          { currentRevision: board.revision },
        )
      }
      const { scene, changedElementIds } = applySceneEdits(board.scene, {
        elementIds: args.elementIds ?? [],
        sets: args.sets ?? [],
        operations: args.operations ?? [],
        visualTheme: args.visualTheme ?? 'auto',
        sketchStyle: args.sketchStyle ?? board.sketchStyle ?? 'sketch',
      })
      board.scene = scene
      board.revision += 1
      board.updatedAt = this.now()
      await this.store.writeBoard(board)
      return this.toolResult(board, { changedElementIds })
    })
  }

  toolDefinitions(canCreate = () => false) {
    const boardInput = {
      boardId: { type: 'string', description: '白板 UUID；省略时使用当前会话最近激活的 Excalidraw 白板。' },
    }
    const boardIdOnly = outputSchema(BOARD_PROPERTIES, Object.keys(BOARD_PROPERTIES))
    return [
      {
        name: 'excalidraw_create',
        description: '仅用于**轻快白板与概念草图**：概念讲解、头脑风暴、产品线框、教学示意图、低密度流程图/思维导图（≤15 个节点）与自由便签批注，或用户明确点名 Excalidraw / 白板 / 手绘草图。'
          + '【互斥边界】不要用于复杂多泳道、UML/ER、高密度系统架构（>15 个节点）、多页文档或要求导出正式 .drawio 文件的工程交付（此类场景应使用 drawio_create）。'
          + '支持 5 类 diagramType：whiteboard、flowchart、architecture、sequence、mindmap，自动通过 @jonge/dsh-canvas-layout 完成 CJK 感知排版；支持 sketchStyle：sketch（手绘风，默认）与 clean（规整矢量风）。'
          + '尽量在单次 excalidraw_create 调用中一次性产出完整白板（包含全部 nodes、groups、edges、notes），完成后宿主会在回复末尾自动展示“打开白板”卡片，**无需额外再调用 excalidraw_open，也不要在同一轮里重复创建或无故多次调用 excalidraw_edit**。创建成功后服务端已完成无重叠自动布局，无需再调用 excalidraw_get_diagram 校验或重复微调，直接回复用户即可。正文只需简述结果，不要编造链接或文件路径。',
        parameters: outputSchema({
          title: { type: 'string' },
          description: { type: 'string' },
          diagramType: { type: 'string', enum: [...DIAGRAM_TYPES] },
          direction: { type: 'string', enum: [...DIRECTIONS] },
          visualTheme: { type: 'string', enum: ['auto', ...THEME_NAMES] },
          sketchStyle: { type: 'string', enum: ['sketch', 'clean'] },
          groups: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                label: { type: 'string' },
                parentId: { type: 'string' },
                role: { type: 'string', enum: [...NODE_ROLES] },
                style: { type: 'string' },
              },
              required: ['id'],
              additionalProperties: false,
            },
          },
          nodes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                label: { type: 'string' },
                role: { type: 'string', enum: [...NODE_ROLES] },
                groupId: { type: 'string' },
                parentId: { type: 'string' },
                x: { type: 'number' },
                y: { type: 'number' },
                width: { type: 'number' },
                height: { type: 'number' },
                style: { type: 'string' },
              },
              required: ['id', 'label'],
              additionalProperties: false,
            },
          },
          edges: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                source: { type: 'string' },
                target: { type: 'string' },
                label: { type: 'string' },
                kind: { type: 'string' },
                lineStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
                bidirectional: { type: 'boolean' },
                style: { type: 'string' },
              },
              required: ['id', 'source', 'target'],
              additionalProperties: false,
            },
          },
          participants: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                label: { type: 'string' },
                role: { type: 'string', enum: [...NODE_ROLES] },
              },
              required: ['id', 'label'],
              additionalProperties: false,
            },
          },
          messages: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                from: { type: 'string' },
                to: { type: 'string' },
                label: { type: 'string' },
                kind: { type: 'string', enum: ['sync', 'async', 'reply', 'self'] },
                groupId: { type: 'string' },
              },
              required: ['id', 'from', 'to'],
              additionalProperties: false,
            },
          },
          notes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                text: { type: 'string' },
                label: { type: 'string' },
                targetId: { type: 'string' },
                groupId: { type: 'string' },
                role: { type: 'string', enum: [...NODE_ROLES] },
              },
              required: ['id'],
              additionalProperties: false,
            },
          },
        }, ['title']),
        output: {
          schema: outputSchema({
            ...BOARD_PROPERTIES,
            diagramType: { type: 'string' },
            sketchStyle: { type: 'string' },
          }, [...Object.keys(BOARD_PROPERTIES), 'diagramType', 'sketchStyle']),
          render: renderJson,
          presentationMeta: (_args, value) => boardMeta(value),
        },
        execute: async (args, exec) => {
          const sessionId = executionSession(exec)
          if (!canCreate(exec.agent)) {
            throw canvasError('drawing-not-requested', '本轮用户明确要求不要绘图，请直接用文字回答。', 403)
          }
          return await this.createBoard(sessionId, args)
        },
      },
      {
        name: 'excalidraw_get_selection',
        description: '读取当前会话绑定 Excalidraw 白板的实时选区。修改前先核对 boardId、revision 和 elementIds。',
        parameters: outputSchema(boardInput),
        output: {
          schema: outputSchema({
            ...BOARD_PROPERTIES,
            selection: {
              type: 'object',
              properties: {
                elementIds: { type: 'array', items: { type: 'string' } },
                elements: { type: 'array', items: { type: 'object' } },
                selectedAt: { oneOf: [{ type: 'string' }, { type: 'null' }] },
              },
              required: ['elementIds', 'elements', 'selectedAt'],
              additionalProperties: false,
            },
          }, [...Object.keys(BOARD_PROPERTIES), 'selection']),
          render: renderJson,
          presentationMeta: (_args, value) => boardMeta(value),
        },
        execute: async (args, exec) => await this.getSelection(executionSession(exec), args),
        isConcurrencySafe: () => true,
      },
      {
        name: 'excalidraw_get_diagram',
        description: '读取当前会话绑定 Excalidraw 白板的元素摘要与 revision；默认仅返回轻量摘要，仅在确需完整原始 JSON 时传 includeScene: true。',
        parameters: outputSchema({
          ...boardInput,
          includeScene: {
            type: 'boolean',
            description: '默认 false，仅返回轻量元素摘要；仅在确需完整原始 JSON 时传 true。',
          },
        }),
        output: {
          schema: outputSchema({
            ...BOARD_PROPERTIES,
            diagramType: { type: 'string' },
            elements: { type: 'array', items: { type: 'object' } },
            scene: { type: 'object' },
          }, [...Object.keys(BOARD_PROPERTIES), 'diagramType', 'elements']),
          render: renderJson,
          presentationMeta: (_args, value) => boardMeta(value),
        },
        execute: async (args, exec) => await this.getDiagram(executionSession(exec), args),
        isConcurrencySafe: () => true,
      },
      {
        name: 'excalidraw_edit',
        description: '按稳定 elementIds 或结构操作原子修改 Excalidraw 白板，必须传 expectedRevision。add_node / add_note 可省略 x、y 与 width、height，服务端会自动估算尺寸并避让放置。',
        parameters: outputSchema({
          ...boardInput,
          expectedRevision: { type: 'integer' },
          visualTheme: { type: 'string', enum: ['auto', ...THEME_NAMES] },
          sketchStyle: { type: 'string', enum: ['sketch', 'clean'] },
          elementIds: { type: 'array', items: { type: 'string' } },
          sets: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: {
                  type: 'string',
                  enum: ['label', 'text', 'backgroundColor', 'strokeColor', 'strokeStyle', 'strokeWidth', 'roughness', 'opacity', 'fontSize'],
                },
                value: {},
              },
              required: ['name', 'value'],
              additionalProperties: false,
            },
          },
          operations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                kind: { type: 'string', enum: ['add_node', 'add_edge', 'add_note', 'remove_element'] },
                id: { type: 'string' },
                label: { type: 'string' },
                text: { type: 'string' },
                x: { type: 'number' },
                y: { type: 'number' },
                width: { type: 'number' },
                height: { type: 'number' },
                role: { type: 'string', enum: [...NODE_ROLES] },
                source: { type: 'string' },
                target: { type: 'string' },
                edgeKind: { type: 'string', enum: ['sync', 'async', 'reply', 'self'] },
                lineStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
                bidirectional: { type: 'boolean' },
              },
              required: ['kind', 'id'],
              additionalProperties: false,
            },
          },
        }, ['expectedRevision']),
        output: {
          schema: outputSchema({
            ...BOARD_PROPERTIES,
            changedElementIds: { type: 'array', items: { type: 'string' } },
          }, [...Object.keys(BOARD_PROPERTIES), 'changedElementIds']),
          render: renderJson,
          presentationMeta: (_args, value) => boardMeta(value),
        },
        execute: async (args, exec) => await this.editBoard(executionSession(exec), args),
      },
      {
        name: 'excalidraw_open',
        description: '激活当前会话内已有的 Excalidraw 白板。仅在用户要求重新打开已有白板且本轮未调用 excalidraw_create 时使用；刚创建完白板无需再调用本工具。',
        parameters: outputSchema(boardInput),
        output: {
          schema: boardIdOnly,
          render: renderJson,
          presentationMeta: (_args, value) => boardMeta(value),
        },
        execute: async (args, exec) => await this.openBoard(executionSession(exec), args),
        isConcurrencySafe: () => true,
      },
    ]
  }

  registerTools(registry, canCreate) {
    if (typeof registry?.register !== 'function') return []
    const disposers = []
    for (const definition of this.toolDefinitions(canCreate)) disposers.push(registry.register(definition))
    return disposers
  }

  async handle(req, res, route, url) {
    if (route === '/api/excalidraw/active' && ['GET', 'HEAD'].includes(req.method)) {
      try {
        const sessionId = boundedIdentifier(url.searchParams.get('session') ?? '', 'session')
        const board = await this.store.resolveBoard(sessionId, undefined, this.now)
        const etag = `"ex-${board.boardId}-r${board.revision}"`
        if (checkNotModified(req, res, etag)) return true
        sendJson(res, 200, { board: this.clientBoard(board) }, { head: req.method === 'HEAD', etag })
        return true
      } catch (error) {
        const status = Number(error?.status)
        sendJson(res, Number.isInteger(status) && status >= 400 && status < 600 ? status : 500, {
          code: error?.code ?? 'internal-error',
          message: messageOf(error),
          details: error?.details,
        })
        return true
      }
    }
    const match = /^\/api\/excalidraw\/boards\/([^/]+)(\/(?:selection|activate))?$/u.exec(route)
    if (match === null) return false
    const boardId = match[1]
    const selectionRoute = match[2] === '/selection'
    const activateRoute = match[2] === '/activate'
    try {
      if (!selectionRoute && !activateRoute && ['GET', 'HEAD'].includes(req.method)) {
        const sessionId = boundedIdentifier(url.searchParams.get('session') ?? '', 'session')
        const board = await this.store.readBoard(boardId)
        this.store.assertOwner(board, sessionId)
        const etag = `"ex-${board.boardId}-r${board.revision}"`
        if (checkNotModified(req, res, etag)) return true
        sendJson(res, 200, { board: this.clientBoard(board) }, { head: req.method === 'HEAD', etag })
        return true
      }
      if (!selectionRoute && !activateRoute && req.method === 'PUT') {
        const body = await readJsonBody(req, MAX_SCENE_BYTES + 64 * 1024)
        const sessionId = boundedIdentifier(body.sessionId, 'sessionId')
        const saved = await this.saveBoard({
          boardId,
          sessionId,
          expectedRevision: body.expectedRevision,
          scene: body.scene,
        })
        sendJson(res, 200, { board: saved })
        return true
      }
      if (selectionRoute && req.method === 'POST') {
        const body = await readJsonBody(req, 1024 * 1024)
        const sessionId = boundedIdentifier(body.sessionId, 'sessionId')
        const updated = await this.updateSelection({
          boardId,
          sessionId,
          revision: body.revision,
          pageId: body.pageId,
          elements: body.elements,
        })
        sendJson(res, 200, { board: updated })
        return true
      }
      if (activateRoute && req.method === 'POST') {
        const body = await readJsonBody(req, 64 * 1024)
        const sessionId = boundedIdentifier(body.sessionId, 'sessionId')
        const activated = await this.activateBoard(sessionId, boardId)
        sendJson(res, 200, activated)
        return true
      }
      throw canvasError('method-not-allowed', 'Method not allowed', 405)
    } catch (error) {
      const status = Number(error?.status)
      sendJson(res, Number.isInteger(status) && status >= 400 && status < 600 ? status : 500, {
        code: error?.code ?? 'internal-error',
        message: messageOf(error),
        details: error?.details,
      })
      return true
    }
  }
}

export const EXCALIDRAW_TOOL_NAMES = new Set(TOOL_NAMES)
export const EXCALIDRAW_LIMITS = Object.freeze({
  maxSceneBytes: MAX_SCENE_BYTES,
  maxSelectionElements: MAX_SELECTION_ELEMENTS,
})
