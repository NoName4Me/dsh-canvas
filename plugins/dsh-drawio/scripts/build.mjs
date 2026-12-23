import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { build } from 'esbuild'

const pluginRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const stageDir = join(pluginRoot, '.stage')
const drawioOut = join(stageDir, 'drawio')
const distDir = join(pluginRoot, 'dist')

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

const sourcePkg = JSON.parse(await readFile(join(pluginRoot, 'package.json'), 'utf8'))
const provenancePath = join(pluginRoot, 'vendor', 'next-ai-drawio-mcp-0.4.15-provenance.json')
const provenance = JSON.parse(await readFile(provenancePath, 'utf8'))
const archivePath = join(pluginRoot, 'vendor', 'next-ai-drawio-mcp-0.4.15.tgz')
const archiveBytes = await readFile(archivePath)
const actualSha = createHash('sha256').update(archiveBytes).digest('hex')
if (actualSha !== provenance.archiveSha256) {
  throw new Error(`draw.io vendor archive hash mismatch: ${actualSha}`)
}

await rm(stageDir, { recursive: true, force: true })
await rm(distDir, { recursive: true, force: true })
await mkdir(drawioOut, { recursive: true })
await mkdir(distDir, { recursive: true })

// 1. Bundle server entry with @jonge/dsh-canvas-* and elkjs inlined (zero workspace:* deps)
await build({
  entryPoints: [join(pluginRoot, 'src', 'plugin.js')],
  outfile: join(stageDir, 'plugin.js'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['node:*'],
  banner: {
    js: '// Bundled by dsh-drawio scripts/build.mjs — standalone DSH plugin\n',
  },
})

// 2. Unpack vendored draw.io static editor into .stage/drawio/
const files = tarFiles(archiveBytes)
const prefix = `${provenance.vendoredPath}/`
for (const [path, bytes] of files) {
  if (!path.startsWith(prefix)) continue
  const rel = path.slice(prefix.length)
  if (!rel || rel.split('/').some(p => !p || p === '..')) continue
  const out = join(drawioOut, ...rel.split('/'))
  await mkdir(dirname(out), { recursive: true })
  await writeFile(out, bytes)
}
await writeFile(join(stageDir, 'drawio-provenance.json'), `${JSON.stringify(provenance, null, 2)}\n`, 'utf8')

// 3. Copy runtime manifests & client bundle
await cp(join(pluginRoot, 'src', 'client.js'), join(stageDir, 'client.js'))
await cp(join(pluginRoot, 'cordis.patch.yml'), join(stageDir, 'cordis.patch.yml'))
await cp(join(pluginRoot, 'locale'), join(stageDir, 'locale'), { recursive: true })
await cp(join(pluginRoot, 'README.md'), join(stageDir, 'README.md'))

// 4. Write clean standalone package.json without workspace:* dependencies
const packedPkg = {
  name: sourcePkg.name,
  version: sourcePkg.version,
  description: sourcePkg.description,
  type: 'module',
  main: 'plugin.js',
  exports: {
    '.': './plugin.js',
    './client': './client.js',
    './locale/*.json': './locale/*.json',
    './package.json': './package.json',
  },
  files: [
    'plugin.js',
    'client.js',
    'cordis.patch.yml',
    'locale/*.json',
    'README.md',
    'drawio',
    'drawio-provenance.json',
  ],
  engines: sourcePkg.engines,
  author: sourcePkg.author,
  repository: sourcePkg.repository,
  homepage: sourcePkg.homepage,
  bugs: sourcePkg.bugs,
  publishConfig: sourcePkg.publishConfig,
  dsh: sourcePkg.dsh,
  license: sourcePkg.license,
}
await writeFile(join(stageDir, 'package.json'), `${JSON.stringify(packedPkg, null, 2)}\n`, 'utf8')

// 5. Pack standalone .tgz
const packed = spawnSync('npm', ['pack', '--pack-destination', distDir], { cwd: stageDir, encoding: 'utf8' })
if (packed.status !== 0) {
  throw new Error(packed.stderr || packed.stdout || 'npm pack failed')
}
console.log('Built standalone dsh-drawio plugin:', packed.stdout.trim())
