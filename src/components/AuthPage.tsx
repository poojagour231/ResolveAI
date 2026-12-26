import { FormEvent, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { AuthUser } from '../types';

interface AuthPageProps {
  initialMode: 'login' | 'signup';
  hasUsers: boolean | null;
  onModeChange: (mode: 'login' | 'signup') => void;
  onBackHome: () => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

const ARCH_IMG = '/src/assets/images/resolveai_ops_architecture_1798260124997.jpg';

export function AuthPage({
  initialMode,
  hasUsers,
  onModeChange,
  onBackHome,
  onAuthenticated,
}: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(
    hasUsers === false ? 'signup' : initialMode
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotNote, setShowForgotNote] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setShowForgotNote(false);
  }, [initialMode]);

  useEffect(() => {
    if (hasUsers === false && mode === 'login') {
      setMode('signup');
    }
  }, [hasUsers]);

  const switchMode = (nextMode: 'login' | 'signup') => {
    setMode(nextMode);
    setError(null);
    setShowForgotNote(false);
    onModeChange(nextMode);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (mode === 'signup' && trimmedName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid work email address.');
      return;
    }
    if (mode === 'signup' && password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (mode === 'login' && !password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const response =
        mode === 'signup'
          ? await api.register({ name: trimmedName, email: trimmedEmail, password })
          : await api.login({ email: trimmedEmail, password });
      onAuthenticated(response.token, response.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to complete authentication. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#252525] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Brand / Editorial Panel */}
      <aside className="hidden lg:flex lg:col-span-5 xl:col-span-6 relative flex-col justify-between bg-[#171717] text-white p-10 xl:p-14 overflow-hidden">
        <img
          src={ARCH_IMG}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#171717]/95 via-[#171717]/88 to-[#2a1216]/85"
        />

        <div className="relative z-10">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2.5 text-left cursor-pointer group"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-white font-display text-sm font-bold text-[#252525]">
              R
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-white">
              Resolve<span className="text-[#C4454F]">AI</span>
            </span>
          </button>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <p className="text-[13px] font-medium text-[#C4454F]">
            Enterprise Support Operations
          </p>
          <h1 className="font-display text-[clamp(2rem,3vw,2.75rem)] font-bold leading-[1.1] tracking-tight text-white">
            Sign in to diagnose, prioritize, and resolve customer complaints cleanly.
          </h1>
          <p className="text-[14.5px] leading-relaxed text-neutral-300">
            Access your team&apos;s Operations Overview, AI Resolution Center, Escalation Queue,
            Knowledge Base, and live SLA analytics inside a protected workspace.
          </p>

          <ul className="space-y-3 pt-2 text-[13.5px] text-neutral-200">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#C4454F] shrink-0 mt-0.5" aria-hidden="true" />
              <span>Evidence-grounded complaint diagnosis linked to your policies</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#C4454F] shrink-0 mt-0.5" aria-hidden="true" />
              <span>Real server-verified accounts with hashed credentials and session expiry</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#C4454F] shrink-0 mt-0.5" aria-hidden="true" />
              <span>Separated ticket lifecycle and escalation oversight for clear audits</span>
            </li>
          </ul>
        </div>

        <div className="relative z-10 text-[12px] text-neutral-400">
          © {new Date().getFullYear()} ResolveAI. Protected Workspace Access.
        </div>
      </aside>

      {/* Right Form Panel */}
      <main className="lg:col-span-7 xl:col-span-6 flex flex-col justify-between bg-[#F4F4F5]/45 p-6 sm:p-10 lg:p-14">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#6B7280] hover:text-[#252525] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Home
          </button>

          <div className="lg:hidden flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-[#171717] font-display text-xs font-bold text-white">
              R
            </span>
            <span className="font-display text-[15px] font-bold tracking-tight text-[#252525]">
              Resolve<span className="text-[#C4454F]">AI</span>
            </span>
          </div>
        </div>

        <div className="mx-auto w-full max-w-[440px] py-10">
          <motion.div
            key={mode}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-2xl border border-[#E5E7EB] bg-white p-7 sm:p-8 shadow-[0_12px_36px_-18px_rgba(23,23,23,0.12)] space-y-6"
          >
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#252525]">
                {mode === 'login' ? 'Welcome back' : 'Create your workspace account'}
              </h2>
              <p className="text-[13.5px] text-[#6B7280]">
                {mode === 'login'
                  ? 'Sign in with your ResolveAI account to open the dashboard.'
                  : 'Register to access the Operations Overview and resolution tools.'}
              </p>
            </div>

            {hasUsers === false && mode === 'signup' && (
              <div className="flex items-start gap-2.5 rounded-lg border border-[#E5E7EB] bg-[#F4F4F5] p-3 text-[12.5px] text-[#252525]">
                <Info className="w-4 h-4 text-[#C4454F] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  First-time setup: the first account created will be assigned the{' '}
                  <strong>Admin</strong> role for this workspace.
                </span>
              </div>
            )}

            {/* Segmented Mode Switch */}
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1 rounded-lg bg-[#F4F4F5] p-1 border border-[#E5E7EB]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`rounded-md py-2 text-[13px] font-semibold transition-all cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white text-[#252525] shadow-xs'
                    : 'text-[#6B7280] hover:text-[#252525]'
                }`}
              >
                Login
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => switchMode('signup')}
                className={`rounded-md py-2 text-[13px] font-semibold transition-all cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-white text-[#252525] shadow-xs'
                    : 'text-[#6B7280] hover:text-[#252525]'
                }`}
              >
                Sign Up
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-[#F07878]/30 bg-[#FDF2F2] p-3 text-[13px] text-[#9F1D2B]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#C4454F]" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {mode === 'signup' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-name" className="block text-[13px] font-medium text-[#252525]">
                    Full name
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6B7280]"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-name"
                      type="text"
                      autoComplete="name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="w-full rounded-lg border border-[#E5E7EB] bg-white pl-10 pr-3.5 py-2.5 text-[14px] text-[#252525] placeholder:text-[#6B7280]/70 focus:border-[#F07878] focus:outline-none transition-colors"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="block text-[13px] font-medium text-[#252525]">
                  Email address
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6B7280]"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full rounded-lg border border-[#E5E7EB] bg-white pl-10 pr-3.5 py-2.5 text-[14px] text-[#252525] placeholder:text-[#6B7280]/70 focus:border-[#F07878] focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="block text-[13px] font-medium text-[#252525]"
                  >
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => setShowForgotNote((prev) => !prev)}
                      className="text-[12px] font-medium text-[#C4454F] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6B7280]"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Enter your password'}
                    className="w-full rounded-lg border border-[#E5E7EB] bg-white pl-10 pr-10 py-2.5 text-[14px] text-[#252525] placeholder:text-[#6B7280]/70 focus:border-[#F07878] focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] hover:text-[#252525] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {showForgotNote && mode === 'login' && (
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F4F4F5] p-3 text-[12.5px] text-[#252525] leading-relaxed">
                  Automated password-reset emails are not configured for this workspace. Please ask
                  your workspace administrator to assist with account recovery or create a new
                  account if needed.
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#E85D68] px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm transition-all hover:bg-[#D94C58] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    {mode === 'login' ? 'Signing in...' : 'Creating account...'}
                  </>
                ) : (
                  <>
                    {mode === 'login' ? 'Sign In' : 'Create Account'}
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </form>

            <div className="border-t border-[#E5E7EB] pt-4 text-center text-[13px] text-[#6B7280]">
              {mode === 'login' ? (
                <>
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className="font-semibold text-[#C4454F] hover:underline cursor-pointer"
                  >
                    Sign Up
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-[#C4454F] hover:underline cursor-pointer"
                  >
                    Login
                  </button>
                </>
              )}
            </div>
          </motion.div>
        </div>

        <p className="text-center text-[12px] text-[#6B7280]">
          Passwords are salted and hashed on the server. Sessions stay in memory and expire after 24 hours.
        </p>
      </main>
    </div>
  );
}
