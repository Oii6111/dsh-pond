import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createConfig } from '../lib/config.mjs'
import { townAccount } from '../lib/town.mjs'

const form = { action:'apply', username:'fish_01', password:'dummy-pass', agree:true, name:'小鱼', persona:'我喜欢旅行' }

test('小镇注册只提交账号，未同意不注册，错误不回传凭证', async () => {
  let count = 0
  const send = async (url, request) => {
    count++
    assert.equal(url,'https://www.fishbowltown.com/_gate/register')
    assert.deepEqual(JSON.parse(request.body), { name:form.username, password:form.password })
    return Response.json({ secret:'private' })
  }
  assert.equal((await townAccount({ ...form, agree:false }, send)).ok, false)
  assert.deepEqual(await townAccount({ ...form, action:'register' }, send), { ok:true, registered:true })
  assert.equal(count, 1)
  const error = await townAccount(form, async () => { throw Error(form.password) })
  assert.doesNotMatch(error.error, /dummy-pass/)
})

test('鱼缸登录仅本次带会话，已有鱼或资格不足不提交申请', async () => {
  for (const stage of ['owner','no','apply']) {
    let calls = 0
    const result = await townAccount(form, async (url, req) => {
      calls++
      if (calls === 1) {
        assert.equal(req.headers.Cookie, undefined)
        assert.match(url, /_outside\/login$/)
        return Response.json({ stage }, { headers:{ 'Set-Cookie':'session=mock; Secure; HttpOnly' } })
      }
      assert.match(url, /_outside\/apply$/)
      assert.equal(req.headers.Cookie, 'session=mock')
      assert.deepEqual(JSON.parse(req.body), { name:'小鱼', persona:form.persona, rules:true })
      return Response.json({ code:'fbo_test', secret:'private' })
    })
    assert.equal(calls, stage === 'apply' ? 2 : 1)
    assert.equal(result.ok, stage === 'apply')
    assert.doesNotMatch(JSON.stringify(result), /private|session|dummy-pass/)
  }
})

test('旧 IP 自动转 HTTPS，私有社区凭证不迁往公网，界面不能覆盖入口', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'community-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  for (const [base, expected] of [['','https://dshpond.com'], ['http://8.130.134.171/','https://dshpond.com'], ['https://private.invalid','https://private.invalid']]) {
    writeFileSync(join(dir,'config.json'), JSON.stringify({ pondBase:base, pondKey:'private' }))
    const settings = createConfig({ settings:{ register() {} } }, {}, dir, () => {})
    assert.equal(settings.cfg.pondBase, expected)
    await settings.update({ pondTravel:false, pondBase:'https://unexpected.invalid' })
    settings.refreshCfg()
    assert.equal(settings.cfg.pondBase, expected)
    assert.equal(settings.cfg.pondKey, 'private')
    assert.equal(settings.cfg.pondTravel, false)
    assert.equal(settings.publicConfig().pondBase, undefined)
  }
})
