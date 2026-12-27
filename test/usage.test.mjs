// Pure aggregation tests for today's token usage and list-price estimate.
// Run with DSH's bundled Node (ELECTRON_RUN_AS_NODE=1).
import assert from 'node:assert/strict'
import {
  chinaDayWindow, chinaMonthWindow, chinaDateOf, isOfficialProvider, isPeakTime,
  costOf, collectDailyUsage, collectUsageReport, usageFromEvent, PRICE_BOOK,
} from '../lib/usage.js'

// ---- Calendar day is China Standard Time, not the host's local timezone ----
{
  const beforeMidnight = Date.parse('2026-12-20T15:59:59.999Z')
  const w = chinaDayWindow(beforeMidnight)
  assert.equal(w.date, '2026-12-20')
  assert.equal(w.startMs, Date.parse('2026-12-19T16:00:00.000Z'))
  assert.equal(w.endMs, Date.parse('2026-12-20T16:00:00.000Z'))
  const midnight = Date.parse('2026-12-20T16:00:00.000Z')
  assert.equal(chinaDayWindow(midnight).date, '2026-12-21')
  assert.equal(chinaDayWindow(midnight).startMs, midnight)
  console.log('[ok] UTC+8 day boundaries')
}

// ---- Weekday busy windows and weekend off-peak -----------------------------
{
  const at = (iso) => Date.parse(iso)
  // Monday 2026-12-21 in Asia/Shanghai.
  assert.equal(isPeakTime(at('2026-12-21T08:59:59+08:00')), false)
  assert.equal(isPeakTime(at('2026-12-21T09:00:00+08:00')), true)
  assert.equal(isPeakTime(at('2026-12-21T11:59:59+08:00')), true)
  assert.equal(isPeakTime(at('2026-12-21T12:00:00+08:00')), false)
  assert.equal(isPeakTime(at('2026-12-21T13:59:59+08:00')), false)
  assert.equal(isPeakTime(at('2026-12-21T14:00:00+08:00')), true)
  assert.equal(isPeakTime(at('2026-12-21T17:59:59+08:00')), true)
  assert.equal(isPeakTime(at('2026-12-21T18:00:00+08:00')), false)
  // Sunday 2026-12-20 at 10:00 local is off-peak.
  assert.equal(isPeakTime(at('2026-12-20T10:00:00+08:00')), false)
  assert.equal(isPeakTime(at('2026-12-19T15:00:00+08:00')), false)
  console.log('[ok] peak windows and weekend rule')
}

// ---- Cost formula uses per-million list prices -----------------------------
{
  const peak = PRICE_BOOK['ali/deepseek-v4.1-flash-1214'].peak
  const offPeak = PRICE_BOOK['ali/deepseek-v4.1-flash-1214'].offPeak
  const b = { input: 1_000_000, output: 1_000_000, cacheRead: 1_000_000, cacheWrite: 0 }
  assert.ok(Math.abs(costOf(b, peak) - 10.04) < 1e-9)
  assert.ok(Math.abs(costOf(b, offPeak) - 5.02) < 1e-9)
  assert.equal(costOf(b, null), null)
  console.log('[ok] published rate arithmetic')
}

// ---- Event sample extraction -----------------------------------------------
{
  const usage = { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4, totalTokens: 10 }
  assert.deepEqual(usageFromEvent({ type: 'assistant/message', data: { usage } }), usage)
  const stream = [
    { type: 'chunk', chunk: { type: 'text-delta', text: 'hi' } },
    { type: 'chunk', chunk: { type: 'usage', usage } },
  ]
  assert.deepEqual(usageFromEvent({ type: 'assistant/message', data: { stream } }), usage)
  assert.deepEqual(usageFromEvent({ type: 'assistant/attempt', data: { stream } }), usage)
  assert.equal(usageFromEvent({ type: 'assistant/message', data: { usage: undefined, stream: [] } }), null)
  assert.equal(usageFromEvent({ type: 'user/message', data: { usage } }), null)
  console.log('[ok] usage extraction from message and stream')
}

