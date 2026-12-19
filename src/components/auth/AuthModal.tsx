import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useAuth, type AuthModalMode } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { Alert } from '../ui/Alert'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const MIN_PASSWORD_LENGTH = 8

/**
 * Sign-in / sign-up dialog. It exists only when Supabase Auth is configured;
 * without it the app has no accounts and this renders nothing.
 */
export function AuthModal() {
  const { authModalOpen, authModalMode, isConfigured } = useAuth()
  if (!isConfigured || !authModalOpen) return null
  // Keyed so every opening starts from a clean form in the requested mode.
  return <AuthDialog key={authModalMode} initialMode={authModalMode} />
}

interface FieldErrors {
  fullName?: string
  email?: string
  password?: string
  confirmPassword?: string
}

function AuthDialog({ initialMode }: { initialMode: AuthModalMode }) {
  const { setAuthModalOpen, user, signInWithEmail, signUpWithDetails, signOut } = useAuth()
  const { showToast } = useToast()

  const [mode, setMode] = useState<AuthModalMode>(initialMode)
  const [fullName, setFullName] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')
  const [confirmationSentTo, setConfirmationSentTo] = useState('')

  const close = () => setAuthModalOpen(false)

  const switchMode = (next: AuthModalMode) => {
    setMode(next)
    setErrors({})
    setFormError('')
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setFormError('')

    const next: FieldErrors = {}
    const cleanEmail = email.trim()
    if (!cleanEmail) next.email = 'Enter your email address.'
    else if (!EMAIL_PATTERN.test(cleanEmail)) next.email = 'Enter a valid email address, like name@example.com.'
    if (!password) next.password = 'Enter your password.'
    if (mode === 'signup') {
      if (!fullName.trim()) next.fullName = 'Enter your name.'
      if (password && password.length < MIN_PASSWORD_LENGTH) {
        next.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`
      }
      if (confirmPassword !== password) next.confirmPassword = 'The passwords do not match.'
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setBusy(true)
    try {
      if (mode === 'signin') {
        const { error } = await signInWithEmail(cleanEmail, password)
        if (error) {
          setFormError(error.message)
          return
        }
        showToast('Signed in. Your projects are syncing.', 'success')
        close()
      } else {
        const { error, needsEmailConfirmation } = await signUpWithDetails({
          email: cleanEmail,
          password,
          fullName,
          companyName,
        })
        if (error) {
          setFormError(error.message)
          return
        }
        if (needsEmailConfirmation) {
          setConfirmationSentTo(cleanEmail)
          return
        }
        showToast('Account created. Your projects are syncing.', 'success')
        close()
      }
    } catch {
      setFormError('Could not reach the sign-in service. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const handleSignOut = async () => {
    setBusy(true)
    try {
      await signOut()
      showToast('Signed out. Projects already on this device stay here.', 'info')
      close()
    } finally {
      setBusy(false)
    }
  }

  if (user) {
    return (
      <Modal
        open
        onClose={close}
        title="Your account"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Close
            </Button>
            <Button variant="outline" onClick={handleSignOut} disabled={busy}>
              {busy ? 'Signing out…' : 'Sign out'}
            </Button>
          </>
        }
      >
        <dl className="space-y-3 text-sm">
          {typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name && (
            <div>
              <dt className="text-zinc-600">Name</dt>
              <dd className="font-medium text-zinc-900 break-words">{user.user_metadata.full_name}</dd>
            </div>
          )}
          <div>
            <dt className="text-zinc-600">Signed in as</dt>
            <dd className="font-medium text-zinc-900 break-all">{user.email}</dd>
          </div>
        </dl>
        <p className="mt-4 text-sm text-zinc-600">
          Projects sync to your account. After you sign out, copies already on this device stay
          on this device.
        </p>
      </Modal>
    )
  }

  if (confirmationSentTo) {
    return (
      <Modal
        open
        onClose={close}
        title="Confirm your email"
        size="sm"
        footer={<Button onClick={close}>Done</Button>}
      >
        <p className="text-sm text-zinc-700">
          We sent a confirmation link to{' '}
          <span className="font-semibold break-all">{confirmationSentTo}</span>. Open it to finish
          creating your account, then sign in here.
        </p>
      </Modal>
    )
  }

  const isSignUp = mode === 'signup'

  return (
    <Modal
      open
      onClose={close}
      title={isSignUp ? 'Create an account' : 'Sign in'}
      description={
        isSignUp
          ? 'An account syncs your projects between devices.'
          : 'Sign in to sync your projects between devices.'
      }
      size="sm"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError && (
          <Alert variant="destructive" title={isSignUp ? 'Could not create the account' : 'Could not sign in'}>
            {formError}
          </Alert>
        )}

        {isSignUp && (
          <>
            <Input
              label="Full name"
              name="name"
              autoComplete="name"
              enterKeyHint="next"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              error={errors.fullName}
              required
            />
            <Input
              label="Company (optional)"
              name="organization"
              autoComplete="organization"
              enterKeyHint="next"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
            />
          </>
        )}

        <Input
          label="Email"
          type="email"
          name="email"
          inputMode="email"
          autoComplete={isSignUp ? 'email' : 'username'}
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="next"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
          required
        />

        <Input
          label="Password"
          type={showPassword ? 'text' : 'password'}
          name="password"
          autoComplete={isSignUp ? 'new-password' : 'current-password'}
          enterKeyHint={isSignUp ? 'next' : 'go'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          hint={isSignUp ? `At least ${MIN_PASSWORD_LENGTH} characters.` : undefined}
          className="pr-12"
          required
        />

        {isSignUp && (
          <Input
            label="Confirm password"
            type={showPassword ? 'text' : 'password'}
            name="confirm-password"
            autoComplete="new-password"
            enterKeyHint="go"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={errors.confirmPassword}
            required
          />
        )}

        <button
          type="button"
          onClick={() => setShowPassword((v) => !v)}
          aria-pressed={showPassword}
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-zinc-700 hover:text-zinc-900 cursor-pointer"
        >
          {showPassword ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
          {showPassword ? 'Hide password' : 'Show password'}
        </button>

        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? 'Please wait…' : isSignUp ? 'Create account' : 'Sign in'}
        </Button>

        <p className="text-center text-sm text-zinc-600">
          {isSignUp ? 'Already have an account?' : 'New here?'}{' '}
          <button
            type="button"
            onClick={() => switchMode(isSignUp ? 'signin' : 'signup')}
            className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4 hover:text-brand-800 cursor-pointer"
          >
            {isSignUp ? 'Sign in' : 'Create an account'}
          </button>
        </p>
      </form>
    </Modal>
  )
}
