import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonPage,
  IonSearchbar,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, Megaphone, MessageCircle, UserPlus, Users2 } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { ChatSummary, User } from '../lib/types';
import { useToast } from '../components/Toast';
import { Avatar } from '../components/Avatar';

type Mode = 'chat' | 'group' | 'channel';

const MODES: { id: Mode; label: string; icon: typeof MessageCircle }[] = [
  { id: 'chat', label: 'Chat', icon: MessageCircle },
  { id: 'group', label: 'Group', icon: Users2 },
  { id: 'channel', label: 'Channel', icon: Megaphone },
];

export function NewChatPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();

  const initialMode = useMemo<Mode>(() => {
    const mode = new URLSearchParams(location.search).get('mode');
    return mode === 'group' || mode === 'channel' ? mode : 'chat';
  }, [location.search]);

  const [mode, setMode] = useState<Mode>(initialMode);
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => setMode(initialMode), [initialMode]);

  const load = useCallback(async (needle: string) => {
    setLoading(true);
    try {
      const suffix = needle.trim() ? `?q=${encodeURIComponent(needle.trim())}` : '';
      setPeople(await api.get<User[]>(`/users/contacts${suffix}`));
    } catch (err) {
      if (err instanceof ApiError && err.status !== 401) toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    const handle = window.setTimeout(() => void load(query), query.trim() ? 220 : 0);
    return () => window.clearTimeout(handle);
  }, [query, load]);

  const startChat = async (user: User) => {
    setBusyId(user.id);
    try {
      const chat = await api.post<ChatSummary>('/chats/private', { userId: user.id });
      navigate(`/chats/${chat.id}`, { replace: true });
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not start the chat.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const toggleSelected = (user: User) => {
    setSelected((current) =>
      current.includes(user.id)
        ? current.filter((id) => id !== user.id)
        : [...current, user.id],
    );
  };

  const onPersonTap = (user: User) => {
    if (mode === 'chat') void startChat(user);
    else toggleSelected(user);
  };

  const createConversation = async () => {
    if (!title.trim()) {
      toast(mode === 'channel' ? 'Give your channel a name.' : 'Give your group a name.', 'error');
      return;
    }
    setCreating(true);
    try {
      const path = mode === 'channel' ? '/chats/channels' : '/chats/groups';
      const chat = await api.post<ChatSummary>(path, {
        title: title.trim(),
        description: description.trim() || undefined,
        memberIds: selected,
      });
      toast(mode === 'channel' ? 'Channel created' : 'Group created', 'success');
      navigate(`/chats/${chat.id}`, { replace: true });
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not create it.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const heading =
    mode === 'chat' ? 'New chat' : mode === 'group' ? 'New group' : 'New channel';

  return (
    <IonPage>
      <IonHeader translucent={false}>
        <IonToolbar className="gist-toolbar">
          <IonButtons slot="start">
            <IonBackButton defaultHref="/tabs/chats" text="" />
          </IonButtons>
          <IonTitle>{heading}</IonTitle>
        </IonToolbar>
        <IonToolbar className="gist-toolbar" style={{ minHeight: 54 }}>
          <IonSearchbar
            className="gist-search"
            value={query}
            onIonInput={(event) => setQuery(event.detail.value ?? '')}
            placeholder="Search name or @username"
            debounce={120}
          />
        </IonToolbar>
      </IonHeader>

      <IonContent className="gist-content">
        <div style={{ padding: '14px 16px 6px' }}>
          <div className="gist-segment" style={{ display: 'flex', gap: 4, padding: 4 }}>
            {MODES.map((item) => {
              const Icon = item.icon;
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  style={{
                    display: 'flex',
                    flex: 1,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                    padding: '9px 0',
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: active ? '#5b21b6' : '#8b8299',
                    background: active ? '#ffffff' : 'transparent',
                    border: 0,
                    borderRadius: 10,
                    boxShadow: active ? '0 2px 8px rgba(109,40,217,0.12)' : 'none',
                    transition: 'all .16s ease',
                  }}
                >
                  <Icon size={14} />
                  {item.label}
                </button>
              );
            })}
          </div>

          {mode !== 'chat' && (
            <div className="card" style={{ padding: 14 }}>
              <label className="field" style={{ marginBottom: 10 }}>
                <span>{mode === 'channel' ? 'Channel name' : 'Group name'}</span>
                <input
                  className="field-input"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder={mode === 'channel' ? 'Product updates' : 'Weekend plans'}
                  maxLength={100}
                />
              </label>
              <label className="field" style={{ marginBottom: 0 }}>
                <span>Description (optional)</span>
                <input
                  className="field-input"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="What is this about?"
                  maxLength={500}
                />
              </label>
            </div>
          )}
        </div>

        <div className="section-title" style={{ padding: '0 18px' }}>
          {query.trim() ? 'Search results' : 'Contacts'}
          {mode !== 'chat' && selected.length > 0 && (
            <span style={{ color: '#7c3aed', textTransform: 'none' }}>
              {selected.length} selected
            </span>
          )}
        </div>

        {loading ? (
          <div style={{ display: 'grid', placeItems: 'center', padding: 40 }}>
            <IonSpinner name="crescent" />
          </div>
        ) : people.length === 0 ? (
          <div className="empty-state">
            <div className="halo">
              <UserPlus size={28} />
            </div>
            <h3>{query.trim() ? 'No one found' : 'No contacts yet'}</h3>
            <p>
              {query.trim()
                ? 'Check the spelling or try their @username.'
                : 'New here? Search a name or @username above to add your first contact.'}
            </p>
          </div>
        ) : (
          <div>
            {people.map((person) => {
              const isSelected = selected.includes(person.id);
              return (
                <button
                  key={person.id}
                  type="button"
                  className={`user-row ${isSelected ? 'selected' : ''}`}
                  onClick={() => onPersonTap(person)}
                  disabled={busyId === person.id}
                >
                  <Avatar
                    name={person.name}
                    photoUrl={person.profilePhotoUrl}
                    size={46}
                    online={person.isOnline}
                  />
                  <div className="grow">
                    <div style={{ fontSize: 14.5, fontWeight: 700 }}>{person.name}</div>
                    <div style={{ fontSize: 12, color: '#8b8299' }}>
                      @{person.username}
                      {person.bio ? ` · ${person.bio}` : ''}
                    </div>
                  </div>
                  {mode !== 'chat' &&
                    (isSelected ? (
                      <span className="check">
                        <Check size={13} />
                      </span>
                    ) : (
                      <span className="check empty" />
                    ))}
                  {mode === 'chat' && busyId === person.id && (
                    <IonSpinner name="crescent" style={{ width: 18, height: 18 }} />
                  )}
                </button>
              );
            })}
          </div>
        )}

        <div style={{ height: mode === 'chat' ? 24 : 90 }} />
      </IonContent>

      {mode !== 'chat' && (
        <IonFooter className="ion-no-border">
          <div
            style={{
              padding: '12px 16px calc(14px + env(safe-area-inset-bottom))',
              background: '#ffffff',
              borderTop: '1px solid #ece5f7',
            }}
          >
            <button
              type="button"
              onClick={() => void createConversation()}
              disabled={creating}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                width: '100%',
                height: 48,
                fontSize: 14,
                fontWeight: 700,
                color: '#ffffff',
                background: creating
                  ? '#c9b2fb'
                  : 'linear-gradient(135deg,#8b5cf6,#7c3aed)',
                border: 0,
                borderRadius: 14,
                boxShadow: '0 12px 24px rgba(109,40,217,.26)',
              }}
            >
              {creating
                ? 'Creating…'
                : mode === 'channel'
                  ? 'Create channel'
                  : 'Create group'}
            </button>
          </div>
        </IonFooter>
      )}
    </IonPage>
  );
}
