/**
 * Local usage statistics from DSH's own sessions.
 *
 * Two deliberately different scopes share one scan:
 *   • heatmap      — every recorded provider (including DeepSeek official),
 *                    used only to show how active each China calendar day was;
 *   • third-party  — token counters and list-price estimates for every provider
 *                    EXCEPT DeepSeek official. Today and cumulative are kept.
 *
 * Only settled numeric counters, provider/model identifiers, and timestamps
 * are read. Prompts, replies, tool output and credentials never enter here.
 * The fold mirrors DSH's tokenUsage projection: replacement samples for the
 * same turn/step, and a fresh slot after llm/retry-started.
 */

const DAY_MS = 86_400_000
const CHINA_OFFSET_MS = 8 * 3_600_000

/**
 * DSH provider ids that bill the user's DeepSeek official API account.
 * They are shown in the all-provider heatmap, but excluded from token totals.
 * Any other provider (ali, qwen-token-plan-cn, …) is third-party.
 */
export const OFFICIAL_PROVIDERS = Object.freeze(['deepseek-account'])

/**
 * Alibaba Cloud Model Studio list prices in CNY per MILLION tokens.
 * Source: https://help.aliyun.com/zh/model-studio/deepseek-v4-1-flash
 * Checked 2026-12-20. List price only: promotions, free quota, coupon
 * deduction and account-specific discounts are intentionally not guessed.
 *
 * Busy = Monday–Friday 09:00–12:00 / 14:00–18:00 UTC+8; all other times are
 * off-peak (including weekends). The public holiday calendar is not bundled.
 */
export const PRICE_BOOK = {
  'ali/deepseek-v4.1-flash-1214': {
    label: '百炼 · DeepSeek V4.1 Flash 1214（华北2·北京公开原价）',
    currency: 'CNY',
    peak: { input: 2, cacheRead: 0.04, cacheWrite: 0, output: 8 },
    offPeak: { input: 1, cacheRead: 0.02, cacheWrite: 0, output: 4 },
  },
  'ali/deepseek-v4.1-flash': {
    label: '百炼 · DeepSeek V4.1 Flash（华北2·北京公开原价）',
    currency: 'CNY',
    peak: { input: 2, cacheRead: 0.04, cacheWrite: 0, output: 8 },
    offPeak: { input: 1, cacheRead: 0.02, cacheWrite: 0, output: 4 },
  },
  'ali/deepseek-v4.1-flash-1017': {
    label: '百炼 · DeepSeek V4.1 Flash 1017（华北2·北京公开原价）',
    currency: 'CNY',
    peak: { input: 2, cacheRead: 0.04, cacheWrite: 0, output: 8 },
    offPeak: { input: 1, cacheRead: 0.02, cacheWrite: 0, output: 4 },
  },
}

export const PRICE_NOTE = 'Token 仅累计第三方 API（不含 DeepSeek 官方 API）。费用按阿里云百炼华北2（北京）公开原价与忙/闲时分时估算，仅供参考；未收录的模型不计入费用，也不代表从代金券实际扣款。学生券实际已用金额以阿里云官方接口返回为准。'

/** UTC+8 calendar day containing `now`. */
export function chinaDayWindow(now = Date.now()) {
  const shifted = now + CHINA_OFFSET_MS
  const startMs = Math.floor(shifted / DAY_MS) * DAY_MS - CHINA_OFFSET_MS
  return {
    date: new Date(shifted).toISOString().slice(0, 10),
    startMs,
    endMs: startMs + DAY_MS,
    timezone: 'Asia/Shanghai',
  }
}

/** YYYY-MM-DD in the fixed UTC+8 calendar. */
export function chinaDateOf(timestampMs) {
  return new Date(Number(timestampMs) + CHINA_OFFSET_MS).toISOString().slice(0, 10)
}

const pad2 = (value) => String(value).padStart(2, '0')

/**
 * Calendar bounds for one China-time month, aligned to Monday-first weeks.
 * Past months are complete; the current month stops at `todayDate` so future
 * days are neither emitted nor presented as quiet days.
 *
 * @param {string} monthKey `YYYY-MM`
 * @param {string} todayDate `YYYY-MM-DD` in UTC+8
 */
