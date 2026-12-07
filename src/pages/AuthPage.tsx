import { useEffect, useMemo, useState } from 'react';
import { IonContent, IonPage } from '@ionic/react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  AtSign,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { ApiError } from '../lib/api';
import { useAuth } from '../state/AuthContext';

type Mode = 'login' | 'signup';

export function AuthPage() {
  const { session, login, signup, loading } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<Mode>('login');
  const [identifier, setIdentifier] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session) navigate('/tabs/chats', { replace: true });
  }, [session, navigate]);

  const heading = mode === 'login' ? 'Welcome back.' : 'Create your account.';
  const copy =
    mode === 'login'
      ? 'Sign in to pick up every chat, group and status where you left off.'
      : 'One account for chats, groups, channels and 24-hour status.';

  const usernameHint = useMemo(() => {
    const clean = username.trim().toLowerCase();
    if (!clean) return null;
    if (!/^[a-z0-9_.]{3,20}$/.test(clean)) {
      return 'Use 3–20 letters, numbers, dots or underscores.';
    }
    return `Your handle will be @${clean}`;
  }, [username]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    try {
      if (mode === 'login') {
        if (!identifier.trim() || !password) {
          setError('Enter your username, email or phone and your password.');
          return;
        }
        await login(identifier.trim(), password);
      } else {
        if (name.trim().length < 2) {
          setError('Enter your full name.');
          return;
        }
        if (!/^[a-zA-Z0-9_.]{3,20}$/.test(username.trim())) {
          setError('Username must be 3–20 letters, numbers, dots or underscores.');
          return;
        }
        if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
          setError('Enter a valid email address.');
          return;
        }
        if (password.length < 8) {
          setError('Password must be at least 8 characters.');
          return;
        }
        await signup({
          name: name.trim(),
          username: username.trim().toLowerCase(),
          email: email.trim(),
          password,
        });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    }
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setPassword('');
  };

  const fillDemo = () => {
    setMode('login');
    setIdentifier('ada');
    setPassword('Password123!');
    setError(null);
  };

  return (
    <IonPage>
      <IonContent fullscreen className="auth-content">
        <div className="relative min-h-[100dvh] overflow-hidden bg-[#f7f5ff]">
          {/* Ambient background */}
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-[#8b5cf6]/20 blur-[90px]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -left-28 top-1/3 h-64 w-64 rounded-full bg-[#ec4899]/10 blur-[90px]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute bottom-0 left-1/2 h-48 w-80 -translate-x-1/2 rounded-full bg-[#c026d3]/10 blur-[80px]"
          />

          <div
            className="relative mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-6 pb-8"
            style={{ paddingTop: 'calc(env(safe-area-inset-top) + 26px)' }}
          >
            {/* Brand */}
            <header className="sg-fade flex items-center gap-2.5">
              <img
                src="/brand-icon-round.png"
                alt="SocialGist"
                className="h-10 w-10 rounded-full shadow-[0_8px_20px_rgba(76,29,149,0.22)]"
              />
              <span className="text-[17px] font-bold tracking-[-0.4px] text-[#1b1236]">
                SocialGist
              </span>
            </header>

            <main className="flex flex-1 flex-col justify-center py-8">
              <div className="sg-rise">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e6e0f7] bg-white/80 px-3 py-1 text-[11px] font-semibold tracking-wide text-[#6d28d9]">
                  {mode === 'login' ? (
                    <ShieldCheck size={13} />
                  ) : (
                    <Sparkles size={13} />
                  )}
                  {mode === 'login' ? 'SECURE SIGN IN' : 'JOIN SOCIALGIST'}
                </span>

                <h1 className="mt-4 text-[34px] font-extrabold leading-[1.08] tracking-[-1.2px] text-[#17102e]">
                  {heading}
                </h1>
                <p className="mt-3 max-w-[330px] text-[13.5px] leading-6 text-[#6f6885]">{copy}</p>
              </div>

              {/* Mode switch */}
              <div className="sg-rise sg-delay-1 mt-7 flex rounded-2xl border border-[#e9e4f7] bg-white/70 p-1 backdrop-blur">
                {(['login', 'signup'] as Mode[]).map((value) => {
                  const active = mode === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => switchMode(value)}
                      className={`h-11 flex-1 rounded-xl text-[13px] font-semibold transition ${
                        active
                          ? 'bg-[#1b1236] text-white shadow-[0_8px_18px_rgba(27,18,54,0.22)]'
                          : 'text-[#7c748f] hover:text-[#1b1236]'
                      }`}
                    >
                      {value === 'login' ? 'Sign in' : 'Create account'}
                    </button>
                  );
                })}
              </div>

              <form onSubmit={submit} noValidate className="sg-rise sg-delay-2 mt-6">
                {mode === 'signup' && (
                  <div className="space-y-4">
                    <Field label="Full name" icon={<UserRound size={18} />}>
                      <input
                        className={inputClass}
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder="Ada Obi"
                        autoComplete="name"
                      />
                    </Field>

                    <Field
                      label="Username"
                      icon={<AtSign size={18} />}
                      hint={usernameHint}
                    >
                      <input
                        className={inputClass}
                        value={username}
                        onChange={(event) => setUsername(event.target.value)}
                        placeholder="ada"
                        autoCapitalize="none"
                        autoComplete="username"
                        maxLength={20}
                      />
                    </Field>

                    <Field label="Email" icon={<Mail size={18} />}>
                      <input
                        className={inputClass}
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="you@example.com"
                        autoComplete="email"
                      />
                    </Field>
                  </div>
                )}

                {mode === 'login' && (
                  <Field label="Username, email or phone" icon={<UserRound size={18} />}>
                    <input
                      className={inputClass}
                      value={identifier}
                      onChange={(event) => setIdentifier(event.target.value)}
                      placeholder="ada"
                      autoCapitalize="none"
                      autoComplete="username"
                    />
                  </Field>
                )}

                <div className={mode === 'login' ? '' : 'mt-4'}>
                  <Field label="Password" icon={<LockKeyhole size={18} />}>
                    <input
                      className={`${inputClass} pr-12`}
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={mode === 'login' ? 'Your password' : 'At least 8 characters'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-xl text-[#9a93b3] transition hover:bg-[#f3efff] hover:text-[#6d28d9]"
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </Field>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2.5 rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-[12.5px] font-medium leading-5 text-rose-700"
                  >
                    <AlertCircle size={16} className="mt-0.5 flex-none" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="group mt-5 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#1b1236] px-5 text-[14.5px] font-semibold text-white shadow-[0_16px_34px_rgba(27,18,54,0.26)] transition hover:bg-[#241a46] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/35 border-t-white" />
                      {mode === 'login' ? 'Signing in…' : 'Creating account…'}
                    </>
                  ) : (
                    <>
                      {mode === 'login' ? 'Sign in' : 'Create account'}
                      <ArrowRight
                        size={18}
                        className="transition-transform group-hover:translate-x-0.5"
                      />
                    </>
                  )}
                </button>
              </form>

              {mode === 'login' && (
                <div className="sg-rise sg-delay-3 mt-5">
                  <div className="flex items-center gap-3">
                    <span className="h-px flex-1 bg-[#e6e0f7]" />
                    <span className="text-[10.5px] font-semibold uppercase tracking-[1.2px] text-[#a59dba]">
                      or
                    </span>
                    <span className="h-px flex-1 bg-[#e6e0f7]" />
                  </div>

                  <button
                    type="button"
                    onClick={fillDemo}
                    className="mt-4 flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-[#e6e0f7] bg-white/90 text-[13px] font-semibold text-[#43395c] transition hover:border-[#c9b8f7] hover:bg-[#faf8ff] active:scale-[0.99]"
                  >
                    <MessageCircle size={17} className="text-[#7c3aed]" />
                    Try the demo account
                  </button>
                </div>
              )}

              <p className="mt-5 text-center text-[11px] leading-5 text-[#a59dba]">
                By continuing you agree to keep the conversation kind and respectful.
              </p>
            </main>

            <footer className="sg-fade sg-delay-3 text-center">
              <a
                href="/downloads/socialgist.apk"
                download="socialgist.apk"
                className="text-[11.5px] font-semibold text-[#7c3aed] hover:underline"
              >
                Download the Android app
              </a>
              <p className="mt-1.5 text-[10.5px] text-[#b4aec7]">
                SocialGist · Made for low data
              </p>
            </footer>
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
}

function Field({
  label,
  icon,
  hint,
  children,
}: {
  label: string;
  icon: React.ReactNode;
  hint?: string | null;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 ml-1 block text-[12px] font-semibold text-[#6f6885]">{label}</span>
      <span className="relative block">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#a59dba]">
          {icon}
        </span>
        {children}
      </span>
      {hint && <span className="mt-1 block pl-1 text-[11px] text-[#9a93b3]">{hint}</span>}
    </label>
  );
}

const inputClass =
  'h-14 w-full rounded-2xl border border-[#e6e0f7] bg-white/95 pl-11 pr-4 text-[15px] font-medium text-[#1b1236] shadow-[0_1px_2px_rgba(27,18,54,0.03)] outline-none transition placeholder:font-normal placeholder:text-[#b4aec7] focus:border-[#8b5cf6] focus:ring-4 focus:ring-[#8b5cf6]/10';
