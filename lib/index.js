/**
 * dsh-aliyun-coupon-balance · Host half
 *
 * Uses only Alibaba Cloud's official, read-only BSS OpenAPI actions:
 *   - QueryAccountBalance (2017-12-14)  -> account available balance
 *   - DescribeCoupon      (2023-09-30)  -> student coupons, remaining face value
 *
 * The AccessKey is resolved on the Host, used to sign the two requests, and
 * never sent to the browser. The browser only talks to this plugin's own
 * authenticated DSH routes.
 */
import { createHash, createHmac, randomUUID } from 'node:crypto'
import { chinaDayWindow, collectUsageReport, PRICE_BOOK, PRICE_NOTE } from './usage.js'

export {
  PRICE_BOOK, PRICE_NOTE, OFFICIAL_PROVIDERS, chinaDayWindow, chinaMonthWindow, chinaDateOf,
  collectDailyUsage, collectUsageReport, costOf, isOfficialProvider, isPeakTime, usageFromEvent,
} from './usage.js'

export const name = 'aliyun-coupon-balance'
export const inject = []

const VERSION = '1.3.0'
const PREFIX = '/api/aliyun-coupon-balance'
const ENDPOINT = 'https://business.aliyuncs.com/'
const HOST = 'business.aliyuncs.com'
const BALANCE_VERSION = '2017-12-14'
const COUPON_VERSION = '2023-09-30'
const AK_REF = 'ALIBABA_CLOUD_ACCESS_KEY_ID'
const SK_REF = 'ALIBABA_CLOUD_ACCESS_KEY_SECRET'
const TOKEN_REF = 'ALIBABA_CLOUD_SECURITY_TOKEN'
const CACHE_TTL_MS = 60_000
const USAGE_CACHE_TTL_MS = 15_000
const FETCH_TIMEOUT_MS = 15_000
const MAX_BODY_BYTES = 16 * 1024
const MAX_RESPONSE_CHARS = 2 * 1024 * 1024

class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message)
    this.status = status
    Object.assign(this, extra)
  }
}

const sha256Hex = (value) => createHash('sha256').update(value, 'utf8').digest('hex')

/**
 * ACS3-HMAC-SHA256 request signing (Aliyun OpenAPI V3).
 * The signed headers are lower-case and sorted; the payload hash binds the JSON body.
 */
export function signRequest(accessKeyId, accessKeySecret, action, body = '', securityToken = '', {
  now = new Date(), nonce = randomUUID(), version = COUPON_VERSION,
} = {}) {
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'host': HOST,
    'x-acs-action': action,
    'x-acs-content-sha256': sha256Hex(body),
    'x-acs-date': now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    'x-acs-signature-nonce': nonce,
    'x-acs-version': version,
  }
  if (securityToken) headers['x-acs-security-token'] = securityToken
  const names = Object.keys(headers).sort()
  const signedHeaders = names.join(';')
  const canonicalHeaders = names.map((key) => `${key}:${String(headers[key]).trim()}\n`).join('')
  const canonicalRequest = ['POST', '/', '', canonicalHeaders, signedHeaders, sha256Hex(body)].join('\n')
  const stringToSign = `ACS3-HMAC-SHA256\n${sha256Hex(canonicalRequest)}`
  const signature = createHmac('sha256', accessKeySecret).update(stringToSign, 'utf8').digest('hex')
  return {
    url: ENDPOINT,
    init: {
      method: 'POST',
      headers: {
        ...headers,
        accept: 'application/json',
        authorization: `ACS3-HMAC-SHA256 Credential=${accessKeyId},SignedHeaders=${signedHeaders},Signature=${signature}`,
      },
      body,
      redirect: 'manual',
    },
  }
}

function codeText(value) {
  if (value === undefined || value === null) return ''
  return String(value).trim()
}

function isSuccessCode(value) {
  const code = codeText(value).toLowerCase()
  return code === '' || code === '200' || code === 'success' || code === 'ok'
}

