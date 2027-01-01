import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, getStoredToken, setStoredToken } from './api'
import { ActivityBarChart, RequestsDonutChart } from './components/Charts'
import { SettingsPanel, TeamBroadcastPanel } from './components/CompanyPanels'
import {
  IconActivity,
  IconBriefcase,
  IconCheckSquare,
  IconClose,
  IconCopy,
  IconDashboard,
  IconDownload,
  IconEdit,
  IconExternal,
  IconEye,
  IconEyeOff,
  IconHelp,
  IconInbox,
  IconLogout,
  IconMenu,
  IconMic,
  IconNote,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconSend,
  IconSparkles,
  IconSquare,
  IconTrash,
} from './components/Icons'

const TASK_CATEGORIES = [
  { value: 'all', label: 'All' },
  { value: 'dev', label: 'Dev' },
  { value: 'social', label: 'Social' },
  { value: 'ads', label: 'FB Ads' },
  { value: 'ai', label: 'AI' },
  { value: 'personal', label: 'Personal' },
]

const NOTE_CATEGORIES = [
  { value: 'all', label: 'All' },
  { value: 'ads', label: 'FB Ads' },
  { value: 'social', label: 'Social' },
  { value: 'dev', label: 'Dev' },
  { value: 'ai', label: 'AI' },
  { value: 'idea', label: 'Idea' },
]

const CATEGORY_LABELS = {
  dev: 'Dev',
  social: 'Social',
  ads: 'FB Ads',
  ai: 'AI',
  personal: 'Personal',
  idea: 'Idea',
}

const PAGE_META = {
  overview: { title: 'Executive Overview', sub: 'Live snapshot of your Telegram bot & leads' },
  requests: { title: 'Client Requests CRM', sub: 'Manage leads from Telegram Contact me' },
  persona: { title: 'Services, Prices & Work', sub: 'Live CMS synced with Telegram buttons & AI' },
  faqs: { title: 'FAQs Knowledge Base', sub: 'Exact answers Gemini AI uses for visitors' },
  tasks: { title: 'Tasks Manager', sub: 'Private work tracker synced with /task' },
  notes: { title: 'Notes & Ad Vault', sub: 'Ideas, prompts, and public owner facts' },
  assistant: { title: 'AI Lab & Ad Studio', sub: 'Test Amharic/English/Oromo replies & voice' },
  logs: { title: 'Bot Activity Logs', sub: 'Searchable history of Telegram & AI replies' },
  settings: { title: 'Company Bot Settings', sub: 'Live language, voice, rate limits & maintenance' },
  team: { title: 'Team & Broadcasts', sub: 'Manage RBAC accounts & opt-in announcements' },
}

const TELEGRAM_COMMANDS = [
  { cmd: 'About me', desc: 'Button (/about): Shows your bio & roles' },
  { cmd: 'Services', desc: 'Button (/services): Lists services you offer' },
  { cmd: 'My work', desc: 'Button (/work): Portfolio & past work' },
  { cmd: 'Prices', desc: 'Button (/prices): Starting packages' },
  { cmd: 'Contact me', desc: 'Button (/contact): 4-step lead form + alert' },
  { cmd: '/task <text>', desc: 'Owner: Private task (#dev #ads #social #ai)' },
  { cmd: '/note <text>', desc: 'Owner: Save note or knowledge fact' },
]

const QUICK_AI_PROMPTS = [
  'How much is a Telegram bot?',
  'የቴሌግራም ቦት ዋጋ ስንት ነው?',
  'Gatiin Telegram bot meeqa?',
  'Name your biggest client and exact ROI.',
]

const PREVIEW_BUTTON_LABELS = {
  en: { about: 'About me', services: 'Services', work: 'My work', prices: 'Prices', contact: 'Contact me' },
  am: { about: 'ስለ እኔ', services: 'አገልግሎቶች', work: 'ስራዎቼ', prices: 'ዋጋዎች', contact: 'አግኙኝ' },
  om: { about: "Waa'ee koo", services: 'Tajaajiloota', work: 'Hojii koo', prices: 'Gatiiwwan', contact: 'Na qunnamaa' },
}

const EMPTY_TRANSLATED_SECTIONS = { bio: '', services: '', myWork: '', prices: '', contactInfo: '' }
const EMPTY_FAQ_TRANSLATIONS = {
  am: { question: '', answer: '' },
  om: { question: '', answer: '' },
}

