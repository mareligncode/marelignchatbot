import { useState } from 'react'
import { IconCopy, IconPlus, IconSend, IconTrash } from './Icons'

export function SettingsPanel({
  settings,
  setSettings,
  onSave,
  saving,
  canEdit,
  dbOnline,
  channels,
  onCopy,
}) {
  const widgetScript = `<script src="${window.location.origin}/chat-widget.js" data-api="${(import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '')}"></script>`

  return (
    <>
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Bot Settings (Live — No Restart Needed)</h2>
          <p className="card-sub">
            {canEdit
              ? 'Changes take effect immediately across Telegram & Voice.'
              : 'Read-only view (only Owner accounts can edit settings).'}
          </p>
        </div>
        {settings.maintenanceMode && <span className="badge badge-danger">Maintenance ON</span>}
      </div>

      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault()
          onSave()
        }}
      >
        <div className="grid-2" style={{ marginBottom: 0 }}>
          <div>
            <label className="field-label" htmlFor="set-lang">
              Default Language (for new visitors)
            </label>
            <select
              id="set-lang"
              className="select"
              disabled={!canEdit}
              value={settings.defaultLanguage}
              onChange={(e) => setSettings({ ...settings, defaultLanguage: e.target.value })}
            >
              <option value="auto">Auto (Detect EN / AM / OM)</option>
              <option value="en">English</option>
              <option value="am">አማርኛ (Amharic)</option>
              <option value="om">Afaan Oromoo</option>
            </select>
          </div>

          <div>
            <label className="field-label" htmlFor="set-hours">
              Working Hours
            </label>
            <input
              id="set-hours"
              type="text"
              className="input"
              disabled={!canEdit}
              value={settings.workingHours}
              onChange={(e) => setSettings({ ...settings, workingHours: e.target.value })}
            />
          </div>
        </div>

        <div className="grid-2" style={{ marginBottom: 0 }}>
          <div>
            <label className="field-label" htmlFor="set-voice-sec">
              Max Voice Note Length (seconds)
            </label>
            <input
              id="set-voice-sec"
              type="number"
              min="5"
              max="180"
              className="input"
              disabled={!canEdit}
              value={settings.maxVoiceSeconds}
              onChange={(e) =>
                setSettings({ ...settings, maxVoiceSeconds: Number(e.target.value) || 45 })
              }
            />
          </div>
          <div className="form-row" style={{ alignItems: 'flex-end' }}>
            <div className="grow">
              <label className="field-label" htmlFor="set-rl-max">
                Rate Limit (max msgs)
              </label>
              <input
                id="set-rl-max"
                type="number"
                min="1"
                max="60"
                className="input"
                disabled={!canEdit}
                value={settings.rateLimitMax}
                onChange={(e) =>
                  setSettings({ ...settings, rateLimitMax: Number(e.target.value) || 8 })
                }
              />
            </div>
            <div className="grow">
              <label className="field-label" htmlFor="set-rl-win">
                Window (seconds)
              </label>
              <input
                id="set-rl-win"
                type="number"
                min="10"
                max="3600"
                className="input"
                disabled={!canEdit}
                value={settings.rateLimitWindowSeconds}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    rateLimitWindowSeconds: Number(e.target.value) || 60,
                  })
                }
              />
            </div>
          </div>
        </div>

        <div className="item-card">
          <div className="form-row" style={{ gap: 20 }}>
            <label className="health-dot-label" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                className="task-check"
                style={{ marginTop: 0 }}
                disabled={!canEdit}
                checked={Boolean(settings.voiceEnabled)}
                onChange={(e) => setSettings({ ...settings, voiceEnabled: e.target.checked })}
              />
              Enable Voice Input (STT)
            </label>

            <label className="health-dot-label" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                className="task-check"
                style={{ marginTop: 0 }}
                disabled={!canEdit}
                checked={Boolean(settings.voiceRepliesEnabled)}
                onChange={(e) =>
                  setSettings({ ...settings, voiceRepliesEnabled: e.target.checked })
                }
              />
              Enable Voice Replies (TTS)
            </label>

            <label className="health-dot-label" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                className="task-check"
                style={{ marginTop: 0 }}
                disabled={!canEdit}
                checked={Boolean(settings.maintenanceMode)}
                onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })}
              />
              Maintenance Mode (pauses visitors)
            </label>
          </div>
        </div>

        <div>
          <label className="field-label" htmlFor="set-maint">
            Maintenance Mode Message
          </label>
          <textarea
            id="set-maint"
            className="textarea"
            disabled={!canEdit}
            value={settings.maintenanceMessage}
            onChange={(e) => setSettings({ ...settings, maintenanceMessage: e.target.value })}
          />
        </div>

        {canEdit && (
          <div>
            <button type="submit" className="btn btn-primary" disabled={saving || !dbOnline}>
              {saving ? 'Saving...' : 'Save Bot Settings'}
            </button>
          </div>
        )}
      </form>
    </section>

    <section className="card">
      <div className="card-header">
        <div>
          <h2>Omnichannel Integrations &amp; Website Widget (Phase 7)</h2>
          <p className="card-sub">
            One MongoDB + Gemini brain powering Telegram, Website, WhatsApp, Messenger &amp; Instagram
          </p>
        </div>
      </div>

      <div className="kpi-grid" style={{ marginBottom: 16 }}>
        {Object.entries(
          channels || {
            website: { configured: true, label: 'Website Widget' },
            telegram: { configured: false, label: 'Telegram Bot' },
            whatsapp: { configured: false, label: 'WhatsApp Business' },
            messenger: { configured: false, label: 'Facebook Messenger' },
            instagram: { configured: false, label: 'Instagram DM' },
          },
        ).map(([key, info]) => (
          <div key={key} className="item-card" style={{ padding: 12 }}>
            <div className="meta-row" style={{ justifyContent: 'space-between' }}>
              <strong style={{ fontSize: '0.86rem' }}>{info.label}</strong>
              <span className={`badge ${info.configured ? 'badge-ok' : 'badge-muted'}`}>
                {info.configured ? 'Ready' : 'Add Key'}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="form-stack">
        <div>
          <label className="field-label" htmlFor="widget-embed">
            1-Line Website Chat Widget Embed Code
          </label>
          <div className="form-row">
            <input
              id="widget-embed"
              type="text"
              className="input grow"
              readOnly
              value={widgetScript}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onCopy?.(widgetScript, 'Embed script copied!')}
            >
              <IconCopy className="icon-sm" /> Copy
            </button>
          </div>
        </div>

        <div className="notice-banner" style={{ marginBottom: 0 }}>
          <strong>Meta Unified Webhook URL (WhatsApp, Messenger &amp; Instagram):</strong>{' '}
          <code>/api/webhooks/meta</code> — set <code>META_VERIFY_TOKEN</code>,{' '}
          <code>META_PAGE_ACCESS_TOKEN</code>, and/or <code>WHATSAPP_ACCESS_TOKEN</code> +{' '}
          <code>WHATSAPP_PHONE_NUMBER_ID</code> in <code>backend/.env</code>.
        </div>
      </div>
    </section>
    </>
  )
}