const entry = (usage, { time, turn, step, provider = 'ali', model = 'deepseek-v4.1-flash-1214', viaSource = false }) => ({
  type: 'assistant/message',
  time,
  data: {
    turn, step,
    ...(viaSource ? { source: { provider, model } } : { message: { source: { provider, model } } }),
    usage,
  },
})
const raw = (turn, step, time, usage) => ({
  type: 'assistant/attempt',
  time,
  data: {
    turn, step,
    stream: [{ type: 'chunk', chunk: { type: 'usage', usage } }],
    message: { source: { provider: 'ali', model: 'deepseek-v4.1-flash-1214' } },
  },
})

// ---- Replacement fold, retry slots, inherited events, mixed routes ---------
{
  const at = (iso) => Date.parse(iso)
  const now = at('2026-12-21T20:00:00+08:00') // Monday evening
  const inherited = { inputTokens: 999, outputTokens: 999, cacheReadTokens: 999, cacheWriteTokens: 0 }
  const events = [
    entry(inherited, { time: at('2026-12-21T09:00:00+08:00'), turn: 0, step: 0 }),
    { type: 'llm/retry-started', time: at('2026-12-21T09:29:00+08:00'), data: { turn: 1, step: 0 } },
    // Provisional attempt usage is superseded by the settled message for the same slot.
    raw(1, 0, at('2026-12-21T09:30:00+08:00'), { inputTokens: 100, outputTokens: 10, cacheReadTokens: 5, cacheWriteTokens: 2 }),
    entry({ inputTokens: 120, outputTokens: 20, cacheReadTokens: 8, cacheWriteTokens: 0 }, { time: at('2026-12-21T09:31:00+08:00'), turn: 1, step: 0 }),
    // Off-peak noon slot; an identical repeat is ignored.
    entry({ inputTokens: 200, outputTokens: 50, cacheReadTokens: 10, cacheWriteTokens: 0 }, { time: at('2026-12-21T12:30:00+08:00'), turn: 2, step: 0 }),
    entry({ inputTokens: 200, outputTokens: 50, cacheReadTokens: 10, cacheWriteTokens: 0 }, { time: at('2026-12-21T12:31:00+08:00'), turn: 2, step: 0 }),
    // A retry closes the replacement slot, so the retried attempt is added separately.
    { type: 'llm/retry-started', time: at('2026-12-21T14:29:00+08:00'), data: { turn: 2, step: 0 } },
    entry({ inputTokens: 300, outputTokens: 80, cacheReadTokens: 20, cacheWriteTokens: 5 }, { time: at('2026-12-21T14:30:00+08:00'), turn: 2, step: 0 }),
    // Evening off-peak, route taken from data.source rather than data.message.source.
    entry({ inputTokens: 50, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 }, { time: at('2026-12-21T19:00:00+08:00'), turn: 3, step: 0, viaSource: true }),
    // Previous China day must not leak into today's totals.
    entry({ inputTokens: 5000, outputTokens: 5000, cacheReadTokens: 0, cacheWriteTokens: 0 }, { time: at('2026-12-20T23:59:00+08:00'), turn: 4, step: 0 }),
    { type: 'assistant/message', time: at('2026-12-21T19:05:00+08:00'), data: { turn: 5, step: 0, message: { source: { provider: 'ali', model: 'deepseek-v4.1-flash-1214' } } } },
  ]
  const mysteryEvents = [
    entry({ inputTokens: 777, outputTokens: 7, cacheReadTokens: 0, cacheWriteTokens: 0 }, { time: at('2026-12-21T09:10:00+08:00'), turn: 0, step: 0 }),
    entry({ inputTokens: 1000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }, { time: at('2026-12-21T10:00:00+08:00'), turn: 1, step: 0, provider: 'other', model: 'mystery', viaSource: true }),
  ]
  const readIds = []
  const query = {
    async listSessions() {
      return [
        { id: 'A', header: { id: 'A', createdAt: at('2026-12-21T08:00:00+08:00') } },
        { id: 'B', header: { id: 'B', createdAt: at('2026-12-20T08:00:00+08:00') } },
        { id: 'future', header: { id: 'future', createdAt: at('2026-12-22T00:00:00+08:00') } },
        { id: 'broken', header: { id: 'broken', createdAt: at('2026-12-20T08:00:00+08:00') } },
      ]
    },
    async readSession(id) {
      readIds.push(id)
      if (id === 'broken') throw new Error('corrupt log')
      if (id === 'A') return { events, inheritedEventCount: 1 }
      return { events: mysteryEvents, inheritedEventCount: 1 }
    },
  }
  const result = await collectDailyUsage(query, { now, priceBook: PRICE_BOOK, concurrency: 2 })
  assert.equal(result.date, '2026-12-21')
  assert.equal(result.timezone, 'Asia/Shanghai')
  assert.equal(result.totalTokens, 1873)
  assert.equal(result.inputTokens, 1670)
  assert.equal(result.outputTokens, 160)
  assert.equal(result.cacheReadTokens, 38)
  assert.equal(result.cacheWriteTokens, 5)
  assert.equal(result.sessionsScanned, 2)
  assert.equal(result.sessionsUnreadable, 1)
  assert.equal(result.sessionsSkipped, 1)
  assert.ok(!readIds.includes('future'))
  assert.equal(result.models.length, 2)
  const priced = result.models.find((m) => m.key === 'ali/deepseek-v4.1-flash-1214')
  assert.ok(priced)
  assert.equal(priced.totalTokens, 873)
  assert.equal(priced.inputTokens, 670)
  assert.equal(priced.outputTokens, 160)
  assert.equal(priced.cacheReadTokens, 38)
  assert.equal(priced.cacheWriteTokens, 5)
  assert.equal(priced.priced, true)
  // Peak: 420 input, 28 cacheRead, 5 cacheWrite, 100 output.
  // Off-peak: 250 input, 10 cacheRead, 60 output.
  const expected = (420 * 2 + 28 * 0.04 + 100 * 8 + 250 * 1 + 10 * 0.02 + 60 * 4) / 1_000_000
  assert.ok(Math.abs(priced.fee - expected) < 1e-9, `${priced.fee} vs ${expected}`)
  const mystery = result.models.find((m) => m.key === 'other/mystery')
  assert.ok(mystery)
  assert.equal(mystery.totalTokens, 1000)
  assert.equal(mystery.priced, false)
  assert.equal(mystery.fee, null)
  assert.equal(result.fee.currency, 'CNY')
  assert.equal(result.fee.partial, true)
  assert.deepEqual(result.fee.unpriced, ['other/mystery'])
  assert.ok(Math.abs(result.fee.amount - expected) < 1e-9)
  assert.equal(result.priceCheckedOn, '2026-12-20')
  console.log('[ok] replacement fold, retry slots, inherited events, cross-day isolation, partial price')
}

