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
  DRAWIO_STYLE_PROPERTIES,
  MAX_XML_BYTES,
  layoutToMxfile,
  normalizeCompressedDiagram,
  pageRange,
  updateDiagramCells,
} from './mxfile.js'

const MAX_SELECTION_CELLS = 512
const TOOL_NAMES = [
  'drawio_create',
  'drawio_get_selection',
  'drawio_get_diagram',
  'drawio_edit',
  'drawio_open',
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

export class DrawioCanvasService {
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
      dataRoot: join(dataRoot, 'drawio'),
      boardIdPattern: DEFAULT_BOARD_ID,
      isValidBoard: board => typeof board?.xml === 'string',
      noBoardMessage: '当前会话还没有 draw.io 画板，请先调用 drawio_create。',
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
      diagramType: board.diagramType ?? 'flowchart',
      xml: board.xml,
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

    const laid = await layoutDiagram({
      type: args.diagramType ?? args.type ?? 'flowchart',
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
      const pageId = `page-${this.createId()}`
      const pageName = title
      const createdAt = this.now()
      const xml = layoutToMxfile(laid, {
        pageId,
        pageName,
        visualTheme: args.visualTheme ?? args.theme,
        preserveDrawioPalette: args.preserveDrawioPalette === true,
        now: createdAt,
      })
      const board = {
        schemaVersion: 2,
        boardId,
        sessionId: owner,
        title,
        description,
        diagramType: laid.type,
        pageId,
        pageName,
        revision: 1,
        xml,
        selection: {
          cellIds: [],
          cells: [],
          selectedAt: null,
        },
        createdAt,
        updatedAt: createdAt,
      }
      await this.store.writeBoard(board)
      await this.store.setActive(owner, boardId, createdAt)
      await recordActiveEngine(owner, 'drawio', boardId, createdAt, { dataRoot: this.activeEngineRoot })
      return this.toolResult(board, { diagramType: laid.type })
    })
  }

  async activateBoard(sessionId, boardId) {
    const owner = boundedIdentifier(sessionId, 'sessionId')
    const board = await this.store.readBoard(boardId)
    this.store.assertOwner(board, owner)
    return await this.store.withLock(`session:${owner}`, async () => {
      const updatedAt = this.now()
      await this.store.setActive(owner, board.boardId, updatedAt)
      await recordActiveEngine(owner, 'drawio', board.boardId, updatedAt, { dataRoot: this.activeEngineRoot })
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
    const page = pageRange(board.xml, args.pageId ?? board.pageId)
    return this.toolResult(board, {
      pageId: page.pageId,
      pageName: page.pageName,
      xml: board.xml,
    })
  }

  async getSelection(sessionId, args = {}) {
    const board = await this.store.resolveBoard(sessionId, args?.boardId, this.now)
    return this.toolResult(board, {
      selection: board.selection ?? { cellIds: [], cells: [], selectedAt: null },
    })
  }

  async openBoard(sessionId, args = {}) {
    const board = await this.store.resolveBoard(sessionId, args?.boardId, this.now)
    return await this.activateBoard(sessionId, board.boardId)
  }

  async updateSelection({ boardId, sessionId, revision, pageId, cells }) {
    return await this.store.withLock(boardId, async () => {
      const board = await this.store.readBoard(boardId)
      this.store.assertOwner(board, sessionId)
      finiteInteger(revision, 'revision', { minimum: 1 })
      if (revision !== board.revision) {
        throw canvasError(
          'revision-conflict',
          `画板已从修订 ${revision} 更新到 ${board.revision}，请刷新后重试。`,
          409,
          { currentRevision: board.revision },
        )
      }
      if (pageId !== board.pageId) {
        throw canvasError('unknown-page', '选区来自其他页面，已拒绝写入。', 409, { pageId: board.pageId })
      }
      if (!Array.isArray(cells) || cells.length > MAX_SELECTION_CELLS) {
        throw canvasError('invalid-selection', '选区必须是最多 512 个图元的数组。', 400)
      }
      const normalized = []
      const ids = new Set()
      for (const [index, cell] of cells.entries()) {
        if (typeof cell !== 'object' || cell === null || Array.isArray(cell)) {
          throw canvasError('invalid-selection', `cells[${index}] 无效。`, 400)
        }
        const id = typeof cell.id === 'string' && SAFE_ID_PATTERN.test(cell.id) ? cell.id : undefined
        if (!id) throw canvasError('invalid-input', `cells[${index}].id 无效。`, 400)
        if (ids.has(id)) continue
        ids.add(id)
        normalized.push({
          id,
          type: cell.type === 'edge' ? 'edge' : 'vertex',
          label: typeof cell.label === 'string' ? cell.label.slice(0, 8_000) : '',
          ...(typeof cell.source === 'string' && SAFE_ID_PATTERN.test(cell.source) ? { source: cell.source } : {}),
          ...(typeof cell.target === 'string' && SAFE_ID_PATTERN.test(cell.target) ? { target: cell.target } : {}),
          ...(typeof cell.parent === 'string' && SAFE_ID_PATTERN.test(cell.parent) ? { parent: cell.parent } : {}),
        })
      }
      board.selection = {
        cellIds: normalized.map(cell => cell.id),
        cells: normalized,
        selectedAt: this.now(),
      }
      board.updatedAt = board.selection.selectedAt
      await this.store.writeBoard(board)
      return this.toolResult(board, { selection: board.selection })
    })
  }

  async saveBoard({ boardId, sessionId, expectedRevision, xml, pageId, pageName }) {
    return await this.store.withLock(boardId, async () => {
      const board = await this.store.readBoard(boardId)
      this.store.assertOwner(board, sessionId)
      finiteInteger(expectedRevision, 'expectedRevision', { minimum: 1 })
      if (expectedRevision !== board.revision) {
        throw canvasError(
          'revision-conflict',
          `画板已从修订 ${expectedRevision} 更新到 ${board.revision}，未覆盖较新的修改。`,
          409,
          { currentRevision: board.revision },
        )
      }
      if (typeof xml !== 'string' || Buffer.byteLength(xml, 'utf8') > MAX_XML_BYTES) {
        throw canvasError('invalid-diagram', '图稿 XML 为空或超过 4 MiB。', 400)
      }
      const normalizedXml = normalizeCompressedDiagram(xml)
      if (Buffer.byteLength(normalizedXml, 'utf8') > MAX_XML_BYTES) {
        throw canvasError('invalid-diagram', '解码后的图稿 XML 超过 4 MiB。', 400)
      }
      const page = pageRange(normalizedXml, pageId ?? board.pageId)
      board.xml = normalizedXml
      board.pageId = page.pageId
      board.pageName = pageName === undefined
        ? page.pageName
        : boundedText(pageName, 'pageName', 200)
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
          `画板已从修订 ${args.expectedRevision} 更新到 ${board.revision}，未写入任何图元。`,
          409,
          { currentRevision: board.revision },
        )
      }
      const edited = updateDiagramCells(board.xml, {
        pageId: args.pageId,
        cellIds: args.cellIds ?? [],
        sets: args.sets ?? [],
        operations: args.operations ?? [],
        visualTheme: args.visualTheme,
        preserveDrawioPalette: args.preserveDrawioPalette === true,
      })
      board.xml = edited.xml
      board.pageId = edited.pageId
      board.pageName = edited.pageName
      board.revision += 1
      board.updatedAt = this.now()
      await this.store.writeBoard(board)
      const changedCellIds = new Set(args.cellIds ?? [])
      for (const operation of args.operations ?? []) {
        if (typeof operation?.id === 'string') changedCellIds.add(operation.id)
      }
      return this.toolResult(board, { changedCellIds: [...changedCellIds] })
    })
  }

  toolDefinitions(canCreate = () => false) {
    const boardInput = {
      boardId: { type: 'string', description: '画板 UUID；省略时使用当前会话最近激活的 draw.io 画板。' },
    }
    const boardIdOnly = outputSchema(BOARD_PROPERTIES, Object.keys(BOARD_PROPERTIES))
    return [
      {
        name: 'drawio_create',
        description: '仅用于**正式工程图表交付**：复杂流程图/泳道图、系统与云架构图、多层嵌套容器、UML/时序图、高密度节点（>15 个）、多页文档，或用户明确点名 draw.io / .drawio / 导出正式文件。'
          + '【互斥边界】不要用于头脑风暴、自由涂鸦、手绘概念草图或轻量教学白板（此类场景应使用 excalidraw_create）。'
          + '仅在用户本轮明确要求绘图时调用；单纯询问原理请用文字回答。'
          + '支持 5 类 diagramType：flowchart、architecture、sequence、mindmap、whiteboard。**强烈建议省略节点 x/y 坐标**，服务端会自动使用 @jonge/dsh-canvas-layout（CJK 文本度量 + ELK 正交布局 / 时序与导图确定性布局）排出不重叠、连线清晰的图；仅在用户明确指定坐标时才传 x/y。'
          + '禁用 draw.io 默认粉彩色（#dae8fc、#d5e8d4、#e1d5e7、#fff2cc、#f8cecc），默认按 role 套用克制主题。'
          + '尽量在单次 drawio_create 调用中一次性产出完整图表，完成后宿主会在回复末尾自动展示“打开画布”卡片，**无需额外再调用 drawio_open，也不要在同一轮里重复创建或无故多次调用 drawio_edit**。创建成功后服务端已完成无重叠自动布局，无需再调用 drawio_get_diagram 校验或重复微调，直接回复用户即可。正文只需简述结果，不要编造链接或文件路径。',
        parameters: outputSchema({
          title: { type: 'string' },
          description: { type: 'string' },
          diagramType: { type: 'string', enum: [...DIAGRAM_TYPES] },
          direction: { type: 'string', enum: [...DIRECTIONS] },
          visualTheme: { type: 'string', enum: ['auto', ...THEME_NAMES] },
          preserveDrawioPalette: { type: 'boolean' },
          groups: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                label: { type: 'string' },
                parentId: { type: 'string' },
                role: { type: 'string', enum: [...NODE_ROLES] },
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
          }, [...Object.keys(BOARD_PROPERTIES), 'diagramType']),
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
        name: 'drawio_get_selection',
        description: '读取当前会话绑定 draw.io 画板的实时选区。修改前先核对 boardId、revision 和 cellIds。',
        parameters: outputSchema(boardInput),
        output: {
          schema: outputSchema({
            ...BOARD_PROPERTIES,
            selection: {
              type: 'object',
              properties: {
                cellIds: { type: 'array', items: { type: 'string' } },
                cells: { type: 'array', items: { type: 'object' } },
                selectedAt: { oneOf: [{ type: 'string' }, { type: 'null' }] },
              },
              required: ['cellIds', 'cells', 'selectedAt'],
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
        name: 'drawio_get_diagram',
        description: '读取当前会话绑定 draw.io 画板的完整 XML、页面和 revision。',
        parameters: outputSchema({
          ...boardInput,
          pageId: { type: 'string', description: '可选页面 ID；省略时读取活动页。' },
        }),
        output: {
          schema: outputSchema({
            ...BOARD_PROPERTIES,
            xml: { type: 'string' },
          }, [...Object.keys(BOARD_PROPERTIES), 'xml']),
          render: renderJson,
          presentationMeta: (_args, value) => boardMeta(value),
        },
        execute: async (args, exec) => await this.getDiagram(executionSession(exec), args),
        isConcurrencySafe: () => true,
      },
      {
        name: 'drawio_edit',
        description: '按稳定 cellIds 或结构变更原子修改同一张 draw.io 原图。必须传 expectedRevision 与 pageId。add_node 可省略 x、y 与 width、height，服务端会自动估算尺寸并避让放置；支持可选 groupId 将新节点加入已有分组。',
        parameters: outputSchema({
          ...boardInput,
          expectedRevision: { type: 'integer' },
          pageId: { type: 'string' },
          visualTheme: { type: 'string', enum: ['auto', ...THEME_NAMES] },
          preserveDrawioPalette: { type: 'boolean' },
          cellIds: { type: 'array', items: { type: 'string' } },
          sets: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string', enum: ['label', ...DRAWIO_STYLE_PROPERTIES] },
                value: { type: 'string' },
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
                kind: { type: 'string', enum: ['add_node', 'add_edge', 'remove_cell'] },
                id: { type: 'string' },
                label: { type: 'string' },
                groupId: { type: 'string' },
                x: { type: 'integer' },
                y: { type: 'integer' },
                width: { type: 'integer' },
                height: { type: 'integer' },
                role: { type: 'string', enum: [...NODE_ROLES] },
                style: { type: 'string' },
                source: { type: 'string' },
                target: { type: 'string' },
              },
              required: ['kind', 'id'],
              additionalProperties: false,
            },
          },
        }, ['expectedRevision', 'pageId']),
        output: {
          schema: outputSchema({
            ...BOARD_PROPERTIES,
            changedCellIds: { type: 'array', items: { type: 'string' } },
          }, [...Object.keys(BOARD_PROPERTIES), 'changedCellIds']),
          render: renderJson,
          presentationMeta: (_args, value) => boardMeta(value),
        },
        execute: async (args, exec) => await this.editBoard(executionSession(exec), args),
      },
      {
        name: 'drawio_open',
        description: '激活当前会话内已有的 draw.io 画板。仅在用户要求重新打开已有画板且本轮未调用 drawio_create 时使用；刚创建完画板无需再调用本工具。',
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
    if (route === '/api/drawio/active' && ['GET', 'HEAD'].includes(req.method)) {
      try {
        const sessionId = boundedIdentifier(url.searchParams.get('session') ?? '', 'session')
        const board = await this.store.resolveBoard(sessionId, undefined, this.now)
        const etag = `"dr-${board.boardId}-r${board.revision}"`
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
    const match = /^\/api\/drawio\/boards\/([^/]+)(\/(?:selection|activate))?$/u.exec(route)
    if (match === null) return false
    const boardId = match[1]
    const selectionRoute = match[2] === '/selection'
    const activateRoute = match[2] === '/activate'
    try {
      if (!selectionRoute && !activateRoute && ['GET', 'HEAD'].includes(req.method)) {
        const sessionId = boundedIdentifier(url.searchParams.get('session') ?? '', 'session')
        const board = await this.store.readBoard(boardId)
        this.store.assertOwner(board, sessionId)
        const etag = `"dr-${board.boardId}-r${board.revision}"`
        if (checkNotModified(req, res, etag)) return true
        sendJson(res, 200, { board: this.clientBoard(board) }, { head: req.method === 'HEAD', etag })
        return true
      }
      if (!selectionRoute && !activateRoute && req.method === 'PUT') {
        const body = await readJsonBody(req, MAX_XML_BYTES + 64 * 1024)
        const sessionId = boundedIdentifier(body.sessionId, 'sessionId')
        const saved = await this.saveBoard({
          boardId,
          sessionId,
          expectedRevision: body.expectedRevision,
          xml: body.xml,
          pageId: body.pageId,
          pageName: body.pageName,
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
          cells: body.cells,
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

export const DRAWIO_TOOL_NAMES = new Set(TOOL_NAMES)
export const DRAWIO_LIMITS = Object.freeze({
  maxXmlBytes: MAX_XML_BYTES,
  maxSelectionCells: MAX_SELECTION_CELLS,
})
