import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types/mehfooz';

function friendlyAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not yet enabled in your Firebase Console. Use "Continue with Google" below, or enable Email/Password under Firebase Console → Authentication → Sign-in method.';
  }
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
    return 'Incorrect email or password. Please check your credentials and try again.';
  }
  if (msg.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Switch to Sign in instead.';
  }
  if (msg.includes('auth/weak-password')) {
    return 'Please choose a stronger password (at least 6 characters).';
  }
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'Sign-in window was closed before completing authentication.';
  }
  return msg.replace(/^Firebase:\s*/i, '');
}

export function AuthPage() {
  const { signInWithGoogle, signInWithEmail, signUpWithEmail } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [role, setRole] = useState<UserRole>('citizen');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [area, setArea] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleGoogle = async () => {
    setError('');
    setSubmitting(true);
    try {
      await signInWithGoogle(role);
      navigate(role === 'guardian' && redirectTo === '/dashboard' ? '/guardian' : redirectTo, {
        replace: true,
      });
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email, password);
        navigate(redirectTo, { replace: true });
      } else {
        if (!name.trim()) {
          setError('Please enter your full name.');
          setSubmitting(false);
          return;
        }
        await signUpWithEmail(name, email, password, role, area, phone);
        navigate(role === 'guardian' ? '/guardian' : '/dashboard', { replace: true });
      }
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] flex flex-col">
      <header className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 text-[#0F203D] font-display font-bold text-lg">
          <Shield className="w-5 h-5" />
          Mehfooz
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0F203D]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </Link>
      </header>

      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-[#0F203D]">
              {mode === 'login' ? 'Sign in to Mehfooz' : 'Create your account'}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              {mode === 'login'
                ? 'Access SOS demo tools, guardian alerts, and safety reporting.'
                : 'Choose a Citizen or Guardian profile. Privileged official access is admin-authorized only.'}
            </p>
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-2 text-sm font-medium rounded-md transition-colors ${
                mode === 'login'
                  ? 'bg-white text-[#0F203D] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
              }}
              className={`py-2 text-sm font-medium rounded-md transition-colors ${
                mode === 'signup'
                  ? 'bg-white text-[#0F203D] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign up
            </button>
          </div>

          {/* Role selection for new accounts */}
          <div className="mb-5">
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              {mode === 'signup' ? 'Account role' : 'Role for first-time Google sign-in'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRole('citizen')}
                className={`py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                  role === 'citizen'
                    ? 'border-[#0F203D] bg-[#0F203D]/5 text-[#0F203D]'
                    : 'border-slate-200 text-slate-600 hover:border-slate-300'
                }`}
              >
                Citizen
              </button>
              <button
                type="button"
                onClick={() => setRole('guardian')}
                className={`py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                  role === 'guardian'
                    ? 'border-[#0F203D] bg-[#0F203D]/5 text-[#0F203D]'
                    : 'border-slate-200 text-slate-600 hover:border-slate-300'
                }`}
              >
                Guardian
              </button>
            </div>
          </div>

          {error ? (
            <div className="flex items-start gap-2.5 p-3 mb-5 bg-red-50 border border-red-200 rounded-lg text-xs text-[#9B1C1C]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          ) : null}

          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogle}
            className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 bg-[#0F203D] hover:bg-[#17305A] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors mb-5"
          >
            Continue with Google
          </button>

          <div className="relative flex items-center my-5">
            <div className="flex-1 border-t border-slate-200" />
            <span className="px-3 text-xs text-slate-500">or use email</span>
            <div className="flex-1 border-t border-slate-200" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' ? (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Full name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  placeholder="Ayesha Khan"
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0F203D]/20 focus:border-[#0F203D]"
                />
              </div>
            ) : null}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={160}
                placeholder="name@example.com"
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0F203D]/20 focus:border-[#0F203D]"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0F203D]/20 focus:border-[#0F203D]"
              />
            </div>

            {mode === 'signup' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="auth-area" className="block text-xs font-medium text-slate-700 mb-1">
                    Neighborhood (optional)
                  </label>
                  <input
                    id="auth-area"
                    type="text"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    maxLength={100}
                    placeholder="Gulberg"
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0F203D]/20 focus:border-[#0F203D]"
                  />
                </div>
                <div>
                  <label htmlFor="auth-phone" className="block text-xs font-medium text-slate-700 mb-1">
                    Phone (optional)
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    maxLength={30}
                    placeholder="+92 300 0000000"
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0F203D]/20 focus:border-[#0F203D]"
                  />
                </div>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 border border-[#0F203D] text-[#0F203D] hover:bg-[#0F203D] hover:text-white disabled:opacity-60 text-sm font-semibold rounded-lg transition-colors"
            >
              {submitting ? 'Please wait…' : mode === 'login' ? 'Sign in with Email' : 'Create Account'}
            </button>
          </form>

          <p className="text-[11px] text-slate-500 mt-5 leading-relaxed">
            Connected to Firebase Authentication and Cloud Firestore. Your role cannot be escalated
            to Official or Admin from this form.
          </p>
        </div>
      </div>
    </div>
  );
}
