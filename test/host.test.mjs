// Run with DSH's bundled Node:
//   ELECTRON_RUN_AS_NODE=1 "<DSH_NODE_EXECUTABLE>" test/host.test.mjs
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
import os from 'node:os'

const here = path.dirname(fileURLToPath(import.meta.url))
const mod = await import(pathToFileURL(path.join(here, '..', 'lib', 'index.js')).href)

// 1. Signing vector: compare with the independently written MIT reference if present.
const fixed = {
  now: new Date('2026-12-19T12:34:56Z'),
  nonce: '11111111-2222-4333-8444-555555555555',
  version: '2023-09-30',
}
const body = JSON.stringify({ CurrentPage: 1, PageSize: 100 })
const ours = mod.signRequest('LTAI_TEST_ACCESS_KEY', 'test-secret-value-0123456789', 'DescribeCoupon', body, '', fixed)
assert.equal(ours.url, 'https://business.aliyuncs.com/')
assert.equal(ours.init.method, 'POST')
assert.match(ours.init.headers.authorization, /^ACS3-HMAC-SHA256 Credential=LTAI_TEST_ACCESS_KEY,SignedHeaders=content-type;host;x-acs-action;x-acs-content-sha256;x-acs-date;x-acs-signature-nonce;x-acs-version,Signature=[0-9a-f]{64}$/)
assert.equal(ours.init.headers['x-acs-date'], '2026-12-19T12:34:56Z')
const referencePath = path.join(os.tmpdir(), 'dsh-aliyun-ref', 'dsh-aliyun-coupon-api-main', 'src', 'aliyun.js')
try {
  const ref = await import(pathToFileURL(referencePath).href)
  const theirs = ref.signRequest('LTAI_TEST_ACCESS_KEY', 'test-secret-value-0123456789', 'DescribeCoupon', body, '', fixed)
  assert.deepEqual(ours.init, theirs, 'ACS3 signature must match the live-tested reference implementation')
  console.log('[ok] signing matches reference vector')
} catch (error) {
  if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error
  console.log('[ok] signing vector checked (reference source not present)')
}
const tokenReq = mod.signRequest('LTAI_TEST_ACCESS_KEY', 'test-secret-value-0123456789', 'QueryAccountBalance', '{}', 'sts-token', { ...fixed, version: '2017-12-14' })
assert.ok(tokenReq.init.headers.authorization.includes('x-acs-security-token'))

// 2. Normalization: mixed statuses, string amounts, UNUSED vs USED, expiry.
const now = Date.parse('2026-12-19T12:00:00Z')
const coupons = mod.normalizeCoupons({
  Data: {
    CouponInfo: [
      { Amount: '300.00', RemainAmount: '287.5', Status: 'AVAILABLE', EndTime: '2027-03-31T15:59:59Z', Currency: 'CNY' },
      { Amount: '50', RemainAmount: '50', Status: 'UNUSED', EndTime: '2027-01-01T00:00:00Z' },
      { Amount: '100', RemainAmount: '90', Status: 'USED', EndTime: '2027-06-01T00:00:00Z' },
      { Amount: '100', RemainAmount: '90', Status: 'AVAILABLE', EndTime: '2026-01-01T00:00:00Z' },
    ],
  },
}, now)
assert.equal(coupons.total.allCount, 4)
assert.equal(coupons.total.count, 2)
assert.equal(coupons.total.expiredOrInactive, 2)
assert.equal(coupons.total.amount, 350)
assert.equal(coupons.total.remain, 337.5)
assert.equal(coupons.total.used, 12.5)
assert.equal(coupons.upcoming.endTime, '2027-01-01T00:00:00.000Z')
assert.equal(coupons.upcoming.daysLeft, 13)
const nested = mod.normalizeCoupons({ Data: { Data: [{ Amount: 300, RemainAmount: 300, Status: 'AVAILABLE' }] } }, now)
assert.equal(nested.total.remain, 300)
assert.equal(nested.total.used, 0)
const empty = mod.normalizeCoupons({ Data: [] }, now)
assert.equal(empty.total.count, 0)
assert.equal(empty.upcoming, null)
const bal = mod.normalizeBalance({ Data: { AvailableAmount: '12.30', AvailableCashAmount: '0.00', CreditAmount: '0', Currency: 'CNY' } }, now)
assert.equal(bal.available, 12.3)
assert.equal(bal.cash, 0)
console.log('[ok] normalization')

