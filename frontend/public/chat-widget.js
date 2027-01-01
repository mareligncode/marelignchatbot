/**
 * Phase 7: Drop-in Embeddable AI Chat Widget (EN / አማርኛ / Afaan Oromoo)
 * Branded with #07324f (max) & #fbad18 (mini).
 *
 * Embed on any website with ONE line:
 *   <script src="https://YOUR_DASHBOARD_URL/chat-widget.js" data-api="https://YOUR_API_URL"></script>
 */
;(function () {
  if (window.__MARELIGN_WIDGET_LOADED__) return
  window.__MARELIGN_WIDGET_LOADED__ = true

  const scriptEl = document.currentScript
  const apiBase = (scriptEl?.getAttribute('data-api') || window.location.origin).replace(/\/$/, '')
  const sessionKey = 'marelign_widget_session'
  let sessionId = ''
  try {
    sessionId = localStorage.getItem(sessionKey) || `web_${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem(sessionKey, sessionId)
  } catch {
    sessionId = `web_${Math.random().toString(36).slice(2, 10)}`
  }

  const style = document.createElement('style')
  style.textContent = `
    .mgw-fab {
      position: fixed; right: 20px; bottom: 20px; z-index: 99999;
      width: 58px; height: 58px; border-radius: 50%; border: 2px solid #fbad18;
      background: #07324f; color: #fbad18; font-size: 24px; cursor: pointer;
      box-shadow: 0 12px 30px rgba(7, 50, 79, 0.45); display: grid; place-items: center;
      transition: transform 0.16s ease;
    }
    .mgw-fab:hover { transform: scale(1.06); }
    .mgw-box {
      position: fixed; right: 20px; bottom: 88px; z-index: 99999;
      width: min(370px, calc(100vw - 24px)); height: min(520px, calc(100vh - 110px));
      background: #041f31; border: 1px solid rgba(251, 173, 24, 0.45); border-radius: 16px;
      box-shadow: 0 22px 50px rgba(0,0,0,0.45); display: none; flex-direction: column;
      overflow: hidden; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #f3f7fb;
    }
    .mgw-box.open { display: flex; }
    .mgw-head {
      background: #07324f; padding: 12px 14px; border-bottom: 1px solid rgba(255,255,255,0.1);
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
    }
    .mgw-head-title { font-weight: 700; font-size: 14px; margin: 0; }
    .mgw-head-sub { font-size: 11px; color: #fbad18; margin: 1px 0 0; }
    .mgw-lang {
      background: #041f31; color: #f3f7fb; border: 1px solid rgba(255,255,255,0.18);
      border-radius: 6px; padding: 4px 6px; font-size: 11px;
    }
    .mgw-tabs { display: flex; background: #062840; border-bottom: 1px solid rgba(255,255,255,0.08); }
    .mgw-tab {
      flex: 1; padding: 8px; border: 0; background: transparent; color: #9db4c7;
      font-weight: 600; font-size: 12px; cursor: pointer;
    }
    .mgw-tab.active { color: #fbad18; border-bottom: 2px solid #fbad18; }
    .mgw-body { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
    .mgw-msg { max-width: 86%; padding: 9px 12px; border-radius: 12px; font-size: 13px; line-height: 1.45; white-space: pre-wrap; }
    .mgw-bot { align-self: flex-start; background: #0a3f63; color: #f3f7fb; border-bottom-left-radius: 4px; }
    .mgw-user { align-self: flex-end; background: #fbad18; color: #07324f; font-weight: 500; border-bottom-right-radius: 4px; }
    .mgw-foot { display: flex; gap: 6px; padding: 10px; background: #07324f; border-top: 1px solid rgba(255,255,255,0.1); }
    .mgw-input, .mgw-textarea {
      flex: 1; width: 100%; box-sizing: border-box; background: #041f31; color: #f3f7fb;
      border: 1px solid rgba(255,255,255,0.16); border-radius: 8px; padding: 9px 10px; font-size: 13px; outline: none;
    }
    .mgw-input:focus, .mgw-textarea:focus { border-color: #fbad18; }
    .mgw-btn {
      background: #fbad18; color: #07324f; font-weight: 700; border: 0; border-radius: 8px;
      padding: 9px 13px; font-size: 13px; cursor: pointer;
    }
    .mgw-btn:disabled { opacity: 0.6; cursor: not-allowed; }
    .mgw-form { display: flex; flex-direction: column; gap: 8px; }
  `
  document.head.appendChild(style)

  const fab = document.createElement('button')
  fab.className = 'mgw-fab'
  fab.type = 'button'
  fab.setAttribute('aria-label', 'Open chat')
  fab.textContent = '💬'

  const box = document.createElement('div')
  box.className = 'mgw-box'
  box.innerHTML = `
    <div class="mgw-head">
      <div>
        <p class="mgw-head-title" id="mgw-name">Marelign</p>
        <p class="mgw-head-sub">EN · አማርኛ · Afaan Oromoo</p>
      </div>
      <select class="mgw-lang" id="mgw-lang" aria-label="Language">
        <option value="auto">Auto</option>
        <option value="en">EN</option>
        <option value="am">አማርኛ</option>
        <option value="om">Oromoo</option>
      </select>
    </div>
    <div class="mgw-tabs">
      <button class="mgw-tab active" data-mode="chat" type="button">Chat</button>
      <button class="mgw-tab" data-mode="lead" type="button">Contact me</button>
    </div>
    <div class="mgw-body" id="mgw-body">
      <div class="mgw-msg mgw-bot">Selam! Ask me anything in English, አማርኛ, or Afaan Oromoo.</div>
    </div>
    <form class="mgw-foot" id="mgw-form">
      <input class="mgw-input" id="mgw-input" placeholder="Type your question..." />
      <button class="mgw-btn" id="mgw-send" type="submit">Send</button>
    </form>
  `

  document.body.appendChild(fab)
  document.body.appendChild(box)

  const bodyEl = box.querySelector('#mgw-body')
  const formEl = box.querySelector('#mgw-form')
  const inputEl = box.querySelector('#mgw-input')
  const sendBtn = box.querySelector('#mgw-send')
  const langSel = box.querySelector('#mgw-lang')
  const nameEl = box.querySelector('#mgw-name')
  let mode = 'chat'

  function addMsg(text, who) {
    const div = document.createElement('div')
    div.className = `mgw-msg ${who === 'user' ? 'mgw-user' : 'mgw-bot'}`
    div.textContent = text
    bodyEl.appendChild(div)
    bodyEl.scrollTop = bodyEl.scrollHeight
  }

  function renderLeadForm() {
    formEl.style.display = 'none'
    bodyEl.innerHTML = `
      <form class="mgw-form" id="mgw-lead-form">
        <input class="mgw-input" name="name" placeholder="Your name *" required />
        <input class="mgw-input" name="business" placeholder="Business / Page name" />
        <textarea class="mgw-textarea" name="need" rows="3" placeholder="What do you need help with? *" required></textarea>
        <input class="mgw-input" name="contact" placeholder="Phone or Telegram @username *" required />
        <button class="mgw-btn" type="submit">Send Request</button>
      </form>
    `
    const leadForm = bodyEl.querySelector('#mgw-lead-form')
    leadForm.addEventListener('submit', async (e) => {
      e.preventDefault()
      const btn = leadForm.querySelector('button')
      btn.disabled = true
      const payload = {
        name: leadForm.name.value.trim(),
        business: leadForm.business.value.trim(),
        need: leadForm.need.value.trim(),
        contact: leadForm.contact.value.trim(),
        sessionId,
      }
      try {
        const res = await fetch(`${apiBase}/api/public/lead`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'Could not send request')
        bodyEl.innerHTML = `<div class="mgw-msg mgw-bot">✅ Thank you! I received your request and will contact you soon.</div>`
      } catch (err) {
        btn.disabled = false
        addMsg(`Error: ${err.message}`, 'bot')
      }
    })
  }

  box.querySelectorAll('.mgw-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      box.querySelectorAll('.mgw-tab').forEach((t) => t.classList.remove('active'))
      tab.classList.add('active')
      mode = tab.getAttribute('data-mode')
      if (mode === 'lead') {
        renderLeadForm()
      } else {
        formEl.style.display = 'flex'
        bodyEl.innerHTML = `<div class="mgw-msg mgw-bot">Selam! Ask me anything in English, አማርኛ, or Afaan Oromoo.</div>`
      }
    })
  })

  fab.addEventListener('click', () => {
    box.classList.toggle('open')
    fab.textContent = box.classList.contains('open') ? '✕' : '💬'
  })

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault()
    const message = inputEl.value.trim()
    if (!message) return
    inputEl.value = ''
    sendBtn.disabled = true
    addMsg(message, 'user')
    try {
      const res = await fetch(`${apiBase}/api/public/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          sessionId,
          language: langSel.value,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Request failed')
      addMsg(data.reply || 'Thanks for reaching out!', 'bot')
    } catch (err) {
      addMsg(`Sorry: ${err.message}`, 'bot')
    } finally {
      sendBtn.disabled = false
    }
  })

  // Load owner display name silently
  fetch(`${apiBase}/api/public/widget-config`)
    .then((r) => r.json())
    .then((cfg) => {
      if (cfg?.displayName) nameEl.textContent = cfg.displayName
    })
    .catch(() => {})
})()
