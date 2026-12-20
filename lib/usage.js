/**
 * Today's provider-reported token usage, aggregated from DSH's own sessions.
 *
 * This reads no prompts, messages, tool output, or credentials: only each
 * settled assistant event's numeric usage counters, route, and timestamp.
 * The fold mirrors DSH's built-in tokenUsage projection (replacement samples
 * for the same turn/step, and a fresh slot after llm/retry-started).
 */

const DAY_MS = 86_400_000
const CHINA_OFFSET_MS = 8 * 3_600_000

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

export const PRICE_NOTE = '按阿里云百炼华北2（北京）公开原价与忙/闲时分时估算，仅供参考；未扣减代金券、免费额度或活动折扣，也不是阿里云账单。周末按闲时，法定节假日排班未计入。'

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

function addTo(map, key, buckets) {
  const cur = map.get(key) || emptyBuckets()
  cur.input += buckets.input
  cur.output += buckets.output
  cur.cacheRead += buckets.cacheRead
  cur.cacheWrite += buckets.cacheWrite
  map.set(key, cur)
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
 * Fold one session and emit only finalized replacement slots that belong to
 * the current UTC+8 day. Fork-inherited events establish the baseline state
 * but are never counted again.
 */
function foldSession(events, inheritedCount, window, onSlot) {
  let last = null
  const finalize = () => {
    if (!last || last.inherited) return
    if (last.time >= window.startMs && last.time < window.endMs) onSlot(last)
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

/**
 * Aggregate today's usage using an already-mounted DSH sessionQuery service.
 * @param {{ listSessions: Function, readSession: Function }} query
 */
export async function collectDailyUsage(query, {
  now = Date.now(), priceBook = PRICE_BOOK, concurrency = 4,
} = {}) {
  const window = chinaDayWindow(now)
  const routes = new Map()
  let readableSessions = 0
  let unreadableSessions = 0
  let skippedSessions = 0

  const accept = (slot) => {
    const period = isPeakTime(slot.time) ? 'peak' : 'offPeak'
    const key = `${slot.route.key}\u0000${period}`
    let agg = routes.get(key)
    if (!agg) {
      agg = { route: slot.route, period, buckets: emptyBuckets() }
      routes.set(key, agg)
    }
    agg.buckets.input += slot.buckets.input
    agg.buckets.output += slot.buckets.output
    agg.buckets.cacheRead += slot.buckets.cacheRead
    agg.buckets.cacheWrite += slot.buckets.cacheWrite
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
      // A session created tomorrow cannot contain today's calls.
      if (typeof header?.createdAt === 'number' && header.createdAt >= window.endMs) { skippedSessions += 1; continue }
      try {
        const loaded = await query.readSession(id)
        const events = Array.isArray(loaded?.events) ? loaded.events : []
        const inherited = Math.max(0, Math.min(events.length, Number(loaded?.inheritedEventCount) || 0))
        foldSession(events, inherited, window, accept)
        readableSessions += 1
      } catch {
        unreadableSessions += 1
      }
    }
  }
  const workers = Math.min(Math.max(1, concurrency), Math.max(1, list.length))
  await Promise.all(Array.from({ length: workers }, () => worker()))

  const byRoute = new Map()
  for (const agg of routes.values()) {
    let entry = byRoute.get(agg.route.key)
    if (!entry) {
      entry = { key: agg.route.key, provider: agg.route.provider, model: agg.route.model, periods: {} }
      byRoute.set(agg.route.key, entry)
    }
    entry.periods[agg.period] = agg.buckets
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
      priced,
      fee,
      currency: priced ? (rateRow.currency || 'CNY') : null,
      label: priceBook[entry.key]?.label || '',
    })
  }
  models.sort((a, b) => b.totalTokens - a.totalTokens || a.key.localeCompare(b.key))

  const inputTokens = sum(models, 'inputTokens')
  const outputTokens = sum(models, 'outputTokens')
  const cacheReadTokens = sum(models, 'cacheReadTokens')
  const cacheWriteTokens = sum(models, 'cacheWriteTokens')
  const hasPriced = models.some((m) => m.priced)

  return {
    date: window.date,
    timezone: window.timezone,
    generatedAt: new Date(now).toISOString(),
    totalTokens,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    models,
    sessionsScanned: readableSessions,
    sessionsUnreadable: unreadableSessions,
    sessionsSkipped: skippedSessions,
    fee: {
      currency: 'CNY',
      amount: hasPriced || models.length === 0 ? roundAmount(totalFee) : null,
      estimated: true,
      listPriceOnly: true,
      partial: unpriced.length > 0,
      unpriced,
    },
    priceNote: PRICE_NOTE,
    priceCheckedOn: '2026-12-20',
  }
}

function sum(models, field) {
  let total = 0
  for (const m of models) total += m[field]
  return total
}
