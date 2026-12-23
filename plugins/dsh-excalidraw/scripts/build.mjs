import { spawnSync } from 'node:child_process'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const pluginRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const stageDir = join(pluginRoot, '.stage')
const editorOut = join(stageDir, 'editor')
const distDir = join(pluginRoot, 'dist')
const excalidrawProdDist = join(pluginRoot, 'node_modules', '@excalidraw', 'excalidraw', 'dist', 'prod')

const sourcePkg = JSON.parse(await readFile(join(pluginRoot, 'package.json'), 'utf8'))

await rm(stageDir, { recursive: true, force: true })
await rm(distDir, { recursive: true, force: true })
await mkdir(editorOut, { recursive: true })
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
    js: '// Bundled by dsh-excalidraw scripts/build.mjs — standalone DSH plugin\n',
  },
})

// 2. Bundle Excalidraw same-origin browser editor app
await build({
  entryPoints: [join(pluginRoot, 'src', 'editor-app.jsx')],
  outfile: join(editorOut, 'app.js'),
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  jsx: 'automatic',
  minify: true,
  define: {
    'process.env.NODE_ENV': '"production"',
    'process.env.IS_PREACT': '"false"',
  },
})

// 3. Copy local CSS and font assets for 100% offline same-origin serving
await cp(join(excalidrawProdDist, 'index.css'), join(editorOut, 'index.css'))
await cp(join(excalidrawProdDist, 'fonts'), join(editorOut, 'fonts'), { recursive: true })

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

// 4. Copy runtime manifests & client bundle
await cp(join(pluginRoot, 'src', 'client.js'), join(stageDir, 'client.js'))
await cp(join(pluginRoot, 'cordis.patch.yml'), join(stageDir, 'cordis.patch.yml'))
await cp(join(pluginRoot, 'locale'), join(stageDir, 'locale'), { recursive: true })
await cp(join(pluginRoot, 'README.md'), join(stageDir, 'README.md'))

// 5. Write clean standalone package.json without workspace:* dependencies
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
    'editor',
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

// 6. Pack standalone .tgz
const packed = spawnSync('npm', ['pack', '--pack-destination', distDir], { cwd: stageDir, encoding: 'utf8' })
if (packed.status !== 0) {
  throw new Error(packed.stderr || packed.stdout || 'npm pack failed')
}
console.log('Built standalone dsh-excalidraw plugin:', packed.stdout.trim())