function describeAliyunError(status, code, rawMessage, source) {
  const c = codeText(code)
  const raw = String(rawMessage || '').replace(/\s+/g, ' ').trim()
  const lower = `${c} ${raw}`.toLowerCase()
  if (status === 401 || /invalidaccesskeyid|signaturedoesnotmatch|incompletesignature/.test(lower)) {
    return `阿里云拒绝了这组 AccessKey（${c || status}）。请确认 AK 完整、属于当前账号且未被禁用。`
  }
  if (lower.includes('noPermission'.toLowerCase()) || lower.includes('forbidden') || lower.includes('nopermission') || lower.includes('permission')) {
    const needed = source === 'coupon'
      ? 'bss:DescribeCoupon'
      : 'bss:DescribeAcccount（阿里云文档里的拼写）'
    return `AccessKey 缺少只读权限 ${needed}（${c || raw || status}）。请到 RAM 给这个用户授予 AliyunBSSReadOnlyAccess，或添加该权限。`
  }
  if (status === 403) return `阿里云返回 403（${c || 'Forbidden'}）${raw ? `：${raw}` : ''}。请检查 AccessKey 的 RAM 只读权限。`
  if (status >= 300 && status < 400) return `阿里云接口返回重定向（HTTP ${status}），请检查网络或代理设置。`
  if (status >= 500) return `阿里云服务暂时不可用（HTTP ${status}${c ? `，${c}` : ''}）。请稍后重试。`
  return `阿里云接口调用失败（HTTP ${status}${c ? `，${c}` : ''}）${raw ? `：${raw}` : ''}`
}

async function callAliyun(creds, action, version, payload, source, {
  fetchImpl = fetch, timeoutMs = FETCH_TIMEOUT_MS,
} = {}) {
  const body = JSON.stringify(payload ?? {})
  const { url, init } = signRequest(creds.accessKeyId, creds.accessKeySecret, action, body, creds.securityToken || '', { version })
  let response
  try {
    response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new Error(`调用阿里云 ${action} 超时（${Math.round(timeoutMs / 1000)} 秒）。请检查网络或代理后重试。`)
    }
    const cause = error?.cause?.code || error?.cause?.message || error?.message || String(error)
    throw new Error(`无法连接阿里云 ${HOST}（${cause}）。请检查本机网络、系统代理或防火墙。`)
  }
  const text = await response.text()
  if (text.length > MAX_RESPONSE_CHARS) throw new Error(`阿里云 ${action} 返回内容过大，已停止解析。`)
  let json
  try {
    json = text ? JSON.parse(text) : {}
  } catch {
    throw new Error(describeAliyunError(response.status, '', '响应不是合法 JSON', source))
  }
  const ok = response.ok && json.Success !== false && isSuccessCode(json.Code)
  if (!ok) {
    const code = json.Code || json.code || ''
    const message = json.Message || json.message || ''
    throw new Error(describeAliyunError(response.status, code, message, source))
  }
  return json
}

function toAmount(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  if (typeof raw === 'string' && raw.trim() !== '') {
    const value = Number(raw)
    return Number.isFinite(value) ? value : null
  }
  return null
}

function parseTime(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw > 1e12 ? raw : raw * 1000
  if (typeof raw !== 'string' || !raw.trim()) return null
  let parsed = Date.parse(raw)
  if (Number.isNaN(parsed)) parsed = Date.parse(raw.trim().replace(' ', 'T'))
  return Number.isNaN(parsed) ? null : parsed
}

