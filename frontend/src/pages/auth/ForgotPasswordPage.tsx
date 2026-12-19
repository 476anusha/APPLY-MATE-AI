import { Link } from 'react-router-dom'
import { useState } from 'react'
import { Loader2, ArrowLeft, Mail, Sun, Moon, AlertCircle } from 'lucide-react'
import { authService } from '@/services/auth.service'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { useTheme } from '@/hooks/useTheme'

export default function ForgotPasswordPage() {
  const { isDark, toggleTheme } = useTheme()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [serverMessage, setServerMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await authService.forgotPassword(email.trim())
      setServerMessage(res.message)
      setSent(true)
    } catch (err: any) {
      setError(
        err?.response?.data?.detail ??
          'Unable to send password reset email right now. Please try again later.'
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <button
        type="button"
        onClick={toggleTheme}
        className="absolute top-5 right-5 inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
        title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      >
        {isDark ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-indigo-400" />}
        <span>{isDark ? 'Light' : 'Dark'}</span>
      </button>

      <div className="w-full max-w-md">
        <div className="flex justify-center mb-8">
          <Link to="/">
            <BrandLogo size="md" showTagline={false} />
          </Link>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-xl">
          {sent ? (
            <div className="text-center">
              <div className="w-14 h-14 bg-purple-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
                <Mail className="w-7 h-7 text-purple-400" />
              </div>
              <h2 className="text-xl font-bold text-white mb-2">Check your Gmail / inbox</h2>
              <p className="text-slate-400 text-sm mb-2 leading-relaxed">
                {serverMessage || `If ${email.trim()} is registered, a password reset link has been sent.`}
              </p>
              <p className="text-slate-500 text-xs mb-6">
                Sent to <strong className="text-slate-300">{email.trim()}</strong>. Check your Spam or Promotions folder if you don&apos;t see it within a minute.
              </p>
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSent(false)
                    setError('')
                  }}
                  className="text-xs text-slate-400 hover:text-white transition-colors"
                >
                  Didn&apos;t get the email? Try again
                </button>
                <Link to="/auth/login" className="text-purple-400 hover:text-purple-300 text-sm flex items-center justify-center gap-1">
                  <ArrowLeft className="w-4 h-4" /> Back to sign in
                </Link>
              </div>
            </div>
          ) : (
            <>
              <h1 className="text-2xl font-bold text-white mb-1">Reset password</h1>
              <p className="text-slate-400 text-sm mb-6">Enter your account email and we&apos;ll send a reset link via Gmail.</p>

              {error && (
                <div className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400 text-sm flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1.5">Email address</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="you@gmail.com"
                    className="w-full px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white font-medium rounded-lg flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading ? <><Loader2 className="w-4 h-4 animate-spin" />Sending…</> : 'Send reset link'}
                </button>
              </form>
              <div className="mt-4 text-center">
                <Link to="/auth/login" className="text-sm text-slate-400 hover:text-purple-400 flex items-center justify-center gap-1">
                  <ArrowLeft className="w-4 h-4" /> Back to sign in
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
