import type { AccountUser } from '../types/accounting'

export interface AccountSession {
  user: AccountUser
  token?: string
}

export const accountApi = {
  async signInLocal(displayName = '本机用户'): Promise<AccountSession> {
    return {
      user: {
        id: 'local-user',
        displayName,
        createdAt: new Date().toISOString(),
      },
    }
  },
  async signOut(): Promise<void> {
    return undefined
  },
}