/** Normalize QueryAccountBalance. Amounts stay as numbers in CNY. */
export function normalizeBalance(json, now = Date.now()) {
  const data = json?.Data
  if (!data || typeof data !== 'object') throw new Error('阿里云账户余额返回中没有 Data 字段。')
  const available = toAmount(data.AvailableAmount)
  const cash = toAmount(data.AvailableCashAmount)
  const credit = toAmount(data.CreditAmount)
  if (available === null && cash === null) throw new Error('阿里云账户余额返回中没有可识别的金额字段。')
  return {
    available: available ?? cash ?? 0,
    cash,
    credit,
    currency: String(data.Currency || 'CNY'),
    fetchedAtMs: now,
  }
}

function couponArray(json) {
  const root = json?.Data
  if (Array.isArray(root)) return root
  if (Array.isArray(root?.Data)) return root.Data
  if (Array.isArray(root?.Data?.CouponInfo)) return root.Data.CouponInfo
  if (Array.isArray(root?.CouponInfo)) return root.CouponInfo
  if (Array.isArray(root?.CouponList)) return root.CouponList
  if (Array.isArray(root?.Items)) return root.Items
  if (Array.isArray(root?.List)) return root.List
  return []
}

const UNAVAILABLE_STATUS = /^(EXPIRED?|USED|INVALID|FROZEN|CANCELLED|CANCELED|REFUNDED|DISABLED|VOID|CLOSED|DELETED)$/i

/**
 * Normalize DescribeCoupon. Only currently usable coupons contribute to the
 * remaining amount. "UNUSED" is not treated as "USED".
 */
export function normalizeCoupons(json, now = Date.now()) {
  const raw = couponArray(json)
  let amount = 0
  let remain = 0
  let count = 0
  let expiredOrInactive = 0
  let currency = 'CNY'
  let nextExpiry = null
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const face = toAmount(item.Amount ?? item.FaceAmount ?? item.TotalAmount)
    const left = toAmount(item.RemainAmount ?? item.RemainingAmount ?? item.Balance)
    const status = String(item.Status ?? item.CouponStatus ?? '').trim()
    const endMs = parseTime(item.EndTime ?? item.ExpireTime ?? item.ExpiredTime)
    const expired = endMs !== null && endMs <= now
    const inactive = UNAVAILABLE_STATUS.test(status)
    if (expired || inactive || left === null || left <= 0) {
      expiredOrInactive += 1
      continue
    }
    count += 1
    const value = face === null ? left : face
    amount += value
    remain += left
    const itemCurrency = String(item.Currency || '').trim()
    if (itemCurrency) currency = itemCurrency
    if (endMs !== null && (nextExpiry === null || endMs < nextExpiry)) nextExpiry = endMs
  }
  remain = Math.round(remain * 100) / 100
  amount = Math.round(amount * 100) / 100
  const used = Math.max(0, Math.round((amount - remain) * 100) / 100)
  const percent = amount > 0 ? Math.min(100, Math.max(0, (used / amount) * 100)) : 0
  return {
    total: {
      currency,
      amount,
      remain,
      used,
      percent: Math.round(percent * 100) / 100,
      count,
      allCount: raw.length,
      expiredOrInactive,
    },
    upcoming: nextExpiry === null ? null : {
      endTime: new Date(nextExpiry).toISOString(),
      endTimeMs: nextExpiry,
      daysLeft: Math.max(0, Math.ceil((nextExpiry - now) / 86_400_000)),
    },
  }
}

export async function queryBalance(creds, options = {}) {
  const now = options.now ?? Date.now()
  const json = await callAliyun(creds, 'QueryAccountBalance', BALANCE_VERSION, {}, 'balance', options)
  return normalizeBalance(json, now)
}

export async function queryCoupons(creds, options = {}) {
  const now = options.now ?? Date.now()
  // Do not send a Status filter: the live API uses upper-case AVAILABLE and
  // treats a differently-cased filter as "no match", returning an empty list.
  const json = await callAliyun(creds, 'DescribeCoupon', COUPON_VERSION, { CurrentPage: 1, PageSize: 100 }, 'coupon', options)
  return normalizeCoupons(json, now)
}

