import { createHash } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { lstat, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { context } from 'esbuild'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const drawioPluginDir = join(root, 'plugins', 'dsh-drawio')
const excalidrawPluginDir = join(root, 'plugins', 'dsh-excalidraw')

function parseArgs(argv) {
  const opts = {
    profile: 'web',
    only: undefined,
    install: true,
    boot: true,
    bootExplicit: false,
    once: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--profile') {
      opts.profile = argv[i + 1]
      i += 1
    } else if (arg.startsWith('--profile=')) {
      opts.profile = arg.slice('--profile='.length)
    } else if (arg === '--only') {
      opts.only = argv[i + 1]
      i += 1
    } else if (arg.startsWith('--only=')) {
      opts.only = arg.slice('--only='.length)
    } else if (arg === '--no-install') {
      opts.install = false
    } else if (arg === '--no-boot') {
      opts.boot = false
      opts.bootExplicit = true
    } else if (arg === '--boot') {
      opts.boot = true
      opts.bootExplicit = true
    } else if (arg === '--once') {
      opts.once = true
      if (!opts.bootExplicit) opts.boot = false
    } else {
      throw new Error(`Unknown flag: ${arg}`)
    }
  }
  if (opts.only !== undefined && !['drawio', 'excalidraw'].includes(opts.only)) {
    throw new Error(`--only must be "drawio" or "excalidraw", got "${opts.only}"`)
  }
  if (!opts.profile) {
    throw new Error('--profile requires a non-empty name')
  }
  return opts
}

