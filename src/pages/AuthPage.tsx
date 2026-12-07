import { useEffect, useState } from 'react';
import { IonButton, IonContent, IonPage, IonSpinner } from '@ionic/react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail, Sparkles, User } from 'lucide-react';
import { ApiError } from '../lib/api';
import { useAuth } from '../state/AuthContext';

type Mode = 'login' | 'signup';

export function AuthPage() {
  const { session, login, signup, loading } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<Mode>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session) navigate('/tabs/chats', { replace: true });
  }, [session, navigate]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    try {
      if (mode === 'login') {
        if (!identifier.trim() || !password) {
          setError('Enter your username/email and password.');
          return;
        }
        await login(identifier.trim(), password);
      } else {
        if (name.trim().length < 2) {
          setError('Enter your full name.');
          return;
        }
        if (!/^[a-zA-Z0-9_]{3,30}$/.test(username.trim())) {
          setError('Username must be 3–30 letters, numbers or underscores.');
          return;
        }
        if (password.length < 8) {
          setError('Password must be at least 8 characters.');
          return;
        }
        await signup({
          name: name.trim(),
          username: username.trim(),
          email: email.trim() || undefined,
          password,
        });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    }
  };

  const fillDemo = () => {
    setMode('login');
    setIdentifier('ada');
    setPassword('Password123!');
    setError(null);
  };

  return (
    <IonPage>
      <IonContent scrollY className="gist-content">
        <div className="auth-bg auth-shell">
          <div className="auth-logo">
            <Sparkles size={28} />
          </div>

          <h1
            style={{
              margin: '18px 0 0',
              fontSize: 27,
              fontWeight: 800,
              letterSpacing: '-0.8px',
              color: '#211a2e',
            }}
          >
            SocialGist
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: '#8b8299' }}>
            {mode === 'login'
              ? 'Sign in to pick up where you left off.'
              : 'Create your account in a few seconds.'}
          </p>

          <div className="auth-card">
            <div className="gist-segment" style={{ display: 'flex', padding: 4, borderRadius: 13 }}>
              {(['login', 'signup'] as Mode[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setMode(value);
                    setError(null);
                  }}
                  style={{
                    flex: 1,
                    padding: '9px 0',
                    fontSize: 13,
                    fontWeight: 700,
                    color: mode === value ? '#5b21b6' : '#8b8299',
                    background: mode === value ? '#ffffff' : 'transparent',
                    border: 0,
                    borderRadius: 10,
                    boxShadow: mode === value ? '0 2px 8px rgba(109,40,217,0.12)' : 'none',
                    transition: 'all .16s ease',
                  }}
                >
                  {value === 'login' ? 'Sign in' : 'Sign up'}
                </button>
              ))}
            </div>

            <form onSubmit={submit} noValidate>
              {mode === 'signup' && (
                <>
                  <label className="field">
                    <span>Full name</span>
                    <input
                      className="field-input"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ada Obi"
                      autoComplete="name"
                    />
                  </label>
                  <label className="field">
                    <span>Username</span>
                    <input
                      className="field-input"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="ada"
                      autoCapitalize="none"
                      autoComplete="username"
                    />
                  </label>
                  <label className="field">
                    <span>Email (optional)</span>
                    <input
                      className="field-input"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                    />
                  </label>
                </>
              )}

              {mode === 'login' ? (
                <>
                  <label className="field">
                    <span>Username, email or phone</span>
                    <div style={{ position: 'relative' }}>
                      <User
                        size={16}
                        style={{
                          position: 'absolute',
                          top: 15,
                          left: 14,
                          color: '#a985f5',
                          pointerEvents: 'none',
                        }}
                      />
                      <input
                        className="field-input"
                        style={{ paddingLeft: 38 }}
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="ada"
                        autoCapitalize="none"
                        autoComplete="username"
                      />
                    </div>
                  </label>
                  <label className="field">
                    <span>Password</span>
                    <div style={{ position: 'relative' }}>
                      <Lock
                        size={16}
                        style={{
                          position: 'absolute',
                          top: 15,
                          left: 14,
                          color: '#a985f5',
                          pointerEvents: 'none',
                        }}
                      />
                      <input
                        className="field-input"
                        style={{ paddingLeft: 38 }}
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        autoComplete="current-password"
                      />
                    </div>
                  </label>
                </>
              ) : (
                <label className="field">
                  <span>Password</span>
                  <div style={{ position: 'relative' }}>
                    <Lock
                      size={16}
                      style={{
                        position: 'absolute',
                        top: 15,
                        left: 14,
                        color: '#a985f5',
                        pointerEvents: 'none',
                      }}
                    />
                    <input
                      className="field-input"
                      style={{ paddingLeft: 38 }}
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      autoComplete="new-password"
                    />
                  </div>
                </label>
              )}

              {error && (
                <div
                  role="alert"
                  style={{
                    padding: '10px 12px',
                    marginBottom: 14,
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: '#b3261e',
                    background: '#fdecec',
                    borderRadius: 12,
                  }}
                >
                  {error}
                </div>
              )}

              <IonButton expand="block" type="submit" className="gist-button" disabled={loading}>
                {loading ? (
                  <IonSpinner name="crescent" style={{ width: 20, height: 20 }} />
                ) : (
                  <>
                    {mode === 'login' ? 'Sign in' : 'Create account'}
                    <ArrowRight size={17} style={{ marginLeft: 8 }} />
                  </>
                )}
              </IonButton>
            </form>

            {mode === 'login' && (
              <button
                type="button"
                onClick={fillDemo}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  width: '100%',
                  padding: '10px 0 0',
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#7c3aed',
                  background: 'transparent',
                  border: 0,
                }}
              >
                <Mail size={13} /> Use the demo account
              </button>
            )}
          </div>

          <p style={{ marginTop: 18, fontSize: 11.5, textAlign: 'center', color: '#a99fb8' }}>
            Your messages stay private. Media is optimized for low data.
          </p>
        </div>
      </IonContent>
    </IonPage>
  );
}
