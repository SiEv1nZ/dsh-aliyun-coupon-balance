// Browser-half contract + a tiny hooks harness that renders real component
// output against stubbed fetch responses. No browser or real credentials needed.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const code = await readFile(path.join(here, '..', 'lib', 'client.js'), 'utf8')
assert.match(code, /window\.__ModuleLoader__\.load\(\s*\{/)
assert.doesNotMatch(code, /^\s*export\s/m)
assert.match(code, /id:\s*'dsh-aliyun-coupon-balance'/)
assert.match(code, /name:\s*'settings\.section'/)
assert.match(code, /order:\s*-9/)
assert.match(code, /credentials:\s*'same-origin'/)
assert.match(code, /cache:\s*'no-store'/)
assert.match(code, /type:\s*'password'/)
assert.match(code, /\.acb-btnPrimary/)
console.log('[ok] lazy-CJS envelope, slot metadata and request defaults')

function loadPlugin(fetchImpl) {
  let loaded = null
  const appended = []
  const doc = {
    visibilityState: 'visible',
    head: { appendChild(el) { appended.push(el) } },
    getElementById(id) { return appended.find((el) => el.id === id) || null },
    createElement() { return { id: '', textContent: '', remove() {} } },
  }
  const sandbox = {
    window: { __ModuleLoader__: { load(spec) { loaded = spec } } },
    document: doc,
    fetch: fetchImpl,
    setInterval: () => 0,
    clearInterval: () => {},
    Intl, Date, Promise, JSON, Math, Number, String, Boolean, Array, Object, Error, RegExp, Symbol,
    console,
  }
  sandbox.globalThis = sandbox
  sandbox.window.document = doc
  vm.createContext(sandbox)
  vm.runInContext(code, sandbox, { filename: 'client.js' })
  assert.ok(loaded, '__ModuleLoader__.load called')
  assert.equal(loaded.id, 'dsh-aliyun-coupon-balance')
  return { loaded, sandbox, appended }
}

// ---- Loader contract / slot registration ---------------------------------
const makeHarness = await (async () => {
  const hooks = []
  let cursor = 0
  let first = true
  const pendingEffects = []
  let rerender = () => {}
  const ReactStub = {
    createElement(type, props, ...children) {
      const p = { ...(props || {}) }
      if (children.length === 1) p.children = children[0]
      else if (children.length > 1) p.children = children
      return { type, props: p }
    },
    useState(init) {
      const i = cursor++
      if (!(i in hooks)) hooks[i] = { value: typeof init === 'function' ? init() : init }
      const set = (next) => {
        const prev = hooks[i].value
        const value = typeof next === 'function' ? next(prev) : next
        if (!Object.is(prev, value)) {
          hooks[i].value = value
          rerender()
        }
      }
      return [hooks[i].value, set]
    },
    useRef(init) {
      const i = cursor++
      if (!(i in hooks)) hooks[i] = { current: init }
      return hooks[i]
    },
    useCallback(fn) { return fn },
    useEffect(fn) { if (first) pendingEffects.push(fn) },
  }
  const { loaded, appended } = loadPlugin(async () => { throw new Error('not expected in contract test') })
  const exported = loaded.factory((name) => {
    if (name === 'react') return ReactStub
    throw new Error(`unexpected require: ${name}`)
  })
  assert.equal(typeof exported.apply, 'function')
  assert.deepEqual(Array.from(exported.inject), ['slots'])

  const registered = []
  const ctx = {
    effect(fn) { const d = fn(); if (typeof d === 'function') d() },
    slots: {
      register(opts, Comp) { registered.push({ opts, Comp }); return () => {} },
      inject(name, fn) { assert.equal(name, 'settings.section'); fn() },
    },
  }
  exported.apply(ctx)
  assert.equal(registered.length, 1)
  const { opts, Comp } = registered[0]
  let activeComp = Comp
  assert.equal(opts.name, 'settings.section')
  assert.equal(opts.id, 'aliyun-coupon-balance')
  assert.equal(opts.order, -9)
  assert.equal(opts.label, '阿里云余额')
  assert.equal(typeof opts.inject, 'function')
  assert.equal(typeof Comp, 'function')
  assert.equal(appended.length, 1, 'style element appended')
  assert.ok(appended[0].textContent.includes('.acb-section'))

  function expand(node) {
    if (node === null || node === undefined || typeof node !== 'object') return node
    if (Array.isArray(node)) return node.map(expand)
    if (typeof node.type === 'function') {
      const saved = cursor
      cursor = 0 // nested leaf components use no hooks
      const out = expand(node.type(node.props))
      cursor = saved
      return out
    }
    const p = { ...(node.props || {}) }
    if ('children' in p) p.children = expand(p.children)
    return { type: node.type, props: p }
  }
  function collect(node, fn) {
    if (node === null || node === undefined) return
    if (typeof node === 'string' || typeof node === 'number') { fn({ text: String(node) }); return }
    if (Array.isArray(node)) { for (const item of node) collect(item, fn); return }
    fn(node)
    if (node.props && 'children' in node.props) collect(node.props.children, fn)
  }
  function texts(tree) {
    const out = []
    collect(tree, (n) => { if (n.text) out.push(n.text) })
    return out.join(' ')
  }
  function findAll(tree, pred) {
    const out = []
    collect(tree, (n) => { if (!n.text && pred(n)) out.push(n) })
    return out
  }

  async function settle() {
    for (let i = 0; i < 16; i += 1) await Promise.resolve()
  }

  let tree = null
  let rendering = false
  let scheduled = false
  rerender = () => {
    scheduled = true
    if (rendering) return
    rendering = true
    try {
      while (scheduled) {
        scheduled = false
        cursor = 0
        tree = expand(activeComp({}))
      }
    } finally { rendering = false }
  }
  return (fetchImpl) => {
    // Fresh hooks and plugin instance for each scenario.
    hooks.length = 0
    pendingEffects.length = 0
    cursor = 0
    first = true
    rendering = false
    scheduled = false
    tree = null
    const { loaded } = loadPlugin(fetchImpl)
    const exp = loaded.factory((name) => {
      if (name === 'react') return ReactStub
      throw new Error(`unexpected require: ${name}`)
    })
    const regs = []
    exp.apply({
      effect(fn) { const d = fn(); if (typeof d === 'function') d() },
      slots: {
        register(opts, C) { regs.push({ opts, C }); return () => {} },
        inject(name, fn) { assert.equal(name, 'settings.section'); fn() },
      },
    })
    const Scenario = regs[0].C
    activeComp = Scenario
    return {
      Comp: Scenario, exported: exp,
      mount() {
        cursor = 0
        tree = expand(Scenario({}))
        first = false
        for (const fn of pendingEffects.splice(0)) fn()
        return tree
      },
      get tree() { return tree },
      texts: () => texts(tree),
      findAll: (pred) => findAll(tree, pred),
      hookValues: () => hooks.map((h) => ('value' in h ? h.value : `ref:${h.current}`)),
      settle,
    }
  }
})()

const heatActivity = {
  '2026-12-14': { tokens: 2_000_000, calls: 5 },
  '2026-12-16': { tokens: 5_000_000, calls: 10 },
  '2026-12-18': { tokens: 12_000_000, calls: 20 },
  '2026-12-20': { tokens: 30_000_000, calls: 30 },
}
const pad2 = (n) => String(n).padStart(2, '0')
const makeHeatMonth = (monthKey, emittedDays, leadingBlanks, activity) => {
  const days = Array.from({ length: emittedDays }, (_, i) => {
    const day = i + 1
    const date = `${monthKey}-${pad2(day)}`
    return { date, day, weekday: (leadingBlanks + i) % 7, tokens: 0, calls: 0, level: 0, ...(activity[date] || {}) }
  })
  const values = days.filter((d) => d.tokens > 0).map((d) => d.tokens).sort((a, b) => a - b)
  const quantile = (p) => values[Math.min(values.length - 1, Math.floor((values.length - 1) * p))]
  const thresholds = values.length > 1 ? [quantile(0.25), quantile(0.5), quantile(0.75)] : [0, 0, 0]
  for (const d of days) {
    if (d.tokens > 0) d.level = d.tokens <= thresholds[0] ? 1 : d.tokens <= thresholds[1] ? 2 : d.tokens <= thresholds[2] ? 3 : 4
  }
  const lastDay = new Date(Date.UTC(Number(monthKey.slice(0, 4)), Number(monthKey.slice(5, 7)), 0)).getUTCDate()
  return {
    month: monthKey,
    startDate: `${monthKey}-01`,
    endDate: `${monthKey}-${pad2(emittedDays)}`,
    monthEndDate: `${monthKey}-${pad2(lastDay)}`,
    timezone: 'Asia/Shanghai',
    leadingBlanks,
    weekCount: Math.ceil((leadingBlanks + emittedDays) / 7),
    days,
    thresholds,
    maxTokens: values.length ? values[values.length - 1] : 0,
    totalTokens: days.reduce((sum, d) => sum + d.tokens, 0),
    totalCalls: days.reduce((sum, d) => sum + d.calls, 0),
    activeDays: values.length,
    scope: 'all-providers',
  }
}
// The current fixture date is 2026-12-20. Past months are complete; December stops on the 20th.
const heatMonths = [
  makeHeatMonth('2026-09', 30, 1, { '2026-09-08': { tokens: 800_000, calls: 2 } }),
  makeHeatMonth('2026-10', 31, 3, {}),
  makeHeatMonth('2026-11', 30, 6, {
    '2026-11-03': { tokens: 1_000_000, calls: 1 },
    '2026-11-11': { tokens: 4_000_000, calls: 4 },
  }),
  makeHeatMonth('2026-12', 20, 1, heatActivity),
]
const currentHeat = heatMonths[heatMonths.length - 1]
const todayUsage = {
  totalTokens: 1234567,
  inputTokens: 200000,
  outputTokens: 30000,
  cacheReadTokens: 1004567,
  cacheWriteTokens: 0,
  calls: 1,
  models: [{
    key: 'ali/deepseek-v4.1-flash-1214', provider: 'ali', model: 'deepseek-v4.1-flash-1214',
    inputTokens: 200000, outputTokens: 30000, cacheReadTokens: 1004567, cacheWriteTokens: 0, totalTokens: 1234567,
    calls: 1, priced: true, fee: 0.6789, currency: 'CNY',
  }],
  fee: { currency: 'CNY', amount: 0.6789, estimated: true, listPriceOnly: true, partial: false, unpriced: [] },
}
const cumulativeUsage = {
  firstDate: '2026-11-01',
  lastDate: '2026-12-20',
  activeDays: 12,
  totalTokens: 9976543,
  inputTokens: 3300000,
  outputTokens: 476543,
  cacheReadTokens: 6200000,
  cacheWriteTokens: 0,
  calls: 100,
  models: [
    {
      key: 'ali/deepseek-v4.1-flash-1214', provider: 'ali', model: 'deepseek-v4.1-flash-1214',
      inputTokens: 3200000, outputTokens: 476543, cacheReadTokens: 6200000, cacheWriteTokens: 0,
      totalTokens: 9876543, calls: 88, priced: true, fee: 12.3456, currency: 'CNY',
    },
    {
      key: 'qwen-token-plan-cn/qwen3.5-flash', provider: 'qwen-token-plan-cn', model: 'qwen3.5-flash',
      inputTokens: 100000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0,
      totalTokens: 100000, calls: 12, priced: false, fee: null, currency: null,
    },
  ],
  fee: {
    currency: 'CNY', amount: 12.3456, estimated: true, listPriceOnly: true,
    partial: true, unpriced: ['qwen-token-plan-cn/qwen3.5-flash'],
  },
}
const usagePayload = {
  ok: true,
  date: '2026-12-20',
  timezone: 'Asia/Shanghai',
  ...todayUsage,
  today: { date: '2026-12-20', timezone: 'Asia/Shanghai', ...todayUsage },
  thirdParty: {
    excludedOfficialProviders: ['deepseek-account'],
    today: { date: '2026-12-20', timezone: 'Asia/Shanghai', ...todayUsage },
    cumulative: cumulativeUsage,
  },
  cumulative: cumulativeUsage,
  heatmap: {
    ...currentHeat,
    today: '2026-12-20',
    currentMonth: '2026-12',
    months: heatMonths,
  },
  sessionsUnreadable: 0,
  priceNote: 'Token 仅累计第三方 API（不含 DeepSeek 官方 API）。按百炼公开原价与忙/闲时估算，仅供参考。',
}
const json = (body, status = 200) => ({ status, text: async () => JSON.stringify(body) })
const isUsage = (url) => String(url).split('?')[0].endsWith('/usage')

// ---- First run: setup card ------------------------------------------------
{
  let calls = []
  const harness = makeHarness(async (url, init) => {
    calls.push({ url, init })
    return json(isUsage(url) ? usagePayload : { ok: false, configured: false, error: '尚未配置' })
  })
  harness.mount()
  await harness.settle()
  const text = harness.texts()
  assert.match(text, /阿里云 · 学生权益/)
  assert.match(text, /配置只读 AccessKey/)
  assert.match(text, /验证并保存/)
  assert.match(text, /AliyunBSSReadOnlyAccess/)
  assert.match(text, /第三方 Token 用量/)
  assert.match(text, /活跃度热力图/)
  assert.match(text, /1\.235M/)
  assert.match(text, /≈ ¥0\.6789/)
  const inputs = harness.findAll((n) => n.type === 'input')
  assert.equal(inputs.length, 2)
  assert.equal(inputs[1].props.type, 'password')
  assert.equal(inputs[0].props.value, '')
  assert.equal(calls.length, 2)
  const balanceCall = calls.find((c) => c.url === '/api/aliyun-coupon-balance/balance')
  const usageCall = calls.find((c) => c.url === '/api/aliyun-coupon-balance/usage')
  assert.ok(balanceCall)
  assert.ok(usageCall)
  assert.equal(balanceCall.init.credentials, 'same-origin')
  assert.equal(balanceCall.init.cache, 'no-store')
  assert.equal(usageCall.init.method, 'GET')
  console.log('[ok] first-run setup card renders')
}

// ---- Configured: balances visible at a glance ----------------------------
{
  const payload = {
    ok: true,
    configured: true,
    account: { tail: '3456', masked: 'LTAI••••••••3456' },
    fetchedAt: '2026-12-19T07:05:00.000Z',
    balance: { available: 0, cash: 0, credit: 0, currency: 'CNY' },
    coupon: {
      total: { currency: 'CNY', amount: 300, remain: 287.5, used: 12.5, percent: 4.17, count: 1, allCount: 1, expiredOrInactive: 0 },
      upcoming: { endTime: '2027-03-31T15:59:59.000Z', endTimeMs: 1806508799000, daysLeft: 103 },
    },
    errors: [],
    partial: false,
    cached: false,
  }
  const calls = []
  const harness = makeHarness(async (url) => {
    calls.push(url)
    return json(isUsage(url) ? usagePayload : payload)
  })
  harness.mount()
  await harness.settle()
  const text = harness.texts()
  assert.match(text, /阿里云 · 学生权益/)
  assert.match(text, /AccessKey LTAI••••••••3456 · 只读查询/)
  assert.match(text, /学生代金券剩余/)
  assert.match(text, /¥287\.50/)
  assert.match(text, /可用 1 张/)
  assert.match(text, /总额 ¥300\.00/)
  assert.match(text, /已用 ¥12\.50/)
  assert.match(text, /最近到期 2027-03-31/)
  assert.match(text, /账户可用余额/)
  assert.match(text, /¥0\.00/)
  assert.match(text, /阿里云官方只读 API/)
  assert.doesNotMatch(text, /配置只读 AccessKey/)
  const progress = harness.findAll((n) => n.props && n.props.role === 'progressbar')
  assert.equal(progress.length, 1)
  assert.match(text, /更新于 /)
  assert.match(text, /活跃度热力图/)
  assert.match(text, /全部 API · 本机会话 · 北京时间/)
  assert.match(text, /2026年12月/)
  assert.match(text, /活跃 4 天/)
  assert.match(text, /合计 49M tokens/)
  assert.match(text, /65 次模型调用/)
  assert.match(text, /包含 DeepSeek 官方与第三方 API/)
  assert.match(text, /第三方 Token 用量/)
  assert.match(text, /2026-12-20 · 北京时间 · 不含 DeepSeek 官方 API/)
  assert.match(text, /累计 Token 总量（第三方）/)
  assert.match(text, /今日 Token 用量（第三方）/)
  assert.match(text, /累计估算费用（部分未收录）/)
  assert.match(text, /今日估算费用（公开原价）/)
  assert.match(text, /今日第三方模型明细/)
  assert.match(text, /累计自 2026-11-01 起 · 12 天有第三方用量 · 2 个模型/)
  assert.match(text, /≈ ¥12\.3456/)
  assert.match(text, /≈ ¥0\.6789/)
  assert.match(text, /deepseek-v4\.1-flash-1214/)
  assert.match(text, /未缓存输入 0\.2M/)
  assert.match(text, /缓存读取 1\.005M/)
  assert.match(text, /输出 0\.03M/)
  assert.ok(text.indexOf('账户可用余额') < text.indexOf('活跃度热力图'), 'all-provider heatmap sits below the balance card')
  assert.ok(text.indexOf('活跃度热力图') < text.indexOf('第三方 Token 用量'), 'third-party totals sit below the heatmap')
  const dayNodes = () => harness.findAll((n) => n.type === 'div' && n.props && typeof n.props.className === 'string'
    && n.props.className.startsWith('acb-monthDay') && typeof n.props.title === 'string')
  const tileOf = (day) => day.props.children.find((child) => String(child.props.className).startsWith('acb-monthTile '))
  const button = (label) => harness.findAll((n) => n.type === 'button' && n.props['aria-label'] === label)[0]
  const resetButton = () => harness.findAll((n) => n.type === 'button' && n.props.children === '回到本月')[0]
  const heatCells = dayNodes()
  assert.equal(heatCells.length, 20, 'current month shows only days through the fixture today')
  assert.equal(heatCells.filter((n) => !tileOf(n).props.className.endsWith('acb-heatL0')).length, 4)
  const topDay = heatCells.find((n) => n.props.title === '2026-12-20 · 30M tokens · 30 次调用')
  assert.ok(topDay, 'the all-provider daily total is shown in the cell tooltip')
  assert.match(topDay.props.className, /acb-monthToday/)
  assert.match(tileOf(topDay).props.className, /acb-heatL4$/)
  assert.equal(topDay.props.children[0].props.children, '20')
  const quietDay = heatCells.find((n) => n.props.title === '2026-12-19 · 无调用记录')
  assert.ok(quietDay)
  assert.match(tileOf(quietDay).props.className, /acb-heatL0$/)
  assert.equal(button('上一个月').props.disabled, false)
  assert.equal(button('下一个月').props.disabled, true, 'cannot navigate into the future')
  assert.equal(resetButton(), undefined, 'already on the current month')
  assert.deepEqual(calls.map((u) => String(u).split('?')[0]), [
    '/api/aliyun-coupon-balance/balance', '/api/aliyun-coupon-balance/usage',
  ])

  // Previous month: full grid, its own totals and its own month-relative colors.
  button('上一个月').props.onClick()
  await harness.settle()
  let switched = harness.texts()
  assert.match(switched, /2026年11月/)
  assert.match(switched, /活跃 2 天/)
  assert.match(switched, /合计 5M tokens/)
  assert.match(switched, /5 次模型调用/)
  let days = dayNodes()
  assert.equal(days.length, 30, 'a past month renders every day')
  assert.equal(days[0].props.title, '2026-11-01 · 无调用记录')
  assert.equal(days.filter((n) => !tileOf(n).props.className.endsWith('acb-heatL0')).length, 2)
  const novTop = days.find((n) => n.props.title === '2026-11-11 · 4M tokens · 4 次调用')
  assert.ok(novTop)
  assert.doesNotMatch(novTop.props.className, /acb-monthToday/, 'today marker belongs only to the real today, not every viewed month')
  assert.match(tileOf(novTop).props.className, /acb-heatL4$/)
  const novFirst = days.find((n) => n.props.title === '2026-11-03 · 1M tokens · 1 次调用')
  assert.match(tileOf(novFirst).props.className, /acb-heatL1$/)
  assert.equal(button('上一个月').props.disabled, false)
  assert.equal(button('下一个月').props.disabled, false)
  assert.ok(resetButton())
  assert.match(resetButton().props.className, /acb-heatReset/)

  // An empty historical month still renders its calendar, with a clear empty summary.
  button('上一个月').props.onClick()
  await harness.settle()
  switched = harness.texts()
  assert.match(switched, /2026年10月/)
  assert.match(switched, /这个月还没有已结算的模型调用/)
  assert.doesNotMatch(switched, /合计 5M tokens/)
  days = dayNodes()
  assert.equal(days.length, 31)
  assert.ok(days.every((n) => tileOf(n).props.className.endsWith('acb-heatL0')))
  assert.equal(button('上一个月').props.disabled, false)
  assert.ok(resetButton())

  // Oldest recorded month is a real boundary.
  button('上一个月').props.onClick()
  await harness.settle()
  switched = harness.texts()
  assert.match(switched, /2026年9月/)
  assert.match(switched, /活跃 1 天/)
  assert.match(switched, /合计 0\.8M tokens/)
  assert.match(switched, /2 次模型调用/)
  days = dayNodes()
  assert.equal(days.length, 30)
  const sepDay = days.find((n) => n.props.title === '2026-09-08 · 0.8M tokens · 2 次调用')
  assert.match(tileOf(sepDay).props.className, /acb-heatL4$/, 'a lone active day gets the strongest color')
  assert.equal(button('上一个月').props.disabled, true, 'cannot navigate before the first recorded month')
  assert.equal(button('下一个月').props.disabled, false)
  assert.ok(resetButton())

  // “Back to current month” and next both return to the live month.
  resetButton().props.onClick()
  await harness.settle()
  assert.match(harness.texts(), /2026年12月/)
  assert.match(harness.texts(), /合计 49M tokens/)
  assert.equal(dayNodes().length, 20)
  assert.equal(resetButton(), undefined)
  assert.equal(button('下一个月').props.disabled, true)
  button('上一个月').props.onClick()
  await harness.settle()
  button('下一个月').props.onClick()
  await harness.settle()
  assert.match(harness.texts(), /2026年12月/)
  assert.equal(dayNodes().length, 20)
  assert.equal(calls.length, 2, 'switching months is local and does not refetch')
  console.log('[ok] configured page shows coupon, switchable monthly heatmap, and third-party totals')
}

// ---- Partial upstream failure --------------------------------------------
{
  const payload = {
    ok: true, configured: true, account: { masked: 'LTAI••••••••3456' },
    fetchedAt: '2026-12-19T07:05:00.000Z',
    balance: { available: 1.5, cash: 1.5, credit: 0, currency: 'CNY' }, coupon: null,
    errors: [{ source: 'coupon', message: 'AccessKey 缺少只读权限 bss:DescribeCoupon。' }], partial: true,
  }
  const harness = makeHarness(async (url) => json(isUsage(url) ? usagePayload : payload))
  harness.mount()
  await harness.settle()
  const text = harness.texts()
  assert.match(text, /部分数据读取失败/)
  assert.match(text, /缺少只读权限 bss:DescribeCoupon/)
  assert.match(text, /账户可用余额/)
  assert.match(text, /¥1\.50/)
  assert.doesNotMatch(text, /学生代金券剩余/)
  console.log('[ok] partial failure keeps the successful side and shows warning')
}

// ---- Usage: unpriced model makes the estimate explicitly partial ----------
{
  const partial = {
    ...usagePayload,
    totalTokens: 2000000,
    models: [
      { ...usagePayload.models[0], totalTokens: 1900000, fee: 0.12 },
      {
        key: 'other/mystery-model', provider: 'other', model: 'mystery-model',
        inputTokens: 100000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, totalTokens: 100000,
        priced: false, fee: null, currency: null,
      },
    ],
    fee: { currency: 'CNY', amount: 0.12, estimated: true, partial: true, unpriced: ['other/mystery-model'] },
  }
  const harness = makeHarness(async (url) => json(isUsage(url) ? partial : { ok: false, configured: false }))
  harness.mount()
  await harness.settle()
  const text = harness.texts()
  assert.match(text, /今日估算费用（部分未收录）/)
  assert.match(text, /≈ ¥0\.1200/)
  assert.match(text, /2 M/)
  assert.match(text, /mystery-model/)
  assert.match(text, /0\.1M · 未收录价格/)
  assert.match(text, /今日第三方模型明细/)
  console.log('[ok] unpriced third-party models are excluded from today’s estimate with a clear label')
}

// ---- Usage failure does not hide balance; retry recovers independently ----
{
  const balancePayload = {
    ok: true, configured: true, account: { masked: 'LTAI••••••••3456' },
    fetchedAt: '2026-12-20T04:00:00.000Z',
    balance: { available: 3.2, cash: 3.2, credit: 0, currency: 'CNY' }, coupon: null, errors: [], partial: false,
  }
  let usageFail = true
  const calls = []
  const harness = makeHarness(async (url) => {
    calls.push(url)
    if (isUsage(url)) {
      return usageFail
        ? json({ ok: false, error: '当前 DSH 没有挂载会话查询服务，暂时无法统计本机 Token 用量。' }, 503)
        : json(usagePayload)
    }
    return json(balancePayload)
  })
  harness.mount()
  await harness.settle()
  let text = harness.texts()
  assert.match(text, /¥3\.20/, 'balance still renders')
  assert.match(text, /暂时无法统计本机 Token 用量/)
  const retry = harness.findAll((n) => n.type === 'button' && n.props.children === '重试')
  assert.equal(retry.length, 1)
  usageFail = false
  retry[0].props.onClick()
  await harness.settle()
  text = harness.texts()
  assert.match(text, /1\.235M/)
  assert.match(text, /≈ ¥0\.6789/)
  assert.doesNotMatch(text, /暂时无法统计本机 Token 用量/)
  console.log('[ok] usage error is isolated from balance and retry recovers')
}

// ---- Header refresh forces both datasets ----------------------------------
{
  const payload = {
    ok: true, configured: true, account: { masked: 'LTAI••••••••3456' },
    fetchedAt: '2026-12-20T04:00:00.000Z',
    balance: { available: 3.2, cash: 3.2, credit: 0, currency: 'CNY' }, coupon: null, errors: [], partial: false,
  }
  const calls = []
  const harness = makeHarness(async (url) => {
    calls.push(url)
    return json(isUsage(url) ? usagePayload : payload)
  })
  harness.mount()
  await harness.settle()
  assert.equal(calls.length, 2)
  const refresh = harness.findAll((n) => n.type === 'button' && n.props.title === '立即重新读取阿里云官方接口')
  assert.equal(refresh.length, 1)
  refresh[0].props.onClick()
  await harness.settle()
  assert.ok(calls.includes('/api/aliyun-coupon-balance/balance?refresh=1'))
  assert.ok(calls.includes('/api/aliyun-coupon-balance/usage?refresh=1'))
  console.log('[ok] header refresh refreshes balance and usage together')
}

// ---- Backend/network error ------------------------------------------------
{
  const harness = makeHarness(async () => { throw new TypeError('fetch failed') })
  harness.mount()
  await harness.settle()
  const text = harness.texts()
  assert.match(text, /暂时读不到余额/)
  assert.match(text, /无法连接 DSH 后端/)
  assert.match(text, /第三方 Token 用量/)
  console.log('[ok] backend error state renders')
}

console.log('ALL CLIENT TESTS PASSED')
