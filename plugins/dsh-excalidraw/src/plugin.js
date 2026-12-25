import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createDesignContextMessage,
  createSelectionContextMessage,
  createStaticAssetHandler,
  dshHome,
  explicitlyForbidsDrawing,
  getActiveEngine,
  requireOwnerPeer,
  sameOriginMutationGuard,
  sendJson,
  shouldInjectDesignContext,
} from '@jonge/dsh-canvas-kit'
import { ExcalidrawCanvasService } from './service.js'

export const name = '@jonge/dsh-excalidraw'
export const inject = ['tools', 'agents']

const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url))
const PREFIX = '/dsh-excalidraw'
const EDITOR_ROOT = existsSync(join(PACKAGE_ROOT, 'editor'))
  ? join(PACKAGE_ROOT, 'editor')
  : join(PACKAGE_ROOT, '..', 'editor')
const requireSameOrigin = sameOriginMutationGuard('x-dsh-excalidraw')
const serveAsset = createStaticAssetHandler({ rootDir: EDITOR_ROOT })

function visualGuidanceText() {
  return [
    'Current same-origin Excalidraw whiteboard visual contract:',
    '- Follow the user\'s explicit style, colors, and brand first.',
    '- Keep boards airy, clear, and approachable; prefer role-based styling and sketchStyle ("sketch" or "clean").',
    '- Session stickiness: keep editing the active Excalidraw board in this session unless the user asks to switch engines.',
  ].join('\n')
}

export function createExcalidrawSelectionContext(selection) {
  return createSelectionContextMessage({
    kind: 'dsh-excalidraw',
    sectionName: 'excalidraw-selection',
    selection,
    idKey: 'elementIds',
    listKey: 'selectedElementIds',
    verifyTool: 'excalidraw_get_selection',
    editTool: 'excalidraw_edit',
    visualGuidance: visualGuidanceText(),
  })
}

export function createExcalidrawDesignContext(selection) {
  return createDesignContextMessage({
    kind: 'dsh-excalidraw',
    sectionName: 'excalidraw-design',
    selection,
    visualGuidance: visualGuidanceText(),
  })
}

export function apply(ctx) {
  const drawingForbidden = new WeakMap()
  const service = new ExcalidrawCanvasService({
    dataRoot: join(dshHome(), 'dsh-excalidraw'),
  })
  const toolDisposers = service.registerTools(ctx.tools, agent => drawingForbidden.get(agent) !== true)
  const ready = service.initialize()
  ready.catch(error => ctx.logger?.warn?.(`dsh-excalidraw: ${error?.message ?? error}`))

  ctx.on('agent/pre-step', async ({ agent, messages, step, signal }, next) => {
    const decision = await next()
    if (!agent) return decision
    if (decision.kind === 'reject' || signal.aborted) {
      drawingForbidden.delete(agent)
      return decision
    }
    const human = Array.isArray(messages)
      ? messages.findLast(message => message?.role === 'user' && message.source?.kind === 'user')
      : undefined
    if (human !== undefined) {
      const text = (Array.isArray(human.content) ? human.content : [])
        .filter(part => part?.type === 'text' && typeof part.text === 'string')
        .map(part => part.text).join('\n')
      drawingForbidden.set(agent, explicitlyForbidsDrawing(text))
    } else if (step === 1 && !drawingForbidden.has(agent)) {
      drawingForbidden.set(agent, false)
    }
    if (step !== 1) return decision
    const sessionId = agent?.id
    if (typeof sessionId !== 'string' || sessionId === '') return decision
    let selection
    try {
      selection = await service.getSelection(sessionId)
    } catch (error) {
      if (['no-board', 'board-session-mismatch', 'unknown-board'].includes(error?.code)) return decision
      throw error
    }
    const context = createExcalidrawSelectionContext(selection)
    if (context !== undefined) {
      return {
        ...decision,
        messages: [...decision.messages, context],
      }
    }
    const activeEngine = await getActiveEngine(sessionId, { dataRoot: service.activeEngineRoot })
    if (!shouldInjectDesignContext({ activeEngine, engine: 'excalidraw' })) return decision
    const designContext = createExcalidrawDesignContext(selection)
    if (designContext === undefined) return decision
    return {
      ...decision,
      messages: [...decision.messages, designContext],
    }
  }, { prepend: true, global: true })

  ctx.inject(['webServer'], routeCtx => {
    routeCtx.effect(() => routeCtx.webServer.register({
      kind: 'prefix',
      path: PREFIX,
      auth: 'required',
      handler: async (req, res, peer) => {
        if (!requireOwnerPeer(res, peer)) return
        const url = new URL(String(req.url), 'http://localhost')
        const route = url.pathname.slice(PREFIX.length) || '/'
        try {
          if (route.startsWith('/api/') && !['GET', 'HEAD'].includes(req.method)) {
            if (!requireSameOrigin(req, res)) return
          }
          if (await service.handle(req, res, route, url)) return
          if (route.startsWith('/editor/')) {
            if (!['GET', 'HEAD'].includes(req.method)) {
              res.writeHead(405, { allow: 'GET, HEAD' }).end()
              return
            }
            await ready
            await serveAsset(req, res, route.slice('/editor/'.length))
            return
          }
          res.writeHead(404).end()
        } catch (error) {
          if (res.headersSent) {
            res.destroy(error)
            return
          }
          const status = Number(error?.status)
          sendJson(res, Number.isInteger(status) && status >= 400 && status < 600 ? status : 500, {
            code: error?.code ?? 'internal-error',
            message: error instanceof Error ? error.message : String(error),
          })
        }
      },
    }), 'dsh-excalidraw: HTTP and static editor')
  })

  ctx.effect(() => () => {
    for (const dispose of toolDisposers.reverse()) dispose()
    void ready.catch(() => undefined)
  }, 'dsh-excalidraw: tools')
}

export default { name, inject, apply }