function tarFiles(bytes) {
  const raw = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes
  const files = new Map()
  let offset = 0
  let paxPath = null
  let longName = null
  while (offset + 512 <= raw.length) {
    const header = raw.subarray(offset, offset + 512)
    if (header.every(b => b === 0)) break
    const nameRaw = header.subarray(0, 100).toString('utf8').replace(/\0.*$/u, '')
    const prefixRaw = header.subarray(345, 500).toString('utf8').replace(/\0.*$/u, '')
    const sizeRaw = header.subarray(124, 136).toString('utf8').replace(/\0.*$/u, '').trim()
    const typeFlag = String.fromCharCode(header[156])
    const size = sizeRaw ? Number.parseInt(sizeRaw, 8) : 0
    const dataStart = offset + 512
    const dataEnd = dataStart + size
    const data = raw.subarray(dataStart, dataEnd)
    offset = dataStart + Math.ceil(size / 512) * 512
    if (typeFlag === 'L') { longName = data.toString('utf8').replace(/\0.*$/u, ''); continue }
    if (typeFlag === 'x') {
      const m = data.toString('utf8').match(/\d+ path=([^\n]+)\n/u)
      if (m) paxPath = m[1]
      continue
    }
    const path = paxPath ?? longName ?? (prefixRaw ? `${prefixRaw}/${nameRaw}` : nameRaw)
    paxPath = null
    longName = null
    if (typeFlag === '0' || typeFlag === '\0') {
      files.set(path.replace(/^\.\//u, ''), Buffer.from(data))
    }
  }
  return files
}

async function prepareDrawioAssets() {
  const outDir = join(drawioPluginDir, 'drawio')
  const markerPath = join(outDir, '.provenance-sha256')
  const provenancePath = join(drawioPluginDir, 'vendor', 'next-ai-drawio-mcp-0.4.15-provenance.json')
  const archivePath = join(drawioPluginDir, 'vendor', 'next-ai-drawio-mcp-0.4.15.tgz')
  const provenance = JSON.parse(await readFile(provenancePath, 'utf8'))

  if (existsSync(join(outDir, 'index.html')) && existsSync(markerPath)) {
    const existingSha = (await readFile(markerPath, 'utf8')).trim()
    if (existingSha === provenance.archiveSha256) {
      console.log('[dev] draw.io assets already ready.')
      return
    }
  }

  console.log('[dev] Extracting draw.io assets once for dev...')
  const archiveBytes = await readFile(archivePath)
  const actualSha = createHash('sha256').update(archiveBytes).digest('hex')
  if (actualSha !== provenance.archiveSha256) {
    throw new Error(`draw.io vendor archive hash mismatch: ${actualSha}`)
  }
  await rm(outDir, { recursive: true, force: true })
  await mkdir(outDir, { recursive: true })
  const files = tarFiles(archiveBytes)
  const prefix = `${provenance.vendoredPath}/`
  for (const [path, bytes] of files) {
    if (!path.startsWith(prefix)) continue
    const rel = path.slice(prefix.length)
    if (!rel || rel.split('/').some(p => !p || p === '..')) continue
    const target = join(outDir, ...rel.split('/'))
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, bytes)
  }
  await writeFile(markerPath, `${provenance.archiveSha256}\n`, 'utf8')
  console.log('[dev] draw.io assets extracted.')
}

async function ensureSymlink(targetPath, linkPath) {
  let needsCreate = true
  try {
    const info = await lstat(linkPath)
    if (info.isSymbolicLink() && existsSync(linkPath)) {
      needsCreate = false
    } else {
      await rm(linkPath, { recursive: true, force: true })
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  if (needsCreate) {
    await symlink(targetPath, linkPath)
  }
}

async function prepareExcalidrawEditor({ watch }) {
  const editorOut = join(excalidrawPluginDir, 'editor')
  const prodDist = join(excalidrawPluginDir, 'node_modules', '@excalidraw', 'excalidraw', 'dist', 'prod')
  await mkdir(editorOut, { recursive: true })

  await ensureSymlink(join(prodDist, 'index.css'), join(editorOut, 'index.css'))
  await ensureSymlink(join(prodDist, 'fonts'), join(editorOut, 'fonts'))

  const indexHtml = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Excalidraw Whiteboard</title>
  <link rel="stylesheet" href="./index.css" />
  <style>
    html, body, #root { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
  </style>
</head>
<body>
  <div id="root"></div>
  <script type="module" src="./app.js"></script>
</body>
</html>
`
  await writeFile(join(editorOut, 'index.html'), indexHtml, 'utf8')

  const ctx = await context({
    entryPoints: [join(excalidrawPluginDir, 'src', 'editor-app.jsx')],
    outfile: join(editorOut, 'app.js'),
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    jsx: 'automatic',
    sourcemap: true,
    define: {
      'process.env.NODE_ENV': '"development"',
      'process.env.IS_PREACT': '"false"',
    },
    plugins: [
      {
        name: 'dev-log',
        setup(build) {
          build.onEnd(result => {
            if (result.errors.length === 0) {
              console.log('[dev] excalidraw editor built.')
            }
          })
        },
      },
    ],
  })

  await ctx.rebuild()
  if (watch) {
    await ctx.watch()
    return ctx
  }
  await ctx.dispose()
  return null
}

function checkDshVersion() {
  const probe = spawnSync('dsh', ['--version'], { encoding: 'utf8' })
  if (probe.error) {
    throw new Error(`Failed to invoke dsh CLI: ${probe.error.message}`)
  }
  const versionText = `${probe.stdout ?? ''}\n${probe.stderr ?? ''}`.trim()
  const match = versionText.match(/(\d+)\.(\d+)\.(\d+)/u)
  if (match) {
    const major = Number(match[1])
    const minor = Number(match[2])
    if (major === 0 && minor < 3) {
      throw new Error(
        `Detected dsh ${match[0]}, but this repo targets DSH >= 0.3.0. `
        + 'Please upgrade your local dsh CLI to 0.3.x first (e.g. `dsh update` or `npm i -g @deepseek-ai/dsh@latest`).',
      )
    }
    console.log(`[dev] Using dsh ${versionText.split(/\r?\n/u)[0]}`)
  }
}

function linkPluginsIntoProfile(profile, dirs) {
  const targets = dirs.map(dir => `link:${dir}`)
  console.log(`[dev] Linking plugins into dsh profile "${profile}": ${targets.join(' ')}`)
  const result = spawnSync('dsh', ['plugin', '--profile', profile, 'add', ...targets], {
    stdio: 'inherit',
  })
  if (result.error) {
    throw new Error(`Failed to invoke dsh CLI: ${result.error.message}`)
  }
  if (result.status !== 0) {
    throw new Error(`dsh plugin add exited with code ${result.status}`)
  }
}

const opts = parseArgs(process.argv.slice(2))
const enableDrawio = opts.only === undefined || opts.only === 'drawio'
const enableExcalidraw = opts.only === undefined || opts.only === 'excalidraw'
const activeDirs = [
  ...(enableDrawio ? [drawioPluginDir] : []),
  ...(enableExcalidraw ? [excalidrawPluginDir] : []),
]

let watchCtx = null
try {
  if (opts.install || opts.boot) checkDshVersion()
  if (enableDrawio) await prepareDrawioAssets()
  if (enableExcalidraw) watchCtx = await prepareExcalidrawEditor({ watch: !opts.once })
  if (opts.install) linkPluginsIntoProfile(opts.profile, activeDirs)
  if (!opts.boot) {
    if (watchCtx) await watchCtx.dispose()
    process.exit(0)
  }

  console.log(`[dev] Booting dsh --profile ${opts.profile} ...`)
  const child = spawn('dsh', ['--profile', opts.profile], { stdio: 'inherit' })
  const shutdown = async signal => {
    if (child.exitCode === null) child.kill(signal)
    if (watchCtx) {
      await watchCtx.dispose()
      watchCtx = null
    }
  }
  process.on('SIGINT', () => { void shutdown('SIGINT') })
  process.on('SIGTERM', () => { void shutdown('SIGTERM') })

  child.on('exit', async (code, signal) => {
    if (watchCtx) {
      await watchCtx.dispose()
      watchCtx = null
    }
    if (signal) process.kill(process.pid, signal)
    process.exit(code ?? 0)
  })
} catch (error) {
  if (watchCtx) await watchCtx.dispose()
  console.error(`[dev] ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}