// 3. End-to-end in-process host route with a fake ctx and fake Alibaba fetch.
let storedAk = ''
let storedSk = ''
let readSessionCalls = 0
const sessionQuery = {
  async listSessions() {
    return [{ id: 'session-test', header: { id: 'session-test', createdAt: Date.now() - 60_000 } }]
  },
  async readSession(id) {
    readSessionCalls += 1
    assert.equal(id, 'session-test')
    return {
      inheritedEventCount: 0,
      events: [
        {
          type: 'assistant/message',
          time: Date.now() - 1000,
          data: {
            turn: 1, step: 0,
            message: { source: { provider: 'ali', model: 'deepseek-v4.1-flash-1214' } },
            usage: { inputTokens: 200000, outputTokens: 10000, cacheReadTokens: 800000, cacheWriteTokens: 0, totalTokens: 1010000 },
          },
        },
        {
          type: 'assistant/message',
          time: Date.now() - 500,
          data: {
            turn: 2, step: 0,
            message: { source: { provider: 'deepseek-account', model: 'deepseek-chat' } },
            usage: { inputTokens: 500000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, totalTokens: 500000 },
          },
        },
      ],
    }
  },
}
const routes = []
const webServer = {
  register(route) {
    routes.push(route)
    return () => {}
  },
}
const ctx = {
  logger: { warn() {} },
  get(service) {
    if (service === 'credentials') {
      return {
        async resolve(ref) {
          if (ref === 'ALIBABA_CLOUD_ACCESS_KEY_ID' && storedAk) return { value: storedAk, source: 'file' }
          if (ref === 'ALIBABA_CLOUD_ACCESS_KEY_SECRET' && storedSk) return { value: storedSk, source: 'file' }
          return undefined
        },
        async set(ref, value) {
          if (ref === 'ALIBABA_CLOUD_ACCESS_KEY_ID') storedAk = value
          else if (ref === 'ALIBABA_CLOUD_ACCESS_KEY_SECRET') storedSk = value
          else throw new Error('unexpected ref')
        },
        async unset(ref) {
          if (ref === 'ALIBABA_CLOUD_ACCESS_KEY_ID') storedAk = ''
          else if (ref === 'ALIBABA_CLOUD_ACCESS_KEY_SECRET') storedSk = ''
        },
      }
    }
    if (service === 'sessionQuery') return sessionQuery
    return undefined
  },
  inject(deps, callback) {
    callback({
      webServer,
      get(service) { return service === 'webServer' ? webServer : ctx.get(service) },
      effect(fn) { fn() },
    })
  },
}
const realFetch = globalThis.fetch
let calls = []
globalThis.fetch = async (url, init) => {
  calls.push({ url, init })
  const action = init.headers['x-acs-action']
  assert.equal(init.headers['x-acs-date'].endsWith('Z'), true)
  if (action === 'QueryAccountBalance') {
    return new Response(JSON.stringify({ RequestId: 'r1', Code: '200', Success: true, Data: { AvailableAmount: '0.00', AvailableCashAmount: '0.00', CreditAmount: '0', Currency: 'CNY' } }), { status: 200 })
  }
  if (action === 'DescribeCoupon') {
    return new Response(JSON.stringify({ RequestId: 'r2', Code: '200', Success: true, Data: [{ Amount: 300, RemainAmount: 265.4, Status: 'AVAILABLE', EndTime: '2027-09-30T15:59:59Z', Currency: 'CNY' }] }), { status: 200 })
  }
  throw new Error('unexpected action')
}
try {
  mod.apply(ctx)
  assert.equal(routes.length, 1)
  const route = routes[0]
  assert.equal(route.kind, 'prefix')
  assert.equal(route.path, '/api/aliyun-coupon-balance')
  assert.equal(typeof route.handler, 'function')

  async function call(method, urlPath, payload) {
    const bodyText = payload === undefined ? '' : JSON.stringify(payload)
    const req = new EventEmitter()
    req.method = method
    req.url = urlPath
    req.headers = { host: '127.0.0.1:14270' }
    const headers = {}
    let status = 0
    let ended = false
    const res = {
      get headersSent() { return false },
      get writableEnded() { return ended },
      writeHead(code, h) { status = code; Object.assign(headers, h) },
      end(text) { ended = true; this.text = text },
    }
    const done = route.handler(req, res)
    if (bodyText) process.nextTick(() => { req.emit('data', Buffer.from(bodyText)); req.emit('end') })
    else process.nextTick(() => req.emit('end'))
    await done
    return { status, headers, json: JSON.parse(res.text), text: res.text }
  }

  const unauth = await call('GET', '/api/aliyun-coupon-balance/balance')
  assert.equal(unauth.status, 200)
  assert.equal(unauth.json.configured, false)
  assert.equal(unauth.json.ok, false)
  assert.equal(calls.length, 0)

  const badKey = await call('POST', '/api/aliyun-coupon-balance/credentials', { accessKeyId: 'sk-model-key-xxxxxxxxxxxxxxxx', accessKeySecret: 'sk-csamodelxxxxxxxxxxxxxxxx' })
  assert.equal(badKey.status, 400)
  assert.match(badKey.json.error, /不是阿里云 AccessKey/)
  assert.equal(storedAk, '')

  const saved = await call('POST', '/api/aliyun-coupon-balance/credentials', { accessKeyId: 'LTAI5tDummyTestKey123456', accessKeySecret: 'dummy-secret-0123456789abcdef' })
  assert.equal(saved.status, 200, JSON.stringify(saved.json))
  assert.equal(saved.json.saved, true)
  assert.equal(saved.json.coupon.total.remain, 265.4)
  assert.equal(saved.json.balance.available, 0)
  assert.equal(saved.json.errors.length, 0)
  assert.equal(storedAk, 'LTAI5tDummyTestKey123456')
  assert.equal(storedSk, 'dummy-secret-0123456789abcdef')
  assert.equal(calls.length, 2)
  assert.ok(calls.every((c) => c.init.headers.authorization.includes('Credential=LTAI5tDummyTestKey123456,SignedHeaders=')))
  assert.ok(!JSON.stringify(saved.json).includes('dummy-secret-0123456789abcdef'), 'secret must never be returned')
  assert.ok(!JSON.stringify(saved.json).includes('LTAI5tDummyTestKey123456'), 'full AccessKey id must never be returned')
  assert.equal(saved.json.account.masked.includes('3456'), true)

  const cached = await call('GET', '/api/aliyun-coupon-balance/balance')
  assert.equal(cached.json.ok, true)
  assert.equal(cached.json.cached, true)
  assert.equal(calls.length, 2, 'fresh cache should avoid network')

  // Upstream outage after cache: keep last reading and flag stale.
  globalThis.fetch = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }) }
  const stale = await call('GET', '/api/aliyun-coupon-balance/balance?refresh=1')
  assert.equal(stale.status, 200)
  assert.equal(stale.json.stale, true)
  assert.equal(stale.json.ok, false)
  assert.equal(stale.json.coupon.total.remain, 265.4)
  assert.match(stale.json.refreshError, /无法连接阿里云/)
  assert.match(stale.json.refreshError, /ECONNREFUSED/)

  const cleared = await call('DELETE', '/api/aliyun-coupon-balance/credentials')
  assert.equal(cleared.status, 200)
  assert.equal(cleared.json.configured, false)
  assert.equal(storedAk, '')
  assert.equal(storedSk, '')

  const wrongMethod = await call('PUT', '/api/aliyun-coupon-balance/balance')
  assert.equal(wrongMethod.status, 405)
  const missing = await call('GET', '/api/aliyun-coupon-balance/nope')
  assert.equal(missing.status, 404)

  // Local usage statistics are independent of Alibaba credentials and outbound fetch.
  assert.equal(storedAk, '', 'usage must work without stored AccessKeys')
  const usage = await call('GET', '/api/aliyun-coupon-balance/usage')
  assert.equal(usage.status, 200, usage.text)
  assert.equal(usage.json.ok, true)
  assert.equal(usage.json.cached, false)
  assert.equal(usage.json.totalTokens, 1010000)
  assert.equal(usage.json.inputTokens, 200000)
  assert.equal(usage.json.outputTokens, 10000)
  assert.equal(usage.json.cacheReadTokens, 800000)
  assert.equal(usage.json.models.length, 1)
  assert.equal(usage.json.models[0].model, 'deepseek-v4.1-flash-1214')
  assert.equal(usage.json.models[0].priced, true)
  assert.equal(typeof usage.json.fee.amount, 'number')
  assert.equal(usage.json.fee.partial, false)
  assert.equal(usage.json.thirdParty.cumulative.totalTokens, 1010000)
  assert.equal(usage.json.today.totalTokens, 1010000)
  assert.deepEqual(usage.json.today.models.map((m) => m.provider), ['ali'], 'official DeepSeek tokens are excluded from third-party totals')
  assert.equal(usage.json.heatmap.totalTokens, 1510000, 'heatmap includes official + third-party daily activity')
  assert.equal(usage.json.heatmap.totalCalls, 2)
  assert.equal(usage.json.heatmap.activeDays, 1)
  assert.equal(usage.json.heatmap.days.at(-1).date, usage.json.date)
  assert.equal(usage.json.heatmap.days.at(-1).tokens, 1510000)
  assert.equal(readSessionCalls, 1)
  const usageCached = await call('GET', '/api/aliyun-coupon-balance/usage')
  assert.equal(usageCached.status, 200)
  assert.equal(usageCached.json.cached, true)
  assert.equal(readSessionCalls, 1, 'short usage cache avoids re-reading sessions')
  const usagePost = await call('POST', '/api/aliyun-coupon-balance/usage', {})
  assert.equal(usagePost.status, 405)
  console.log('[ok] host routes, credential store, cache, stale fallback, clear')
  console.log('[ok] host usage route separates all-provider heatmap from third-party totals, with independent cache')
} finally {
  globalThis.fetch = realFetch
}

// The built browser half must use the lazy-CJS loader envelope.
const client = await readFile(path.join(here, '..', 'lib', 'client.js'), 'utf8')
assert.match(client, /window\.__ModuleLoader__\.load\(\s*\{/)
assert.doesNotMatch(client, /^\s*export\s/m)
assert.match(client, /name:\s*'settings\.section'/)
assert.match(client, /order:\s*-9/)
console.log('ALL HOST TESTS PASSED')
