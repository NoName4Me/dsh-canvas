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
import { DrawioCanvasService } from './service.js'

export const name = '@jonge/dsh-drawio'
export const inject = ['tools', 'agents']

const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url))
const PREFIX = '/dsh-drawio'
// Works both from source (src/plugin.js -> ../drawio) and bundled (.stage/plugin.js -> ./drawio)
const DRAWIO_ROOT = existsSync(join(PACKAGE_ROOT, 'drawio'))
  ? join(PACKAGE_ROOT, 'drawio')
  : join(PACKAGE_ROOT, '..', 'drawio')
const requireSameOrigin = sameOriginMutationGuard('x-dsh-drawio')
const serveAsset = createStaticAssetHandler({ rootDir: DRAWIO_ROOT })

function visualGuidanceText() {
  return [
    'Current same-origin draw.io visual contract:',
    '- Follow the user\'s explicit style, colors, brand, and reference examples first.',
    '- Otherwise preserve the board\'s existing visual language and choose a cohesive theme (editorial/technical/warm/monochrome).',
    '- Avoid draw.io defaults (#dae8fc, #d5e8d4, #e1d5e7, #fff2cc, #f8cecc). Prefer role-based nodes over ad-hoc colors.',
    '- Session stickiness: keep editing the active draw.io board in this session unless the user asks to switch engines.',
  ].join('\n')
}

export function createDrawioSelectionContext(selection) {
  return createSelectionContextMessage({
    kind: 'dsh-drawio',
    sectionName: 'drawio-selection',
    selection,
    idKey: 'cellIds',
    listKey: 'selectedCellIds',
    verifyTool: 'drawio_get_selection',
    editTool: 'drawio_edit',
    visualGuidance: visualGuidanceText(),
  })
}

export function createDrawioDesignContext(selection) {
  return createDesignContextMessage({
    kind: 'dsh-drawio',
    sectionName: 'drawio-design',
    selection,
    visualGuidance: visualGuidanceText(),
  })
}

export function apply(ctx) {
  const drawingForbidden = new WeakMap()
  const service = new DrawioCanvasService({
    dataRoot: join(dshHome(), 'dsh-drawio'),
  })
  const toolDisposers = service.registerTools(ctx.tools, agent => drawingForbidden.get(agent) !== true)
  const ready = service.initialize()
  ready.catch(error => ctx.logger?.warn?.(`dsh-drawio: ${error?.message ?? error}`))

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
    const context = createDrawioSelectionContext(selection)
    if (context !== undefined) {
      return {
        ...decision,
        messages: [...decision.messages, context],
      }
    }
    const activeEngine = await getActiveEngine(sessionId, { dataRoot: service.activeEngineRoot })
    if (!shouldInjectDesignContext({ activeEngine, engine: 'drawio' })) return decision
    const designContext = createDrawioDesignContext(selection)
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
          if (route.startsWith('/drawio/')) {
            if (!['GET', 'HEAD'].includes(req.method)) {
              res.writeHead(405, { allow: 'GET, HEAD' }).end()
              return
            }
            await ready
            await serveAsset(req, res, route.slice('/drawio/'.length))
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
    }), 'dsh-drawio: HTTP and static editor')
  })

  ctx.effect(() => () => {
    for (const dispose of toolDisposers.reverse()) dispose()
    void ready.catch(() => undefined)
  }, 'dsh-drawio: tools')
}

export default { name, inject, apply }
