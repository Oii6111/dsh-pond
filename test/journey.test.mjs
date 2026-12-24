import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate as yieldTurn } from 'node:timers/promises'
import { games, playGame } from '../lib/arcade.mjs'
import { createJourney } from '../lib/journey.mjs'
import { createLock, normalizePlan } from '../lib/departures.mjs'
import { createRoutes, biliStop, pondStop } from '../lib/routes.mjs'
import { nextMoment } from '../lib/day-trip.mjs'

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

test('足迹按小时增长，玻璃瓶线索触发实际游戏，重启后 18 点只交付一次', async t => {
  t.mock.method(Math, 'random', () => 0)
  const now = new Date(2026, 4, 1, 12)
  const clock = () => new Date(now)
  const prompts = []
  const model = async p => {
    prompts.push(p)
    return p.includes('可选路线') ? '{"id":"poem","reason":"隐藏的原因"}' : '隐藏的故事'
  }
  const visits = []
  const draw = async id => {
    visits.push(id)
    if (id === 'games') return { ...await playGame('darts', 123), game:'darts' }
    return { title:id, material:'实际体验的素材' }
  }
  const { journey, dir, log, routes, lock } = setup(t, model, { draw }, clock)
  const prior = Array.from({length:12}, (_,i)=>({id:'stars', text:'旧卡', at:new Date(2026,3,30-i).toISOString()}))
  writeFileSync(join(dir,'postcards.json'), JSON.stringify(prior))
  assert.equal(journey.start('test','auto',{pack:'任意提示'}).started,false)
  assert.equal(journey.start('test','poem',{}).started,false)
  const r = journey.start('test','auto',{pack:'玻璃瓶'})
  assert.equal(r.journey.phase, 'packing')
  assert.equal(r.journey.completed, 0)
  assert.equal(r.journey.total, 7)
  assert.equal(journey.start('test','auto',{}).busy,true)
  await journey.tick()
  assert.equal(lock.busy,false)
  assert.equal(journey.status().journey.completed,1)
  assert.equal(prompts.length,1)
  now.setMinutes(59)
  await journey.tick()
  assert.deepEqual(visits,['poem'])
  journey.dispose()
  const other = createJourney({dir, log, routes, model, clock, lock:createLock(dir,log),persona:()=>''})
  assert.equal(other.status().journey.phase,'away')
  assert.deepEqual(other.status().postcards,prior)
  assert.doesNotMatch(JSON.stringify(other.status()),/隐藏的|实际体验的素材/)
  assert.equal(other.start('window:noon:auto').busy,true)
  now.setHours(13,0)
  await other.tick()
  assert.equal(other.status().journey.completed,2)
  assert.match(other.status().journey.note,/湿纸条/)
  assert.deepEqual(visits,['poem'])
  now.setHours(14)
  await other.tick()
  assert.equal(other.status().journey.completed,3)
  assert.deepEqual(visits,['poem','games'])
  now.setHours(17,59,59,999)
  assert.equal(other.status().traveling,true)
  now.setHours(18,0,0,0)
  await other.tick()
  assert.equal(other.status().traveling,false)
  const card = other.status().postcard
  assert.equal(card.text,'隐藏的故事')
  assert.equal(card.moments.length,7)
  assert.match(card.moments[2].text,/三镖分别得到/)
  assert.equal(visits.length,3)
  assert.match(prompts[1],/玻璃瓶/)
  assert.match(prompts[1],/怎么接了个代打单/)
  assert.equal(other.status().postcards.length,12)
  assert.equal(other.start('test','auto',{}).started,false)
  await other.tick()
  assert.equal(prompts.length,2)
  now.setDate(2)
  now.setHours(8)
  assert.equal(other.status().canDayTrip,true)
  assert.equal(other.status().returnedAt,'')
})

test('模型无法写卡时仍交付实际足迹', async t => {
  const now = new Date(2026,4,1,17,59)
  const { journey } = setup(t, async p => {
    if (p.includes('可选路线')) return '{"id":"poem"}'
    throw Error('未登录')
  }, {}, () => new Date(now))
  journey.start('test','auto',{pack:''})
  await journey.tick()
  const {returnAt,outingId} = journey.status().journey
  assert.equal(journey.status().journey.total,1)
  assert.equal(journey.recall(returnAt,outingId).ok,true)
  await journey.tick()
  const {postcard} = journey.status()
  assert.match(postcard.text,/记在下面/)
  assert.equal(postcard.pack,'')
  assert.equal(postcard.moments.length,1)
})

test('带同一件行囊时会换一条线索，后续路线跟着改变', () => {
  const available = ['poem', 'games', 'radio']
  const day = { pack:'玻璃瓶', steps:[{kind:'stop', id:'poem'}], previousThread:'bottle' }
  const note = nextMoment(day, available)
  assert.equal(note.thread,'rain')
  assert.deepEqual(nextMoment({ ...day, steps:[...day.steps,note] }, available), { target:'radio', thread:'rain' })
})

test('自主决策只列可用站点，排除上一站，选站和写卡分开', async t => {
  const prompts = []
  const { dir, run, journey } = setup(t, async p => {
    prompts.push(p)
    if (p.includes('可选路线')) return '{"id":"poem","reason":"想听个故事"}'
    return '船靠岸了。'
  })
  writeFileSync(join(dir, 'postcard.json'), JSON.stringify({ id:'stars', at:'2026-01-01', text:'以前的卡' }))
  assert.match(journey.start('test','bili').error, /需登录/)
  const s = await run()
  assert.equal(prompts.length, 2)
  assert.match(prompts[0], /喜欢热闹/)
  assert.doesNotMatch(prompts[0], /"id":"(bili|pond|tavern|stars)"/)
  assert.match(prompts[1], /唐詩|詩里|两句|一首/)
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
  for (let i = 0; i < 13; i++) await run('poem')
  assert.equal(journey.status().postcards.length, 12)
  assert.equal(normalizePlan('BILI，pond'), 'bili,pond')
  assert.equal(normalizePlan('invalid'), 'auto')
})

