import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'

test('玩法页一次安装全部，单项失败后继续，再试时跳过已装的插件', {
  skip: !['win32', 'darwin'].includes(process.platform),
}, async t => {
  const home = mkdtempSync(join(tmpdir(), 'pond-install-'))
  const folder = join(home, 'profiles', 'desktop', 'node_modules', 'dsh-pond')
  const state = join(home, 'bili-duty')
  const cleanups = []
  t.after(() => {
    for (const dispose of cleanups.reverse()) dispose()
    rmSync(home, { recursive:true, force:true })
  })
  mkdirSync(folder, { recursive:true })
  mkdirSync(state)
  for (const file of ['lib', 'index.js', 'package.json']) {
    cpSync(new URL('../' + file, import.meta.url), join(folder, file), { recursive:true })
  }
  const cli = join(home, 'mock.cjs')
  writeFileSync(join(state, 'config.json'), JSON.stringify({ dshBin:cli, autoUpdate:false, dmWatch:false }))
  writeFileSync(cli, [
    "const assert = require('node:assert/strict')",
    "const fs = require('node:fs')",
    "const { join } = require('node:path')",
    "const args = process.argv.slice(2)",
    "assert.deepEqual(args.slice(0, 4), ['plugin', '--profile', 'desktop', 'add'])",
    "assert.equal(process.env.DSH_HOME, __dirname)",
    "const source = args[4]",
    "const id = ({ 'https://fishbowltown.com/dsh/pkg/dsh-fishbowl-town-latest.tgz':'dsh-fishbowl-town', '@flizzywine/dsh-tavern':'@flizzywine/dsh-tavern' })[source]",
    "assert.ok(id && args.length === 5)",
    "const calls = join(__dirname, 'calls.txt')",
    "const first = !fs.existsSync(calls)",
    "fs.appendFileSync(calls, id + '\\n')",
    "if (first && id === 'dsh-fishbowl-town') process.exit(1)",
    "const dir = join(__dirname, 'profiles', 'desktop', 'node_modules', id)",
    "fs.mkdirSync(dir, { recursive:true })",
    "fs.writeFileSync(join(dir, 'package.json'), JSON.stringify({ name:id }))",
  ].join('\n'))
  const { apply } = await import(pathToFileURL(join(folder, 'index.js')))
  const handlers = new Map()
  apply({
    get: key => key === 'dshHomePath' ? (...parts) => join(home, ...parts) : undefined,
    logger: { info() {}, warn() {} },
    tools: { register() {} }, settings: { register() {} },
    effect(fn) { const dispose = fn(); if (dispose) cleanups.push(dispose) },
    webServer: { register(spec) { handlers.set(spec.path, spec.handler) } },
  }, {})
  async function request(path, body) {
    const req = Object.assign(Readable.from([JSON.stringify(body || {})]), {
      url:'/api/pond/' + path, headers:{ host:'localhost', 'content-type':'application/json' },
      method:body ? 'POST' : 'GET',
    })
    let data
    await handlers.get('/api/pond')(req, { writeHead() {}, end:raw => { data = JSON.parse(raw) } })
    return data
  }

  const first = await request('plugins/install-all', { confirm:true, spec:'ignored' })
  assert.equal(first.ok, false)
  assert.deepEqual(first.results.map(r => [r.id,r.status]), [['town','failed'],['tavern','installed']])
  const retry = await request('plugins/install-all', { confirm:true })
  assert.equal(retry.ok, true)
  assert.deepEqual(retry.results.map(r => [r.id,r.status]), [['town','installed'],['tavern','already-installed']])
  assert.ok((await request('home')).plugins.every(p => p.installed))
  assert.deepEqual(readFileSync(join(home, 'calls.txt'), 'utf8').trim().split('\n'),
    ['dsh-fishbowl-town','@flizzywine/dsh-tavern','dsh-fishbowl-town'])
})