// ---- A replacement settled after midnight belongs to the new day -----------
{
  const at = (iso) => Date.parse(iso)
  const events = [
    entry({ inputTokens: 100, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 }, { time: at('2026-12-20T23:59:00+08:00'), turn: 1, step: 0 }),
    entry({ inputTokens: 120, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 }, { time: at('2026-12-21T00:01:00+08:00'), turn: 1, step: 0 }),
  ]
  const query = {
    async listSessions() { return [{ id: 'A', header: { id: 'A', createdAt: at('2026-12-20T23:00:00+08:00') } }] },
    async readSession() { return { events, inheritedEventCount: 0 } },
  }
  const result = await collectDailyUsage(query, { now: at('2026-12-21T08:00:00+08:00') })
  assert.equal(result.totalTokens, 140, 'only the settled replacement is attributed to the new day')
  assert.equal(result.inputTokens, 120)
  assert.equal(result.outputTokens, 20)
  console.log('[ok] cross-midnight replacement attribution')
}

// ---- Empty day, no sessions ------------------------------------------------
{
  const result = await collectDailyUsage({ async listSessions() { return [] } }, { now: Date.parse('2026-12-21T08:00:00+08:00') })
  assert.equal(result.totalTokens, 0)
  assert.equal(result.models.length, 0)
  assert.equal(result.fee.amount, 0)
  assert.equal(result.fee.partial, false)
  assert.equal(result.sessionsScanned, 0)
  console.log('[ok] empty day returns zero usage')
}

