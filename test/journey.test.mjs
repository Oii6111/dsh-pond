import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate as yieldTurn } from 'node:timers/promises'
import { createJourney } from '../lib/journey.mjs'
import { createLock, normalizePlan } from '../lib/departures.mjs'
import { createRoutes, biliStop, pondStop } from '../lib/routes.mjs'

function setup(t, model, overrides = {}, clock) {
  const dir = mkdtempSync(join(tmpdir(), 'journey-'))
  const log = () => {}
  const lock = createLock(dir, log)
  const routes = createRoutes({
    bili: { unavailable: () => '需登录' }, pond: { unavailable: () => '需加入' }, ...overrides,
  })
  const journey = createJourney({ dir, routes, model, log, persona: () => '喜欢热闹', lock, clock })
  t.after(() => {
    journey.dispose()
    rmSync(dir, { recursive: true, force: true })
  })
  const run = async to => {
    assert.equal(journey.start('test', to).started, true)
    assert.equal(journey.start('test', to).busy, true)
    await yieldTurn()
    assert.equal(lock.busy, false)
    return journey.status()
  }
  return { journey, run, dir, log, routes, lock }
}

test('一日游跨宿主恢复，午间只显示便笺，18 点交付一次且不用重跑模型', async t => {
  const now = new Date(2026, 4, 1, 8)
  const clock = () => new Date(now)
  const prompts = []
  const model = async p => {
    prompts.push(p)
    return p.includes('可选路线') ? '{"id":"tavern","reason":"隐藏的原因"}' : '隐藏的故事'
  }
  const { journey, dir, log, routes, lock } = setup(t, model, {}, clock)
  const prior = Array.from({length:12}, (_,i)=>({id:'poem', text:'旧卡', at:new Date(2026,3,30-i).toISOString()}))
  writeFileSync(join(dir,'postcards.json'), JSON.stringify(prior))
  assert.equal(journey.start('test','auto',{pack:'任意提示'}).started,false)
  assert.equal(journey.start('test','poem',{}).started,false)
  const r = journey.start('test','auto',{pack:'小相机'})
  assert.equal(r.journey.phase, 'packing')
  assert.equal(journey.status().journey.id, undefined)
  assert.equal(journey.start('test','auto',{}).busy,true)
  await yieldTurn()
  assert.equal(lock.busy,false)
  assert.match(prompts[1],/小相机/)
  assert.match(prompts[1],/双人船票/)
  journey.dispose()
  const other = createJourney({dir, log, routes, model, clock, lock:createLock(dir,log),persona:()=>''})
  assert.equal(other.status().journey.phase,'away')
  assert.equal(other.status().journey.note,'')
  assert.deepEqual(other.status().postcards,prior)
  assert.doesNotMatch(JSON.stringify(other.status()),/隐藏的|双人船票/)
  assert.equal(other.start('window:noon:auto').started,false)
  now.setHours(12)
  assert.ok(other.status().journey.note)
  now.setHours(17,59,59,999)
  assert.equal(other.status().traveling,true)
  now.setHours(18,0,0,0)
  assert.equal(other.status().traveling,false)
  assert.equal(other.status().postcard.text,'隐藏的故事')
  assert.equal(other.status().postcard.gift,'双人船票')
  assert.equal(other.status().postcards.length,12)
  assert.equal(other.start('test','auto',{}).started,false)
  now.setDate(2)
  now.setHours(8)
  assert.equal(other.status().canDayTrip,true)
  assert.equal(other.status().returnedAt,'')
  assert.equal(other.status().postcards.filter(c=>c.gift).length,1)
  assert.equal(prompts.length,2)
})

test('一日游失败能重新出发，空手出行、隔天查看都不丢卡', async t => {
  const now = new Date(2026, 4, 1, 17, 59)
  let fail = true
  const { journey } = setup(t, async p => {
    if (p.includes('可选路线')) return '{"id":"tavern"}'
    if (fail) throw Error('未登录')
    return '今天很开心'
  }, {}, ()=>new Date(now))
  journey.start('test','auto',{})
  await yieldTurn()
  assert.equal(journey.status().tripError,'未登录')
  assert.equal(journey.status().canDayTrip,true)
  fail = false
  assert.ok(journey.start('test','auto',{pack:''}).started)
  await yieldTurn()
  now.setDate(3)
  assert.equal(journey.status().postcard.pack,'')
  assert.equal(journey.status().postcard.text,'今天很开心')
  assert.equal(journey.status().canDayTrip,true)
})

