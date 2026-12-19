import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import QRCode from 'qrcode'
import type {
  MobileDeviceInfo,
  MobileRemoteStatus,
  MobileSessionTtl
} from '@shared/mobile-schema'
import { Button, Dialog, Field, Input, Select, SettingRow, Switch } from '../components/ui'
import { useUIStore } from '../stores/ui'
import { SectionShell } from './SectionShell'

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString()
}

function stripPairPath(url: string): string {
  try {
    const parsed = new URL(url)
    parsed.pathname = parsed.pathname
      .replace(/\/auth\/connect\/.*$/i, '')
      .replace(/\/+$/, '')
    parsed.search = ''
    parsed.hash = ''
    return parsed.toString().replace(/\/+$/, '')
  } catch {
    return ''
  }
}

function normalizePairBaseUrl(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return stripPairPath(parsed.toString())
  } catch {
    return null
  }
}

function buildPairUrl(base: string, code: string): string {
  return `${base.replace(/\/+$/, '')}/auth/connect/${encodeURIComponent(code)}`
}

export function MobilePairingSection() {
  const { t } = useTranslation('settings')
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const showToast = useUIStore((state) => state.showToast)
  const [status, setStatus] = useState<MobileRemoteStatus | null>(null)
  const [devices, setDevices] = useState<MobileDeviceInfo[]>([])
  const [initialPassword, setInitialPassword] = useState<string | null>(null)
  const [bannerVisible, setBannerVisible] = useState(false)
  const [bannerShown, setBannerShown] = useState(false)
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [pairUrl, setPairUrl] = useState<string | null>(null)
  const [pairCode, setPairCode] = useState<string | null>(null)
  const [pairBaseUrl, setPairBaseUrl] = useState('')
  const [customBaseUrl, setCustomBaseUrl] = useState<string | null>(null)
  const [baseDraft, setBaseDraft] = useState('')
  const [baseError, setBaseError] = useState<string | null>(null)
  const [editingBase, setEditingBase] = useState(false)
  const [pairExpiresAt, setPairExpiresAt] = useState<number | null>(null)
  const [countdown, setCountdown] = useState<string>('')
  const [pairDialogOpen, setPairDialogOpen] = useState(false)
  const [pairTtl, setPairTtl] = useState<MobileSessionTtl>('30d')
  const [deviceTtlBusy, setDeviceTtlBusy] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [resetPassword, setResetPassword] = useState<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const refreshStatus = useCallback(async () => {
    try {
      const next = await window.api.mobile.getStatus()
      setStatus(next)
      if (next.initialPassword) {
        setInitialPassword(next.initialPassword)
        setBannerVisible(true)
        setBannerShown(false)
      }
      setDevices(await window.api.mobile.listDevices())
    } catch {
      // 状态拉取失败不阻塞分区展示
    }
  }, [])

  useEffect(() => {
    void refreshStatus()
    const off = window.api.mobile.onStatusChanged((next) => setStatus(next))
    return off
  }, [refreshStatus])

  // 配对成功：自动关闭二维码弹窗、刷新设备列表并提示
  useEffect(() => {
    const off = window.api.mobile.onPaired((device) => {
      setPairDialogOpen(false)
      setPairUrl(null)
      setPairCode(null)
      setPairExpiresAt(null)
      setQrDataUrl(null)
      setBaseError(null)
      setEditingBase(false)
      showToast(t('mobilePairing.pairedToast', { name: device.name }), 'info')
      void refreshStatus()
    })
    return off
  }, [refreshStatus, showToast, t])

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    if (!pairExpiresAt) return
    const tick = () => {
      const remain = Math.max(0, pairExpiresAt - Date.now())
      const minutes = Math.floor(remain / 60_000)
      const seconds = Math.floor((remain % 60_000) / 1000)
      setCountdown(`${minutes}:${String(seconds).padStart(2, '0')}`)
      if (remain <= 0 && timerRef.current) clearInterval(timerRef.current)
    }
    tick()
    timerRef.current = setInterval(tick, 500)
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [pairExpiresAt])

  const tunnelReady = status?.tunnelState === 'ready' && Boolean(status?.tunnelUrl)

  const handleCreateCode = useCallback(async (ttl: MobileSessionTtl) => {
    setBusy(true)
    try {
      const result = await window.api.mobile.createPairingCode(ttl)
      setPairTtl(result.sessionTtl)
      const defaultBase = stripPairPath(result.url)
      const base = customBaseUrl ?? defaultBase
      const url = buildPairUrl(base, result.code)
      setPairCode(result.code)
      setPairBaseUrl(base)
      setBaseDraft(base)
      setBaseError(null)
      setEditingBase(false)
      setPairUrl(url)
      setPairExpiresAt(result.expiresAt)
      const qr = await QRCode.toDataURL(url, { width: 300, margin: 1 })
      setQrDataUrl(qr)
    } catch {
      setQrDataUrl(null)
    } finally {
      setBusy(false)
    }
  }, [customBaseUrl])

  // 对标 OpenCode：点「配对设备」直接开远程并弹二维码浮窗，隧道就绪后自动出码
  const handlePairButton = useCallback(async () => {
    // 打开时若旧码已过期，先清掉旧码状态以便自动换新码
    if (pairExpiresAt && pairExpiresAt < Date.now()) {
      setPairUrl(null)
      setPairCode(null)
      setPairExpiresAt(null)
      setQrDataUrl(null)
    }
    setPairDialogOpen(true)
    if (status?.enabled) return
    if (!status?.warningAgreed) {
      requestConfirm({
        title: t('mobilePairing.warning.title'),
        message: t('mobilePairing.warning.description'),
        confirmLabel: t('mobilePairing.warning.confirm'),
        onConfirm: async () => {
          const next = await window.api.mobile.setEnabled(true, true)
          setStatus(next)
        }
      })
      return
    }
    try {
      const next = await window.api.mobile.setEnabled(true)
      setStatus(next)
    } catch {
      void refreshStatus()
    }
  }, [status, refreshStatus, requestConfirm, t])

  useEffect(() => {
    if (pairDialogOpen && status?.tunnelState === 'ready' && !pairUrl && !busy) {
      void handleCreateCode(pairTtl)
    }
  }, [pairDialogOpen, status?.tunnelState, pairUrl, busy, handleCreateCode, pairTtl])

  const handlePairTtlChange = useCallback(
    (ttl: MobileSessionTtl) => {
      setPairTtl(ttl)
      if (pairDialogOpen && status?.enabled && status?.tunnelState === 'ready') {
        void handleCreateCode(ttl)
      }
    },
    [handleCreateCode, pairDialogOpen, status?.enabled, status?.tunnelState]
  )

  const handleToggleRemote = useCallback(
    async (enabled: boolean) => {
      if (enabled && status && !status.warningAgreed) {
        requestConfirm({
          title: t('mobilePairing.warning.title'),
          message: t('mobilePairing.warning.description'),
          confirmLabel: t('mobilePairing.warning.confirm'),
          onConfirm: async () => {
            const next = await window.api.mobile.setEnabled(true, true)
            setStatus(next)
          }
        })
        return
      }
      setBusy(true)
      try {
        const next = await window.api.mobile.setEnabled(enabled)
        setStatus(next)
      } catch {
        void refreshStatus()
      } finally {
        setBusy(false)
      }
    },
    [status, refreshStatus, requestConfirm, t]
  )

  const handleKeepAwake = useCallback(
    async (value: boolean) => {
      try {
        const next = await window.api.mobile.setKeepAwake(value)
        setStatus(next)
      } catch {
        void refreshStatus()
      }
    },
    [refreshStatus]
  )

  const handleDeviceSessionTtl = useCallback(
    async (device: MobileDeviceInfo, value: MobileSessionTtl) => {
      setDeviceTtlBusy(device.id)
      try {
        await window.api.mobile.setDeviceSessionTtl(device.id, value)
        await refreshStatus()
        showToast(
          t('mobilePairing.devices.ttlUpdated', { name: device.name }),
          'info'
        )
      } catch (error) {
        showToast(
          error instanceof Error ? error.message : String(error),
          'error'
        )
      } finally {
        setDeviceTtlBusy(null)
      }
    },
    [refreshStatus, showToast, t]
  )

  const handleChangePassword = useCallback(async () => {
    setPasswordError(null)
    try {
      await window.api.mobile.changePassword({ oldPassword, newPassword })
      setOldPassword('')
      setNewPassword('')
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : String(error))
    }
  }, [oldPassword, newPassword])

  const handleReset = useCallback(() => {
    requestConfirm({
      title: t('mobilePairing.resetConfirm.title'),
      message: t('mobilePairing.resetConfirm.description'),
      confirmLabel: t('mobilePairing.resetConfirm.confirm'),
      danger: true,
      onConfirm: async () => {
        const result = await window.api.mobile.resetRemote()
        setResetPassword(result.newPassword)
        await refreshStatus()
      }
    })
  }, [refreshStatus, requestConfirm, t])

  const handleRevokeDevice = useCallback(
    (device: MobileDeviceInfo) => {
      requestConfirm({
        title: t('mobilePairing.devices.revokeTitle'),
        message: t('mobilePairing.devices.revokeMessage', {
          name: device.name
        }),
        confirmLabel: t('mobilePairing.devices.revokeConfirm'),
        danger: true,
        onConfirm: async () => {
          try {
            await window.api.mobile.revokeDevice(device.id)
            await refreshStatus()
          } catch {
            // 撤销失败保持当前列表，下一次刷新再校正
          }
        }
      })
    },
    [refreshStatus, requestConfirm, t]
  )

  const handleCopyLink = useCallback(async () => {
    if (!pairUrl) return
    try {
      await window.api.clipboard.write(pairUrl)
    } catch {
      setBaseDraft(pairUrl)
      setBaseError(null)
      setEditingBase(true)
    }
  }, [pairUrl])

  const handleStartEditBase = useCallback(() => {
    setBaseDraft(pairBaseUrl || stripPairPath(pairUrl ?? ''))
    setBaseError(null)
    setEditingBase(true)
  }, [pairBaseUrl, pairUrl])

  const handleCancelEditBase = useCallback(() => {
    setEditingBase(false)
    setBaseDraft(pairBaseUrl)
    setBaseError(null)
  }, [pairBaseUrl])

  const closePairDialog = useCallback(() => {
    setPairDialogOpen(false)
    setEditingBase(false)
    setBaseError(null)
  }, [])

  const handleSaveBase = useCallback(async () => {
    if (!pairCode) return
    const normalized = normalizePairBaseUrl(baseDraft)
    if (!normalized) {
      setBaseError(t('mobilePairing.dialog.invalidUrl'))
      return
    }
    setBusy(true)
    try {
      const check = await window.api.mobile.checkConnectionUrl(normalized)
      if (!check.ok) {
        setBaseError(t('mobilePairing.dialog.unreachableUrl'))
        return
      }
      const defaultBase = stripPairPath(status?.tunnelUrl ?? '')
      setBaseError(null)
      setCustomBaseUrl(defaultBase && normalized === defaultBase ? null : normalized)
      setPairBaseUrl(normalized)
      setBaseDraft(normalized)
      const url = buildPairUrl(normalized, pairCode)
      setPairUrl(url)
      const qr = await QRCode.toDataURL(url, { width: 280, margin: 1 })
      setQrDataUrl(qr)
      setEditingBase(false)
      showToast(t('mobilePairing.dialog.saved'), 'info')
    } catch {
      setBaseError(t('mobilePairing.dialog.unreachableUrl'))
    } finally {
      setBusy(false)
    }
  }, [baseDraft, pairCode, showToast, status?.tunnelUrl, t])

  const dismissBanner = useCallback(() => {
    setBannerVisible(false)
    setInitialPassword(null)
    setBannerShown(false)
  }, [])

  const copyBannerPassword = useCallback(async () => {
    if (initialPassword) {
      try {
        await window.api.clipboard.write(initialPassword)
      } catch {
        return
      }
    }
    dismissBanner()
  }, [initialPassword, dismissBanner])

  return (
    <div>
      <div className="mb-4">
        <div className="text-sm font-semibold text-fg">
          {t('sections.mobilePairing')}
        </div>
        <p className="mt-1 text-[13px] leading-relaxed text-fg-muted">
          {t('mobilePairing.serverPasswordIntro')}
        </p>
      </div>

      {bannerVisible && initialPassword ? (
        <div className="mb-[22px] flex flex-col gap-2 rounded-card border border-border bg-surface-raised p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[13px] font-medium text-fg">
              {t('mobilePairing.firstPasswordBanner.title')}
            </p>
            <Button type="button" variant="ghost" onClick={dismissBanner}>
              {t('mobilePairing.common.close')}
            </Button>
          </div>
          <Input
            readOnly
            type={bannerShown ? 'text' : 'password'}
            value={initialPassword}
            onFocus={(event) => event.target.select()}
          />
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => setBannerShown((v) => !v)}>
              {bannerShown
                ? t('mobilePairing.firstPasswordBanner.hide')
                : t('mobilePairing.firstPasswordBanner.show')}
            </Button>
            <Button type="button" variant="secondary" onClick={() => void copyBannerPassword()}>
              {t('mobilePairing.common.copy')}
            </Button>
          </div>
        </div>
      ) : null}

      <SectionShell title={t('mobilePairing.cards.pairing')}>
        <SettingRow
          title={t('mobilePairing.pairDevice.title')}
          hint={t('mobilePairing.pairDevice.description')}
        >
          <Button
            type="button"
            disabled={busy}
            onClick={() => void handlePairButton()}
          >
            {t('mobilePairing.pairDevice.button')}
          </Button>
        </SettingRow>

        <SettingRow
          title={t('mobilePairing.remoteAccess.title')}
          hint={t('mobilePairing.remoteAccess.description')}
        >
          <Switch
            checked={status?.enabled ?? false}
            disabled={busy}
            label={t('mobilePairing.remoteAccess.title')}
            onChange={(value) => void handleToggleRemote(value)}
          />
        </SettingRow>
        {status?.tunnelState === 'creating' || status?.tunnelState === 'connecting' ? (
          <div className="rounded-md bg-surface-raised px-3 py-2 text-xs text-fg-muted">
            {t('mobilePairing.tunnelConnecting')}
          </div>
        ) : null}
        {status?.tunnelState === 'error' ? (
          <div className="rounded-md bg-surface-raised px-3 py-2 text-xs text-fg-muted">
            {t('mobilePairing.tunnelError', { message: status.tunnelError ?? '' })}
          </div>
        ) : null}

        <SettingRow
          title={t('mobilePairing.keepAwake.title')}
          hint={t('mobilePairing.keepAwake.description')}
        >
          <Switch
            checked={status?.keepAwake ?? false}
            label={t('mobilePairing.keepAwake.title')}
            onChange={(value) => void handleKeepAwake(value)}
          />
        </SettingRow>

      </SectionShell>

      <SectionShell title={t('mobilePairing.cards.devices')}>
        {devices.length === 0 ? (
          <div className="rounded-md bg-surface-raised px-3 py-3 text-xs text-fg-subtle">
            {t('mobilePairing.devices.empty')}
          </div>
        ) : (
          devices.map((device) => (
            <SettingRow
              key={device.id}
              className="[&_button[aria-haspopup=listbox]]:!w-[108px] [&_button[aria-haspopup=listbox]]:!text-xs"
              title={device.name}
              hint={`${t('mobilePairing.devices.meta', {
                pairedAt: formatTime(device.pairedAt),
                lastActiveAt: formatTime(device.lastActiveAt)
              })} · ${
                device.expiresAt === null
                  ? t('mobilePairing.devices.neverExpires')
                  : device.expiresAt > 0
                    ? t('mobilePairing.devices.expiresAt', {
                        time: formatTime(device.expiresAt)
                      })
                    : t('mobilePairing.devices.expired')
              }`}
            >
              <div className="flex shrink-0 items-center gap-2">
                <Select<MobileSessionTtl>
                  size="sm"
                  value={device.sessionTtl}
                  disabled={deviceTtlBusy === device.id}
                  ariaLabel={t('mobilePairing.devices.ttlLabel')}
                  options={[
                    { value: '7d', label: t('mobilePairing.sessionTtl.days7') },
                    { value: '30d', label: t('mobilePairing.sessionTtl.days30') },
                    { value: 'never', label: t('mobilePairing.sessionTtl.never') }
                  ]}
                  onChange={(value) =>
                    void handleDeviceSessionTtl(device, value)
                  }
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => handleRevokeDevice(device)}
                >
                  {t('mobilePairing.devices.revoke')}
                </Button>
              </div>
            </SettingRow>
          ))
        )}
      </SectionShell>

      <SectionShell title={t('mobilePairing.cards.password')}>
        <div className="flex flex-col gap-2 rounded-md bg-surface-raised px-3 py-3">
          <p className="text-xs leading-relaxed text-fg-muted">
            {t('mobilePairing.serverPasswordCard.description')}
          </p>
          <Field label={t('mobilePairing.password.oldLabel')}>
            <Input
              type="password"
              value={oldPassword}
              onChange={(event) => setOldPassword(event.target.value)}
              autoComplete="current-password"
            />
          </Field>
          <Field label={t('mobilePairing.password.newLabel')} hint={t('mobilePairing.password.hint')}>
            <Input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
            />
          </Field>
          {passwordError ? <p className="text-[13px] text-danger">{passwordError}</p> : null}
          <div>
            <Button
              type="button"
              variant="secondary"
              disabled={!oldPassword || !newPassword}
              onClick={() => void handleChangePassword()}
            >
              {t('mobilePairing.password.change')}
            </Button>
            <div className="mt-3 flex flex-col gap-2">
              <p className="text-[13px] font-medium text-fg">{t('mobilePairing.reset.forgot')}</p>
              <p className="text-xs leading-relaxed text-fg-muted">
                {t('mobilePairing.reset.description')}
              </p>
              <div>
                <Button type="button" variant="danger" disabled={busy} onClick={handleReset}>
                  {t('mobilePairing.reset.button')}
                </Button>
              </div>
              {resetPassword ? (
                <div className="flex flex-col gap-2">
                  <Field
                    label={t('mobilePairing.resetNewPassword.title')}
                    hint={t('mobilePairing.resetNewPassword.description')}
                  >
                    <Input readOnly value={resetPassword} />
                  </Field>
                  <div>
                    <Button type="button" variant="secondary" onClick={() => setResetPassword(null)}>
                      {t('mobilePairing.resetNewPassword.done')}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </SectionShell>



      <Dialog
        open={pairDialogOpen}
        onClose={closePairDialog}
        title={t('mobilePairing.dialog.title')}
        description={t('mobilePairing.dialog.description')}
        size="md"
        className="!max-w-[400px]"
        footer={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="shrink-0 whitespace-nowrap text-[13px] text-fg-muted">
              {t('mobilePairing.dialog.expiresIn', { time: countdown })}
            </span>
            {editingBase ? (
              <div className="flex flex-wrap items-center justify-end gap-0.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="!px-2"
                  onClick={handleCancelEditBase}
                >
                  {t('mobilePairing.dialog.cancel')}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  className="!px-2"
                  disabled={busy}
                  onClick={() => void handleSaveBase()}
                >
                  {t('mobilePairing.dialog.save')}
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-end gap-0.5">
                <Select<MobileSessionTtl>
                  size="xs"
                  className="!w-[84px] shrink-0"
                  value={pairTtl}
                  disabled={busy}
                  title={t('mobilePairing.dialog.deviceTtlLabel')}
                  ariaLabel={t('mobilePairing.dialog.deviceTtlLabel')}
                  options={[
                    { value: '7d', label: t('mobilePairing.sessionTtl.days7') },
                    { value: '30d', label: t('mobilePairing.sessionTtl.days30') },
                    { value: 'never', label: t('mobilePairing.sessionTtl.never') }
                  ]}
                  onChange={handlePairTtlChange}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="!px-2"
                  disabled={!pairUrl}
                  onClick={handleStartEditBase}
                >
                  {t('mobilePairing.dialog.edit')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="!px-2"
                  disabled={busy || !tunnelReady}
                  onClick={() => void handleCreateCode(pairTtl)}
                >
                  {t('mobilePairing.dialog.refresh')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="!px-2"
                  onClick={() => void handleCopyLink()}
                >
                  {t('mobilePairing.dialog.copyLink')}
                </Button>
              </div>
            )}
          </div>
        }
      >
        {qrDataUrl ? (
          <div className="flex flex-col items-center gap-3">
            <img src={qrDataUrl} alt={t('mobilePairing.dialog.title')} className="h-[240px] w-[240px]" />
            {editingBase && pairCode ? (
              <div className="flex w-full flex-col gap-1">
                <Input
                  autoFocus
                  value={baseDraft}
                  onChange={(event) => {
                    setBaseDraft(event.target.value)
                    setBaseError(null)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void handleSaveBase()
                  }}
                  placeholder={t('mobilePairing.dialog.urlPlaceholder')}
                  aria-label={t('mobilePairing.dialog.urlLabel')}
                  autoComplete="off"
                  spellCheck={false}
                />
                {baseError ? (
                  <p className="text-xs leading-relaxed text-danger">
                    {baseError}
                  </p>
                ) : (
                  <p className="text-xs leading-relaxed text-fg-subtle">
                    {t('mobilePairing.dialog.urlHint')}
                  </p>
                )}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="py-8 text-center text-[13px] text-fg-muted">
            {status?.tunnelState === 'error'
              ? t('mobilePairing.tunnelError', { message: status.tunnelError ?? '' })
              : t('mobilePairing.tunnelConnecting')}
          </p>
        )}
      </Dialog>
    </div>
  )
}