async function readCredential(ctx, ref) {
  const service = ctx.get?.('credentials')
  if (service && typeof service.resolve === 'function') {
    const hit = await service.resolve(ref)
    if (hit && typeof hit.value === 'string' && hit.value.trim()) return hit.value.trim()
    // A mounted credentials service is authoritative; only fall through when
    // the composition does not mount one at all.
    return ''
  }
  const env = process.env[ref]
  return typeof env === 'string' ? env.trim() : ''
}

async function readCredentials(ctx) {
  const accessKeyId = await readCredential(ctx, AK_REF)
  const accessKeySecret = await readCredential(ctx, SK_REF)
  const securityToken = await readCredential(ctx, TOKEN_REF)
  return { accessKeyId, accessKeySecret, securityToken, complete: Boolean(accessKeyId && accessKeySecret) }
}

function publicAccount(creds) {
  const id = creds.accessKeyId || ''
  return {
    tail: id.length >= 4 ? id.slice(-4) : '',
    masked: id ? `${id.startsWith('LTAI') ? 'LTAI' : ''}••••••••${id.length >= 4 ? id.slice(-4) : ''}` : '',
  }
}

function fingerprint(creds) {
  return sha256Hex(`${creds.accessKeyId}\u0000${creds.accessKeySecret}\u0000${creds.securityToken || ''}`)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let failed = false
    req.on('data', (chunk) => {
      if (failed) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        failed = true
        reject(new HttpError(413, '请求内容过大'))
        return
      }
      chunks.push(chunk)
    })
    req.on('error', (error) => {
      if (failed) return
      failed = true
      reject(new HttpError(400, `读取请求失败：${error.message}`))
    })
    req.on('end', () => {
      if (failed) return
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (!text) return resolve({})
      try {
        const value = JSON.parse(text)
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object')
        resolve(value)
      } catch {
        reject(new HttpError(400, '请求不是合法的 JSON 对象'))
      }
    })
  })
}