// ---- Each heatmap is one Monday-first month in UTC+8, never the future ------
{
  const today = '2026-12-27'
  // 2026-12-01 is Tuesday: one leading blank, 27 emitted days through today.
  const current = chinaMonthWindow('2026-12', today)
  assert.deepEqual(current, {
    month: '2026-12', startDate: '2026-12-01', endDate: '2026-12-27', monthEndDate: '2026-12-31',
    emittedDays: 27, leadingBlanks: 1, weekCount: 4,
  })
  // November 2026 starts on Sunday: six leading blanks; the whole month is emitted.
  const past = chinaMonthWindow('2026-11', today)
  assert.deepEqual(past, {
    month: '2026-11', startDate: '2026-11-01', endDate: '2026-11-30', monthEndDate: '2026-11-30',
    emittedDays: 30, leadingBlanks: 6, weekCount: 6,
  })
  // June 2026 starts on Monday: no leading blanks, 30 days across five rows.
  const mondayFirst = chinaMonthWindow('2026-06', today)
  assert.equal(mondayFirst.leadingBlanks, 0)
  assert.equal(mondayFirst.emittedDays, 30)
  assert.equal(mondayFirst.weekCount, 5)
  assert.throws(() => chinaMonthWindow('2026-13', today), RangeError)
  // Just after midnight China time is already the next UTC+8 date.
  const at = (iso) => Date.parse(iso)
  assert.equal(chinaDateOf(at('2026-12-20T16:00:00Z')), '2026-12-21')
  assert.equal(isOfficialProvider('deepseek-account'), true)
  assert.equal(isOfficialProvider('DeepSeek-Account'), true)
  assert.equal(isOfficialProvider('ali'), false)
  assert.equal(isOfficialProvider(''), false)
  console.log('[ok] monthly calendar alignment and official-provider predicate')
}

