const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
const TOKEN_KEY = 'marelign_admin_token'

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // Ignore storage errors in restricted browsers
  }
}

async function request(path, options = {}) {
  const token = getStoredToken()
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
    ...options,
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    const err = new Error(data.error || `Request failed (${response.status})`)
    err.status = response.status
    throw err
  }

  return data
}

export const api = {
  getHealth: () => request('/api/health'),

  login: (username, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () =>
    request('/api/auth/logout', {
      method: 'POST',
    }),
  me: () => request('/api/auth/me'),

  getStats: () => request('/api/stats'),
  getAnalytics: () => request('/api/analytics'),

  getSettings: () => request('/api/settings'),
  updateSettings: (payload) =>
    request('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getTeam: () => request('/api/team'),
  createTeamUser: (payload) =>
    request('/api/team', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteTeamUser: (id) =>
    request(`/api/team/${id}`, {
      method: 'DELETE',
    }),

  getSubscribers: () => request('/api/subscribers'),
  sendBroadcast: (payload) =>
    request('/api/broadcast', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getProfile: () => request('/api/profile'),
  updateProfile: (payload) =>
    request('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getFaqs: () => request('/api/faqs'),
  createFaq: (payload) =>
    request('/api/faqs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateFaq: (id, payload) =>
    request(`/api/faqs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteFaq: (id) =>
    request(`/api/faqs/${id}`, {
      method: 'DELETE',
    }),

  getRequests: (status = 'all') => {
    const qs = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : ''
    return request(`/api/requests${qs}`)
  },
  updateRequestStatus: (id, status) =>
    request(`/api/requests/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  updateRequestNotes: (id, adminNotes) =>
    request(`/api/requests/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ adminNotes }),
    }),
  replyToRequest: (id, text) =>
    request(`/api/requests/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  deleteRequest: (id) =>
    request(`/api/requests/${id}`, {
      method: 'DELETE',
    }),

  getTasks: (params = {}) => {
    const query = new URLSearchParams()
    if (params.category && params.category !== 'all') query.set('category', params.category)
    if (params.status && params.status !== 'all') query.set('status', params.status)
    const qs = query.toString()
    return request(`/api/tasks${qs ? `?${qs}` : ''}`)
  },
  createTask: (payload) =>
    request('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTask: (id, payload) =>
    request(`/api/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTask: (id) =>
    request(`/api/tasks/${id}`, {
      method: 'DELETE',
    }),

  getNotes: (category = 'all', q = '') => {
    const query = new URLSearchParams()
    if (category && category !== 'all') query.set('category', category)
    if (q.trim()) query.set('q', q.trim())
    const qs = query.toString()
    return request(`/api/notes${qs ? `?${qs}` : ''}`)
  },
  createNote: (payload) =>
    request('/api/notes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteNote: (id) =>
    request(`/api/notes/${id}`, {
      method: 'DELETE',
    }),

  getLogs: (limit = 25) => request(`/api/logs?limit=${limit}`),

  generateAdIdea: (topic, mode = 'adidea') =>
    request('/api/assistant/adidea', {
      method: 'POST',
      body: JSON.stringify({ topic, mode }),
    }),
  askAssistant: (prompt) =>
    request('/api/assistant/ask', {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    }),
  askVoice: (payload) =>
    request('/api/assistant/voice', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
}
