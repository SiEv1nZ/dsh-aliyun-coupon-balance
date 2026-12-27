/**
 * dsh-aliyun-coupon-balance · browser half
 *
 * Registers one settings page immediately after the native account page.
 * The compiled file must stay in DSH's lazy-CJS client module format:
 * window.__ModuleLoader__.load({ id, factory(require) { ... } }).
 */
window.__ModuleLoader__.load({
  id: 'dsh-aliyun-coupon-balance',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useRef } = React

    const ROUTE = '/api/aliyun-coupon-balance'
    const STYLE_ID = 'dsh-aliyun-coupon-balance-style'
    const RAM_USERS_URL = 'https://ram.console.aliyun.com/users'
    const RAM_POLICIES_URL = 'https://ram.console.aliyun.com/policies'

    const CSS = `
.acb-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 8px 0;
  font-size: 13px;
  line-height: 22px;
  color: var(--dsw-alias-label-primary, inherit);
}
.acb-card {
  padding: 12px 16px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke, rgba(127, 127, 127, 0.26));
  border-radius: var(--dsw-radius-xl, 16px);
  background: var(--dsw-alias-settings-card-fill, rgba(127, 127, 127, 0.06));
  box-sizing: border-box;
}
.acb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.acb-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.acb-mark {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  line-height: 32px;
  background: linear-gradient(135deg, #ff9a2e 0%, #ff6a00 100%);
  box-shadow: 0 1px 2px rgba(255, 106, 0, 0.28);
}
.acb-brandText {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.acb-title {
  font-size: 14px;
  font-weight: 500;
  line-height: 22px;
  color: var(--dsw-alias-label-primary, inherit);
}
.acb-sub,
.acb-hint,
.acb-meta,
.acb-foot,
.acb-formNote,
.acb-guide,
.acb-fieldHint {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.9));
}
.acb-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex: none;
  flex-wrap: wrap;
}
.acb-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  height: 32px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.35));
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
}
.acb-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.12));
}
.acb-btn:focus-visible,
.acb-link:focus-visible,
.acb-input:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4d8bff));
  outline-offset: 2px;
}
.acb-btn:disabled {
  opacity: 0.5;
  cursor: default;
}
.acb-btnPrimary {
  color: var(--dsw-alias-label-primary-foreground, #fff);
  background: var(--dsw-alias-button-primary-fill, #2f6fed);
  border-color: transparent;
  font-weight: 500;
  min-width: 92px;
}
.acb-btnPrimary:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover, #2560d8);
}
.acb-btnDanger {
  color: var(--dsw-alias-state-error-primary, #d64545);
  border-color: rgba(214, 69, 69, 0.36);
}
.acb-btnDanger:hover:not(:disabled) {
  background: rgba(214, 69, 69, 0.09);
}
.acb-balance {
  display: flex;
  flex-direction: column;
}
.acb-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 44px;
  padding: 6px 0;
  box-sizing: border-box;
}
.acb-labelGroup {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.acb-label {
  font-size: 13px;
  line-height: 22px;
  color: var(--dsw-alias-label-primary, inherit);
}
.acb-amount {
  flex: none;
  font-size: 20px;
  line-height: 28px;
  font-weight: 600;
  letter-spacing: -0.2px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.acb-meter {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 2px 0 10px;
}
.acb-progress {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: var(--dsw-alias-bg-skeleton, rgba(127, 127, 127, 0.2));
}
.acb-progressFill {
  height: 100%;
  min-width: 0;
  border-radius: inherit;
  background: linear-gradient(90deg, #ff9a2e 0%, #ff6a00 100%);
  transition: width 0.3s ease;
}
.acb-meta,
.acb-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
}
.acb-divider {
  border-top: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.22));
}
.acb-usage {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.acb-usageHead {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 2px 12px;
}
.acb-usageTitle {
  font-size: 14px;
  line-height: 22px;
  font-weight: 500;
}
.acb-usageStats {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 32px;
}
.acb-stat {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.acb-statLabel {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.9));
}
.acb-usageValue {
  font-size: 20px;
  line-height: 28px;
  font-weight: 600;
  letter-spacing: -0.2px;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.acb-usageUnit {
  margin-left: 4px;
  font-size: 12px;
  line-height: 18px;
  font-weight: 400;
  letter-spacing: 0;
  color: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.9));
}
.acb-usageList {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 10px;
  border-top: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.22));
}
.acb-model {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.acb-modelHead {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 12px;
}
.acb-modelName {
  font-size: 13px;
  line-height: 20px;
  overflow-wrap: anywhere;
}
.acb-modelCost {
  font-size: 12px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.acb-modelNums {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.9));
  font-variant-numeric: tabular-nums;
}
.acb-usageNote {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.9));
}
.acb-listTitle {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.9));
}
.acb-heat {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.acb-heatHead {
  align-items: center;
  gap: 8px 16px;
}
.acb-heatHeading {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.acb-heatNav {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.acb-heatNav .acb-btn {
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
  line-height: 18px;
}
.acb-heatNav .acb-heatArrow {
  width: 28px;
  padding: 0;
  font-size: 17px;
  line-height: 1;
}
.acb-heatMonth {
  min-width: 92px;
  text-align: center;
  font-size: 13px;
  line-height: 20px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--dsw-alias-label-primary, inherit);
}
.acb-heatNav .acb-heatReset {
  padding: 0 8px;
  color: var(--dsw-alias-label-secondary, inherit);
}
.acb-heatSummary {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 18px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.9));
  font-variant-numeric: tabular-nums;
}
.acb-heatSummary strong {
  color: var(--dsw-alias-label-primary, inherit);
  font-weight: 600;
}
.acb-monthBoard {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  max-width: 476px;
  min-width: 0;
}
.acb-monthWeekdays,
.acb-monthGrid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}
.acb-monthWeekdays {
  font-size: 11px;
  line-height: 16px;
  text-align: center;
  color: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.9));
}
.acb-monthDay {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.acb-monthDate {
  padding-left: 2px;
  font-size: 10px;
  line-height: 14px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.9));
}
.acb-monthTile {
  display: block;
  width: 100%;
  height: 30px;
  border-radius: 7px;
  background: var(--dsw-alias-bg-skeleton, rgba(127, 127, 127, 0.16));
}
.acb-monthToday .acb-monthDate {
  color: var(--dsw-alias-label-primary, inherit);
  font-weight: 600;
}
.acb-monthToday .acb-monthTile {
  box-shadow: 0 0 0 1.5px var(--dsw-alias-label-secondary, rgba(127, 127, 127, 0.55));
}
.acb-heatCell {
  display: block;
  width: 10px;
  height: 10px;
  border-radius: 2.5px;
  background: var(--dsw-alias-bg-skeleton, rgba(127, 127, 127, 0.16));
}
.acb-heatL1 { background: rgba(255, 154, 46, 0.34); }
.acb-heatL2 { background: rgba(255, 154, 46, 0.56); }
.acb-heatL3 { background: rgba(255, 122, 26, 0.78); }
.acb-heatL4 { background: #ff6a00; }
.acb-heatFoot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 16px;
}
.acb-heatFoot .acb-usageNote {
  flex: 1 1 240px;
}
.acb-heatLegend {
  display: flex;
  align-items: center;
  gap: 3px;
  flex: none;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.9));
}
.acb-heatLegend .acb-heatCell {
  width: 10px;
  height: 10px;
}
.acb-foot {
  justify-content: space-between;
  align-items: center;
  margin-top: 2px;
  padding-top: 10px;
  border-top: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.22));
}
.acb-banner {
  padding: 10px 12px;
  border: 0.5px solid rgba(255, 122, 26, 0.32);
  border-radius: var(--dsw-radius-lg, 12px);
  background: rgba(255, 122, 26, 0.08);
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  line-height: 18px;
}
.acb-bannerTitle {
  font-weight: 500;
  margin-bottom: 2px;
}
.acb-banner ul,
.acb-errorList {
  margin: 0;
  padding-left: 18px;
}
.acb-error {
  color: var(--dsw-alias-state-error-primary, #d64545);
  font-size: 12px;
  line-height: 18px;
  overflow-wrap: anywhere;
}
.acb-message {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
}
.acb-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.acb-formTitle {
  font-size: 14px;
  font-weight: 500;
  line-height: 22px;
}
.acb-guide {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.acb-links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  font-size: 12px;
  line-height: 18px;
}
.acb-link {
  color: var(--dsw-alias-state-business-primary, #2f6fed);
  text-decoration: none;
  border-radius: 4px;
}
.acb-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.acb-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.acb-fieldLabel {
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary, inherit);
}
.acb-input {
  box-sizing: border-box;
  width: 100%;
  height: 36px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.35));
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-bg-input, transparent);
  color: var(--dsw-alias-label-primary, inherit);
  font: inherit;
  font-size: 13px;
  line-height: 22px;
}
.acb-input::placeholder {
  color: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.75));
}
.acb-input:focus {
  border-color: var(--dsw-alias-state-business-primary, #2f6fed);
}
.acb-formActions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}
.acb-formNote {
  margin-right: auto;
}
.acb-dangerRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding-top: 12px;
  border-top: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.22));
}
.acb-skeleton {
  height: 12px;
  border-radius: 6px;
  background: var(--dsw-alias-bg-skeleton, rgba(127, 127, 127, 0.18));
  animation: acb-pulse 1.4s ease-in-out infinite;
}
.acb-skeletonShort {
  width: 32%;
}
.acb-skeletonWide {
  width: 58%;
}
.acb-skeletonCard {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px 16px;
}
@keyframes acb-pulse {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .acb-skeleton { animation: none; }
  .acb-btn, .acb-progressFill { transition: none; }
}
@media (max-width: 440px) {
  .acb-head { align-items: flex-start; }
  .acb-amount { font-size: 18px; }
}
`

    function injectStyle() {
      if (document.getElementById(STYLE_ID)) return () => {}
      const el = document.createElement('style')
      el.id = STYLE_ID
      el.textContent = CSS
      document.head.appendChild(el)
      return () => { try { el.remove() } catch { /* already gone */ } }
    }

    async function request(path, options) {
      const init = { cache: 'no-store', credentials: 'same-origin', ...(options || {}) }
      if (init.body !== undefined && !init.headers) init.headers = { 'content-type': 'application/json' }
      let response
      try {
        response = await fetch(ROUTE + path, init)
      } catch {
        throw new Error('无法连接 DSH 后端。请确认插件已加载，然后刷新页面或重启 DSH。')
      }
      const text = await response.text()
      let data
      try {
        data = text ? JSON.parse(text) : null
      } catch {
        throw new Error(`DSH 后端返回了无法解析的内容（HTTP ${response.status}）。`)
      }
      if (!data || typeof data !== 'object') throw new Error(`DSH 后端没有返回数据（HTTP ${response.status}）。`)
      return { status: response.status, data }
    }

    function money(value, currency) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      const cur = currency || 'CNY'
      const symbol = cur === 'CNY' || cur === 'JPY' ? '¥' : cur === 'USD' ? '$' : cur === 'EUR' ? '€' : `${cur} `
      const digits = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
      return `${symbol}${digits}`
    }

    function moneyPrecise(value, currency) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      const cur = currency || 'CNY'
      const symbol = cur === 'CNY' || cur === 'JPY' ? '¥' : cur === 'USD' ? '$' : cur === 'EUR' ? '€' : `${cur} `
      const digits = new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(value)
      return `${symbol}${digits}`
    }

    function fmtM(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      return new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4, useGrouping: false }).format(value / 1_000_000)
    }

    const pad2 = (n) => String(n).padStart(2, '0')

    function fmtDate(value) {
      const d = new Date(value)
      if (Number.isNaN(d.getTime())) return ''
      return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
    }

    function fmtTime(value) {
      const d = new Date(value)
      if (Number.isNaN(d.getTime())) return ''
      return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
    }

    function daysUntil(value) {
      const ms = Date.parse(value)
      if (Number.isNaN(ms)) return null
      return Math.max(0, Math.ceil((ms - Date.now()) / 86_400_000))
    }

    function BrandHeader({ configured, account, refreshing, showForm, onRefresh, onToggle }) {
      const details = configured && account
        ? `AccessKey ${account.masked || '已保存'} · 只读查询`
        : '官方只读 API · 打开设置即可查看'
      return h('div', { className: 'acb-card acb-head' },
        h('div', { className: 'acb-brand' },
          h('span', { className: 'acb-mark', 'aria-hidden': true }, '阿'),
          h('div', { className: 'acb-brandText' },
            h('div', { className: 'acb-title' }, '阿里云 · 学生权益'),
            h('div', { className: 'acb-sub' }, details))),
        onRefresh ? h('div', { className: 'acb-actions' },
          h('button', {
            type: 'button', className: 'acb-btn', disabled: refreshing,
            onClick: onRefresh, title: '立即重新读取阿里云官方接口',
          }, refreshing ? '刷新中…' : '刷新'),
          h('button', {
            type: 'button', className: 'acb-btn', onClick: onToggle,
            'aria-expanded': Boolean(showForm), title: 'AccessKey 设置',
          }, showForm ? '收起设置' : '设置')) : null)
    }

    function AccessKeyForm({
      configured, account, ak, sk, saving, formError, onAk, onSk, onSubmit, onCancel,
      confirming, disconnecting, onAskRemove, onCancelRemove, onConfirmRemove,
    }) {
      const guide = !configured ? [
        h('li', { key: 'g1' },
          '到阿里云 RAM 控制台新建一个专用用户，勾选「OpenAPI 调用访问」，复制 AccessKey ID 和 Secret。不要用主账号 AccessKey。',
          ' ',
          h('a', { className: 'acb-link', href: RAM_USERS_URL, target: '_blank', rel: 'noopener noreferrer' }, 'RAM 用户管理 ↗')),
        h('li', { key: 'g2' },
          '给这个用户授予只读权限 AliyunBSSReadOnlyAccess（或至少 bss:DescribeCoupon 与 bss:DescribeAcccount）。',
          ' ',
          h('a', { className: 'acb-link', href: RAM_POLICIES_URL, target: '_blank', rel: 'noopener noreferrer' }, '权限策略 ↗')),
        h('li', { key: 'g3' }, '粘贴到下方并点「验证并保存」。保存后只由本机后端读取并签名，不再回显。'),
      ] : null

      const danger = configured ? h('div', { className: 'acb-dangerRow' },
        confirming
          ? h('div', { className: 'acb-formNote' }, '移除后需要重新填写 AccessKey 才能查看余额。')
          : h('div', { className: 'acb-formNote' }, '想改为环境变量或不再使用？'),
        confirming
          ? h('div', { className: 'acb-actions' },
            h('button', { type: 'button', className: 'acb-btn', disabled: disconnecting, onClick: onCancelRemove }, '取消'),
            h('button', { type: 'button', className: 'acb-btn acb-btnDanger', disabled: disconnecting, onClick: onConfirmRemove }, disconnecting ? '正在移除…' : '确认移除'))
          : h('button', { type: 'button', className: 'acb-btn acb-btnDanger', disabled: disconnecting, onClick: onAskRemove }, '移除已保存的 AccessKey')) : null

      return h('form', { className: 'acb-card acb-form', onSubmit },
        h('div', { className: 'acb-formTitle' }, configured ? '更换只读 AccessKey' : '配置只读 AccessKey'),
        configured
          ? h('div', { className: 'acb-sub' }, `当前已保存 ${account && account.masked ? account.masked : 'AccessKey'}。填入一组新的密钥并验证成功后覆盖。`)
          : h('ol', { className: 'acb-guide' }, guide),
        h('label', { className: 'acb-field', htmlFor: 'acb-access-key-id' },
          h('span', { className: 'acb-fieldLabel' }, 'AccessKey ID'),
          h('input', {
            id: 'acb-access-key-id', className: 'acb-input', name: 'acb-access-key-id',
            type: 'text', value: ak, placeholder: 'LTAI…', autoComplete: 'off', autoCapitalize: 'none',
            spellCheck: false, disabled: saving, onChange: onAk,
          })),
        h('label', { className: 'acb-field', htmlFor: 'acb-access-key-secret' },
          h('span', { className: 'acb-fieldLabel' }, 'AccessKey Secret'),
          h('input', {
            id: 'acb-access-key-secret', className: 'acb-input', name: 'acb-access-key-secret',
            type: 'password', value: sk, placeholder: '粘贴完整 Secret', autoComplete: 'new-password',
            spellCheck: false, disabled: saving, onChange: onSk,
          }),
          h('span', { className: 'acb-fieldHint' }, '阿里云只显示一次 Secret；若已丢失，请重新创建 AccessKey。')),
        h('div', { className: 'acb-fieldHint' }, '只调用阿里云 BSS 的只读查询；不会创建、修改或使用任何云资源。'),
        formError ? h('div', { className: 'acb-error', role: 'alert' }, formError) : null,
        h('div', { className: 'acb-formActions' },
          h('span', { className: 'acb-formNote' }, '仅需只读权限 · 密钥只保存在本机 DSH 凭据库'),
          configured ? h('button', { type: 'button', className: 'acb-btn', disabled: saving, onClick: onCancel }, '取消') : null,
          h('button', {
            type: 'submit', className: 'acb-btn acb-btnPrimary',
            disabled: saving || !ak.trim() || !sk.trim(),
          }, saving ? '正在验证…' : '验证并保存')),
        danger)
    }

    function AliyunSection() {
      const [data, setData] = useState(null)
      const [loading, setLoading] = useState(true)
      const [refreshing, setRefreshing] = useState(false)
      const [error, setError] = useState('')
      const [showForm, setShowForm] = useState(false)
      const [ak, setAk] = useState('')
      const [sk, setSk] = useState('')
      const [saving, setSaving] = useState(false)
      const [formError, setFormError] = useState('')
      const [confirming, setConfirming] = useState(false)
      const [disconnecting, setDisconnecting] = useState(false)
      const [usage, setUsage] = useState(null)
      const [usageLoading, setUsageLoading] = useState(true)
      const [usageRefreshing, setUsageRefreshing] = useState(false)
      const [usageError, setUsageError] = useState('')
      const [heatMonth, setHeatMonth] = useState(null)
      const seq = useRef(0)
      const dataRef = useRef(null)
      const usageSeq = useRef(0)
      dataRef.current = data

      const load = useCallback(async (force) => {
        const my = ++seq.current
        setRefreshing(true)
        try {
          const { data: d } = await request(`/balance${force ? '?refresh=1' : ''}`, { method: 'GET' })
          if (my !== seq.current) return
          setData(d)
          if (d.configured === false) {
            setError('')
            setShowForm(false)
          } else {
            const usable = Boolean(d.balance || d.coupon)
            setError(usable ? '' : (d.error || '读取阿里云余额失败'))
          }
        } catch (e) {
          if (my !== seq.current) return
          setError(e && e.message ? e.message : String(e))
        } finally {
          if (my === seq.current) {
            setRefreshing(false)
            setLoading(false)
          }
        }
      }, [])

      const loadUsage = useCallback(async (force) => {
        const my = ++usageSeq.current
        setUsageRefreshing(true)
        try {
          const { data: d } = await request(`/usage${force ? '?refresh=1' : ''}`, { method: 'GET' })
          if (my !== usageSeq.current) return
          if (d && d.ok === true) {
            setUsage(d)
            setUsageError('')
          } else {
            setUsageError((d && d.error) || '读取今日 Token 用量失败')
          }
        } catch (e) {
          if (my !== usageSeq.current) return
          setUsageError(e && e.message ? e.message : String(e))
        } finally {
          if (my === usageSeq.current) {
            setUsageRefreshing(false)
            setUsageLoading(false)
          }
        }
      }, [])

      useEffect(() => {
        load(false)
        const timer = setInterval(() => {
          if (document.visibilityState === 'visible') load(false)
        }, 5 * 60 * 1000)
        return () => {
          seq.current += 1
          clearInterval(timer)
        }
      }, [load])

      useEffect(() => {
        loadUsage(false)
        const timer = setInterval(() => {
          if (document.visibilityState === 'visible') loadUsage(false)
        }, 60 * 1000)
        return () => {
          usageSeq.current += 1
          clearInterval(timer)
        }
      }, [loadUsage])

      const onSubmit = async (event) => {
        if (event && typeof event.preventDefault === 'function') event.preventDefault()
        if (saving) return
        const id = ak.trim()
        const secret = sk.trim()
        if (!id || !secret) {
          setFormError('请同时填写 AccessKey ID 和 AccessKey Secret。')
          return
        }
        setFormError('')
        setSaving(true)
        try {
          const { data: d, status } = await request('/credentials', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ accessKeyId: id, accessKeySecret: secret }),
          })
          if (d.ok && d.saved) {
            seq.current += 1
            setData(d)
            setError('')
            setShowForm(false)
            setConfirming(false)
            setAk('')
            setSk('')
          } else {
            setFormError(d.error || `保存失败（HTTP ${status}）`)
          }
        } catch (e) {
          setFormError(e && e.message ? e.message : String(e))
        } finally {
          setSaving(false)
        }
      }

      const onConfirmRemove = async () => {
        if (disconnecting) return
        setDisconnecting(true)
        setFormError('')
        try {
          const { data: d, status } = await request('/credentials', { method: 'DELETE' })
          if (d.ok) {
            seq.current += 1
            setData({ ok: false, configured: false })
            setError('')
            setShowForm(false)
            setConfirming(false)
            setAk('')
            setSk('')
          } else {
            setFormError(d.error || `移除失败（HTTP ${status}）`)
          }
        } catch (e) {
          setFormError(e && e.message ? e.message : String(e))
        } finally {
          setDisconnecting(false)
        }
      }

      const toggleForm = () => {
        setShowForm((v) => !v)
        setFormError('')
        setConfirming(false)
      }

      const configured = Boolean(data && data.configured === true)
      const hasData = Boolean(data && (data.balance || data.coupon))
      const account = data && data.account ? data.account : null

      const sectionProps = { className: 'acb-section', 'aria-label': '阿里云余额' }

      const refreshAll = () => {
        load(true)
        loadUsage(true)
      }

      const renderHeatmap = () => {
        if (!usage || !usage.heatmap) return null
        const heat = usage.heatmap
        const months = Array.isArray(heat.months)
          ? heat.months.filter((item) => item && typeof item.month === 'string' && Array.isArray(item.days) && item.days.length)
          : []
        if (!months.length) return null
        const currentKey = typeof heat.currentMonth === 'string' ? heat.currentMonth : months[months.length - 1].month
        let index = months.findIndex((item) => item.month === heatMonth)
        if (index < 0) index = months.findIndex((item) => item.month === currentKey)
        if (index < 0) index = months.length - 1
        const view = months[index]
        const prev = index > 0 ? months[index - 1] : null
        const next = index < months.length - 1 ? months[index + 1] : null
        const monthName = (key) => `${Number(key.slice(0, 4))}年${Number(key.slice(5, 7))}月`
        const label = monthName(view.month)
        const pickMonth = (key) => setHeatMonth(key === currentKey ? null : key)
        const weekdays = ['一', '二', '三', '四', '五', '六', '日']
        const blanks = Array.from({ length: Math.min(6, Math.max(0, Number(view.leadingBlanks) || 0)) }, (_, i) =>
          h('span', { key: `blank${i}`, className: 'acb-monthBlank', 'aria-hidden': true }))
        const cells = view.days.map((day) => {
          const level = Math.min(4, Math.max(0, Number(day.level) || 0))
          const detail = day.tokens > 0 ? `${fmtM(day.tokens)}M tokens` : day.calls > 0 ? 'Token 0' : '无调用记录'
          const title = `${day.date} · ${detail}${day.calls > 0 ? ` · ${day.calls} 次调用` : ''}`
          const today = heat.today === day.date
          return h('div', { key: day.date, className: `acb-monthDay${today ? ' acb-monthToday' : ''}`, title }, [
            h('span', { key: 'date', className: 'acb-monthDate', 'aria-hidden': true }, String(Number(day.date.slice(8, 10)))),
            h('span', { key: 'tile', className: `acb-monthTile acb-heatL${level}`, 'aria-hidden': true }),
          ])
        })
        const summary = view.activeDays > 0
          ? [
              h('span', { key: 'days' }, `活跃 ${view.activeDays} 天`),
              h('span', { key: 'tokens' }, `合计 ${fmtM(view.totalTokens)}M tokens`),
              h('span', { key: 'calls' }, `${view.totalCalls} 次模型调用`),
            ]
          : [h('span', { key: 'empty' }, '这个月还没有已结算的模型调用')]
        const gridLabel = `${label}活跃度热力图，${view.startDate} 至 ${view.endDate}，全部 API，活跃 ${view.activeDays} 天，合计 ${fmtM(view.totalTokens)}M tokens`
        const nav = h('div', { key: 'nav', className: 'acb-heatNav', role: 'group', 'aria-label': '切换月份' }, [
          h('button', {
            key: 'prev', type: 'button', className: 'acb-btn acb-heatArrow',
            'aria-label': '上一个月', title: prev ? `上一个月：${monthName(prev.month)}` : '已经是记录中最早的月份',
            disabled: !prev, onClick: () => { if (prev) pickMonth(prev.month) },
          }, '‹'),
          h('div', { key: 'month', className: 'acb-heatMonth', 'aria-live': 'polite' }, label),
          h('button', {
            key: 'next', type: 'button', className: 'acb-btn acb-heatArrow',
            'aria-label': '下一个月', title: next ? `下一个月：${monthName(next.month)}` : '已经是当前月份',
            disabled: !next, onClick: () => { if (next) pickMonth(next.month) },
          }, '›'),
          view.month !== currentKey
            ? h('button', { key: 'now', type: 'button', className: 'acb-btn acb-heatReset', title: '回到当前月份', onClick: () => setHeatMonth(null) }, '回到本月')
            : null,
        ])
        return h('div', { key: 'heatmap', className: 'acb-card acb-heat', 'aria-label': '活跃度热力图' }, [
          h('div', { key: 'head', className: 'acb-usageHead acb-heatHead' }, [
            h('div', { key: 'heading', className: 'acb-heatHeading' }, [
              h('div', { key: 'title', className: 'acb-usageTitle' }, '活跃度热力图'),
              h('div', { key: 'sub', className: 'acb-sub' }, '全部 API · 本机会话 · 北京时间'),
            ]),
            nav,
          ]),
          h('div', { key: 'summary', className: 'acb-heatSummary' }, summary),
          h('div', { key: 'board', className: 'acb-monthBoard' }, [
            h('div', { key: 'weekdays', className: 'acb-monthWeekdays', 'aria-hidden': true },
              weekdays.map((name, i) => h('span', { key: `w${i}` }, name))),
            h('div', { key: 'grid', className: 'acb-monthGrid', role: 'img', 'aria-label': gridLabel }, [...blanks, ...cells]),
          ]),
          h('div', { key: 'foot', className: 'acb-heatFoot' },
            h('div', { className: 'acb-usageNote' }, '包含 DeepSeek 官方与第三方 API；每个色块是一天，颜色按所选月份内当日 Token 总量分档。'),
            h('div', { className: 'acb-heatLegend', 'aria-label': '颜色越深，当日 Token 用量越大' },
              h('span', { key: 'less' }, '少'),
              ...[0, 1, 2, 3, 4].map((level) => h('span', { key: `l${level}`, className: `acb-heatCell acb-heatL${level}` })),
              h('span', { key: 'more' }, '多'))),
        ])
      }

      const renderUsage = () => {
        const title = h('div', { className: 'acb-usageHead' },
          h('div', { className: 'acb-usageTitle' }, '第三方 Token 用量'),
          usage ? h('div', { className: 'acb-sub' }, `${usage.date} · 北京时间 · 不含 DeepSeek 官方 API`) : null)

        if (!usage) {
          if (usageLoading) {
            return h('div', { key: 'usage', className: 'acb-card acb-usage', role: 'status', 'aria-label': '正在统计第三方 Token 用量' },
              title,
              h('div', { className: 'acb-skeleton acb-skeletonWide' }),
              h('div', { className: 'acb-skeleton acb-skeletonShort' }))
          }
          return h('div', { key: 'usage', className: 'acb-card acb-usage' },
            title,
            h('div', { className: 'acb-error', role: 'alert' }, usageError || '暂时读不到 Token 用量'),
            h('div', { className: 'acb-actions' },
              h('button', { type: 'button', className: 'acb-btn', disabled: usageRefreshing, onClick: () => loadUsage(true) },
                usageRefreshing ? '统计中…' : '重试')))
        }

        const cumulative = usage.thirdParty && usage.thirdParty.cumulative ? usage.thirdParty.cumulative : (usage.cumulative || {})
        const todayFee = usage.fee || {}
        const cumulativeFee = cumulative.fee || {}
        const feeText = (fee) => typeof fee.amount === 'number' && Number.isFinite(fee.amount)
          ? `≈ ${moneyPrecise(fee.amount, fee.currency)}`
          : '暂无报价'
        const feeLabel = (prefix, fee) => `${prefix}${fee.partial ? '（部分未收录）' : '（公开原价）'}`
        const cumulativeTotal = typeof cumulative.totalTokens === 'number' ? cumulative.totalTokens : 0
        const models = Array.isArray(usage.models) ? usage.models : []
        const parts = [title]
        if (usageError) {
          parts.push(h('div', { key: 'usageRefreshError', className: 'acb-error', role: 'alert' }, `本次刷新失败，显示上次结果：${usageError}`))
        }
        parts.push(h('div', { key: 'usageStats', className: 'acb-usageStats' },
          h('div', { key: 'cumulativeTokens', className: 'acb-stat' },
            h('div', { className: 'acb-statLabel' }, '累计 Token 总量（第三方）'),
            h('div', { className: 'acb-usageValue' }, fmtM(cumulativeTotal), h('span', { className: 'acb-usageUnit' }, 'M'))),
          h('div', { key: 'todayTokens', className: 'acb-stat' },
            h('div', { className: 'acb-statLabel' }, '今日 Token 用量（第三方）'),
            h('div', { className: 'acb-usageValue' }, fmtM(usage.totalTokens), h('span', { className: 'acb-usageUnit' }, 'M'))),
          h('div', { key: 'cumulativeFee', className: 'acb-stat' },
            h('div', { className: 'acb-statLabel' }, feeLabel('累计估算费用', cumulativeFee)),
            h('div', { className: 'acb-usageValue' }, feeText(cumulativeFee))),
          h('div', { key: 'todayFee', className: 'acb-stat' },
            h('div', { className: 'acb-statLabel' }, feeLabel('今日估算费用', todayFee)),
            h('div', { className: 'acb-usageValue' }, feeText(todayFee)))))
        parts.push(h('div', { key: 'cumulativeHint', className: 'acb-hint' },
          cumulativeTotal > 0 && cumulative.firstDate
            ? `累计自 ${cumulative.firstDate} 起 · ${cumulative.activeDays} 天有第三方用量 · ${cumulative.models ? cumulative.models.length : 0} 个模型`
            : '本机尚未记录到第三方 API 用量；DeepSeek 官方 API 请到官网查看。'))
        if (models.length) {
          parts.push(h('div', { key: 'usageModels', className: 'acb-usageList' },
            h('div', { key: 'listTitle', className: 'acb-listTitle' }, '今日第三方模型明细'),
            models.map((m) => {
              const nums = [h('span', { key: 'in' }, `未缓存输入 ${fmtM(m.inputTokens)}M`)]
              if (m.cacheWriteTokens > 0) nums.push(h('span', { key: 'cw' }, `缓存写入 ${fmtM(m.cacheWriteTokens)}M`))
              if (m.cacheReadTokens > 0) nums.push(h('span', { key: 'cr' }, `缓存读取 ${fmtM(m.cacheReadTokens)}M`))
              nums.push(h('span', { key: 'out' }, `输出 ${fmtM(m.outputTokens)}M`))
              const modelFee = m.priced && typeof m.fee === 'number' ? `≈ ${moneyPrecise(m.fee, m.currency)}` : '未收录价格'
              return h('div', { key: m.key, className: 'acb-model', title: m.key },
                h('div', { className: 'acb-modelHead' },
                  h('div', { className: 'acb-modelName' }, m.model === 'unknown' ? '未识别的模型' : m.model),
                  h('div', { className: 'acb-modelCost' }, `${fmtM(m.totalTokens)}M · ${modelFee}`)),
                h('div', { className: 'acb-modelNums' }, nums))
            })))
        } else {
          parts.push(h('div', { key: 'usageEmpty', className: 'acb-usageList' },
            h('div', { key: 'listTitle', className: 'acb-listTitle' }, '今日第三方模型明细'),
            h('div', { key: 'emptyText', className: 'acb-hint' }, '今天还没有已结算的第三方模型调用。')))
        }
        if (usage.sessionsUnreadable > 0) {
          parts.push(h('div', { key: 'usageSkipped', className: 'acb-error' },
            `有 ${usage.sessionsUnreadable} 个会话读取失败，统计可能偏少。`))
        }
        parts.push(h('div', { key: 'usageNote', className: 'acb-usageNote' },
          usage.priceNote || '按公开原价与忙/闲时估算，未扣代金券、免费额度或活动折扣，仅供参考，不是阿里云账单。'))
        return h('div', { key: 'usage', className: 'acb-card acb-usage', 'aria-label': '第三方 Token 用量' }, parts)
      }

      if (loading && !data && !error) {
        return h('section', sectionProps,
          h(BrandHeader, { configured: false }),
          h('div', { className: 'acb-card acb-skeletonCard', role: 'status', 'aria-label': '正在读取阿里云余额' },
            h('div', { className: 'acb-skeleton acb-skeletonShort' }),
            h('div', { className: 'acb-skeleton acb-skeletonWide' }),
            h('div', { className: 'acb-skeleton acb-skeletonShort' })),
          renderHeatmap(),
          renderUsage())
      }

      // A network/backend error before any balance was loaded.
      if (!configured && !hasData && error) {
        return h('section', sectionProps,
          h(BrandHeader, { configured: false }),
          h('div', { className: 'acb-card acb-message' },
            h('div', { className: 'acb-formTitle' }, '暂时读不到余额'),
            h('div', { className: 'acb-error', role: 'alert' }, error),
            h('div', { className: 'acb-actions' },
              h('button', { type: 'button', className: 'acb-btn', disabled: refreshing, onClick: () => load(false) }, refreshing ? '重试中…' : '重试'))),
          renderHeatmap(),
          renderUsage())
      }

      // First run: one compact, self-explanatory setup card.
      if (!configured) {
        return h('section', sectionProps,
          h(BrandHeader, { configured: false }),
          h(AccessKeyForm, {
            configured: false, account: null, ak, sk, saving, formError,
            onAk: (e) => { setAk(e.target.value); if (formError) setFormError('') },
            onSk: (e) => { setSk(e.target.value); if (formError) setFormError('') },
            onSubmit, onCancel: () => {}, confirming: false, disconnecting: false,
            onAskRemove: () => {}, onCancelRemove: () => {}, onConfirmRemove: () => {},
          }),
          renderHeatmap(),
          renderUsage())
      }

      const children = []
      children.push(h(BrandHeader, {
        key: 'header', configured: true, account, refreshing: refreshing || usageRefreshing, showForm,
        onRefresh: refreshAll, onToggle: toggleForm,
      }))

      if (data.stale || data.refreshError) {
        children.push(h('div', { key: 'stale', className: 'acb-banner', role: 'status' },
          h('div', { className: 'acb-bannerTitle' }, '本次刷新失败，正在显示上次读取的结果'),
          h('div', null, data.refreshError || '请稍后重试。')))
      } else if (error && hasData) {
        children.push(h('div', { key: 'refreshError', className: 'acb-banner', role: 'alert' },
          h('div', { className: 'acb-bannerTitle' }, '刷新失败'),
          h('div', null, error)))
      }

      if (Array.isArray(data.errors) && data.errors.length) {
        children.push(h('div', { key: 'partial', className: 'acb-banner', role: 'status' },
          h('div', { className: 'acb-bannerTitle' }, '部分数据读取失败'),
          h('ul', null, data.errors.map((item, index) => h('li', { key: `e${index}` }, item.message || String(item))))))
      }

      if (!hasData) {
        children.push(h('div', { key: 'errorCard', className: 'acb-card acb-message' },
          h('div', { className: 'acb-formTitle' }, '暂时读不到余额'),
          h('div', { className: 'acb-error', role: 'alert' }, error || data.error || '未知错误'),
          Array.isArray(data.details) && data.details.length > 1
            ? h('ul', { className: 'acb-error acb-errorList' }, data.details.map((item, i) => h('li', { key: `d${i}` }, item.message)))
            : null,
          h('div', { className: 'acb-sub' }, '可以点右上角「刷新」重试，或点「设置」检查 AccessKey 与只读权限。')))
      } else {
        const balance = data.balance
        const coupon = data.coupon
        const body = []

        if (coupon && coupon.total) {
          const total = coupon.total
          const upcoming = coupon.upcoming
          const left = upcoming ? daysUntil(upcoming.endTime) : null
          body.push(h('div', { key: 'couponRow', className: 'acb-row' },
            h('div', { className: 'acb-labelGroup' },
              h('div', { className: 'acb-label' }, '学生代金券剩余'),
              h('div', { className: 'acb-hint' }, total.count > 0
                ? `可用 ${total.count} 张`
                : total.expiredOrInactive > 0
                  ? `没有可用券（${total.expiredOrInactive} 张已失效或已用完）`
                  : '当前账号下没有代金券')),
            h('div', { className: 'acb-amount' }, money(total.remain, total.currency))))
          if (total.count > 0 && total.amount > 0) {
            const pct = Math.min(100, Math.max(0, Number(total.percent) || 0))
            const meta = [
              h('span', { key: 'amount' }, `总额 ${money(total.amount, total.currency)}`),
              h('span', { key: 'used' }, `已用 ${money(total.used, total.currency)}`),
            ]
            if (upcoming) {
              meta.push(h('span', { key: 'expiry' },
                `最近到期 ${fmtDate(upcoming.endTime)}${left === null ? '' : `（剩 ${left} 天）`}`))
            }
            body.push(h('div', { key: 'couponMeter', className: 'acb-meter' },
              h('div', {
                className: 'acb-progress', role: 'progressbar', 'aria-label': '学生代金券已用额度',
                'aria-valuemin': 0, 'aria-valuemax': total.amount, 'aria-valuenow': total.used,
                title: `已用 ${pct.toFixed(pct % 1 === 0 ? 0 : 1)}%`,
              }, h('div', { className: 'acb-progressFill', style: { width: `${pct}%` } })),
              h('div', { className: 'acb-meta' }, meta)))
          }
        }

        if (balance) {
          if (body.length) body.push(h('div', { key: 'divider', className: 'acb-divider' }))
          body.push(h('div', { key: 'balanceRow', className: 'acb-row' },
            h('div', { className: 'acb-labelGroup' },
              h('div', { className: 'acb-label' }, '账户可用余额'),
              h('div', { className: 'acb-hint', title: '来自 QueryAccountBalance 的 AvailableAmount（可用额度）' },
                balance.cash !== null && balance.cash !== undefined && Math.abs(balance.cash - balance.available) >= 0.005
                  ? `阿里云账户可用额度 · 其中现金余额 ${money(balance.cash, balance.currency)}`
                  : '阿里云账户可用额度')),
            h('div', { className: 'acb-amount' }, money(balance.available, balance.currency))))
        }

        body.push(h('div', { key: 'foot', className: 'acb-foot' },
          h('span', null, '数据来自阿里云官方只读 API'),
          h('span', null, `${data.stale ? '上次读取 ' : '更新于 '}${fmtTime(data.fetchedAt)}`)))

        children.push(h('div', { key: 'balanceCard', className: 'acb-card acb-balance' }, body))
      }

      children.push(renderHeatmap())
      children.push(renderUsage())

      if (showForm) {
        children.push(h(AccessKeyForm, {
          key: 'form', configured: true, account, ak, sk, saving, formError,
          onAk: (e) => { setAk(e.target.value); if (formError) setFormError('') },
          onSk: (e) => { setSk(e.target.value); if (formError) setFormError('') },
          onSubmit, onCancel: toggleForm,
          confirming, disconnecting,
          onAskRemove: () => setConfirming(true),
          onCancelRemove: () => setConfirming(false),
          onConfirmRemove,
        }))
      }

      return h('section', sectionProps, children)
    }

    const inject = ['slots']

    function apply(ctx) {
      const releaseStyle = injectStyle()
      ctx.effect(() => releaseStyle, 'aliyun-coupon-balance: style')
      const registerSection = () => ctx.slots.register({
        name: 'settings.section',
        id: 'aliyun-coupon-balance',
        // Native account page is order -10; sit immediately after it.
        order: -9,
        label: '阿里云余额',
        inject: () => ({}),
      }, AliyunSection)
      ctx.slots.inject('settings.section', registerSection)
    }

    exports.apply = apply
    exports.inject = inject
    return module.exports
  },
})
