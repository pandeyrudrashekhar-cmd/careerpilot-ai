import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { Button } from '../components/ui/Button'

function getCallbackError(search: string, hash: string): string | null {
  const searchParams = new URLSearchParams(search)
  const hashParams = new URLSearchParams(hash.replace(/^#/, ''))
  const errorCode = searchParams.get('error_code') ?? hashParams.get('error_code')
  const description = searchParams.get('error_description') ?? hashParams.get('error_description')
  const error = searchParams.get('error') ?? hashParams.get('error')

  if (!errorCode && !description && !error) return null
  if (
    errorCode === 'otp_expired'
    || /expired|invalid.*link|link.*invalid/i.test(`${description ?? ''} ${error ?? ''}`)
  ) {
    return 'This confirmation link is invalid or has expired. Enter your email below to request a new confirmation email.'
  }

  return description ?? error ?? 'We could not confirm your email address. Request a new confirmation email to try again.'
}

export function AuthCallbackPage() {
  const { user, loading, initializationError, resendSignupConfirmation } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [resendError, setResendError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const callbackError = getCallbackError(location.search, location.hash)

  useEffect(() => {
    if (user && !callbackError) navigate('/dashboard', { replace: true })
  }, [user, callbackError, navigate])

  async function handleResend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setResendError(null)
    setMessage(null)
    setSubmitting(true)
    try {
      await resendSignupConfirmation(email.trim())
      setMessage('If an account needs confirmation, a new email has been sent.')
    } catch (error) {
      setResendError(error instanceof Error ? error.message : 'Unable to resend the confirmation email.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-12">
      <section className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
        <Link to="/" className="text-sm font-bold text-navy-800">
          Career<span className="text-electric-600">Pilot</span>
        </Link>
        <h1 className="mt-8 text-2xl font-bold text-gray-900">Confirm your email</h1>
        {loading ? (
          <p role="status" className="mt-5 text-sm text-gray-600">Checking your confirmation link…</p>
        ) : user && !callbackError ? (
          <p role="status" className="mt-5 text-sm text-gray-600">Email confirmed. Opening your account…</p>
        ) : (
          <>
            <p role="alert" className="mt-5 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
              {callbackError ?? initializationError ?? 'We could not confirm your email. The link may have expired; request a new confirmation email below.'}
            </p>
            {resendError && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{resendError}</p>}
            {message && <p role="status" className="mt-3 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-700">{message}</p>}
            <form onSubmit={handleResend} className="mt-6 space-y-4">
              <div>
                <label htmlFor="email" className="mb-1 block text-xs font-semibold text-gray-700">Email address</label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-gray-800 outline-none focus:border-navy-700"
                />
              </div>
              <Button type="submit" className="w-full" loading={submitting}>Resend confirmation email</Button>
            </form>
          </>
        )}
        <p className="mt-6 text-center text-sm text-gray-500">
          <Link to="/login" className="font-semibold text-electric-700 hover:underline">Return to sign in</Link>
        </p>
      </section>
    </main>
  )
}
