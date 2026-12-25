import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { canvasError } from './errors.js'

export const DEFAULT_CONTENT_TYPES = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.drawio', 'application/vnd.jgraph.mxfile'],
  ['.eot', 'application/vnd.ms-fontobject'],
  ['.excalidraw', 'application/json; charset=utf-8'],
  ['.gif', 'image/gif'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.ttf', 'font/ttf'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.wasm', 'application/wasm'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.xml', 'application/xml; charset=utf-8'],
])

export const STRICT_CANVAS_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
  + "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; "
  + "worker-src 'self' blob:; frame-src 'self'; frame-ancestors 'self'; "
  + "base-uri 'none'; form-action 'none'; object-src 'none'"

const LOOPBACK_HOST_PATTERN = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/iu

export function requireOwnerPeer(res, peer) {
  if (peer?.principal?.kind === 'owner') return true
  sendJson(res, peer === undefined ? 401 : 403, {
    code: peer === undefined ? 'unauthorized' : 'forbidden',
    message: peer === undefined ? '需要已认证的 DSH 会话。' : '需要 owner 权限。',
  })
  return false
}

export function sameOriginMutationGuard(headerName) {
  return (req, res) => {
    const reject = message => {
      const body = Buffer.from(JSON.stringify({ code: 'same-origin-required', message }))
      res.writeHead(403, {
        'content-type': 'application/json; charset=utf-8',
        'content-length': String(body.byteLength),
      }).end(body)
    }
    if (String(req.headers[headerName] ?? '') !== '1') {
      reject('缺少同源请求标记。')
      return false
    }
    const fetchSite = req.headers['sec-fetch-site']
    if (fetchSite !== undefined && !['same-origin', 'none'].includes(String(fetchSite))) {
      reject('拒绝跨站请求。')
      return false
    }
    if (req.headers.origin !== undefined) {
      try {
        const originUrl = new URL(String(req.headers.origin))
        const host = String(req.headers.host ?? '')
        const isDesktopAppOrigin = originUrl.protocol === 'dsh-app:'
          && originUrl.host === 'app'
          && LOOPBACK_HOST_PATTERN.test(host)
        if (!isDesktopAppOrigin && originUrl.host !== host) {
          throw new Error('origin')
        }
      } catch {
        reject('请求 Origin 与 DSH 服务不一致。')
        return false
      }
    }
    return true
  }
}

export async function readJsonBody(req, maximum = 5 * 1024 * 1024) {
  const essence = String(req.headers['content-type'] ?? '').split(';', 1)[0]?.trim().toLowerCase()
  if (essence !== 'application/json') {
    throw canvasError('unsupported-media-type', 'Content-Type 必须是 application/json。', 415)
  }
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.byteLength
    if (size > maximum) throw canvasError('payload-too-large', '请求体过大。', 413)
    chunks.push(Buffer.from(chunk))
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('object')
    return value
  } catch {
    throw canvasError('invalid-json', '请求体必须是 JSON 对象。', 400)
  }
}

export function sendJson(res, status, value, { head = false, etag } = {}) {
  const body = Buffer.from(JSON.stringify(value))
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', etag ? 'no-cache' : 'no-store')
  if (etag) res.setHeader('etag', etag)
  res.setHeader('content-length', String(body.byteLength))
  res.setHeader('x-content-type-options', 'nosniff')
  if (head || res.req?.method === 'HEAD') {
    res.end()
    return
  }
  res.end(body)
}

export function checkNotModified(req, res, etag) {
  if (!etag) return false
  const ifNoneMatch = req?.headers?.['if-none-match']
  if (typeof ifNoneMatch !== 'string' || ifNoneMatch.trim() === '') return false
  const candidates = ifNoneMatch.split(',').map(token => token.trim())
  if (!candidates.includes('*') && !candidates.includes(etag)) return false
  res.statusCode = 304
  res.setHeader('etag', etag)
  res.setHeader('cache-control', 'no-cache')
  res.end()
  return true
}

export function createStaticAssetHandler({
  rootDir,
  contentTypes = DEFAULT_CONTENT_TYPES,
  csp = STRICT_CANVAS_CSP,
}) {
  const resolvedRoot = resolve(rootDir)
  return async (req, res, route) => {
    let decoded
    try {
      decoded = decodeURIComponent(route)
    } catch {
      res.writeHead(400).end()
      return
    }
    if (decoded === '' || decoded.startsWith('/') || decoded.includes('\0')
      || decoded.includes('\\') || decoded.split('/').some(part => part === '..' || part === '')) {
      res.writeHead(404).end()
      return
    }
    const target = resolve(resolvedRoot, ...decoded.split('/'))
    if (!target.startsWith(`${resolvedRoot}${sep}`)) {
      res.writeHead(404).end()
      return
    }
    let info
    try {
      info = await stat(target)
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
        res.writeHead(404).end()
        return
      }
      throw error
    }
    if (!info.isFile()) {
      res.writeHead(404).end()
      return
    }
    const ext = extname(target).toLowerCase()
    const type = contentTypes.get(ext) ?? 'application/octet-stream'
    res.writeHead(200, {
      'content-type': type,
      'content-length': String(info.size),
      'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=86400',
      'content-security-policy': csp,
      'cross-origin-resource-policy': 'same-origin',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    })
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    await new Promise((resolveStream, rejectStream) => {
      const stream = createReadStream(target)
      const finish = () => {
        if (!res.writableEnded) stream.destroy()
        resolveStream()
      }
      stream.on('error', rejectStream)
      res.on('finish', finish)
      res.on('close', finish)
      stream.pipe(res)
    })
  }
}