export function TeamBroadcastPanel({
  currentUsername,
  team,
  subscribers,
  onAddUser,
  onDeleteUser,
  onBroadcast,
  dbOnline,
}) {
  const [newUsername, setNewUsername] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState('agent')
  const [broadcastMsg, setBroadcastMsg] = useState('')
  const [broadcastLang, setBroadcastLang] = useState('all')
  const [sending, setSending] = useState(false)
  const [lastResult, setLastResult] = useState(null)

  async function handleCreateMember(e) {
    e.preventDefault()
    if (!newUsername.trim() || newPassword.length < 6) return
    const ok = await onAddUser({
      username: newUsername.trim(),
      password: newPassword,
      role: newRole,
    })
    if (ok) {
      setNewUsername('')
      setNewPassword('')
      setNewRole('agent')
    }
  }

  async function handleSendBroadcast(e) {
    e.preventDefault()
    if (!broadcastMsg.trim()) return
    setSending(true)
    try {
      const result = await onBroadcast({ message: broadcastMsg.trim(), language: broadcastLang })
      if (result) {
        setLastResult(result)
        setBroadcastMsg('')
      }
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="grid-2">
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Team Accounts (RBAC)</h2>
            <p className="card-sub">
              <strong>Owner</strong> has full access · <strong>Agent</strong> handles leads &amp; FAQs
            </p>
          </div>
        </div>

        <form className="form-stack" style={{ marginBottom: 18 }} onSubmit={handleCreateMember}>
          <div className="form-row">
            <input
              type="text"
              className="input grow"
              placeholder="Username (min 3 chars)"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
            />
            <select
              className="select"
              style={{ width: 'auto', minWidth: 120 }}
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
            >
              <option value="agent">Agent</option>
              <option value="owner">Owner</option>
            </select>
          </div>
          <div className="form-row">
            <input
              type="password"
              className="input grow"
              placeholder="Password (min 6 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={!dbOnline}>
              <IconPlus className="icon-sm" /> Add User
            </button>
          </div>
        </form>

        <div className="stack-list">
          {team.map((member) => (
            <div key={member._id} className="task-row">
              <div>
                <div className="meta-row">
                  <strong>{member.username}</strong>
                  <span className={`badge ${member.role === 'owner' ? 'badge-gold' : 'badge-navy'}`}>
                    {member.role}
                  </span>
                  {member.username === currentUsername && (
                    <span className="badge badge-ok">You</span>
                  )}
                </div>
              </div>
              {member.username !== currentUsername && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => onDeleteUser(member._id)}
                  aria-label={`Remove ${member.username}`}
                >
                  <IconTrash className="icon-sm" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2>Subscriber Broadcast</h2>
            <p className="card-sub">
              Sends ONLY to opted-in visitors (users can send <code>/unsubscribe</code> anytime)
            </p>
          </div>
          <span className="badge badge-gold">{subscribers.optedIn || 0} opted-in</span>
        </div>

        <form className="form-stack" onSubmit={handleSendBroadcast}>
          <select
            className="select"
            value={broadcastLang}
            onChange={(e) => setBroadcastLang(e.target.value)}
          >
            <option value="all">All Opted-In Subscribers ({subscribers.optedIn || 0})</option>
            <option value="en">English Only</option>
            <option value="am">አማርኛ Only</option>
            <option value="om">Afaan Oromoo Only</option>
          </select>
          <textarea
            className="textarea"
            placeholder="Write your announcement or promotion..."
            value={broadcastMsg}
            onChange={(e) => setBroadcastMsg(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={sending || !dbOnline || !broadcastMsg.trim()}
          >
            <IconSend className="icon-sm" />
            {sending ? 'Broadcasting...' : 'Send Broadcast'}
          </button>
        </form>

        {lastResult && (
          <div className="notice-banner" style={{ marginTop: 14, marginBottom: 0 }}>
            Sent to <strong>{lastResult.sent}</strong> of <strong>{lastResult.total}</strong>{' '}
            subscriber(s) ({lastResult.failed} failed / auto-opted out).
          </div>
        )}
      </section>
    </div>
  )
}