function formatTime(value) {
  if (!value) return ''
  return new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getTelegramHandleUrl(username) {
  if (!username) return ''
  const clean = username.replace(/^@/, '').trim()
  return clean ? `https://t.me/${clean}` : ''
}

function downloadRequestsCsv(rows) {
  const header = ['Name', 'Business', 'Need', 'Contact', 'Telegram', 'Status', 'Created']
  const escapeCsv = (val) => `"${String(val || '').replace(/"/g, '""')}"`
  const lines = [
    header.join(','),
    ...rows.map((r) =>
      [
        escapeCsv(r.name),
        escapeCsv(r.business),
        escapeCsv(r.need),
        escapeCsv(r.contact),
        escapeCsv(r.telegramUsername),
        escapeCsv(r.status),
        escapeCsv(r.createdAt ? new Date(r.createdAt).toISOString() : ''),
      ].join(','),
    ),
  ]
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `marelign-requests-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

export default function App() {
  // Auth
  const [authChecking, setAuthChecking] = useState(true)
  const [user, setUser] = useState(null)
  const [authConfigured, setAuthConfigured] = useState(true)
  const [loginUsername, setLoginUsername] = useState('admin')
  const [loginPassword, setLoginPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [loginSubmitting, setLoginSubmitting] = useState(false)

  // Shell & Nav
  const [activeTab, setActiveTab] = useState('overview')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  // Data
  const [health, setHealth] = useState(null)
  const [stats, setStats] = useState({
    totalTasks: 0,
    pendingTasks: 0,
    completedTasks: 0,
    totalNotes: 0,
    totalLogs: 0,
    totalRequests: 0,
    newRequests: 0,
    byCategory: {},
  })
  const [tasks, setTasks] = useState([])
  const [notes, setNotes] = useState([])
  const [logs, setLogs] = useState([])
  const [requests, setRequests] = useState([])
  const [faqs, setFaqs] = useState([])
  const [analytics, setAnalytics] = useState(null)
  const [settings, setSettings] = useState({
    defaultLanguage: 'auto',
    voiceEnabled: true,
    voiceRepliesEnabled: true,
    maxVoiceSeconds: 45,
    rateLimitMax: 8,
    rateLimitWindowSeconds: 60,
    workingHours: 'Mon–Sat, 8:30 AM – 6:30 PM EAT (Ethiopia)',
    maintenanceMode: false,
    maintenanceMessage: '',
  })
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [team, setTeam] = useState([])
  const [subscribers, setSubscribers] = useState({ total: 0, optedIn: 0, recent: [] })
  const [apiError, setApiError] = useState('')
  const [toast, setToast] = useState('')

  // Requests CRM filters + direct reply & admin notes drafts
  const [requestFilter, setRequestFilter] = useState('all')
  const [requestChannelFilter, setRequestChannelFilter] = useState('all')
  const [requestSearch, setRequestSearch] = useState('')
  const [replyDrafts, setReplyDrafts] = useState({})
  const [replySendingId, setReplySendingId] = useState(null)
  const [noteDrafts, setNoteDrafts] = useState({})
  const [noteSavingId, setNoteSavingId] = useState(null)

  // Persona + Live Telegram Preview (EN / AM / OM)
  const [persona, setPersona] = useState({
    displayName: 'Marelign',
    headline: '',
    location: 'Ethiopia',
    bio: '',
    services: '',
    myWork: '',
    prices: '',
    contactInfo: '',
    extraInstructions: '',
    translations: {
      am: { ...EMPTY_TRANSLATED_SECTIONS },
      om: { ...EMPTY_TRANSLATED_SECTIONS },
    },
  })
  const [personaLang, setPersonaLang] = useState('en')
  const [personaSaving, setPersonaSaving] = useState(false)
  const [previewKey, setPreviewKey] = useState('services')

  // FAQs (EN / AM / OM)
  const [faqSearch, setFaqSearch] = useState('')
  const [faqFilterCat, setFaqFilterCat] = useState('all')
  const [faqQuestion, setFaqQuestion] = useState('')
  const [faqAnswer, setFaqAnswer] = useState('')
  const [faqCategory, setFaqCategory] = useState('general')
  const [faqTranslations, setFaqTranslations] = useState(EMPTY_FAQ_TRANSLATIONS)
  const [showFaqTrans, setShowFaqTrans] = useState(false)
  const [editingFaqId, setEditingFaqId] = useState(null)
  const [editFaqQuestion, setEditFaqQuestion] = useState('')
  const [editFaqAnswer, setEditFaqAnswer] = useState('')
  const [editFaqCategory, setEditFaqCategory] = useState('general')
  const [editFaqTranslations, setEditFaqTranslations] = useState(EMPTY_FAQ_TRANSLATIONS)

  // Tasks
  const [taskTitle, setTaskTitle] = useState('')
  const [taskCategory, setTaskCategory] = useState('dev')
  const [taskPriority, setTaskPriority] = useState('medium')
  const [taskFilterCat, setTaskFilterCat] = useState('all')
  const [taskFilterStatus, setTaskFilterStatus] = useState('all')

  // Notes
  const [noteTitle, setNoteTitle] = useState('')
  const [noteContent, setNoteContent] = useState('')
  const [noteCategory, setNoteCategory] = useState('ads')
  const [noteFilterCat, setNoteFilterCat] = useState('all')
  const [noteSearch, setNoteSearch] = useState('')

  // AI Lab & Voice Recorder
  const [askPrompt, setAskPrompt] = useState('')
  const [askLoading, setAskLoading] = useState(false)
  const [chatHistory, setChatHistory] = useState([])
  const [voiceLangHint, setVoiceLangHint] = useState('auto')
  const [isRecording, setIsRecording] = useState(false)
  const mediaRecorderRef = useRef(null)
  const recordChunksRef = useRef([])
  const recordStartRef = useRef(0)
  const [adTopic, setAdTopic] = useState('')
  const [adMode, setAdMode] = useState('adidea')
  const [adOutput, setAdOutput] = useState(null)
  const [adLoading, setAdLoading] = useState(false)

  // Logs filters
  const [logSearch, setLogSearch] = useState('')
  const [logFilter, setLogFilter] = useState('all')

  const showToast = useCallback((message) => {
    setToast(message)
    setTimeout(() => setToast(''), 2600)
  }, [])

  const handleLogout = useCallback((message = '') => {
    const token = getStoredToken()
    if (token && !message) {
      api.logout().catch(() => {})
    }
    setStoredToken('')
    setUser(null)
    setLoginPassword('')
    setSidebarOpen(false)
    if (message) setLoginError(message)
  }, [])

  const handleApiFailure = useCallback(
    (err) => {
      if (err.status === 401) {
        handleLogout('Session expired. Please sign in again.')
        return
      }
      setApiError(err.message)
    },
    [handleLogout],
  )

  const navigateTo = useCallback((tab) => {
    setActiveTab(tab)
    setSidebarOpen(false)
  }, [])

  // Check existing token on boot
  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const healthData = await api.getHealth()
        if (!active) return
        setHealth(healthData)
        setAuthConfigured(healthData.authConfigured !== false)

        const token = getStoredToken()
        if (token) {
          const meData = await api.me()
          if (!active) return
          setUser(meData.user)
        }
      } catch (err) {
        if (!active) return
        if (err.status === 401) {
          setStoredToken('')
          setUser(null)
        } else {
          setLoginError(`Cannot reach backend API (${err.message}).`)
        }
      } finally {
        if (active) setAuthChecking(false)
      }
    })()

    return () => {
      active = false
    }
  }, [])

  const fetchAllData = useCallback(async () => {
    const healthData = await api.getHealth()
    const [statsData, logsData, profileData] = await Promise.all([
      api.getStats(),
      api.getLogs(50),
      api.getProfile(),
    ])

    let taskData = []
    let noteData = []
    let reqData = []
    let faqData = []
    let analyticsData = null
    let settingsData = null
    let teamData = []
    let subData = { total: 0, optedIn: 0, recent: [] }

    if (healthData.database) {
      ;[taskData, noteData, reqData, faqData, analyticsData, settingsData] = await Promise.all([
        api.getTasks({ category: taskFilterCat, status: taskFilterStatus }),
        api.getNotes(noteFilterCat, noteSearch),
        api.getRequests('all'),
        api.getFaqs(),
        api.getAnalytics().catch(() => null),
        api.getSettings().catch(() => null),
      ])
      if (user?.role === 'owner') {
        ;[teamData, subData] = await Promise.all([
          api.getTeam().catch(() => []),
          api.getSubscribers().catch(() => ({ total: 0, optedIn: 0, recent: [] })),
        ])
      }
    }

    return {
      healthData,
      statsData,
      logsData,
      profileData,
      taskData,
      noteData,
      reqData,
      faqData,
      analyticsData,
      settingsData,
      teamData,
      subData,
    }
  }, [noteFilterCat, noteSearch, taskFilterCat, taskFilterStatus, user?.role])

  const refreshAll = useCallback(async () => {
    if (!user) return
    try {
      setApiError('')
      setRefreshing(true)
      const data = await fetchAllData()
      setHealth(data.healthData)
      setStats(data.statsData)
      setLogs(data.logsData)
      setPersona(data.profileData)
      setTasks(data.taskData)
      setNotes(data.noteData)
      setRequests(data.reqData)
      setFaqs(data.faqData)
      if (data.analyticsData) setAnalytics(data.analyticsData)
      if (data.settingsData) setSettings(data.settingsData)
      setTeam(data.teamData)
      setSubscribers(data.subData)
    } catch (err) {
      handleApiFailure(err)
    } finally {
      setRefreshing(false)
    }
  }, [fetchAllData, handleApiFailure, user])

  useEffect(() => {
    if (!user) return undefined
    let active = true
    ;(async () => {
      try {
        const data = await fetchAllData()
        if (!active) return
        setApiError('')
        setHealth(data.healthData)
        setStats(data.statsData)
        setLogs(data.logsData)
        setPersona(data.profileData)
        setTasks(data.taskData)
        setNotes(data.noteData)
        setRequests(data.reqData)
        setFaqs(data.faqData)
        if (data.analyticsData) setAnalytics(data.analyticsData)
        if (data.settingsData) setSettings(data.settingsData)
        setTeam(data.teamData)
        setSubscribers(data.subData)
      } catch (err) {
        if (!active) return
        handleApiFailure(err)
      }
    })()

    return () => {
      active = false
    }
  }, [fetchAllData, handleApiFailure, user])

  // Computed analytics & filtered views
  const requestCounts = useMemo(() => {
    const counts = { all: requests.length, new: 0, contacted: 0, proposal: 0, won: 0, closed: 0 }
    for (const r of requests) {
      if (counts[r.status] !== undefined) counts[r.status] += 1
    }
    return counts
  }, [requests])

  const filteredRequests = useMemo(() => {
    const q = requestSearch.trim().toLowerCase()
    return requests.filter((r) => {
      if (requestFilter !== 'all' && r.status !== requestFilter) return false
      if (requestChannelFilter !== 'all' && (r.channel || 'telegram') !== requestChannelFilter) return false
      if (!q) return true
      return [r.name, r.business, r.need, r.contact, r.telegramUsername, r.channel]
        .filter(Boolean)
        .some((val) => val.toLowerCase().includes(q))
    })
  }, [requestChannelFilter, requestFilter, requestSearch, requests])

  const filteredFaqs = useMemo(() => {
    const q = faqSearch.trim().toLowerCase()
    return faqs.filter((f) => {
      if (faqFilterCat !== 'all' && (f.category || 'general') !== faqFilterCat) return false
      if (!q) return true
      return [
        f.question,
        f.answer,
        f.translations?.am?.question,
        f.translations?.am?.answer,
        f.translations?.om?.question,
        f.translations?.om?.answer,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
  }, [faqFilterCat, faqSearch, faqs])

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase()
    return logs.filter((l) => {
      if (logFilter === 'telegram' && l.channel !== 'telegram') return false
      if (logFilter === 'dashboard' && l.channel !== 'dashboard') return false
      if (logFilter === 'ai' && !l.usedAi) return false
      if (logFilter === 'voice' && !l.isVoice) return false
      if (logFilter === 'unanswered' && !l.isUnanswered) return false
      if (logFilter === 'disliked' && l.feedback !== 'down') return false
      if (!q) return true
      return `${l.command} ${l.username} ${l.userMessage} ${l.botReply}`.toLowerCase().includes(q)
    })
  }, [logFilter, logSearch, logs])

  const getPersonaField = useCallback(
    (field, lang = personaLang) => {
      if (lang === 'am' || lang === 'om') {
        return persona.translations?.[lang]?.[field] || ''
      }
      return persona[field] || ''
    },
    [persona, personaLang],
  )

  const setPersonaField = useCallback(
    (field, value) => {
      if (personaLang === 'am' || personaLang === 'om') {
        setPersona((prev) => ({
          ...prev,
          translations: {
            am: { ...EMPTY_TRANSLATED_SECTIONS, ...(prev.translations?.am || {}) },
            om: { ...EMPTY_TRANSLATED_SECTIONS, ...(prev.translations?.om || {}) },
            [personaLang]: {
              ...EMPTY_TRANSLATED_SECTIONS,
              ...(prev.translations?.[personaLang] || {}),
              [field]: value,
            },
          },
        }))
        return
      }
      setPersona((prev) => ({ ...prev, [field]: value }))
    },
    [personaLang],
  )

  const previewText = useMemo(() => {
    const pick = (field) => {
      if (personaLang === 'am' || personaLang === 'om') {
        const tr = persona.translations?.[personaLang]?.[field]
        if (tr && tr.trim()) return tr
      }
      return persona[field] || ''
    }
    if (previewKey === 'about') {
      const h = personaLang === 'am' ? 'ስለ እኔ' : personaLang === 'om' ? "Waa'ee koo" : 'About Me'
      return `👋 ${h} — ${persona.displayName}\n${persona.headline}\n\n${pick('bio')}`
    }
    if (previewKey === 'services') {
      const h = personaLang === 'am' ? 'የምሰጣቸው አገልግሎቶች' : personaLang === 'om' ? 'Tajaajiloota ani kennu' : 'Services I Offer'
      return `🛠️ ${h}:\n\n${pick('services')}`
    }
    if (previewKey === 'work') {
      const h = personaLang === 'am' ? 'ስራዎቼ እና ፕሮጀክቶቼ' : personaLang === 'om' ? 'Hojii koo fi Pirojektota' : 'My Work & Projects'
      return `💼 ${h}:\n\n${pick('myWork')}`
    }
    if (previewKey === 'prices') {
      const h = personaLang === 'am' ? 'ዋጋዎች እና ፓኬጆች' : personaLang === 'om' ? 'Gatiiwwan fi Paakeejota' : 'Prices & Packages'
      return `💰 ${h}:\n\n${pick('prices')}`
    }
    const h = personaLang === 'am' ? 'እንገናኝ' : personaLang === 'om' ? 'Haa wal qunnamnu' : 'Contact'
    return `📩 ${h} — ${persona.displayName}:\n\n${pick('contactInfo')}`
  }, [persona, personaLang, previewKey])

  // Handlers
  async function handleLoginSubmit(e) {
    e.preventDefault()
    setLoginError('')
    setLoginSubmitting(true)
    try {
      const data = await api.login(loginUsername.trim(), loginPassword)
      setStoredToken(data.token)
      setUser(data.user)
      setLoginPassword('')
      showToast(`Welcome back, ${data.user.username}!`)
    } catch (err) {
      setLoginError(err.message)
    } finally {
      setLoginSubmitting(false)
    }
  }

  async function handleSavePersona(e) {
    e.preventDefault()
    setPersonaSaving(true)
    try {
      const updated = await api.updateProfile(persona)
      setPersona(updated)
      showToast('Saved! Telegram buttons & Gemini AI updated.')
    } catch (err) {
      handleApiFailure(err)
    } finally {
      setPersonaSaving(false)
    }
  }

  async function handleUpdateRequestStatus(id, status) {
    try {
      await api.updateRequestStatus(id, status)
      const [reqData, statsData] = await Promise.all([api.getRequests('all'), api.getStats()])
      setRequests(reqData)
      setStats(statsData)
      showToast(`Lead marked as ${status}`)
    } catch (err) {
      handleApiFailure(err)
    }
  }

  async function handleDeleteRequest(id) {
    try {
      await api.deleteRequest(id)
      const [reqData, statsData] = await Promise.all([api.getRequests('all'), api.getStats()])
      setRequests(reqData)
      setStats(statsData)
      showToast('Request deleted')
    } catch (err) {
      handleApiFailure(err)
    }
  }

  async function handleSendDirectReply(reqItem) {
    const text = String(replyDrafts[reqItem._id] || '').trim()
    if (!text) return
    setReplySendingId(reqItem._id)
    try {
      await api.replyToRequest(reqItem._id, text)
      setReplyDrafts((prev) => ({ ...prev, [reqItem._id]: '' }))
      const [reqData, statsData, logsData] = await Promise.all([
        api.getRequests('all'),
        api.getStats(),
        api.getLogs(50),
      ])
      setRequests(reqData)
      setStats(statsData)
      setLogs(logsData)
      showToast(`Sent reply directly to ${reqItem.name} on Telegram!`)
    } catch (err) {
      handleApiFailure(err)
    } finally {
      setReplySendingId(null)
    }
  }

  async function handleSaveAdminNotes(reqItem) {
    const notesText =
      noteDrafts[reqItem._id] !== undefined ? noteDrafts[reqItem._id] : reqItem.adminNotes || ''
    setNoteSavingId(reqItem._id)
    try {
      await api.updateRequestNotes(reqItem._id, notesText)
      setRequests(await api.getRequests('all'))
      showToast('Follow-up notes saved!')
    } catch (err) {
      handleApiFailure(err)
    } finally {
      setNoteSavingId(null)
    }
  }

  function handleTurnLogIntoFaq(questionText) {
    setFaqQuestion(String(questionText || '').slice(0, 280))
    setFaqAnswer('')
    navigateTo('faqs')
    showToast('Question loaded in FAQ form — write your exact answer!')
  }

  async function handleSaveSettings() {
    setSettingsSaving(true)
    try {
      const updated = await api.updateSettings(settings)
      setSettings(updated)
      setHealth(await api.getHealth())
      showToast('Bot settings saved & live!')
    } catch (err) {
      handleApiFailure(err)
    } finally {
      setSettingsSaving(false)
    }
  }

  async function handleAddTeamUser(payload) {
    try {
      await api.createTeamUser(payload)
      setTeam(await api.getTeam())
      showToast(`Added ${payload.username} (${payload.role})`)
      return true
    } catch (err) {
      handleApiFailure(err)
      return false
    }
  }

  async function handleDeleteTeamUser(id) {
    try {
      await api.deleteTeamUser(id)
      setTeam(await api.getTeam())
      showToast('Team account removed')
    } catch (err) {
      handleApiFailure(err)
    }
  }

  async function handleSendBroadcast(payload) {
    try {
      const result = await api.sendBroadcast(payload)
      setLogs(await api.getLogs(50))
      showToast(`Broadcast sent to ${result.sent}/${result.total} subscribers!`)
      return result
    } catch (err) {
      handleApiFailure(err)
      return null
    }
  }

  async function handleAddFaq(e) {
    e.preventDefault()
    if (!faqQuestion.trim() || !faqAnswer.trim()) return
    try {
      await api.createFaq({
        question: faqQuestion.trim(),
        answer: faqAnswer.trim(),
        category: faqCategory,
        translations: faqTranslations,
      })
      setFaqQuestion('')
      setFaqAnswer('')
      setFaqCategory('general')
      setFaqTranslations(EMPTY_FAQ_TRANSLATIONS)
      setShowFaqTrans(false)
      setFaqs(await api.getFaqs())
      showToast('FAQ added! AI can now use EN/AM/OM.')
    } catch (err) {
      handleApiFailure(err)
    }
  }

  function startEditFaq(faq) {
    setEditingFaqId(faq._id)
    setEditFaqQuestion(faq.question)
    setEditFaqAnswer(faq.answer)
    setEditFaqCategory(faq.category || 'general')
    setEditFaqTranslations({
      am: {
        question: faq.translations?.am?.question || '',
        answer: faq.translations?.am?.answer || '',
      },
      om: {
        question: faq.translations?.om?.question || '',
        answer: faq.translations?.om?.answer || '',
      },
    })
  }

  async function handleSaveEditFaq(id) {
    if (!editFaqQuestion.trim() || !editFaqAnswer.trim()) return
    try {
      await api.updateFaq(id, {
        question: editFaqQuestion.trim(),
        answer: editFaqAnswer.trim(),
        category: editFaqCategory,
        translations: editFaqTranslations,
      })
      setEditingFaqId(null)
      setFaqs(await api.getFaqs())
      showToast('FAQ updated!')
    } catch (err) {
      handleApiFailure(err)
    }
  }

  async function handleDeleteFaq(id) {
    try {
      await api.deleteFaq(id)
      setFaqs(await api.getFaqs())
      showToast('FAQ deleted')
    } catch (err) {
      handleApiFailure(err)
    }
  }

  async function handleAddTask(e) {
    e.preventDefault()
    if (!taskTitle.trim()) return
    try {
      await api.createTask({
        title: taskTitle.trim(),
        category: taskCategory,
        priority: taskPriority,
      })
      setTaskTitle('')
      const [taskData, statsData] = await Promise.all([
        api.getTasks({ category: taskFilterCat, status: taskFilterStatus }),
        api.getStats(),
      ])
      setTasks(taskData)
      setStats(statsData)
      showToast('Task added!')
    } catch (err) {
      handleApiFailure(err)
    }
  }

  async function handleToggleTask(task) {
    try {
      await api.updateTask(task._id, { completed: !task.completed })
      const [taskData, statsData] = await Promise.all([
        api.getTasks({ category: taskFilterCat, status: taskFilterStatus }),
        api.getStats(),
      ])
      setTasks(taskData)
      setStats(statsData)
    } catch (err) {
      handleApiFailure(err)
    }
  }

  async function handleDeleteTask(id) {
    try {
      await api.deleteTask(id)
      const [taskData, statsData] = await Promise.all([
        api.getTasks({ category: taskFilterCat, status: taskFilterStatus }),
        api.getStats(),
      ])
      setTasks(taskData)
      setStats(statsData)
      showToast('Task deleted')
    } catch (err) {
      handleApiFailure(err)
    }
  }

  async function handleAddNote(e) {
    e.preventDefault()
    if (!noteContent.trim()) return
    try {
      await api.createNote({
        title: noteTitle.trim(),
        content: noteContent.trim(),
        category: noteCategory,
      })
      setNoteTitle('')
      setNoteContent('')
      const [noteData, statsData] = await Promise.all([
        api.getNotes(noteFilterCat, noteSearch),
        api.getStats(),
      ])
      setNotes(noteData)
      setStats(statsData)
      showToast('Note saved!')
    } catch (err) {
      handleApiFailure(err)
    }
  }

  async function handleDeleteNote(id) {
    try {
      await api.deleteNote(id)
      const [noteData, statsData] = await Promise.all([
        api.getNotes(noteFilterCat, noteSearch),
        api.getStats(),
      ])
      setNotes(noteData)
      setStats(statsData)
      showToast('Note deleted')
    } catch (err) {
      handleApiFailure(err)
    }
  }

  async function handleCopy(text, label = 'Copied!') {
    try {
      await navigator.clipboard.writeText(text)
      showToast(label)
    } catch {
      showToast('Copy failed — select manually')
    }
  }

  async function sendAiMessage(text) {
    const clean = text.trim()
    if (!clean) return
    setAskLoading(true)
    setChatHistory((prev) => [...prev, { role: 'user', text: clean }])
    setAskPrompt('')
    try {
      const result = await api.askAssistant(clean)
      setChatHistory((prev) => [
        ...prev,
        { role: 'bot', text: result.reply, usedAi: result.usedAi, provider: result.provider },
      ])
      const [statsData, logsData] = await Promise.all([api.getStats(), api.getLogs(50)])
      setStats(statsData)
      setLogs(logsData)
    } catch (err) {
      handleApiFailure(err)
      setChatHistory((prev) => [
        ...prev,
        { role: 'bot', text: `Error: ${err.message}`, usedAi: false, provider: 'Error' },
      ])
    } finally {
      setAskLoading(false)
    }
  }

  async function toggleVoiceRecording() {
    if (isRecording) {
      mediaRecorderRef.current?.stop()
      setIsRecording(false)
      return
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Microphone recording is not supported in this browser.')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : 'audio/ogg'
      const recorder = new MediaRecorder(stream, { mimeType: preferredMime })
      recordChunksRef.current = []
      recordStartRef.current = Date.now()
      mediaRecorderRef.current = recorder

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) recordChunksRef.current.push(event.data)
      }

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop())
        const durationSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000))
        const blob = new Blob(recordChunksRef.current, { type: preferredMime.split(';')[0] })
        if (blob.size < 200) {
          showToast('Recording was too short. Try again.')
          return
        }

        const reader = new FileReader()
        reader.onloadend = async () => {
          const base64 = String(reader.result || '').split(',')[1] || ''
          setAskLoading(true)
          try {
            const result = await api.askVoice({
              audioBase64: base64,
              mimeType: blob.type || 'audio/webm',
              preferredLang: voiceLangHint,
              duration: durationSec,
            })
            setChatHistory((prev) => [
              ...prev,
              {
                role: 'user',
                text: result.transcript ? `🎤 ${result.transcript}` : `🎤 [Voice ${durationSec}s]`,
              },
              {
                role: 'bot',
                text: result.reply,
                usedAi: result.usedAi,
                provider: `${result.provider} · ${(result.language || 'en').toUpperCase()}`,
                audioUrl: result.audioBase64
                  ? `data:${result.audioMimeType || 'audio/wav'};base64,${result.audioBase64}`
                  : null,
              },
            ])
            const [statsData, logsData] = await Promise.all([api.getStats(), api.getLogs(50)])
            setStats(statsData)
            setLogs(logsData)
          } catch (err) {
            handleApiFailure(err)
            setChatHistory((prev) => [
              ...prev,
              { role: 'bot', text: `Voice error: ${err.message}`, usedAi: false, provider: 'Error' },
            ])
          } finally {
            setAskLoading(false)
          }
        }
        reader.readAsDataURL(blob)
      }

      recorder.start()
      setIsRecording(true)
      showToast('Recording... tap Stop when finished.')
    } catch (err) {
      showToast(`Mic access denied: ${err.message}`)
    }
  }

  async function handleGenerateAd(e) {
    e.preventDefault()
    if (!adTopic.trim()) return
    setAdLoading(true)
    try {
      const result = await api.generateAdIdea(adTopic.trim(), adMode)
      setAdOutput(result)
      const [statsData, logsData] = await Promise.all([api.getStats(), api.getLogs(50)])
      setStats(statsData)
      setLogs(logsData)
    } catch (err) {
      handleApiFailure(err)
    } finally {
      setAdLoading(false)
    }
  }

  async function handleSaveOutputAsNote(title, content, category) {
    if (!health?.database) return
    try {
      await api.createNote({ title, content, category })
      const [noteData, statsData] = await Promise.all([
        api.getNotes(noteFilterCat, noteSearch),
        api.getStats(),
      ])
      setNotes(noteData)
      setStats(statsData)
      showToast('Saved to Notes Vault!')
    } catch (err) {
      handleApiFailure(err)
    }
  }

  // Loading Screen
  if (authChecking) {
    return (
      <div className="login-shell">
        <div className="login-card" style={{ textAlign: 'center' }}>
          <div className="brand-logo" style={{ margin: '0 auto 14px' }}>M</div>
          <p className="card-sub">Verifying admin session...</p>
        </div>
      </div>
    )
  }

  // Branded Login Screen
  if (!user) {
    return (
      <div className="login-shell">
        <div className="login-card">
          <div className="login-header">
            <div className="brand-logo">M</div>
            <h1>Marelign Control</h1>
            <p>Secure Admin Dashboard · Telegram Bot &amp; AI</p>
          </div>

          {!authConfigured && (
            <div className="notice-banner">
              Setup required: add <code>ADMIN_PASSWORD</code> (6+ chars) and{' '}
              <code>ADMIN_TOKEN_SECRET</code> to <code>backend/.env</code>, then restart your
              backend server.
            </div>
          )}

          {loginError && (
            <div className="error-banner">
              <span>{loginError}</span>
            </div>
          )}

          <form className="form-stack" onSubmit={handleLoginSubmit}>
            <div>
              <label className="field-label" htmlFor="login-user">
                Username
              </label>
              <input
                id="login-user"
                type="text"
                className="input"
                autoComplete="username"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="field-label" htmlFor="login-pass">
                Password
              </label>
              <div className="password-wrap">
                <input
                  id="login-pass"
                  type={showPassword ? 'text' : 'password'}
                  className="input"
                  autoComplete="current-password"
                  placeholder="Enter your admin password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <IconEyeOff /> : <IconEye />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={loginSubmitting}
            >
              {loginSubmitting ? 'Signing in...' : 'Sign In to Dashboard'}
            </button>
          </form>

          <div className="meta-row" style={{ justifyContent: 'center', marginTop: 18 }}>
            <span className={`badge ${health?.database ? 'badge-ok' : 'badge-gold'}`}>
              DB {health?.database ? 'Connected' : 'Offline'}
            </span>
            <span className={`badge ${health?.telegram?.running ? 'badge-ok' : 'badge-muted'}`}>
              Bot {health?.telegram?.running ? 'Live' : 'Waiting'}
            </span>
          </div>
        </div>
      </div>
    )
  }

  const profileName = persona.displayName || health?.profile?.name || 'Marelign'
  const currentMeta = PAGE_META[activeTab] || PAGE_META.overview
  const maxCategoryCount = Math.max(1, ...Object.values(stats.byCategory || {}))

  return (
    <div className="admin-layout">
      {/* Mobile Sidebar Backdrop */}
      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      {/* Branded Left Sidebar */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand-header">
          <div className="brand-logo">{profileName.charAt(0).toUpperCase()}</div>
          <div>
            <p className="brand-title">{profileName}</p>
            <p className="brand-sub">Bot Admin</p>
          </div>
          <button
            type="button"
            className="sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <IconClose />
          </button>
        </div>

        <nav className="nav-list" aria-label="Primary navigation">
          <div className="nav-group-label">Workspace</div>
          <button
            type="button"
            className={`nav-item ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => navigateTo('overview')}
          >
            <IconDashboard />
            Overview
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'requests' ? 'active' : ''}`}
            onClick={() => navigateTo('requests')}
          >
            <IconInbox />
            Requests
            <span className={`nav-badge ${requestCounts.new > 0 ? 'highlight' : ''}`}>
              {requestCounts.new}
            </span>
          </button>

          <div className="nav-group-label">Bot Content</div>
          <button
            type="button"
            className={`nav-item ${activeTab === 'persona' ? 'active' : ''}`}
            onClick={() => navigateTo('persona')}
          >
            <IconBriefcase />
            Services &amp; Prices
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'faqs' ? 'active' : ''}`}
            onClick={() => navigateTo('faqs')}
          >
            <IconHelp />
            FAQs
            <span className="nav-badge">{faqs.length}</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'notes' ? 'active' : ''}`}
            onClick={() => navigateTo('notes')}
          >
            <IconNote />
            Notes Vault
            <span className="nav-badge">{stats.totalNotes}</span>
          </button>

          <div className="nav-group-label">Productivity</div>
          <button
            type="button"
            className={`nav-item ${activeTab === 'tasks' ? 'active' : ''}`}
            onClick={() => navigateTo('tasks')}
          >
            <IconCheckSquare />
            Tasks
            <span className="nav-badge">{stats.pendingTasks}</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'assistant' ? 'active' : ''}`}
            onClick={() => navigateTo('assistant')}
          >
            <IconSparkles />
            AI Lab
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'logs' ? 'active' : ''}`}
            onClick={() => navigateTo('logs')}
          >
            <IconActivity />
            Bot Logs
            <span className="nav-badge">{stats.totalLogs}</span>
          </button>

          <div className="nav-group-label">Company Admin</div>
          <button
            type="button"
            className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => navigateTo('settings')}
          >
            <IconEdit />
            Settings
          </button>
          {user?.role === 'owner' && (
            <button
              type="button"
              className={`nav-item ${activeTab === 'team' ? 'active' : ''}`}
              onClick={() => navigateTo('team')}
            >
              <IconSend />
              Team &amp; Broadcast
              <span className="nav-badge">{subscribers.optedIn || 0}</span>
            </button>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="system-health-mini">
            <div className="health-row">
              <span className="health-dot-label">
                <span className={`dot ${health?.database ? 'dot-ok' : 'dot-warn'}`} />
                MongoDB
              </span>
              <span>{health?.database ? 'Online' : 'Offline'}</span>
            </div>
            <div className="health-row">
              <span className="health-dot-label">
                <span className={`dot ${health?.telegram?.running ? 'dot-ok' : 'dot-warn'}`} />
                Telegram
              </span>
              <span>{health?.telegram?.running ? 'Live' : 'Waiting'}</span>
            </div>
            <div className="health-row">
              <span className="health-dot-label">
                <span className={`dot ${health?.ai?.configured ? 'dot-ok' : 'dot-warn'}`} />
                Gemini AI
              </span>
              <span>{health?.ai?.configured ? 'Active' : 'Free'}</span>
            </div>
            <div className="health-row">
              <span className="health-dot-label">
                <span className={`dot ${health?.voice?.enabled ? 'dot-ok' : 'dot-warn'}`} />
                Voice
              </span>
              <span>{health?.voice?.enabled ? 'On' : 'Off'}</span>
            </div>
          </div>

          <button type="button" className="btn btn-danger btn-full btn-sm" onClick={() => handleLogout()}>
            <IconLogout className="icon-sm" />
            Logout ({user.username} · {(user.role || 'owner').toUpperCase()})
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <IconMenu />
            </button>
            <div>
              <h1 className="page-title">{currentMeta.title}</h1>
              <p className="page-sub">{currentMeta.sub}</p>
            </div>
          </div>

          <div className="topbar-right">
            {health?.localTime && <span className="time-chip">{health.localTime}</span>}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={refreshAll}
              disabled={refreshing}
            >
              <IconRefresh className="icon-sm" />
              {refreshing ? 'Syncing...' : 'Refresh'}
            </button>
          </div>
        </header>

        <main className="content-wrap">
          {apiError && (
            <div className="error-banner">
              <span>{apiError}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setApiError('')}>
                Dismiss
              </button>
            </div>
          )}

          {/* ========= OVERVIEW ========= */}
          {activeTab === 'overview' && (
            <>
              <section className="kpi-grid">
                <button
                  type="button"
                  className="kpi-card accent"
                  onClick={() => {
                    setRequestFilter('new')
                    navigateTo('requests')
                  }}
                >
                  <div className="kpi-head">
                    <span className="kpi-label">New Client Leads</span>
                    <span className="kpi-icon-box">
                      <IconInbox />
                    </span>
                  </div>
                  <div className="kpi-value">{requestCounts.new}</div>
                  <div className="kpi-foot">
                    <strong>{requestCounts.all}</strong> total requests received
                  </div>
                </button>

                <button type="button" className="kpi-card" onClick={() => navigateTo('faqs')}>
                  <div className="kpi-head">
                    <span className="kpi-label">AI Knowledge FAQs</span>
                    <span className="kpi-icon-box">
                      <IconHelp />
                    </span>
                  </div>
                  <div className="kpi-value">{faqs.length}</div>
                  <div className="kpi-foot">
                    Plus <strong>{stats.totalNotes}</strong> saved notes
                  </div>
                </button>

                <button type="button" className="kpi-card" onClick={() => navigateTo('tasks')}>
                  <div className="kpi-head">
                    <span className="kpi-label">Pending Tasks</span>
                    <span className="kpi-icon-box">
                      <IconCheckSquare />
                    </span>
                  </div>
                  <div className="kpi-value">{stats.pendingTasks}</div>
                  <div className="kpi-foot">
                    <strong>{stats.completedTasks}</strong> completed so far
                  </div>
                </button>

                <button type="button" className="kpi-card accent" onClick={() => navigateTo('logs')}>
                  <div className="kpi-head">
                    <span className="kpi-label">Total Interactions</span>
                    <span className="kpi-icon-box">
                      <IconActivity />
                    </span>
                  </div>
                  <div className="kpi-value">{stats.totalLogs}</div>
                  <div className="kpi-foot">Telegram &amp; AI Lab combined</div>
                </button>
              </section>

              <div className="grid-2-wide">
                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2>7-Day Bot Activity</h2>
                      <p className="card-sub">Messages &amp; commands processed daily</p>
                    </div>
                    <span className="badge badge-gold">Live</span>
                  </div>
                  <ActivityBarChart logs={logs} />
                </section>

                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2>Requests Pipeline</h2>
                      <p className="card-sub">Status breakdown of client leads</p>
                    </div>
                  </div>
                  <RequestsDonutChart
                    newCount={requestCounts.new}
                    contactedCount={requestCounts.contacted}
                    closedCount={requestCounts.closed}
                  />
                </section>
              </div>

              <div className="grid-2">
                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2>Recent Requests</h2>
                      <p className="card-sub">Latest inquiries from Telegram</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => navigateTo('requests')}
                    >
                      View All
                    </button>
                  </div>
                  {requests.length === 0 ? (
                    <div className="empty-state">
                      No requests yet. Complete the 4-step Contact me form in Telegram!
                    </div>
                  ) : (
                    <div className="stack-list">
                      {requests.slice(0, 3).map((r) => (
                        <div key={r._id} className={`item-card ${r.status === 'new' ? 'is-new' : ''}`}>
                          <div className="item-top" style={{ marginBottom: 4 }}>
                            <strong>{r.name}</strong>
                            <span
                              className={`badge ${
                                r.status === 'new'
                                  ? 'badge-gold'
                                  : r.status === 'contacted'
                                    ? 'badge-navy'
                                    : 'badge-ok'
                              }`}
                            >
                              {r.status}
                            </span>
                          </div>
                          <p className="item-body">
                            {r.business} — {r.need}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2>Quick Actions</h2>
                      <p className="card-sub">Jump directly to common tasks</p>
                    </div>
                  </div>
                  <div className="quick-actions" style={{ marginBottom: 16 }}>
                    <button
                      type="button"
                      className="quick-btn"
                      onClick={() => navigateTo('persona')}
                    >
                      <IconBriefcase className="icon-sm" /> Edit Prices
                    </button>
                    <button type="button" className="quick-btn" onClick={() => navigateTo('faqs')}>
                      <IconPlus className="icon-sm" /> Add FAQ
                    </button>
                    <button
                      type="button"
                      className="quick-btn"
                      onClick={() => navigateTo('assistant')}
                    >
                      <IconSparkles className="icon-sm" /> Test Amharic AI
                    </button>
                    <button
                      type="button"
                      className="quick-btn"
                      onClick={() => navigateTo('requests')}
                    >
                      <IconInbox className="icon-sm" /> Review Leads
                    </button>
                  </div>

                  <div className="bar-list">
                    {['ads', 'social', 'dev', 'ai'].map((cat) => {
                      const count = stats.byCategory?.[cat] || 0
                      const width = `${Math.round((count / maxCategoryCount) * 100)}%`
                      return (
                        <div key={cat}>
                          <div className="bar-label-row">
                            <span>{CATEGORY_LABELS[cat]} Tasks</span>
                            <strong>{count}</strong>
                          </div>
                          <div className="bar-track">
                            <div className="bar-fill" style={{ width }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>
              </div>

              {analytics && (
                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2>Company Bot Analytics</h2>
                      <p className="card-sub">
                        Languages, voice adoption, AI satisfaction &amp; subscriber reach
                      </p>
                    </div>
                  </div>
                  <div className="kpi-grid" style={{ marginBottom: 0 }}>
                    <div className="item-card">
                      <div className="kpi-label">Opted-in Subscribers</div>
                      <div className="kpi-value" style={{ fontSize: '1.6rem', marginTop: 4 }}>
                        {analytics.subscribers.optedIn}
                      </div>
                      <div className="kpi-foot">
                        EN: {analytics.subscribers.languages.en} · AM:{' '}
                        {analytics.subscribers.languages.am} · OM:{' '}
                        {analytics.subscribers.languages.om}
                      </div>
                    </div>
                    <div className="item-card">
                      <div className="kpi-label">Voice vs Text Chats</div>
                      <div className="kpi-value" style={{ fontSize: '1.6rem', marginTop: 4 }}>
                        {analytics.messages.voice} / {analytics.messages.text}
                      </div>
                      <div className="kpi-foot">
                        <strong>{analytics.messages.aiReplies}</strong> AI-powered replies
                      </div>
                    </div>
                    <div className="item-card">
                      <div className="kpi-label">Visitor Feedback</div>
                      <div className="kpi-value" style={{ fontSize: '1.6rem', marginTop: 4 }}>
                        👍 {analytics.feedback.up} · 👎 {analytics.feedback.down}
                      </div>
                      <div className="kpi-foot">Rated via Telegram inline buttons</div>
                    </div>
                    <div className="item-card">
                      <div className="kpi-label">Unanswered Questions</div>
                      <div className="kpi-value" style={{ fontSize: '1.6rem', marginTop: 4 }}>
                        {analytics.messages.unanswered}
                      </div>
                      <div className="kpi-foot">Turn them into FAQs from Bot Logs</div>
                    </div>
                  </div>
                </section>
              )}
            </>
          )}

          {/* ========= REQUESTS CRM ========= */}
          {activeTab === 'requests' && (
            <section className="card">
              <div className="card-header">
                <div className="pill-strip">
                  {[
                    { id: 'all', label: `All (${requestCounts.all})` },
                    { id: 'new', label: `New (${requestCounts.new})` },
                    { id: 'contacted', label: `Contacted (${requestCounts.contacted})` },
                    { id: 'proposal', label: `Proposal (${requestCounts.proposal})` },
                    { id: 'won', label: `Won (${requestCounts.won})` },
                    { id: 'closed', label: `Closed (${requestCounts.closed})` },
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      className={`filter-pill ${requestFilter === pill.id ? 'active' : ''}`}
                      onClick={() => setRequestFilter(pill.id)}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                <div className="form-row">
                  <select
                    className="select"
                    style={{ width: 'auto', minWidth: 140 }}
                    value={requestChannelFilter}
                    onChange={(e) => setRequestChannelFilter(e.target.value)}
                    aria-label="Filter by channel"
                  >
                    <option value="all">All Channels</option>
                    <option value="telegram">Telegram</option>
                    <option value="website">Website</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="messenger">Messenger</option>
                    <option value="instagram">Instagram</option>
                  </select>
                  <div className="search-box">
                    <IconSearch />
                    <input
                      type="search"
                      className="input"
                      placeholder="Search name, business, need..."
                      value={requestSearch}
                      onChange={(e) => setRequestSearch(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={filteredRequests.length === 0}
                    onClick={() => {
                      downloadRequestsCsv(filteredRequests)
                      showToast('Exported CSV!')
                    }}
                  >
                    <IconDownload className="icon-sm" />
                    Export CSV
                  </button>
                </div>
              </div>

              {filteredRequests.length === 0 ? (
                <div className="empty-state">
                  No requests match your search/filter. Tap &ldquo;Contact me&rdquo; in Telegram to
                  submit a request!
                </div>
              ) : (
                <div className="stack-list">
                  {filteredRequests.map((req) => {
                    const tgUrl = getTelegramHandleUrl(req.telegramUsername)
                    return (
                      <article
                        key={req._id}
                        className={`item-card ${req.status === 'new' ? 'is-new' : ''}`}
                      >
                        <div className="item-top">
                          <div>
                            <div className="meta-row" style={{ marginBottom: 4 }}>
                              <span
                                className={`badge ${
                                  req.status === 'new'
                                    ? 'badge-gold'
                                    : req.status === 'contacted'
                                      ? 'badge-navy'
                                      : 'badge-ok'
                                }`}
                              >
                                {req.status}
                              </span>
                              <span className="badge badge-muted">
                                {(req.channel || 'telegram').toUpperCase()}
                              </span>
                              <h3 className="item-title">{req.name}</h3>
                              <span className="meta-time">{formatTime(req.createdAt)}</span>
                            </div>
                          </div>

                          <div className="form-row">
                            <select
                              className="select"
                              style={{ width: 'auto', minWidth: 132 }}
                              value={req.status}
                              onChange={(e) => handleUpdateRequestStatus(req._id, e.target.value)}
                            >
                              <option value="new">New</option>
                              <option value="contacted">Contacted</option>
                              <option value="proposal">Proposal</option>
                              <option value="won">Won</option>
                              <option value="closed">Closed</option>
                            </select>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteRequest(req._id)}
                              aria-label="Delete request"
                            >
                              <IconTrash className="icon-sm" />
                            </button>
                          </div>
                        </div>

                        <div className="request-detail-grid">
                          <div>
                            <div className="detail-label">Business</div>
                            <div>{req.business}</div>
                          </div>
                          <div>
                            <div className="detail-label">Contact</div>
                            <div>{req.contact}</div>
                          </div>
                          <div style={{ gridColumn: '1 / -1' }}>
                            <div className="detail-label">What they need</div>
                            <div>{req.need}</div>
                          </div>
                        </div>

                        <div className="meta-row" style={{ marginBottom: 12 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleCopy(req.contact, 'Contact copied!')}
                          >
                            <IconCopy className="icon-sm" /> Copy Contact
                          </button>
                          {tgUrl && (
                            <a
                              href={tgUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-secondary btn-sm"
                            >
                              <IconExternal className="icon-sm" /> Open {req.telegramUsername}
                            </a>
                          )}
                        </div>

                        {/* Phase 4: Reply History + Direct Telegram Reply Box */}
                        {req.replies && req.replies.length > 0 && (
                          <div className="stack-list" style={{ marginBottom: 10, gap: 6 }}>
                            {req.replies.map((rep, i) => (
                              <div
                                key={`${req._id}-rep-${i}`}
                                style={{
                                  padding: '8px 12px',
                                  borderRadius: 8,
                                  background: 'rgba(251, 173, 24, 0.08)',
                                  border: '1px solid rgba(251, 173, 24, 0.25)',
                                  fontSize: '0.84rem',
                                }}
                              >
                                <div className="meta-time" style={{ marginBottom: 2 }}>
                                  You ({rep.sentBy}) · {formatTime(rep.sentAt)}
                                </div>
                                <div>{rep.text}</div>
                              </div>
                            ))}
                          </div>
                        )}

                        {((req.channel || 'telegram') === 'telegram'
                          ? Boolean(req.telegramUserId)
                          : Boolean(req.externalUserId) && (req.channel || '') !== 'website') && (
                          <div className="form-row" style={{ marginBottom: 10 }}>
                            <input
                              type="text"
                              className="input grow"
                              placeholder={`Reply directly to ${req.name} on ${req.channel || 'telegram'}...`}
                              value={replyDrafts[req._id] || ''}
                              onChange={(e) =>
                                setReplyDrafts((prev) => ({ ...prev, [req._id]: e.target.value }))
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={replySendingId === req._id || !replyDrafts[req._id]?.trim()}
                              onClick={() => handleSendDirectReply(req)}
                            >
                              <IconSend className="icon-sm" />
                              {replySendingId === req._id ? 'Sending...' : 'Send Reply'}
                            </button>
                          </div>
                        )}

                        <div className="form-row">
                          <input
                            type="text"
                            className="input grow"
                            placeholder="Internal follow-up notes (private, only you see this)..."
                            value={
                              noteDrafts[req._id] !== undefined
                                ? noteDrafts[req._id]
                                : req.adminNotes || ''
                            }
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({ ...prev, [req._id]: e.target.value }))
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={noteSavingId === req._id}
                            onClick={() => handleSaveAdminNotes(req)}
                          >
                            {noteSavingId === req._id ? 'Saving...' : 'Save Note'}
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {/* ========= SERVICES, PRICES & WORK (WITH LIVE TELEGRAM PREVIEW) ========= */}
          {activeTab === 'persona' && (
            <div className="grid-2-wide">
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2>Edit Bot Content</h2>
                    <p className="card-sub">
                      {personaLang === 'en'
                        ? 'Default English content — used when translations are blank'
                        : personaLang === 'am'
                          ? 'Optional አማርኛ translation — leave any box blank to fall back to English'
                          : 'Optional Afaan Oromoo translation — leave any box blank to fall back to English'}
                    </p>
                  </div>
                  <div className="pill-strip">
                    {[
                      { id: 'en', label: 'EN' },
                      { id: 'am', label: 'አማርኛ' },
                      { id: 'om', label: 'Afaan Oromoo' },
                    ].map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        className={`filter-pill ${personaLang === l.id ? 'active' : ''}`}
                        onClick={() => setPersonaLang(l.id)}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                </div>

                <form className="form-stack" onSubmit={handleSavePersona}>
                  {personaLang === 'en' && (
                    <>
                      <div className="form-row">
                        <div className="grow">
                          <label className="field-label" htmlFor="persona-name">
                            Display Name
                          </label>
                          <input
                            id="persona-name"
                            type="text"
                            className="input"
                            value={persona.displayName}
                            onChange={(e) => setPersona({ ...persona, displayName: e.target.value })}
                          />
                        </div>
                        <div className="grow">
                          <label className="field-label" htmlFor="persona-location">
                            Location
                          </label>
                          <input
                            id="persona-location"
                            type="text"
                            className="input"
                            value={persona.location}
                            onChange={(e) => setPersona({ ...persona, location: e.target.value })}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="field-label" htmlFor="persona-headline">
                          Headline / Roles
                        </label>
                        <input
                          id="persona-headline"
                          type="text"
                          className="input"
                          value={persona.headline}
                          onChange={(e) => setPersona({ ...persona, headline: e.target.value })}
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label className="field-label" htmlFor="persona-bio">
                      {PREVIEW_BUTTON_LABELS[personaLang].about} ({personaLang.toUpperCase()})
                    </label>
                    <textarea
                      id="persona-bio"
                      className="textarea"
                      placeholder={
                        personaLang === 'en'
                          ? ''
                          : 'Optional — leave empty to use your English text'
                      }
                      onFocus={() => setPreviewKey('about')}
                      value={getPersonaField('bio')}
                      onChange={(e) => setPersonaField('bio', e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="field-label" htmlFor="persona-services">
                      {PREVIEW_BUTTON_LABELS[personaLang].services} ({personaLang.toUpperCase()})
                    </label>
                    <textarea
                      id="persona-services"
                      className="textarea"
                      placeholder={
                        personaLang === 'en'
                          ? ''
                          : 'Optional — leave empty to use your English text'
                      }
                      onFocus={() => setPreviewKey('services')}
                      value={getPersonaField('services')}
                      onChange={(e) => setPersonaField('services', e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="field-label" htmlFor="persona-work">
                      {PREVIEW_BUTTON_LABELS[personaLang].work} ({personaLang.toUpperCase()})
                    </label>
                    <textarea
                      id="persona-work"
                      className="textarea"
                      placeholder={
                        personaLang === 'en'
                          ? ''
                          : 'Optional — leave empty to use your English text'
                      }
                      onFocus={() => setPreviewKey('work')}
                      value={getPersonaField('myWork')}
                      onChange={(e) => setPersonaField('myWork', e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="field-label" htmlFor="persona-prices">
                      {PREVIEW_BUTTON_LABELS[personaLang].prices} ({personaLang.toUpperCase()})
                    </label>
                    <textarea
                      id="persona-prices"
                      className="textarea"
                      placeholder={
                        personaLang === 'en'
                          ? ''
                          : 'Optional — leave empty to use your English text'
                      }
                      onFocus={() => setPreviewKey('prices')}
                      value={getPersonaField('prices')}
                      onChange={(e) => setPersonaField('prices', e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="field-label" htmlFor="persona-contact">
                      {PREVIEW_BUTTON_LABELS[personaLang].contact} Intro ({personaLang.toUpperCase()})
                    </label>
                    <textarea
                      id="persona-contact"
                      className="textarea"
                      placeholder={
                        personaLang === 'en'
                          ? ''
                          : 'Optional — leave empty to use your English text'
                      }
                      onFocus={() => setPreviewKey('contact')}
                      value={getPersonaField('contactInfo')}
                      onChange={(e) => setPersonaField('contactInfo', e.target.value)}
                    />
                  </div>

                  {personaLang === 'en' && (
                    <div>
                      <label className="field-label" htmlFor="persona-rules">
                        AI Tone &amp; Extra Rules
                      </label>
                      <textarea
                        id="persona-rules"
                        className="textarea"
                        value={persona.extraInstructions}
                        onChange={(e) =>
                          setPersona({ ...persona, extraInstructions: e.target.value })
                        }
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={!health?.database || personaSaving}
                  >
                    {personaSaving ? 'Saving to MongoDB...' : 'Save All Languages'}
                  </button>
                </form>
              </section>

              <div>
                <div className="tg-preview">
                  <div className="tg-preview-head">
                    <div className="tg-avatar">{profileName.charAt(0).toUpperCase()}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                        {profileName} Bot Preview ({personaLang.toUpperCase()})
                      </div>
                      <div style={{ fontSize: '0.74rem', color: '#8fa9be' }}>
                        Tap buttons to test live fallback &amp; translations
                      </div>
                    </div>
                  </div>
                  <div className="tg-bubble">{previewText}</div>
                  <div className="tg-keyboard">
                    {[
                      { key: 'about', label: PREVIEW_BUTTON_LABELS[personaLang].about },
                      { key: 'services', label: PREVIEW_BUTTON_LABELS[personaLang].services },
                      { key: 'work', label: PREVIEW_BUTTON_LABELS[personaLang].work },
                      { key: 'prices', label: PREVIEW_BUTTON_LABELS[personaLang].prices },
                      { key: 'contact', label: PREVIEW_BUTTON_LABELS[personaLang].contact },
                    ].map((btn) => (
                      <button
                        key={btn.key}
                        type="button"
                        className={`tg-key ${previewKey === btn.key ? 'active' : ''}`}
                        onClick={() => setPreviewKey(btn.key)}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========= FAQs ========= */}
          {activeTab === 'faqs' && (
            <>
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2>Add New FAQ</h2>
                    <p className="card-sub">
                      Supports English or Amharic — Gemini AI answers strictly from these facts
                    </p>
                  </div>
                </div>
                <form className="form-stack" onSubmit={handleAddFaq}>
                  <div className="form-row">
                    <input
                      type="text"
                      className="input grow"
                      placeholder="Question (e.g., How long does a website take?)"
                      value={faqQuestion}
                      onChange={(e) => setFaqQuestion(e.target.value)}
                    />
                    <select
                      className="select"
                      style={{ width: 'auto', minWidth: 150 }}
                      value={faqCategory}
                      onChange={(e) => setFaqCategory(e.target.value)}
                    >
                      <option value="general">General</option>
                      <option value="services">Services</option>
                      <option value="prices">Prices</option>
                      <option value="ads">FB Ads</option>
                      <option value="dev">Development</option>
                    </select>
                  </div>
                  <textarea
                    className="textarea"
                    placeholder="English answer..."
                    value={faqAnswer}
                    onChange={(e) => setFaqAnswer(e.target.value)}
                  />
                  <div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setShowFaqTrans((v) => !v)}
                    >
                      {showFaqTrans ? 'Hide' : '+ Add'} አማርኛ / Afaan Oromoo translations
                    </button>
                  </div>
                  {showFaqTrans && (
                    <div className="grid-2" style={{ marginBottom: 0 }}>
                      <div className="form-stack">
                        <div className="detail-label">አማርኛ (Optional)</div>
                        <input
                          type="text"
                          className="input"
                          placeholder="ጥያቄ (አማርኛ)..."
                          value={faqTranslations.am.question}
                          onChange={(e) =>
                            setFaqTranslations((prev) => ({
                              ...prev,
                              am: { ...prev.am, question: e.target.value },
                            }))
                          }
                        />
                        <textarea
                          className="textarea"
                          placeholder="መልስ (አማርኛ)..."
                          value={faqTranslations.am.answer}
                          onChange={(e) =>
                            setFaqTranslations((prev) => ({
                              ...prev,
                              am: { ...prev.am, answer: e.target.value },
                            }))
                          }
                        />
                      </div>
                      <div className="form-stack">
                        <div className="detail-label">Afaan Oromoo (Optional)</div>
                        <input
                          type="text"
                          className="input"
                          placeholder="Gaaffii (Afaan Oromoo)..."
                          value={faqTranslations.om.question}
                          onChange={(e) =>
                            setFaqTranslations((prev) => ({
                              ...prev,
                              om: { ...prev.om, question: e.target.value },
                            }))
                          }
                        />
                        <textarea
                          className="textarea"
                          placeholder="Deebii (Afaan Oromoo)..."
                          value={faqTranslations.om.answer}
                          onChange={(e) =>
                            setFaqTranslations((prev) => ({
                              ...prev,
                              om: { ...prev.om, answer: e.target.value },
                            }))
                          }
                        />
                      </div>
                    </div>
                  )}
                  <div>
                    <button type="submit" className="btn btn-primary" disabled={!health?.database}>
                      <IconPlus className="icon-sm" /> Add FAQ
                    </button>
                  </div>
                </form>
              </section>

              <section className="card">
                <div className="card-header">
                  <div className="pill-strip">
                    {['all', 'general', 'services', 'prices', 'ads', 'dev'].map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        className={`filter-pill ${faqFilterCat === cat ? 'active' : ''}`}
                        onClick={() => setFaqFilterCat(cat)}
                      >
                        {cat === 'all' ? `All (${faqs.length})` : cat}
                      </button>
                    ))}
                  </div>
                  <div className="search-box">
                    <IconSearch />
                    <input
                      type="search"
                      className="input"
                      placeholder="Search FAQs..."
                      value={faqSearch}
                      onChange={(e) => setFaqSearch(e.target.value)}
                    />
                  </div>
                </div>

                {filteredFaqs.length === 0 ? (
                  <div className="empty-state">No FAQs match your filter.</div>
                ) : (
                  <div className="stack-list">
                    {filteredFaqs.map((faq) => (
                      <article key={faq._id} className="item-card">
                        {editingFaqId === faq._id ? (
                          <div className="form-stack">
                            <input
                              type="text"
                              className="input"
                              value={editFaqQuestion}
                              onChange={(e) => setEditFaqQuestion(e.target.value)}
                            />
                            <textarea
                              className="textarea"
                              value={editFaqAnswer}
                              onChange={(e) => setEditFaqAnswer(e.target.value)}
                            />
                            <div className="grid-2" style={{ marginBottom: 0 }}>
                              <div className="form-stack">
                                <div className="detail-label">አማርኛ (Optional)</div>
                                <input
                                  type="text"
                                  className="input"
                                  placeholder="ጥያቄ (አማርኛ)"
                                  value={editFaqTranslations.am.question}
                                  onChange={(e) =>
                                    setEditFaqTranslations((prev) => ({
                                      ...prev,
                                      am: { ...prev.am, question: e.target.value },
                                    }))
                                  }
                                />
                                <textarea
                                  className="textarea"
                                  placeholder="መልስ (አማርኛ)"
                                  value={editFaqTranslations.am.answer}
                                  onChange={(e) =>
                                    setEditFaqTranslations((prev) => ({
                                      ...prev,
                                      am: { ...prev.am, answer: e.target.value },
                                    }))
                                  }
                                />
                              </div>
                              <div className="form-stack">
                                <div className="detail-label">Afaan Oromoo (Optional)</div>
                                <input
                                  type="text"
                                  className="input"
                                  placeholder="Gaaffii (Afaan Oromoo)"
                                  value={editFaqTranslations.om.question}
                                  onChange={(e) =>
                                    setEditFaqTranslations((prev) => ({
                                      ...prev,
                                      om: { ...prev.om, question: e.target.value },
                                    }))
                                  }
                                />
                                <textarea
                                  className="textarea"
                                  placeholder="Deebii (Afaan Oromoo)"
                                  value={editFaqTranslations.om.answer}
                                  onChange={(e) =>
                                    setEditFaqTranslations((prev) => ({
                                      ...prev,
                                      om: { ...prev.om, answer: e.target.value },
                                    }))
                                  }
                                />
                              </div>
                            </div>
                            <div className="form-row">
                              <select
                                className="select"
                                style={{ width: 'auto' }}
                                value={editFaqCategory}
                                onChange={(e) => setEditFaqCategory(e.target.value)}
                              >
                                <option value="general">General</option>
                                <option value="services">Services</option>
                                <option value="prices">Prices</option>
                                <option value="ads">FB Ads</option>
                                <option value="dev">Development</option>
                              </select>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => handleSaveEditFaq(faq._id)}
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setEditingFaqId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="item-top" style={{ marginBottom: 8 }}>
                              <div className="meta-row">
                                <span className="badge badge-gold">{faq.category || 'general'}</span>
                                <span className="badge badge-muted">EN</span>
                                {faq.translations?.am?.answer?.trim() && (
                                  <span className="badge badge-navy">AM</span>
                                )}
                                {faq.translations?.om?.answer?.trim() && (
                                  <span className="badge badge-ok">OM</span>
                                )}
                              </div>
                              <div className="form-row">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => startEditFaq(faq)}
                                >
                                  <IconEdit className="icon-sm" /> Edit
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => handleDeleteFaq(faq._id)}
                                >
                                  <IconTrash className="icon-sm" />
                                </button>
                              </div>
                            </div>
                            <h3 className="item-title" style={{ marginBottom: 6 }}>
                              {faq.question}
                            </h3>
                            <p className="item-body">{faq.answer}</p>
                          </>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {/* ========= TASKS ========= */}
          {activeTab === 'tasks' && (
            <section className="card">
              <div className="card-header">
                <div className="pill-strip">
                  {TASK_CATEGORIES.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      className={`filter-pill ${taskFilterCat === c.value ? 'active' : ''}`}
                      onClick={() => setTaskFilterCat(c.value)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <select
                  className="select"
                  style={{ width: 'auto', minWidth: 140 }}
                  value={taskFilterStatus}
                  onChange={(e) => setTaskFilterStatus(e.target.value)}
                >
                  <option value="all">All Status</option>
                  <option value="pending">Pending</option>
                  <option value="completed">Completed</option>
                </select>
              </div>

              <form className="form-row" style={{ marginBottom: 16 }} onSubmit={handleAddTask}>
                <input
                  type="text"
                  className="input grow"
                  placeholder="Add a private task..."
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                />
                <select
                  className="select"
                  style={{ width: 'auto' }}
                  value={taskCategory}
                  onChange={(e) => setTaskCategory(e.target.value)}
                >
                  {TASK_CATEGORIES.filter((c) => c.value !== 'all').map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  style={{ width: 'auto' }}
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value)}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
                <button type="submit" className="btn btn-primary" disabled={!health?.database}>
                  <IconPlus className="icon-sm" /> Add Task
                </button>
              </form>

              {tasks.length === 0 ? (
                <div className="empty-state">No tasks match your filter.</div>
              ) : (
                <div className="stack-list">
                  {tasks.map((task) => (
                    <div key={task._id} className="task-row">
                      <div className="task-left">
                        <input
                          type="checkbox"
                          className="task-check"
                          checked={task.completed}
                          onChange={() => handleToggleTask(task)}
                        />
                        <div>
                          <div className={`task-title ${task.completed ? 'done' : ''}`}>
                            {task.title}
                          </div>
                          <div className="meta-row">
                            <span className="badge badge-navy">
                              {CATEGORY_LABELS[task.category] || task.category}
                            </span>
                            <span
                              className={`badge ${
                                task.priority === 'high'
                                  ? 'badge-danger'
                                  : task.priority === 'medium'
                                    ? 'badge-gold'
                                    : 'badge-muted'
                              }`}
                            >
                              {task.priority}
                            </span>
                            {task.source === 'telegram' && (
                              <span className="badge badge-ok">Telegram</span>
                            )}
                            <span className="meta-time">{formatTime(task.createdAt)}</span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDeleteTask(task._id)}
                      >
                        <IconTrash className="icon-sm" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ========= NOTES ========= */}
          {activeTab === 'notes' && (
            <>
              <section className="card">
                <h2>Add Note or Public Fact</h2>
                <p className="card-sub" style={{ marginBottom: 12 }}>
                  Gemini AI can also reference these saved notes when answering questions.
                </p>
                <form className="form-stack" onSubmit={handleAddNote}>
                  <div className="form-row">
                    <input
                      type="text"
                      className="input grow"
                      placeholder="Short title (optional)"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                    />
                    <select
                      className="select"
                      style={{ width: 'auto', minWidth: 140 }}
                      value={noteCategory}
                      onChange={(e) => setNoteCategory(e.target.value)}
                    >
                      {NOTE_CATEGORIES.filter((c) => c.value !== 'all').map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    className="textarea"
                    placeholder="Write an idea, ad copy, or fact..."
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                  />
                  <div>
                    <button type="submit" className="btn btn-primary" disabled={!health?.database}>
                      <IconPlus className="icon-sm" /> Save Note
                    </button>
                  </div>
                </form>
              </section>

              <section className="card">
                <div className="card-header">
                  <div className="pill-strip">
                    {NOTE_CATEGORIES.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        className={`filter-pill ${noteFilterCat === c.value ? 'active' : ''}`}
                        onClick={() => setNoteFilterCat(c.value)}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                  <div className="search-box">
                    <IconSearch />
                    <input
                      type="search"
                      className="input"
                      placeholder="Search notes..."
                      value={noteSearch}
                      onChange={(e) => setNoteSearch(e.target.value)}
                    />
                  </div>
                </div>

                {notes.length === 0 ? (
                  <div className="empty-state">No notes saved yet.</div>
                ) : (
                  <div className="notes-grid">
                    {notes.map((note) => (
                      <article key={note._id} className="note-card">
                        <div>
                          <div className="meta-row" style={{ marginBottom: 8 }}>
                            <span className="badge badge-gold">
                              {CATEGORY_LABELS[note.category] || note.category}
                            </span>
                            {note.source === 'telegram' && (
                              <span className="badge badge-ok">Telegram</span>
                            )}
                            <span className="meta-time">{formatTime(note.createdAt)}</span>
                          </div>
                          {note.title && (
                            <h3 className="item-title" style={{ marginBottom: 6 }}>
                              {note.title}
                            </h3>
                          )}
                          <p className="item-body">{note.content}</p>
                        </div>
                        <div className="meta-row" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleCopy(note.content)}
                          >
                            <IconCopy className="icon-sm" /> Copy
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDeleteNote(note._id)}
                          >
                            <IconTrash className="icon-sm" />
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {/* ========= AI LAB ========= */}
          {activeTab === 'assistant' && (
            <div className="grid-2">
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2>Test Your AI Chat</h2>
                    <p className="card-sub">
                      Strictly grounded in MongoDB ({health?.ai?.provider || 'Free Mode'})
                    </p>
                  </div>
                </div>

                <div className="chip-row">
                  {QUICK_AI_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="filter-pill"
                      onClick={() => sendAiMessage(q)}
                      disabled={askLoading}
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <div className="chat-thread">
                  {chatHistory.length === 0 ? (
                    <div className="empty-state">
                      Type a question or tap the mic to speak in English, አማርኛ, or Afaan Oromoo!
                    </div>
                  ) : (
                    chatHistory.map((m, idx) => (
                      <div
                        key={`${m.role}-${idx}`}
                        className={m.role === 'user' ? 'bubble-user' : 'bubble-bot'}
                      >
                        <div>{m.text}</div>
                        {m.audioUrl && (
                          <audio className="voice-audio" controls src={m.audioUrl} />
                        )}
                        {m.role === 'bot' && m.provider && (
                          <div style={{ marginTop: 6 }}>
                            <span className={`badge ${m.usedAi ? 'badge-gold' : 'badge-muted'}`}>
                              {m.provider}
                            </span>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="form-row" style={{ marginBottom: 8 }}>
                  <select
                    className="select"
                    style={{ width: 'auto', minWidth: 140 }}
                    value={voiceLangHint}
                    onChange={(e) => setVoiceLangHint(e.target.value)}
                    aria-label="Voice language hint"
                  >
                    <option value="auto">Mic: Auto</option>
                    <option value="en">Mic: English</option>
                    <option value="am">Mic: አማርኛ</option>
                    <option value="om">Mic: Afaan Oromoo</option>
                  </select>
                  <button
                    type="button"
                    className={`btn ${isRecording ? 'btn-recording' : 'btn-secondary'}`}
                    onClick={toggleVoiceRecording}
                    disabled={askLoading && !isRecording}
                  >
                    {isRecording ? (
                      <>
                        <IconSquare className="icon-sm" /> Stop &amp; Send
                      </>
                    ) : (
                      <>
                        <IconMic className="icon-sm" /> Voice Test
                      </>
                    )}
                  </button>
                </div>

                <form
                  className="form-row"
                  onSubmit={(e) => {
                    e.preventDefault()
                    sendAiMessage(askPrompt)
                  }}
                >
                  <input
                    type="text"
                    className="input grow"
                    placeholder="Type a message (EN / አማርኛ / Afaan Oromoo)..."
                    value={askPrompt}
                    onChange={(e) => setAskPrompt(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary" disabled={askLoading}>
                    <IconSend className="icon-sm" />
                    {askLoading ? 'Sending...' : 'Send'}
                  </button>
                </form>
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2>FB Ad &amp; Hook Studio</h2>
                    <p className="card-sub">Generate campaign angles &amp; save to Notes</p>
                  </div>
                </div>
                <form className="form-stack" onSubmit={handleGenerateAd}>
                  <select
                    className="select"
                    value={adMode}
                    onChange={(e) => setAdMode(e.target.value)}
                  >
                    <option value="adidea">Facebook Ad Framework</option>
                    <option value="hooks">3 Social Media Hooks</option>
                  </select>
                  <input
                    type="text"
                    className="input"
                    placeholder="e.g., Shoe delivery in Addis Ababa"
                    value={adTopic}
                    onChange={(e) => setAdTopic(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary" disabled={adLoading}>
                    <IconSparkles className="icon-sm" />
                    {adLoading ? 'Generating...' : 'Generate Copy'}
                  </button>
                </form>

                {adOutput && (
                  <div style={{ marginTop: 14 }}>
                    <div className="bubble-bot" style={{ maxWidth: '100%' }}>
                      {adOutput.reply}
                    </div>
                    <div className="meta-row" style={{ marginTop: 10 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleCopy(adOutput.reply)}
                      >
                        <IconCopy className="icon-sm" /> Copy
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          handleSaveOutputAsNote(
                            `${adMode === 'hooks' ? 'Hooks' : 'FB Ad'}: ${adTopic}`,
                            adOutput.reply,
                            adMode === 'hooks' ? 'social' : 'ads',
                          )
                        }
                      >
                        Save to Notes
                      </button>
                    </div>
                  </div>
                )}

                <div style={{ marginTop: 22 }}>
                  <h2 style={{ fontSize: '0.96rem', marginBottom: 10 }}>Telegram Cheat Sheet</h2>
                  <ul className="cmd-list">
                    {TELEGRAM_COMMANDS.map((item) => (
                      <li key={item.cmd}>
                        <code>{item.cmd}</code>
                        <span>{item.desc}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            </div>
          )}

          {/* ========= LOGS ========= */}
          {activeTab === 'logs' && (
            <section className="card">
              <div className="card-header">
                <div className="pill-strip">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'telegram', label: 'Telegram' },
                    { id: 'dashboard', label: 'Dashboard' },
                    { id: 'ai', label: 'Gemini AI' },
                    { id: 'voice', label: 'Voice' },
                    { id: 'unanswered', label: `Unanswered (${stats.unansweredCount || 0})` },
                    { id: 'disliked', label: '👎 Disliked' },
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      className={`filter-pill ${logFilter === pill.id ? 'active' : ''}`}
                      onClick={() => setLogFilter(pill.id)}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
                <div className="search-box">
                  <IconSearch />
                  <input
                    type="search"
                    className="input"
                    placeholder="Search messages or replies..."
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                  />
                </div>
              </div>

              {filteredLogs.length === 0 ? (
                <div className="empty-state">No activity logs match your filter.</div>
              ) : (
                <div className="stack-list">
                  {filteredLogs.map((log) => (
                    <article key={log._id} className="item-card">
                      <div className="meta-row" style={{ marginBottom: 8 }}>
                        <span className="badge badge-navy">{log.command}</span>
                        <span className={`badge ${log.channel === 'telegram' ? 'badge-ok' : 'badge-muted'}`}>
                          {log.channel}
                        </span>
                        {log.usedAi && <span className="badge badge-gold">Gemini AI</span>}
                        {log.isVoice && (
                          <span className="badge badge-navy">
                            🎤 Voice{log.voiceDuration ? ` · ${log.voiceDuration}s` : ''}
                          </span>
                        )}
                        {log.isUnanswered && (
                          <span className="badge badge-danger">Unanswered</span>
                        )}
                        {log.feedback === 'up' && (
                          <span className="badge badge-ok">👍 Helpful</span>
                        )}
                        {log.feedback === 'down' && (
                          <span className="badge badge-danger">👎 Needs FAQ</span>
                        )}
                        <span className="meta-time">
                          {log.username} · {formatTime(log.createdAt)}
                        </span>
                      </div>
                      <div style={{ fontWeight: 600, marginBottom: 6 }}>{log.userMessage}</div>
                      <p
                        className="item-body"
                        style={{
                          paddingTop: 8,
                          borderTop: '1px solid rgba(255,255,255,0.08)',
                        }}
                      >
                        {log.botReply}
                      </p>
                      {(log.isUnanswered || log.feedback === 'down') &&
                        ['chat', '/ask', 'voice'].includes(log.command) && (
                          <div style={{ marginTop: 10 }}>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => handleTurnLogIntoFaq(log.userMessage)}
                            >
                              <IconPlus className="icon-sm" /> Turn into FAQ
                            </button>
                          </div>
                        )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
          {/* ========= SETTINGS (PHASE 5 + PHASE 7 CHANNELS) ========= */}
          {activeTab === 'settings' && (
            <SettingsPanel
              settings={settings}
              setSettings={setSettings}
              onSave={handleSaveSettings}
              saving={settingsSaving}
              canEdit={user?.role === 'owner'}
              dbOnline={Boolean(health?.database)}
              channels={health?.channels}
              onCopy={handleCopy}
            />
          )}

          {/* ========= TEAM & BROADCASTS (PHASE 5, OWNER ONLY) ========= */}
          {activeTab === 'team' && user?.role === 'owner' && (
            <TeamBroadcastPanel
              currentUsername={user.username}
              team={team}
              subscribers={subscribers}
              onAddUser={handleAddTeamUser}
              onDeleteUser={handleDeleteTeamUser}
              onBroadcast={handleSendBroadcast}
              dbOnline={Boolean(health?.database)}
            />
          )}
        </main>
      </div>

      {/* Native-feeling Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav" aria-label="Mobile quick navigation">
        <button
          type="button"
          className={`bottom-nav-btn ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => navigateTo('overview')}
        >
          <IconDashboard className="icon" />
          Home
        </button>
        <button
          type="button"
          className={`bottom-nav-btn ${activeTab === 'requests' ? 'active' : ''}`}
          onClick={() => navigateTo('requests')}
        >
          <IconInbox className="icon" />
          {requestCounts.new > 0 && <span className="bottom-dot">{requestCounts.new}</span>}
          Leads
        </button>
        <button
          type="button"
          className={`bottom-nav-btn ${activeTab === 'persona' ? 'active' : ''}`}
          onClick={() => navigateTo('persona')}
        >
          <IconBriefcase className="icon" />
          Edit
        </button>
        <button
          type="button"
          className={`bottom-nav-btn ${activeTab === 'faqs' ? 'active' : ''}`}
          onClick={() => navigateTo('faqs')}
        >
          <IconHelp className="icon" />
          FAQs
        </button>
        <button
          type="button"
          className={`bottom-nav-btn ${sidebarOpen ? 'active' : ''}`}
          onClick={() => setSidebarOpen(true)}
        >
          <IconMenu className="icon" />
          More
        </button>
      </nav>

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
