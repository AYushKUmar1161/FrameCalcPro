import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { User, Session } from '@supabase/supabase-js'
import { supabase, isSupabaseConfigured } from '../services/supabaseClient'

/**
 * Authentication is Supabase Auth or nothing.
 *
 * When Supabase is not configured there are no accounts at all: `user` stays
 * null, the sign-in dialog never opens and every auth call returns an error.
 * Earlier builds kept "accounts" in localStorage; those protected nothing and
 * are removed on start-up.
 */

export interface SignUpDetails {
  email: string
  password: string
  fullName: string
  companyName?: string
}

export interface AuthResult {
  error: Error | null
  /** Sign-up succeeded but the address must be confirmed by email before signing in. */
  needsEmailConfirmation?: boolean
}

export type AuthModalMode = 'signin' | 'signup'

export interface AuthContextValue {
  user: User | null
  session: Session | null
  loading: boolean
  /** True only when real Supabase credentials are present. */
  isConfigured: boolean
  authModalOpen: boolean
  authModalMode: AuthModalMode
  setAuthModalOpen: (open: boolean) => void
  /** Opens the sign-in dialog. Does nothing when accounts are unavailable. */
  openAuthModal: (mode?: AuthModalMode) => void
  signInWithEmail: (email: string, password: string) => Promise<AuthResult>
  signUpWithDetails: (details: SignUpDetails) => Promise<AuthResult>
  signUpWithEmail: (email: string, password: string) => Promise<AuthResult>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const NOT_CONFIGURED = 'Accounts are not available in this installation. Projects are saved on this device.'

/** Keys written by the retired local-account feature. */
const LEGACY_KEYS = ['framecalcpro_local_user', 'framecalcpro_accounts_db']

function removeLegacyLocalAccounts(): void {
  try {
    for (const key of LEGACY_KEYS) {
      localStorage.removeItem(key)
      sessionStorage.removeItem(key)
    }
  } catch {
    // Storage unavailable: nothing to clean up.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const isConfigured = isSupabaseConfigured()
  const [session, setSession] = useState<Session | null>(null)
  // Only a configured client has a session to wait for.
  const [loading, setLoading] = useState(isConfigured)
  const [authModalOpen, setAuthModalOpenState] = useState(false)
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('signin')

  useEffect(() => {
    removeLegacyLocalAccounts()
    if (!isConfigured) return

    let active = true
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return
        setSession(data.session)
        setLoading(false)
      })
      .catch(() => {
        if (active) setLoading(false)
      })

    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
      setLoading(false)
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [isConfigured])

  const setAuthModalOpen = useCallback(
    (open: boolean) => setAuthModalOpenState(open && isConfigured),
    [isConfigured],
  )

  const openAuthModal = useCallback(
    (mode: AuthModalMode = 'signin') => {
      if (!isConfigured) return
      setAuthModalMode(mode)
      setAuthModalOpenState(true)
    },
    [isConfigured],
  )

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      if (!isConfigured) return { error: new Error(NOT_CONFIGURED) }
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      return { error: error ? new Error(error.message) : null }
    },
    [isConfigured],
  )

  const signUpWithDetails = useCallback(
    async (details: SignUpDetails): Promise<AuthResult> => {
      if (!isConfigured) return { error: new Error(NOT_CONFIGURED) }
      const { data, error } = await supabase.auth.signUp({
        email: details.email.trim(),
        password: details.password,
        options: {
          data: {
            full_name: details.fullName.trim(),
            company_name: details.companyName?.trim() || undefined,
          },
        },
      })
      if (error) return { error: new Error(error.message) }
      return { error: null, needsEmailConfirmation: !data.session }
    },
    [isConfigured],
  )

  const signUpWithEmail = useCallback(
    (email: string, password: string) =>
      signUpWithDetails({ email, password, fullName: email.split('@')[0] ?? '' }),
    [signUpWithDetails],
  )

  const signOut = useCallback(async () => {
    if (!isConfigured) return
    await supabase.auth.signOut()
    setSession(null)
  }, [isConfigured])

  const value = useMemo<AuthContextValue>(
    () => ({
      user: isConfigured ? (session?.user ?? null) : null,
      session: isConfigured ? session : null,
      loading,
      isConfigured,
      authModalOpen: authModalOpen && isConfigured,
      authModalMode,
      setAuthModalOpen,
      openAuthModal,
      signInWithEmail,
      signUpWithDetails,
      signUpWithEmail,
      signOut,
    }),
    [
      session,
      loading,
      isConfigured,
      authModalOpen,
      authModalMode,
      setAuthModalOpen,
      openAuthModal,
      signInWithEmail,
      signUpWithDetails,
      signUpWithEmail,
      signOut,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react/only-export-components -- hook lives beside its provider
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