test('自主决策只列可用站点，排除上一站，选站和写卡分开', async t => {
  const prompts = []
  const { dir, run, journey } = setup(t, async p => {
    prompts.push(p)
    return prompts.length === 1 ? '{"id":"tavern","reason":"想听个故事"}' : '船靠岸了。'
  })
  writeFileSync(join(dir, 'postcard.json'), JSON.stringify({ id:'poem', at:'2026-01-01', text:'以前的卡' }))
  assert.match(journey.start('test','bili').error, /需登录/)
  const s = await run()
  assert.equal(prompts.length, 2)
  assert.match(prompts[0], /喜欢热闹/)
  assert.doesNotMatch(prompts[0], /"id":"(bili|pond|poem)"/)
  assert.match(prompts[1], /阿渡/)
  assert.equal(s.postcard.via, 'model')
  assert.equal(s.postcard.reason, '想听个故事')
  assert.equal(s.postcards[1].text, '以前的卡')
  assert.equal((await run('poem')).postcard.via, 'manual')
  assert.equal(prompts.length, 3)
})

test('模型选中 B 站只读取视频和字幕，素材不能成为选站指令', async t => {
  const calls = []
  const bili = {
    unavailable: () => '',
    videos: async () => { calls.push('search'); return { videos:[{bvid:'BV1234567890',title:'手帐'}] } },
    subtitle: async id => { calls.push(id); return {text:'片中独有内容'.repeat(200)} },
  }
  const { run } = setup(t, async p => {
    if (p.includes('可选路线')) {
      assert.doesNotMatch(p, /片中独有内容/)
      return '{"id":"bili","reason":"想做手帐"}'
    }
    assert.match(p, /字幕片段/)
    assert.ok(p.length < 1000)
    return '这一页真好看。'
  }, { bili })
  const s = await run()
  assert.deepEqual(calls, ['search','BV1234567890'])
  assert.equal(s.postcard.url, 'https://www.bilibili.com/video/BV1234567890')
  assert.equal(s.postcard.material, undefined)
  const silent = await biliStop({ ...bili, subtitle: async () => null })
  assert.match(silent.activity, /别编/)
})

test('自动选站故障可改道，指定时不代选，失败不覆盖旧卡', async t => {
  const { run } = setup(t, async p => p.includes('可选路线') ? '{"id":"pond"}' : '一首诗。', {
    pond: { unavailable: () => '', feed: async () => null },
  })
  const s = await run()
  assert.equal(s.postcard.via, 'detour')
  const failed = await run('pond')
  assert.match(failed.tripError, /鱼塘/)
  assert.equal(failed.postcard.at, s.postcard.at)
  const item = await pondStop(async () => ({items:[{title:'讨论', body:'有趣', video:{vid:'https://bad.invalid'}}]}))
  assert.equal(item.url, undefined)
})

test('模型给出任意地址时本地选站，跨实例互斥，最多保留 12 张明信片', async t => {
  const { run, journey, dir, log } = setup(t, async p => p.includes('可选路线') ? '{"id":"https://bad.invalid"}' : '安全到家。', {
    draw: async id => ({ id, title:'本地', activity:'游玩' }),
  })
  const other = createLock(dir, log)
  assert.equal(other.acquire('another'), true)
  assert.equal(journey.start('test').busy, true)
  other.release()
  assert.equal((await run()).postcard.via, 'local')
  for (let i = 0; i < 13; i++) await run('tavern')
  assert.equal(journey.status().postcards.length, 12)
  assert.equal(normalizePlan('BILI，pond'), 'bili,pond')
  assert.equal(normalizePlan('invalid'), 'auto')
})