// ---- One scan, two scopes: all providers heatmap; third-party-only totals ---
{
  const at = (iso) => Date.parse(iso)
  const now = at('2026-12-27T11:00:00+08:00') // Sunday, off-peak
  const call = (turn, iso, provider, model, inputTokens, outputTokens, cacheReadTokens = 0) =>
    entry({ inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens: 0 }, { time: at(iso), turn, step: 0, provider, model })
  const events = [
    // Today: official is visible only in the heatmap.
    call(1, '2026-12-27T09:05:00+08:00', 'deepseek-account', 'deepseek-chat', 1000, 100, 200),
    // Today: Alibaba is third-party, priced at Sunday's off-peak rate.
    call(2, '2026-12-27T09:10:00+08:00', 'ali', 'deepseek-v4.1-flash-1214', 100, 20, 10),
    // Earlier in the heatmap window: official-only day, then Alibaba-only day.
    call(3, '2026-12-23T10:00:00+08:00', 'deepseek-account', 'deepseek-reasoner', 150, 50),
    call(4, '2026-12-24T10:00:00+08:00', 'ali', 'deepseek-v4.1-flash-1214', 1000, 100),
    call(5, '2026-12-25T10:00:00+08:00', 'deepseek-account', 'deepseek-chat', 400, 100),
    // Older months are swept into the heatmap too: still part of all-time totals.
    call(6, '2025-12-01T10:00:00+08:00', 'ali', 'deepseek-v4.1-flash-1214', 5000, 0),
    call(7, '2025-12-10T10:00:00+08:00', 'qwen-token-plan-cn', 'qwen3.5-flash', 70, 0),
    // Old official usage is in neither third-party counter.
    call(8, '2025-12-15T10:00:00+08:00', 'deepseek-account', 'deepseek-chat', 3000, 0),
    // A zero-token settlement envelope is not billable activity or a model row.
    call(9, '2026-12-27T09:11:00+08:00', 'unknown', 'unknown', 0, 0),
  ]
  const query = {
    async listSessions() {
      return [{ id: 'mixed', header: { id: 'mixed', createdAt: at('2025-11-30T00:00:00+08:00') } }]
    },
    async readSession(id) {
      assert.equal(id, 'mixed')
      return { events, inheritedEventCount: 0 }
    },
  }
  const result = await collectUsageReport(query, { now, priceBook: PRICE_BOOK })

  // Today's legacy/top-level fields are third-party-only.
  assert.equal(result.totalTokens, 130)
  assert.equal(result.inputTokens, 100)
  assert.equal(result.outputTokens, 20)
  assert.equal(result.cacheReadTokens, 10)
  assert.deepEqual(result.models.map((m) => m.key), ['ali/deepseek-v4.1-flash-1214'])
  const aliToday = (100 * 1 + 10 * 0.02 + 20 * 4) / 1_000_000
  assert.ok(Math.abs(result.fee.amount - aliToday) < 1e-9)
  assert.equal(result.fee.partial, false)

  // Cumulative third-party usage spans all history and excludes every official call.
  assert.equal(result.thirdParty.today.totalTokens, 130)
  assert.deepEqual(result.thirdParty.excludedOfficialProviders, ['deepseek-account'])
  assert.equal(result.cumulative.totalTokens, 130 + 1100 + 5000 + 70)
  assert.equal(result.cumulative.firstDate, '2025-12-01')
  assert.equal(result.cumulative.lastDate, '2026-12-27')
  assert.equal(result.cumulative.activeDays, 4)
  assert.deepEqual(result.cumulative.models.map((m) => m.key), [
    'ali/deepseek-v4.1-flash-1214', 'qwen-token-plan-cn/qwen3.5-flash',
  ])
  // Both 2025-12-01 and 2026-12-24 are weekday 10:00 peaks in Beijing.
  const aliCumulative = aliToday + (1000 * 2 + 100 * 8 + 5000 * 2) / 1_000_000
  assert.ok(Math.abs(result.cumulative.fee.amount - aliCumulative) < 1e-9)
  assert.equal(result.cumulative.fee.partial, true)
  assert.deepEqual(result.cumulative.fee.unpriced, ['qwen-token-plan-cn/qwen3.5-flash'])
  assert.ok(result.cumulative.models.every((m) => m.provider !== 'deepseek-account'))
  assert.match(result.priceNote, /不含 DeepSeek 官方 API/)

  // The top-level heatmap aliases the current month and includes every provider.
  const heat = result.heatmap
  assert.equal(heat.month, '2026-12')
  assert.equal(heat.currentMonth, '2026-12')
  assert.equal(heat.today, '2026-12-27')
  assert.equal(heat.days.length, 27, 'current month stops at today')
  assert.equal(heat.days[0].date, '2026-12-01')
  assert.equal(heat.days[0].weekday, 1, 'Tuesday after one Monday blank')
  assert.equal(heat.days[26].date, '2026-12-27')
  assert.equal(heat.days[26].weekday, 6)
  assert.equal(heat.leadingBlanks, 1)
  assert.equal(heat.weekCount, 4)
  const byDate = new Map(heat.days.map((d) => [d.date, d]))
  assert.deepEqual(
    [byDate.get('2026-12-23').tokens, byDate.get('2026-12-24').tokens,
      byDate.get('2026-12-25').tokens, byDate.get('2026-12-27').tokens],
    [200, 1100, 500, 1430],
  )
  assert.deepEqual(
    ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-27'].map((d) => byDate.get(d).level),
    [1, 3, 2, 4],
    'quartiles across four active days use all four color levels',
  )
  assert.equal(byDate.get('2026-12-26').level, 0)
  assert.equal(byDate.get('2026-12-26').tokens, 0)
  assert.equal(heat.totalTokens, 200 + 1100 + 500 + 1430)
  assert.equal(heat.totalCalls, 5)
  assert.equal(heat.activeDays, 4)
  assert.equal(heat.maxTokens, 1430)
  assert.deepEqual(heat.thresholds, [200, 500, 1100])
  assert.equal(byDate.has('2026-12-28'), false, 'future dates are not rendered as quiet days')
  assert.equal(result.today.calls, 1, 'zero-token settlement envelopes are not counted as calls')
  assert.equal(result.cumulative.models.find((m) => m.key === 'ali/deepseek-v4.1-flash-1214').calls, 3)
  assert.ok(result.cumulative.models.every((m) => m.totalTokens > 0))
  assert.equal(byDate.has('2025-12-01'), false, 'older activity is not mixed into December 2026')

  // Month switching is local: every recorded month has its own grid and totals.
  assert.deepEqual(result.heatmap.months.map((m) => m.month), [
    '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
    '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12',
  ])
  const first = heat.months[0]
  assert.equal(first.days.length, 31)
  assert.equal(first.startDate, '2025-12-01')
  assert.equal(first.endDate, '2025-12-31')
  assert.equal(first.days[0].weekday, 0, 'Monday-first weekday index')
  assert.equal(first.leadingBlanks, 0)
  assert.equal(first.totalTokens, 5000 + 70 + 3000, 'older official and third-party calls both color their month')
  assert.equal(first.totalCalls, 3)
  assert.equal(first.activeDays, 3)
  const firstByDate = new Map(first.days.map((d) => [d.date, d]))
  assert.equal(firstByDate.get('2025-12-01').tokens, 5000)
  assert.equal(firstByDate.get('2025-12-15').tokens, 3000, 'official usage appears in heatmap')
  const gap = heat.months.find((m) => m.month === '2026-11')
  assert.equal(gap.days.length, 30, 'past months are complete')
  assert.equal(gap.totalTokens, 0)
  assert.equal(gap.activeDays, 0)

  // Retention bounds older color grids only; third-party cumulative totals remain all-time.
  const bounded = await collectUsageReport(query, { now, priceBook: PRICE_BOOK, maxHeatmapMonths: 2 })
  assert.deepEqual(bounded.heatmap.months.map((m) => m.month), ['2026-11', '2026-12'])
  assert.equal(bounded.heatmap.totalTokens, 3230)
  assert.equal(bounded.cumulative.totalTokens, result.cumulative.totalTokens)
  assert.equal(result.sessionsScanned, 1)
  console.log('[ok] month grids switch independently; all-provider heatmap and third-party totals stay separate')
}

