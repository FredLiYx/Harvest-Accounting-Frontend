import type { AccountUser } from '../types/accounting'

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'

export interface AccountSession {
  user: AccountUser
  token: string
  lastSyncedAt?: string
}

export interface AuthCredentials {
  email: string
  password: string
}

export interface RegisterPayload extends AuthCredentials {
  displayName: string
}

interface ApiErrorBody {
  error?: string
  fields?: Record<string, string>
}

const errorMessages: Record<string, string> = {
  invalid_email_or_password: '邮箱或密码不正确',
  email_already_registered: '邮箱已注册',
  email_not_found: '邮箱不存在',
  missing_token: '登录已失效，请重新登录',
  invalid_token: '登录已失效，请重新登录',
  validation_failed: '请求参数校验失败',
}

export class ApiError extends Error {
  code: string
  fields?: Record<string, string>

  constructor(body: ApiErrorBody, fallback: string) {
    const code = body.error ?? fallback
    const fieldMessage = body.fields ? Object.values(body.fields)[0] : ''
    super(fieldMessage || errorMessages[code] || code)
    this.name = 'ApiError'
    this.code = code
    this.fields = body.fields
  }
}

const parseJson = async <T>(response: Response): Promise<T> => {
  const text = await response.text()
  return (text ? JSON.parse(text) : {}) as T
}

export const requestJson = async <T>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<T> => {
  const { token, headers, ...init } = options
  const isFormData = init.body instanceof FormData
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  })

  const body = await parseJson<T | ApiErrorBody>(response)
  if (!response.ok) {
    throw new ApiError(body as ApiErrorBody, `HTTP ${response.status}`)
  }

  return body as T
}

export const requestBlob = async (
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<Blob> => {
  const { token, headers, ...init } = options
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  })
  if (!response.ok) {
    const body = await parseJson<ApiErrorBody>(response)
    throw new ApiError(body, `HTTP ${response.status}`)
  }
  return response.blob()
}

const storeSession = (session: AccountSession) => {
  localStorage.setItem('harvest-accounting-session', JSON.stringify(session))
}

export const accountApi = {
  async checkBackendConnection(): Promise<boolean> {
    try {
      await fetch(`${API_BASE_URL}/api/categories`, {
        headers: {
          'Content-Type': 'application/json',
        },
      })
      return true
    } catch {
      return false
    }
  },

  loadSession(): AccountSession | null {
    const raw = localStorage.getItem('harvest-accounting-session')
    if (!raw) {
      return null
    }

    try {
      const session = JSON.parse(raw) as AccountSession
      return session.token && session.user ? session : null
    } catch {
      localStorage.removeItem('harvest-accounting-session')
      return null
    }
  },

  saveSession(session: AccountSession) {
    storeSession(session)
  },

  clearSession() {
    localStorage.removeItem('harvest-accounting-session')
  },

  async register(payload: RegisterPayload): Promise<AccountSession> {
    const session = await requestJson<AccountSession>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    storeSession(session)
    return session
  },

  async signIn(payload: AuthCredentials): Promise<AccountSession> {
    const session = await requestJson<AccountSession>('/api/auth/sign-in', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    storeSession(session)
    return session
  },

  async signOut(token: string): Promise<void> {
    try {
      await requestJson<{ ok: boolean }>('/api/auth/sign-out', {
        method: 'POST',
        token,
      })
    } finally {
      localStorage.removeItem('harvest-accounting-session')
    }
  },

  requestPasswordReset(email: string) {
    return requestJson<{ ok: boolean; email: string; emailServiceConfigured: boolean; message: string }>(
      '/api/auth/password-reset/request',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      },
    )
  },

  resetPassword(email: string, newPassword: string) {
    return requestJson<{ ok: boolean }>('/api/auth/password-reset/one-click', {
      method: 'POST',
      body: JSON.stringify({ email, newPassword }),
    })
  },
}