function sendJson(res, status, value) {
  if (res.headersSent || res.writableEnded) return
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

/**
 * Host plugin entry. The raw webServer route inherits DSH's normal route
 * admission (required auth by default) and is disposed with this plugin.
 */
export function apply(ctx) {
  let cache = null
  const inflight = new Map()
  let usageCache = null
  let usageInflight = null

  async function fetchAll(creds, { force = false, fetchImpl = fetch, now = Date.now() } = {}) {
    const fp = fingerprint(creds)
    if (!force && cache && cache.fp === fp && now - cache.at < CACHE_TTL_MS) {
      return { ...cache.payload, cached: true }
    }
    if (inflight.has(fp)) return inflight.get(fp)
    const task = (async () => {
      const [balanceResult, couponResult] = await Promise.allSettled([
        queryBalance(creds, { fetchImpl, now }),
        queryCoupons(creds, { fetchImpl, now }),
      ])
      const errors = []
      let balance = null
      let coupon = null
      if (balanceResult.status === 'fulfilled') balance = balanceResult.value
      else errors.push({ source: 'balance', message: balanceResult.reason?.message || String(balanceResult.reason) })
      if (couponResult.status === 'fulfilled') coupon = couponResult.value
      else errors.push({ source: 'coupon', message: couponResult.reason?.message || String(couponResult.reason) })
      if (!balance && !coupon) {
        const error = new Error(errors.map((item) => item.message).join('；'))
        error.details = errors
        throw error
      }
      const payload = {
        configured: true,
        account: publicAccount(creds),
        fetchedAt: new Date(now).toISOString(),
        fetchedAtMs: now,
        balance,
        coupon,
        errors,
        partial: errors.length > 0,
      }
      cache = { fp, at: now, payload }
      return { ...payload, cached: false }
    })()
    inflight.set(fp, task)
    try {
      return await task
    } finally {
      if (inflight.get(fp) === task) inflight.delete(fp)
    }
  }

  async function handleBalance(req, res, url) {
    const creds = await readCredentials(ctx)
    if (!creds.complete) {
      return sendJson(res, 200, {
        ok: false,
        configured: false,
        error: '尚未配置阿里云只读 AccessKey',
      })
    }
    const force = url.searchParams.get('refresh') === '1'
    try {
      const result = await fetchAll(creds, { force })
      return sendJson(res, 200, { ok: true, ...result })
    } catch (error) {
      const fp = fingerprint(creds)
      if (cache && cache.fp === fp) {
        return sendJson(res, 200, {
          ok: false,
          ...cache.payload,
          cached: true,
          stale: true,
          refreshError: error.message,
        })
      }
      return sendJson(res, 502, {
        ok: false,
        configured: true,
        account: publicAccount(creds),
        error: error.message,
        details: Array.isArray(error.details) ? error.details : [],
      })
    }
  }

  async function handleSave(req, res) {
    const body = await readBody(req)
    const ak = typeof body.accessKeyId === 'string' ? body.accessKeyId.trim() : ''
    const sk = typeof body.accessKeySecret === 'string' ? body.accessKeySecret.trim() : ''
    if (!ak || !sk) throw new HttpError(400, '请同时填写 AccessKey ID 和 AccessKey Secret。')
    if (/^sk-/i.test(ak) || /^sk-/i.test(sk)) {
      throw new HttpError(400, '这看起来是模型平台的 API Key（sk-…），不是阿里云 AccessKey。请到阿里云 RAM 控制台创建 AccessKey。')
    }
    if (!/^LTAI[0-9A-Za-z]{8,}$/.test(ak)) {
      throw new HttpError(400, 'AccessKey ID 格式不对：阿里云的 AccessKey ID 通常以 LTAI 开头，只含字母和数字。')
    }
    if (sk.length < 16) throw new HttpError(400, 'AccessKey Secret 太短，请检查是否复制完整。')
    if (/\s/.test(sk)) throw new HttpError(400, 'AccessKey Secret 中不应包含空格或换行。')

    const candidate = { accessKeyId: ak, accessKeySecret: sk, securityToken: '', complete: true }
    let preview
    try {
      preview = await fetchAll(candidate, { force: true })
    } catch (error) {
      return sendJson(res, 422, {
        ok: false,
        saved: false,
        error: `验证失败，未保存：${error.message}`,
        details: Array.isArray(error.details) ? error.details : [],
      })
    }

    const service = ctx.get?.('credentials')
    if (!service || typeof service.set !== 'function') {
      throw new HttpError(503, '当前 DSH 没有可写的凭据服务，无法保存 AccessKey。')
    }
    const old = await readCredentials(ctx)
    try {
      await service.set(AK_REF, ak)
      await service.set(SK_REF, sk)
    } catch (error) {
      // Best-effort rollback so a half-written pair never becomes visible.
      try {
        if (old.complete) {
          if (old.accessKeyId) await service.set(AK_REF, old.accessKeyId)
          if (old.accessKeySecret) await service.set(SK_REF, old.accessKeySecret)
        } else if (typeof service.unset === 'function') {
          await service.unset(AK_REF)
          await service.unset(SK_REF)
        }
      } catch { /* the original storage failure is the useful diagnostic */ }
      throw new HttpError(500, `保存到 DSH 凭据存储失败：${error.message}`)
    }
    return sendJson(res, 200, { ok: true, saved: true, ...preview, fetchedAt: preview.fetchedAt })
  }

  async function handleClear(res) {
    const service = ctx.get?.('credentials')
    if (!service || typeof service.unset !== 'function') {
      throw new HttpError(503, '当前 DSH 的凭据服务不支持删除。')
    }
    const failures = []
    for (const ref of [AK_REF, SK_REF]) {
      try {
        await service.unset(ref)
      } catch (error) {
        const message = error?.message || String(error)
        // Unsetting an absent key is harmless.
        if (!/not found|absent|未设置|不存在/i.test(message)) failures.push(`${ref}: ${message}`)
      }
    }
    cache = null
    if (failures.length) throw new HttpError(500, `移除凭据时出错：${failures.join('；')}`)
    return sendJson(res, 200, { ok: true, configured: false })
  }

  async function readUsage(force) {
    let query
    try { query = ctx.get?.('sessionQuery') || ctx.sessionQuery } catch { query = undefined }
    if (!query || typeof query.listSessions !== 'function' || typeof query.readSession !== 'function') {
      throw new HttpError(503, '当前 DSH 没有挂载会话查询服务，暂时无法统计本机 Token 用量。')
    }
    const now = Date.now()
    const today = chinaDayWindow(now).date
    if (!force && usageCache && usageCache.date === today && now - usageCache.at < USAGE_CACHE_TTL_MS) {
      return { ...usageCache.payload, cached: true }
    }
    if (usageInflight) return usageInflight
    const task = (async () => {
      const payload = await collectUsageReport(query, { now, priceBook: PRICE_BOOK })
      usageCache = { at: Date.now(), date: payload.date, payload }
      return { ...payload, cached: false }
    })()
    usageInflight = task
    try {
      return await task
    } finally {
      if (usageInflight === task) usageInflight = null
    }
  }

  async function handleUsage(req, res, url) {
    try {
      const force = url.searchParams.get('refresh') === '1'
      const result = await readUsage(force)
      return sendJson(res, 200, { ok: true, ...result })
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 500
      return sendJson(res, status, {
        ok: false,
        error: status === 503 ? error.message : `读取用量失败：${error?.message || String(error)}`,
      })
    }
  }

  ctx.inject(['webServer'], (scope) => {
    const webServer = scope.webServer || scope.get?.('webServer')
    if (!webServer || typeof webServer.register !== 'function') return
    const handler = async (req, res) => {
      try {
        const url = new URL(req.url || '/', 'http://127.0.0.1')
        const pathname = url.pathname.replace(/\/+$/, '') || '/'
        const sub = pathname === PREFIX ? '/' : pathname.startsWith(`${PREFIX}/`) ? pathname.slice(PREFIX.length) : null
        if (sub === null) return sendJson(res, 404, { ok: false, error: '未知接口' })
        const method = String(req.method || 'GET').toUpperCase()
        if (sub === '/balance') {
          if (method !== 'GET') return sendJson(res, 405, { ok: false, error: '只支持 GET' })
          return await handleBalance(req, res, url)
        }
        if (sub === '/usage') {
          if (method !== 'GET') return sendJson(res, 405, { ok: false, error: '只支持 GET' })
          return await handleUsage(req, res, url)
        }
        if (sub === '/credentials') {
          if (method === 'POST') return await handleSave(req, res)
          if (method === 'DELETE') return await handleClear(res)
          return sendJson(res, 405, { ok: false, error: '只支持 POST 或 DELETE' })
        }
        return sendJson(res, 404, { ok: false, error: '未知接口' })
      } catch (error) {
        const status = Number.isInteger(error?.status) ? error.status : 500
        if (status >= 500 && status !== 502) {
          try { ctx.logger?.warn?.(`[aliyun-coupon-balance] ${error?.stack || error}`) } catch { /* logging is optional */ }
        }
        return sendJson(res, status, { ok: false, error: error?.message || String(error) })
      }
    }
    // Route admission defaults to required: DSH authenticates the browser
    // before this handler runs. No custom token or cookie logic is needed.
    const dispose = webServer.register({ kind: 'prefix', path: PREFIX, handler })
    scope.effect?.(() => () => { if (typeof dispose === 'function') dispose() }, 'aliyun-coupon-balance: routes')
  })
}

export const meta = { version: VERSION, refs: { AK_REF, SK_REF, TOKEN_REF } }
