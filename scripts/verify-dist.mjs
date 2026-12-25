import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

const PLUGINS = [
  {
    name: '@jonge/dsh-drawio',
    dir: join(root, 'plugins', 'dsh-drawio'),
    requiredFiles: ['plugin.js', 'client.js', 'cordis.patch.yml', 'drawio/index.html', 'drawio-provenance.json'],
  },
  {
    name: '@jonge/dsh-excalidraw',
    dir: join(root, 'plugins', 'dsh-excalidraw'),
    requiredFiles: ['plugin.js', 'client.js', 'cordis.patch.yml', 'editor/index.html', 'editor/app.js', 'editor/index.css'],
  },
]

for (const spec of PLUGINS) {
  const distDir = join(spec.dir, 'dist')
  const tgzFiles = (await readdir(distDir)).filter(name => name.endsWith('.tgz'))
  assert.equal(tgzFiles.length, 1, `Expected 1 .tgz in ${distDir}, found: ${tgzFiles.join(', ')}`)
  const tgzPath = join(distDir, tgzFiles[0])

  const tmp = await mkdtemp(join(tmpdir(), 'dsh-canvas-verify-'))
  try {
    const extract = spawnSync('tar', ['-xzf', tgzPath, '-C', tmp], { encoding: 'utf8' })
    assert.equal(extract.status, 0, `tar failed for ${tgzPath}: ${extract.stderr}`)

    const pkgRoot = join(tmp, 'package')
    const pkg = JSON.parse(await readFile(join(pkgRoot, 'package.json'), 'utf8'))
    assert.equal(pkg.name, spec.name)
    for (const section of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      for (const [dep, ver] of Object.entries(pkg[section] ?? {})) {
        assert.ok(!String(ver).startsWith('workspace:'), `${spec.name} ${section}.${dep} leaked workspace:* (${ver})`)
      }
    }

    for (const rel of spec.requiredFiles) {
      assert.ok(existsSync(join(pkgRoot, rel)), `${spec.name} missing required asset: ${rel}`)
    }

    const clientCheck = spawnSync(process.execPath, ['--check', join(pkgRoot, 'client.js')], { encoding: 'utf8' })
    assert.equal(clientCheck.status, 0, `${spec.name} client.js syntax error: ${clientCheck.stderr}`)

    const mod = await import(pathToFileURL(join(pkgRoot, 'plugin.js')).href)
    assert.equal(mod.name, spec.name, `${spec.name} named export name mismatch`)
    assert.equal(typeof mod.apply, 'function', `${spec.name} missing apply() export`)
    assert.equal(mod.default?.name, spec.name, `${spec.name} default export name mismatch`)
    assert.equal(typeof mod.default?.apply, 'function', `${spec.name} missing default.apply() export`)

    console.log(`[verify:dist] OK ${spec.name} (${tgzFiles[0]})`)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}
