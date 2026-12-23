import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import { apply } from '../index.js'
import { drawTrip, destinations, tripPrompt } from '../lib/trip.mjs'

test('随机出游不连续抽同一站，离线时每一站都有内容', async () => {
  const offline = async () => { throw Error('offline') }
  for (const { id } of destinations) {
    const card = await drawTrip(id, '', offline)
    assert.ok(card.title)
    assert.match(card.url, /^https:\/\//)
    assert.notEqual((await drawTrip('random', id, offline)).id, id)
    assert.equal(Boolean(card.local), ['food', 'anime', 'town'].includes(id))
    assert.ok(tripPrompt(card, '小鱼').includes(card.title))
  }
  await assert.rejects(drawTrip('__proto__'), /未知/)
  await assert.rejects(drawTrip('https://example.org'), /未知/)
})

test('只接收菜单中的菜谱和带数字 ID 的番组', async () => {
  const dish = await drawTrip('food', '', async () => '- [广告](https://example.org)\n- [跳转](dishes/../link.md)\n- [煎饺](dishes/breakfast/煎饺.md)')
  assert.equal(dish.title, '煎饺')
  assert.equal(dish.local, false)
  const item = id => ({ type: 'tv', titleTranslate: { 'zh-Hans': ['片名'] }, sites: [{ site: 'bangumi', id }] })
  const show = await drawTrip('anime', '', async () => JSON.stringify([item('../'), item('123')]))
  assert.equal(show.url, 'https://bgm.tv/subject/123')
})

test('小镇只读取公开日报一个短片段，不把服务端其他字段塞进提示词', async () => {
  const card = await drawTrip('town', '', async url => {
    assert.match(url, /^https:\/\/www\.fishbowltown\.com\/town\/api\/paper\/\d{8}$/)
    return JSON.stringify({ day: url.slice(-8), text: '小镇日报\n\n## 茶摊\n\n上新啦[F1,F2]', ads: ['广告'] })
  })
  assert.equal(card.title, '茶摊')
  assert.match(card.material, /上新啦/)
  assert.doesNotMatch(tripPrompt(card), /广告|F1/)
  assert.ok((await drawTrip('town', '', async () => '{}')).local)
})

test('通过设置页出游和排班，独立于 B 站工具、配额和日报', async t => {
  const home = mkdtempSync(join(tmpdir(), 'pond-trip-'))
  const dir = join(home, 'bili-duty')
  const cli = join(home, 'mock.cjs')
  mkdirSync(dir)
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ dshBin: cli, autoUpdate: false, dmWatch: false, perDay: 0 }))
  writeFileSync(cli, [
    "const args = process.argv.slice(2)",
    "if (args[1] !== 'bili-duty' || !args.at(-1).includes('明信片')) process.exit(1)",
    "console.error('诊断信息')",
    "console.log('给你留了半船月光')",
  ].join('\n'))
  const cleanups = []
  const handlers = new Map()
  let tick
  t.after(() => {
    for (const fn of cleanups.reverse()) fn()
    rmSync(home, { recursive: true, force: true })
  })
  const timer = t.mock.method(global, 'setInterval', (cb, ms) => {
    if (ms === 60000 && !tick) tick = cb
    return { unref() {} }
  })
  apply({
    get: key => key === 'dshHomePath' ? (...parts) => join(home, ...parts) : undefined,
    logger: { info() {}, warn() {} },
    tools: { register() {} }, settings: { register() {} },
    effect(fn) { const dispose = fn(); if (typeof dispose === 'function') cleanups.push(dispose) },
    webServer: { register(spec) { handlers.set(spec.path, spec.handler) } },
  }, {})
  timer.mock.restore()
  async function request(path, body, prefix = '/api/pond') {
    const req = Object.assign(Readable.from([JSON.stringify(body || {})]), {
      url: prefix + '/' + path, headers: { host: 'localhost' }, method: body ? 'POST' : 'GET',
    })
    let result
    await handlers.get(prefix)(req, { writeHead() {}, end(raw) { result = JSON.parse(raw) } })
    return result
  }
  async function done() {
    for (let n = 0; n < 100; n++) {
      const s = await request('status')
      if (!s.traveling) return s
      await wait(40)
    }
    assert.fail('等待明信片超时')
  }
  const homePage = await request('home')
  assert.equal(homePage.destinations.length, 7)
  assert.equal(homePage.destinations.filter(d => d.available).length, 5)
  assert.equal(homePage.config, undefined)
  assert.equal(homePage.home, undefined)
  const initial = await request('status', undefined, '/api/bili-duty')
  assert.equal(initial.config.dshBin, cli)
  assert.equal(initial.config.roundPlan, 'auto')
  assert.equal(initial.config.peakValley, false)
  assert.equal(existsSync(join(dir, 'mcp_server.py')), false)
  assert.equal((await request('trip', { to: 'bad' })).started, false)
  assert.equal((await request('trip', { to: 'poem' })).started, true)
  assert.equal((await request('trip', { to: 'food' })).busy, true)
  const status = await done()
  assert.equal(status.postcard?.text, '给你留了半船月光', status.tripError)
  assert.doesNotMatch(readFileSync(join(dir, 'trip-overlay.yml'), 'utf8'), /POND_KEY|mcp|python/i)
  assert.equal(status.pickedToday, 0)
  assert.equal(existsSync(status.report), false)
  const config = await request('config', { roundPlan: 'Trip,invalid', peakValley: true, night: false })
  assert.equal(config.config.roundPlan, 'trip')
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-22T05:00:00Z') })
  t.mock.method(global, 'fetch', async () => { throw Error('offline') })
  await tick()
  const scheduled = await done()
  assert.equal(scheduled.lastWhy, 'noon:trip')
  assert.notEqual(scheduled.postcard.id, 'poem')
  await tick()
  assert.equal((await request('status')).traveling, false)
  assert.equal(existsSync(scheduled.report), false)

  // 同一 HTTP 入口兼容立即出游与一日游。跨日恢复不靠常驻计时器。
  t.mock.timers.setTime(+new Date(2026, 11, 23, 8))
  const day = await request('trip', { dayTrip:true, pack:'玻璃瓶' })
  assert.equal(day.journey.phase,'packing')
  for (let n = 0; n < 100 && (await request('home')).busy; n++) await wait(40)
  const away = await request('home')
  assert.equal(away.journey?.phase,'away',away.tripError)
  assert.equal(away.journey.pack,'玻璃瓶')
  assert.equal(away.postcard.at,scheduled.postcard.at)
  assert.equal((await request('trip',{ to:'auto' })).started,false)
  t.mock.timers.setTime(+new Date(2026, 11, 23, 18))
  const back = await request('home')
  assert.equal(back.traveling,false)
  assert.ok(back.postcard.gift)
  assert.equal(back.postcard.returnAt,day.journey.returnAt)
})
