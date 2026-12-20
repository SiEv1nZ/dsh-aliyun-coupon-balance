// Pure aggregation tests for today's token usage and list-price estimate.
// Run with DSH's bundled Node (ELECTRON_RUN_AS_NODE=1).
import assert from 'node:assert/strict'
import {
  chinaDayWindow, isPeakTime, costOf, collectDailyUsage, usageFromEvent, PRICE_BOOK,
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

console.log('ALL USAGE TESTS PASSED')