test('提前归家只带已经完成的足迹，重启及到点不重复写卡', async t => {
  const now = new Date(2026,4,1,8)
  const clock = () => new Date(now)
  let calls = 0
  const model = async () => ++calls === 1 ? '{"id":"poem","reason":"去玩"}' : '提前回来了'
  const { journey, dir, log, routes, lock } = setup(t, model, {}, clock)
  const { returnAt, outingId } = journey.start('test','auto',{ pack:'饭团' }).journey
  await journey.tick()
  now.setHours(11)
  assert.equal(journey.status().postcard, null)
  assert.equal(journey.recall(returnAt,'stale').ok, false)
  assert.equal(journey.recall(returnAt,outingId).journey.phase, 'returning')
  await journey.tick()
  const result = journey.status()
  assert.equal(result.postcard.text, '提前回来了')
  assert.equal(result.postcard.moments.length, 1)
  assert.ok(result.postcard.gift)
  assert.equal(result.canDayTrip, false)
  assert.equal(journey.start('test','auto',{}).started,false)
  assert.equal(result.traveling, false)
  assert.equal(journey.recall(returnAt, outingId).ok, false)
  now.setHours(18)
  const next = createJourney({ dir, routes, log, model, lock, clock })
  await next.tick()
  assert.equal(next.status().postcards.length, 1)
  assert.equal(calls, 2)
})

test('第一站尚未完成时也可以叫回来，不写未完成的活动', async t => {
  const now = new Date(2026,4,1,12)
  let writing = false
  let notify
  const visiting = new Promise(resolve => { notify = resolve })
  const draw = async (id, last, read, signal) => {
    notify()
    return new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once:true })
    })
  }
  const { journey } = setup(t, async p => {
    if (p.includes('可选路线')) return '{"id":"poem"}'
    writing = true
  }, { draw }, () => new Date(now))
  const { returnAt, outingId } = journey.start('test','auto',{}).journey
  await visiting
  assert.equal(journey.recall(returnAt,outingId).ok,true)
  await journey.tick()
  const result = journey.status()
  assert.equal(result.traveling,false)
  assert.equal(result.postcard.moments.length,0)
  assert.equal(writing,false)
})

test('能接回旧版已经写好明信片的一日游', async t => {
  const now = new Date(2026,4,1,12)
  const { journey, dir } = setup(t, () => assert.fail('旧卡无需重写'), {}, () => now)
  const due = new Date(2026,4,1,18).toISOString()
  writeFileSync(join(dir,'postcard.json'), JSON.stringify({id:'poem',text:'旧版封存卡',returnAt:due,at:due}))
  assert.equal(journey.status().journey.phase,'away')
  assert.equal(journey.recall(due).postcard.text,'旧版封存卡')
})

test('13 款上游游戏运行并产生可复现的成绩、午间便笺和归家礼物', async t => {
  assert.equal(Object.keys(games).length, 13)
  for (const id of Object.keys(games)) {
    const result = await playGame(id, 123)
    assert.deepEqual(await playGame(id, 123), result)
    assert.match(result.material, /[0-9]/)
    assert.doesNotMatch(result.material, /undefined|NaN|Infinity/)
    assert.ok(result.url.endsWith('/games/' + id))
  }
  const prompts = []
  const { journey } = setup(t, async p => {
    prompts.push(p)
    return prompts.length === 1 ? '{"id":"games"}' : '我回来啦'
  }, {}, () => new Date(2026, 4, 1, 13))
  const { journey:day } = journey.start('test','auto',{pack:'饭团'})
  await journey.tick()
  const away = journey.status()
  assert.equal(away.postcard, null)
  assert.equal(journey.recall(day.returnAt).ok,true)
  await journey.tick()
  const { postcard } = journey.status()
  const game = games[postcard.url.split('/').at(-1)]
  assert.equal(postcard.id,'games')
  assert.equal(away.journey.note,game[3])
  assert.equal(postcard.gift,game[2])
  assert.ok(prompts[1].includes(postcard.title))
  assert.ok(prompts[0].includes('"id":"games"'))
  for (const id of Object.keys(games)) assert.ok(!prompts[0].includes('"id":"'+id+'"'))
  await assert.rejects(playGame('../config'), /未知游戏/)
})

test('旧版单款游戏足迹按玩游戏一站去重，旧卡仍保留原名', async t => {
  const { journey, dir, run } = setup(t, async p => {
    if (!p.includes('可选路线')) return '今天去看星星'
    assert.ok(!p.includes('"id":"games"'))
    return '{"id":"stars"}'
  })
  writeFileSync(join(dir,'postcards.json'),JSON.stringify([{id:'fishing',label:'塘边钓鱼',text:'旧战绩',at:'2026-01-01'}]))
  assert.equal(journey.status().destinations.filter(d=>d.id==='games').length,1)
  const s = await run()
  assert.equal(s.postcard.id,'stars')
  assert.equal(s.postcard.via,'model')
  assert.equal(s.postcards[1].label,'塘边钓鱼')
})
