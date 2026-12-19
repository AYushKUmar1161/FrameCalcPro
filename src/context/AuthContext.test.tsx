// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

const state = vi.hoisted(() => ({
  configured: false,
  session: null as null | { user: { id: string; email: string } },
  listener: null as null | ((event: string, session: unknown) => void),
}))

const auth = vi.hoisted(() => ({
  getSession: vi.fn(async () => ({ data: { session: state.session } })),
  onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => void) => {
    state.listener = cb
    return { data: { subscription: { unsubscribe: vi.fn() } } }
  }),
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(async () => ({ error: null })),
}))

vi.mock('../services/supabaseClient', () => ({
  isSupabaseConfigured: () => state.configured,
  supabase: { auth },
}))

import { AuthProvider, useAuth } from './AuthContext'
import { AuthModal } from '../components/auth/AuthModal'
import { ToastProvider } from './ToastContext'

const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>

function renderAuth() {
  return renderHook(() => useAuth(), { wrapper })
}

beforeEach(() => {
  state.configured = false
  state.session = null
  state.listener = null
  localStorage.clear()
  sessionStorage.clear()
  vi.clearAllMocks()
})
afterEach(cleanup)

describe('auth when Supabase is NOT configured (local-only mode)', () => {
  it('has no user, is not loading and never talks to Supabase', () => {
    const { result } = renderAuth()
    expect(result.current.isConfigured).toBe(false)
    expect(result.current.user).toBeNull()
    expect(result.current.session).toBeNull()
    expect(result.current.loading).toBe(false)
    expect(auth.getSession).not.toHaveBeenCalled()
    expect(auth.onAuthStateChange).not.toHaveBeenCalled()
  })

  it('refuses to open the sign-in dialog', () => {
    const { result } = renderAuth()
    act(() => result.current.openAuthModal('signup'))
    expect(result.current.authModalOpen).toBe(false)
    act(() => result.current.setAuthModalOpen(true))
    expect(result.current.authModalOpen).toBe(false)
  })

  it('renders no auth dialog at all', () => {
    render(
      <AuthProvider>
        <ToastProvider>
          <AuthModal />
        </ToastProvider>
      </AuthProvider>,
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.textContent).toBe('')
  })

  it('rejects sign-in and sign-up instead of inventing a local account', async () => {
    const { result } = renderAuth()
    const signIn = await result.current.signInWithEmail('a@b.co', 'CorrectHorse9!')
    const signUp = await result.current.signUpWithDetails({
      email: 'a@b.co',
      password: 'CorrectHorse9!',
      fullName: 'A B',
    })
    expect(signIn.error?.message).toMatch(/not available/i)
    expect(signUp.error?.message).toMatch(/not available/i)
    expect(result.current.user).toBeNull()
    expect(auth.signInWithPassword).not.toHaveBeenCalled()
    expect(auth.signUp).not.toHaveBeenCalled()
    // Nothing account-like is written to the browser.
    expect(Object.keys(localStorage)).toEqual([])
    expect(Object.keys(sessionStorage)).toEqual([])
  })

  it('removes accounts left behind by the retired local-account feature', () => {
    localStorage.setItem('framecalcpro_local_user', '{"email":"old@user.com"}')
    localStorage.setItem('framecalcpro_accounts_db', '[{"email":"old@user.com","passwordHash":"x"}]')
    sessionStorage.setItem('framecalcpro_local_user', '{"email":"old@user.com"}')
    const { result } = renderAuth()
    expect(result.current.user).toBeNull()
    expect(localStorage.getItem('framecalcpro_local_user')).toBeNull()
    expect(localStorage.getItem('framecalcpro_accounts_db')).toBeNull()
    expect(sessionStorage.getItem('framecalcpro_local_user')).toBeNull()
  })
})

describe('auth when Supabase IS configured', () => {
  beforeEach(() => {
    state.configured = true
  })

  it('restores the Supabase session on load', async () => {
    state.session = { user: { id: 'u1', email: 'pat@example.com' } }
    const { result } = renderAuth()
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.user?.email).toBe('pat@example.com')
  })

  it('signs in through Supabase only and surfaces its errors', async () => {
    auth.signInWithPassword.mockResolvedValueOnce({ error: { message: 'Invalid login credentials' } })
    const { result } = renderAuth()
    await waitFor(() => expect(result.current.loading).toBe(false))

    const bad = await result.current.signInWithEmail(' pat@example.com ', 'wrong')
    expect(bad.error?.message).toBe('Invalid login credentials')
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'pat@example.com', password: 'wrong' })
    expect(result.current.user).toBeNull()

    auth.signInWithPassword.mockResolvedValueOnce({ error: null })
    const ok = await result.current.signInWithEmail('pat@example.com', 'right')
    expect(ok.error).toBeNull()
    act(() => state.listener?.('SIGNED_IN', { user: { id: 'u1', email: 'pat@example.com' } }))
    expect(result.current.user?.email).toBe('pat@example.com')
    expect(Object.keys(localStorage)).toEqual([])
  })

  it('reports when a new account still needs email confirmation', async () => {
    auth.signUp.mockResolvedValueOnce({ data: { session: null }, error: null })
    const { result } = renderAuth()
    const res = await result.current.signUpWithDetails({
      email: 'new@example.com',
      password: 'CorrectHorse9!',
      fullName: ' New Person ',
      companyName: '',
    })
    expect(res).toEqual({ error: null, needsEmailConfirmation: true })
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'new@example.com',
      password: 'CorrectHorse9!',
      options: { data: { full_name: 'New Person', company_name: undefined } },
    })
  })

  it('opens the dialog and signs out through Supabase', async () => {
    state.session = { user: { id: 'u1', email: 'pat@example.com' } }
    const { result } = renderAuth()
    await waitFor(() => expect(result.current.user).not.toBeNull())
    act(() => result.current.openAuthModal('signup'))
    expect(result.current.authModalOpen).toBe(true)
    expect(result.current.authModalMode).toBe('signup')
    await act(async () => {
      await result.current.signOut()
    })
    expect(auth.signOut).toHaveBeenCalledTimes(1)
    expect(result.current.user).toBeNull()
  })
})