export function chinaMonthWindow(monthKey, todayDate) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''))
  const year = match ? Number(match[1]) : NaN
  const month = match ? Number(match[2]) : NaN
  if (!match || month < 1 || month > 12) throw new RangeError(`Invalid month key: ${monthKey}`)
  const key = `${match[1]}-${match[2]}`
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const monthLastDate = `${key}-${pad2(lastDay)}`
  const currentMonth = String(todayDate || '').slice(0, 7)
  let emittedDays = lastDay
  if (key === currentMonth) emittedDays = Math.min(lastDay, Math.max(1, Number(String(todayDate).slice(8, 10)) || 1))
  // Monday = 0 … Sunday = 6. Javascript's getUTCDay has Sunday = 0.
  const leadingBlanks = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7
  return {
    month: key,
    startDate: `${key}-01`,
    endDate: `${key}-${pad2(emittedDays)}`,
    monthEndDate: monthLastDate,
    emittedDays,
    leadingBlanks,
    weekCount: Math.ceil((leadingBlanks + emittedDays) / 7),
  }
}

function adjacentMonth(monthKey, delta) {
  const year = Number(monthKey.slice(0, 4))
  const month = Number(monthKey.slice(5, 7))
  const index = year * 12 + (month - 1) + delta
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${pad2((index % 12) + 1)}`
}

function monthRange(firstMonth, lastMonth) {
  const keys = []
  for (let key = firstMonth; key <= lastMonth; key = adjacentMonth(key, 1)) keys.push(key)
  return keys
}

/** Whether a provider consumes the DeepSeek official account instead of a third party. */
export function isOfficialProvider(provider, officialProviders = OFFICIAL_PROVIDERS) {
  const name = String(provider || '').trim().toLowerCase()
  for (const item of officialProviders || []) {
    if (String(item || '').trim().toLowerCase() === name) return true
  }
  return false
}

/** Whether a provider request timestamp falls in the published busy window. */
export function isPeakTime(timestampMs) {
  const d = new Date(Number(timestampMs) + CHINA_OFFSET_MS)
  const weekday = d.getUTCDay()
  if (weekday === 0 || weekday === 6) return false
  const hour = d.getUTCHours()
  return (hour >= 9 && hour < 12) || (hour >= 14 && hour < 18)
}

const num = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)

function bucketsFrom(usage) {
  return {
    input: num(usage.inputTokens),
    output: num(usage.outputTokens),
    cacheRead: num(usage.cacheReadTokens),
    cacheWrite: num(usage.cacheWriteTokens),
  }
}

function bucketsEqual(a, b) {
  return a.input === b.input && a.output === b.output
    && a.cacheRead === b.cacheRead && a.cacheWrite === b.cacheWrite
}

function emptyBuckets() {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
}

function totalOf(b) {
  return b.input + b.output + b.cacheRead + b.cacheWrite
}

/** Numeric usage sample from a settled assistant event (message or attempt). */
export function usageFromEvent(event) {
  const type = event?.type
  if (type !== 'assistant/message' && type !== 'assistant/attempt') return null
  const data = event.data || {}
  if (type === 'assistant/message' && data.usage && typeof data.usage === 'object') return data.usage
  if (Array.isArray(data.stream)) {
    for (let i = data.stream.length - 1; i >= 0; i -= 1) {
      const record = data.stream[i]
      if (record?.type === 'chunk' && record.chunk?.type === 'usage' && record.chunk.usage) return record.chunk.usage
    }
  }
  return null
}

function routeFromEvent(event) {
  const data = event.data || {}
  const source = data.message?.source || data.source || data.route || {}
  const provider = typeof source.provider === 'string' && source.provider.trim() ? source.provider.trim() : 'unknown'
  const model = typeof source.model === 'string' && source.model.trim() ? source.model.trim() : 'unknown'
  return { provider, model, key: `${provider}/${model}` }
}

/** Cost in CNY for one bucket at one list-price rate (rates are per million). */
export function costOf(buckets, rate) {
  if (!rate) return null
  return (buckets.input * num(rate.input)
    + buckets.cacheRead * num(rate.cacheRead)
    + buckets.cacheWrite * num(rate.cacheWrite)
    + buckets.output * num(rate.output)) / 1_000_000
}

/**
 * Fold one session and emit finalized replacement slots. Fork-inherited events
 * establish the baseline state but are never counted again as new usage.
 */
function foldSession(events, inheritedCount, onSlot) {
  let last = null
  const finalize = () => {
    if (last && !last.inherited) onSlot(last)
  }
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i]
    if (!event || typeof event !== 'object') continue
    const inherited = i < inheritedCount
    if (event.type === 'llm/retry-started') {
      const data = event.data || {}
      if (last && last.turn === data.turn && last.step === data.step) {
        finalize()
        last = null
      }
      continue
    }
    const sample = usageFromEvent(event)
    if (!sample) continue
    const data = event.data || {}
    const buckets = bucketsFrom(sample)
    const turn = data.turn
    const step = data.step
    if (last && last.turn === turn && last.step === step) {
      if (bucketsEqual(last.buckets, buckets)) continue
      last = { turn, step, buckets, route: routeFromEvent(event), time: Number(event.time) || 0, inherited }
    } else {
      finalize()
      last = { turn, step, buckets, route: routeFromEvent(event), time: Number(event.time) || 0, inherited }
    }
  }
  finalize()
}

const roundAmount = (value) => Math.round(value * 1e8) / 1e8

function addToRoute(routes, slot) {
  const period = isPeakTime(slot.time) ? 'peak' : 'offPeak'
  const key = `${slot.route.key}\u0000${period}`
  let agg = routes.get(key)
  if (!agg) {
    agg = { route: slot.route, period, buckets: emptyBuckets(), calls: 0 }
    routes.set(key, agg)
  }
  agg.buckets.input += slot.buckets.input
  agg.buckets.output += slot.buckets.output
  agg.buckets.cacheRead += slot.buckets.cacheRead
  agg.buckets.cacheWrite += slot.buckets.cacheWrite
  agg.calls += 1
}

function summarizeRoutes(routes, priceBook) {
  const byRoute = new Map()
  let calls = 0
  for (const agg of routes.values()) {
    let entry = byRoute.get(agg.route.key)
    if (!entry) {
      entry = { key: agg.route.key, provider: agg.route.provider, model: agg.route.model, periods: {}, calls: 0 }
      byRoute.set(agg.route.key, entry)
    }
    entry.periods[agg.period] = agg.buckets
    entry.calls += agg.calls
    calls += agg.calls
  }

  let totalTokens = 0
  let totalFee = 0
  const unpriced = []
  const models = []
  for (const entry of byRoute.values()) {
    const totals = emptyBuckets()
    for (const b of Object.values(entry.periods)) {
      totals.input += b.input
      totals.output += b.output
      totals.cacheRead += b.cacheRead
      totals.cacheWrite += b.cacheWrite
    }
    const rateRow = priceBook[entry.key]
    let fee = null
    let priced = Boolean(rateRow)
    if (rateRow) {
      let sum = 0
      for (const [period, b] of Object.entries(entry.periods)) {
        const c = costOf(b, rateRow[period])
        if (c === null) { priced = false; break }
        sum += c
      }
      if (priced) {
        fee = roundAmount(sum)
        totalFee += sum
      }
    }
    if (!priced) unpriced.push(entry.key)
    const tokens = totalOf(totals)
    totalTokens += tokens
    models.push({
      key: entry.key,
      provider: entry.provider,
      model: entry.model,
      inputTokens: totals.input,
      outputTokens: totals.output,
      cacheReadTokens: totals.cacheRead,
      cacheWriteTokens: totals.cacheWrite,
      totalTokens: tokens,
      calls: entry.calls,
      priced,
      fee,
      currency: priced ? (rateRow.currency || 'CNY') : null,
      label: priceBook[entry.key]?.label || '',
    })
  }
  models.sort((a, b) => b.totalTokens - a.totalTokens || a.key.localeCompare(b.key))

  const sum = (field) => models.reduce((total, model) => total + model[field], 0)
  const hasPriced = models.some((m) => m.priced)
  return {
    totalTokens,
    inputTokens: sum('inputTokens'),
    outputTokens: sum('outputTokens'),
    cacheReadTokens: sum('cacheReadTokens'),
    cacheWriteTokens: sum('cacheWriteTokens'),
    calls,
    models,
    fee: {
      currency: 'CNY',
      amount: hasPriced || models.length === 0 ? roundAmount(totalFee) : null,
      estimated: true,
      listPriceOnly: true,
      partial: unpriced.length > 0,
      unpriced,
    },
  }
}

/**
 * Build one Monday-first month grid. Color levels are month-relative quartiles
 * of active days, so switching months compares each day with the rest of its
 * own month rather than with a whole year of mostly empty cells.
 */
function buildMonthHeatmap(monthKey, activityByDay, todayDate) {
  const window = chinaMonthWindow(monthKey, todayDate)
  const days = []
  let totalTokens = 0
  let totalCalls = 0
  for (let day = 1; day <= window.emittedDays; day += 1) {
    const date = `${monthKey}-${pad2(day)}`
    const stat = activityByDay.get(date)
    const tokens = stat ? stat.tokens : 0
    const calls = stat ? stat.calls : 0
    totalTokens += tokens
    totalCalls += calls
    days.push({ date, day, weekday: (window.leadingBlanks + day - 1) % 7, tokens, calls, level: 0 })
  }
  const sorted = days.filter((d) => d.tokens > 0).map((d) => d.tokens).sort((a, b) => a - b)
  const quantile = (p) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))]
  // With a single active day, show the strongest level rather than a lone pale cell.
  const thresholds = sorted.length > 1 ? [quantile(0.25), quantile(0.5), quantile(0.75)] : [0, 0, 0]
  for (const day of days) {
    if (day.tokens <= 0) continue
    day.level = day.tokens <= thresholds[0] ? 1 : day.tokens <= thresholds[1] ? 2 : day.tokens <= thresholds[2] ? 3 : 4
  }
  return {
    month: window.month,
    startDate: window.startDate,
    endDate: window.endDate,
    monthEndDate: window.monthEndDate,
    timezone: 'Asia/Shanghai',
    leadingBlanks: window.leadingBlanks,
    weekCount: window.weekCount,
    days,
    thresholds,
    maxTokens: sorted.length ? sorted[sorted.length - 1] : 0,
    totalTokens,
    totalCalls,
    activeDays: sorted.length,
    scope: 'all-providers',
  }
}

/**
 * Aggregate local DSH usage in one scan.
 *
 * @param {{ listSessions: Function, readSession: Function }} query
 * @returns {Promise<object>} legacy top-level token fields describe TODAY'S
 *   third-party usage; `thirdParty.cumulative` is all recorded history and
 *   `heatmap.months` holds all-provider month grids. The top-level heatmap
 *   fields are an alias of the current month (the last entry in `months`).
 */
export async function collectUsageReport(query, {
  now = Date.now(), priceBook = PRICE_BOOK, concurrency = 4,
  officialProviders = OFFICIAL_PROVIDERS, maxHeatmapMonths = 120,
} = {}) {
  const todayWindow = chinaDayWindow(now)
  const official = Array.from(officialProviders || OFFICIAL_PROVIDERS)
  const activityByDay = new Map()
  const thirdPartyRoutes = new Map()
  const todayRoutes = new Map()
  const thirdPartyDays = new Map()
  let readableSessions = 0
  let unreadableSessions = 0
  let skippedSessions = 0

  const accept = (slot) => {
    const tokens = totalOf(slot.buckets)
    // Settlement envelopes without any reported tokens are not billable activity:
    // they must neither color the heatmap nor create empty/unknown model rows.
    if (tokens <= 0) return
    if (slot.time < todayWindow.endMs) {
      const date = chinaDateOf(slot.time)
      const stat = activityByDay.get(date) || { tokens: 0, calls: 0 }
      stat.tokens += tokens
      stat.calls += 1
      activityByDay.set(date, stat)
    }
    if (isOfficialProvider(slot.route.provider, official)) return
    const date = chinaDateOf(slot.time)
    thirdPartyDays.set(date, (thirdPartyDays.get(date) || 0) + tokens)
    addToRoute(thirdPartyRoutes, slot)
    if (slot.time >= todayWindow.startMs && slot.time < todayWindow.endMs) addToRoute(todayRoutes, slot)
  }

  const records = await query.listSessions()
  const list = Array.isArray(records) ? records : []
  let cursor = 0
  async function worker() {
    while (cursor < list.length) {
      const record = list[cursor++]
      const header = record?.header || record?.session || record
      const id = record?.id || header?.id
      if (!id) { skippedSessions += 1; continue }
      // A session created tomorrow cannot contain usage observed up to today.
      if (typeof header?.createdAt === 'number' && header.createdAt >= todayWindow.endMs) { skippedSessions += 1; continue }
      try {
        const loaded = await query.readSession(id)
        const events = Array.isArray(loaded?.events) ? loaded.events : []
        const inherited = Math.max(0, Math.min(events.length, Number(loaded?.inheritedEventCount) || 0))
        foldSession(events, inherited, accept)
        readableSessions += 1
      } catch {
        unreadableSessions += 1
      }
    }
  }
  const workers = Math.min(Math.max(1, concurrency), Math.max(1, list.length))
  await Promise.all(Array.from({ length: workers }, () => worker()))

  const todayBase = summarizeRoutes(todayRoutes, priceBook)
  const cumulativeBase = summarizeRoutes(thirdPartyRoutes, priceBook)
  const dayKeys = [...thirdPartyDays.keys()].sort()
  const today = { date: todayWindow.date, timezone: todayWindow.timezone, ...todayBase }
  const cumulative = {
    firstDate: dayKeys[0] || null,
    lastDate: dayKeys[dayKeys.length - 1] || null,
    activeDays: dayKeys.length,
    ...cumulativeBase,
  }
  const currentMonth = todayWindow.date.slice(0, 7)
  const activeMonths = [...activityByDay.keys()].sort()
  const historyMonths = Math.max(1, Math.floor(Number(maxHeatmapMonths) || 120))
  const earliestMonth = adjacentMonth(currentMonth, -(historyMonths - 1))
  let firstMonth = activeMonths.length ? activeMonths[0].slice(0, 7) : currentMonth
  if (firstMonth < earliestMonth) firstMonth = earliestMonth
  if (firstMonth > currentMonth) firstMonth = currentMonth
  const months = monthRange(firstMonth, currentMonth)
    .map((monthKey) => buildMonthHeatmap(monthKey, activityByDay, todayWindow.date))
  const currentHeatmap = months[months.length - 1]
  const heatmap = {
    ...currentHeatmap,
    today: todayWindow.date,
    currentMonth,
    months,
  }

  return {
    // Legacy top-level fields: today's third-party token usage and estimate.
    date: todayWindow.date,
    timezone: todayWindow.timezone,
    generatedAt: new Date(now).toISOString(),
    totalTokens: today.totalTokens,
    inputTokens: today.inputTokens,
    outputTokens: today.outputTokens,
    cacheReadTokens: today.cacheReadTokens,
    cacheWriteTokens: today.cacheWriteTokens,
    models: today.models,
    fee: today.fee,
    today,
    thirdParty: {
      excludedOfficialProviders: official,
      today,
      cumulative,
    },
    cumulative,
    heatmap,
    sessionsScanned: readableSessions,
    sessionsUnreadable: unreadableSessions,
    sessionsSkipped: skippedSessions,
    priceNote: PRICE_NOTE,
    priceCheckedOn: '2026-12-20',
  }
}

/** Backward-compatible name; now returns the richer report whose top-level token fields are third-party-only. */
export const collectDailyUsage = collectUsageReport
