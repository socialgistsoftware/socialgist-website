import { useEffect, useMemo, useState } from 'react';
import { IonContent, IonPage } from '@ionic/react';
import { Capacitor } from '@capacitor/core';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { ApiError } from '../lib/api';
import { useAuth } from '../state/AuthContext';

type Mode = 'login' | 'signup';
type Contact = 'phone' | 'email';

const inputClass =
  'h-[54px] w-full rounded-2xl border border-[#e8e1f4] bg-white pl-11 pr-4 text-[15px] font-medium text-[#211a2e] shadow-[0_1px_2px_rgba(33,26,46,0.03)] outline-none transition placeholder:font-normal placeholder:text-[#b6aec4] focus:border-[#8b5cf6] focus:ring-4 focus:ring-[#8b5cf6]/10';

function isPhone(value: string): boolean {
  return /^\+?\d{7,15}$/.test(value.replace(/[\s()-]/g, ''));
}

export function AuthPage() {
  const { session, login, signup, loading } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<Mode>('login');
  const [identifier, setIdentifier] = useState('');
  const [name, setName] = useState('');
  const [contact, setContact] = useState<Contact>('phone');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session) navigate('/tabs/chats', { replace: true });
  }, [session, navigate]);

  const isSignup = mode === 'signup';

  const handle = useMemo(() => {
    const clean = name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 14);
    return clean.length >= 3 ? `@${clean}` : null;
  }, [name]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    try {
      if (!isSignup) {
        if (identifier.trim().length < 3) {
          setError('Enter your phone number, email or username.');
          return;
        }
        if (!password) {
          setError('Enter your password.');
          return;
        }
        await login(identifier.trim(), password);
        return;
      }

      if (name.trim().length < 2) {
        setError('Tell us your name.');
        return;
      }
      if (contact === 'phone' && !isPhone(phone.trim())) {
        setError('Enter a valid phone number.');
        return;
      }
      if (contact === 'email' && !/^\S+@\S+\.\S+$/.test(email.trim())) {
        setError('Enter a valid email address.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }

      await signup({
        name: name.trim(),
        phone: contact === 'phone' ? phone.replace(/[\s()-]/g, '') : undefined,
        email: contact === 'email' ? email.trim() : undefined,
        password,
      });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Something went wrong. Please try again.',
      );
    }
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setPassword('');
  };

  return (
    <IonPage>
      <IonContent fullscreen className="auth-content">
        <div className="relative min-h-[100dvh] overflow-x-hidden bg-[#faf8ff]">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-[#8b5cf6]/20 blur-[100px]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -left-28 bottom-0 h-64 w-64 rounded-full bg-[#ec4899]/10 blur-[100px]"
          />

          <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-[440px] flex-col px-5 pb-7 pt-[calc(env(safe-area-inset-top)+24px)] sm:px-7 md:min-h-0 md:justify-center md:py-12">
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

            <main className="flex flex-1 flex-col justify-center py-8 md:flex-none md:py-0">
              <div className="sg-rise">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#efe9ff] px-3 py-1 text-[11px] font-bold tracking-[0.2px] text-[#6d28d9]">
                  {isSignup ? <Check size={13} /> : <ShieldCheck size={13} />}
                  {isSignup ? 'Takes under a minute' : 'Private messaging'}
                </span>
                <h1 className="mt-4 text-[33px] font-extrabold leading-[1.06] tracking-[-1.2px] text-[#17102e]">
                  {isSignup ? 'Create your account' : 'Welcome back'}
                </h1>
                <p className="mt-3 max-w-[340px] text-[13.5px] leading-6 text-[#746d85]">
                  {isSignup
                    ? 'Your name, a phone number and a password — that’s all you need.'
                    : 'Sign in once and stay signed in. Your chats load instantly.'}
                </p>
              </div>

              <div className="sg-rise sg-delay-1 mt-7 flex rounded-2xl border border-[#e9e3f6] bg-[#f3eefc] p-1">
                {(['login', 'signup'] as Mode[]).map((value) => {
                  const active = mode === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => switchMode(value)}
                      className={`h-11 flex-1 rounded-xl text-[13px] transition ${
                        active
                          ? 'bg-white font-bold text-[#5b21b6] shadow-[0_2px_8px_rgba(109,40,217,0.14)]'
                          : 'font-semibold text-[#8b8299] hover:text-[#5b21b6]'
                      }`}
                    >
                      {value === 'login' ? 'Sign in' : 'Create account'}
                    </button>
                  );
                })}
              </div>

              <form onSubmit={submit} noValidate className="sg-rise sg-delay-2 mt-5 space-y-4">
                {isSignup ? (
                  <>
                    <Field label="Your name" icon={<UserRound size={18} />}>
                      <input
                        className={inputClass}
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder="Ada Obi"
                        autoComplete="name"
                        autoFocus
                      />
                    </Field>

                    <div>
                      <span className="mb-1.5 ml-1 block text-[12px] font-semibold text-[#6f6885]">
                        Sign up with
                      </span>
                      <div className="grid grid-cols-2 gap-1 rounded-2xl border border-[#e9e3f6] bg-[#f3eefc] p-1">
                        {(
                          [
                            { id: 'phone' as const, label: 'Phone', icon: Phone },
                            { id: 'email' as const, label: 'Email', icon: Mail },
                          ] as const
                        ).map((item) => {
                          const Icon = item.icon;
                          const active = contact === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => setContact(item.id)}
                              className={`flex h-9 items-center justify-center gap-1.5 rounded-xl text-[12.5px] transition ${
                                active
                                  ? 'bg-white font-bold text-[#5b21b6] shadow-[0_2px_8px_rgba(109,40,217,0.12)]'
                                  : 'font-semibold text-[#8b8299]'
                              }`}
                            >
                              <Icon size={14} />
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {contact === 'phone' ? (
                      <Field label="Phone number" icon={<Phone size={18} />}>
                        <input
                          className={inputClass}
                          type="tel"
                          inputMode="tel"
                          value={phone}
                          onChange={(event) => setPhone(event.target.value)}
                          placeholder="+234 801 234 5678"
                          autoComplete="tel"
                        />
                      </Field>
                    ) : (
                      <Field label="Email" icon={<Mail size={18} />}>
                        <input
                          className={inputClass}
                          type="email"
                          inputMode="email"
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                          placeholder="you@example.com"
                          autoComplete="email"
                          autoCapitalize="none"
                        />
                      </Field>
                    )}

                    <Field label="Password" icon={<LockKeyhole size={18} />}>
                      <input
                        className={`${inputClass} pr-12`}
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="At least 8 characters"
                        autoComplete="new-password"
                      />
                      <Reveal show={showPassword} onToggle={() => setShowPassword((v) => !v)} />
                    </Field>

                    <p className="pl-1 text-[11.5px] leading-5 text-[#9a93b3]">
                      {handle ? (
                        <>
                          Your handle will be <strong className="text-[#6d28d9]">{handle}</strong>{' '}
                          — you can change it later.
                        </>
                      ) : (
                        'We create your @handle automatically. No forms, no fuss.'
                      )}
                    </p>
                  </>
                ) : (
                  <>
                    <Field label="Phone, email or username" icon={<UserRound size={18} />}>
                      <input
                        className={inputClass}
                        value={identifier}
                        onChange={(event) => setIdentifier(event.target.value)}
                        placeholder="+234 801 234 5678"
                        autoComplete="username"
                        autoCapitalize="none"
                        autoFocus
                      />
                    </Field>

                    <Field label="Password" icon={<LockKeyhole size={18} />}>
                      <input
                        className={`${inputClass} pr-12`}
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="Your password"
                        autoComplete="current-password"
                      />
                      <Reveal show={showPassword} onToggle={() => setShowPassword((v) => !v)} />
                    </Field>
                  </>
                )}

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-[12.5px] font-medium leading-5 text-rose-700"
                  >
                    <AlertCircle size={16} className="mt-0.5 flex-none" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="group flex h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#6d28d9] px-5 text-[14.5px] font-semibold text-white shadow-[0_14px_30px_rgba(109,40,217,0.26)] transition hover:bg-[#5b21b6] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/35 border-t-white" />
                      {isSignup ? 'Creating account…' : 'Signing in…'}
                    </>
                  ) : (
                    <>
                      {isSignup ? 'Create account' : 'Sign in'}
                      <ArrowRight
                        size={18}
                        className="transition-transform group-hover:translate-x-0.5"
                      />
                    </>
                  )}
                </button>
              </form>

              {!isSignup && (
                <div className="sg-rise sg-delay-3 mt-5 flex flex-col items-center gap-2 rounded-2xl border border-[#eee7fa] bg-white/80 px-4 py-3.5 text-center">
                  <span className="text-[11.5px] text-[#9a93b3]">Just looking around?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setIdentifier('ada');
                      setPassword('Password123!');
                      setError(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[#6d28d9] hover:underline"
                  >
                    <MessageCircle size={15} /> Try the demo account
                  </button>
                </div>
              )}

              <p className="mt-5 text-center text-[11px] leading-5 text-[#a59dba]">
                By continuing you agree to keep the conversation kind and respectful.
              </p>
            </main>

            {!Capacitor.isNativePlatform() && (
              <footer className="sg-fade sg-delay-3 text-center">
                <a
                  href="/downloads/socialgist.apk"
                  download="socialgist.apk"
                  className="text-[11.5px] font-semibold text-[#7c3aed] hover:underline"
                >
                  Download the Android app
                </a>
              </footer>
            )}
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
}

function Reveal({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={show ? 'Hide password' : 'Show password'}
      className="absolute right-1.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-xl text-[#9a93b3] transition hover:bg-[#f3efff] hover:text-[#6d28d9]"
    >
      {show ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );
}

function Field({
  label,
  icon,
  children,
}: {
  label: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 ml-1 block text-[12px] font-semibold text-[#6f6885]">
        {label}
      </span>
      <span className="relative block">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#a59dba]">
          {icon}
        </span>
        {children}
      </span>
    </label>
  );
}