// ---- A corpus with no third-party activity keeps the heatmap useful ---------
{
  const at = (iso) => Date.parse(iso)
  const events = [
    entry({ inputTokens: 400, outputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0 },
      { time: at('2026-12-27T09:00:00+08:00'), turn: 1, step: 0, provider: 'deepseek-account', model: 'deepseek-chat' }),
  ]
  const query = {
    async listSessions() { return [{ id: 'official', header: { id: 'official', createdAt: at('2026-12-27T08:00:00+08:00') } }] },
    async readSession() { return { events, inheritedEventCount: 0 } },
  }
  const result = await collectUsageReport(query, { now: at('2026-12-27T11:00:00+08:00') })
  assert.equal(result.totalTokens, 0)
  assert.equal(result.models.length, 0)
  assert.equal(result.cumulative.totalTokens, 0)
  assert.equal(result.cumulative.models.length, 0)
  assert.equal(result.heatmap.month, '2026-12')
  assert.equal(result.heatmap.months.length, 1, 'no empty months before the first recorded activity')
  assert.equal(result.heatmap.days.length, 27)
  assert.equal(result.heatmap.totalTokens, 500)
  assert.equal(result.heatmap.activeDays, 1)
  assert.equal(result.heatmap.days.find((d) => d.date === '2026-12-27').level, 4)
  console.log('[ok] official-only day has zero third-party tokens but a colored heatmap cell')
}

console.log('ALL USAGE TESTS PASSED')
