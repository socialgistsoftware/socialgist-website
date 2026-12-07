import { useCallback, useMemo, useState } from 'react';
import {
  IonContent,
  IonHeader,
  IonPage,
  IonSearchbar,
  IonSpinner,
  IonTitle,
  IonToolbar,
  useIonViewWillEnter,
} from '@ionic/react';
import { useNavigate } from 'react-router-dom';
import { Compass, Megaphone, Plus } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { timeAgo } from '../lib/format';
import type { ChatSummary } from '../lib/types';
import { useToast } from '../components/Toast';
import { Avatar } from '../components/Avatar';

export function ChannelsPage() {
  const { toast } = useToast();
  const navigate = useNavigate();

  const [channels, setChannels] = useState<ChatSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);

  const load = useCallback(async () => {
    try {
      const chats = await api.get<ChatSummary[]>('/chats?limit=100');
      setChannels(chats.filter((chat) => chat.type === 'channel'));
    } catch (err) {
      if (err instanceof ApiError && err.status !== 401) toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useIonViewWillEnter(() => {
    void load();
  });

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return channels;
    return channels.filter(
      (chat) =>
        chat.title.toLowerCase().includes(needle) ||
        (chat.description ?? '').toLowerCase().includes(needle),
    );
  }, [channels, query]);

  return (
    <IonPage>
      <IonHeader translucent={false}>
        <IonToolbar className="gist-toolbar">
          <IonTitle>Channels</IonTitle>
          <div slot="end" style={{ display: 'flex', gap: 6, paddingRight: 10 }}>
            <button
              type="button"
              onClick={() => setSearching((value) => !value)}
              aria-label="Search channels"
              style={headerIconStyle}
            >
              <Compass size={19} />
            </button>
            <button
              type="button"
              onClick={() => navigate('/new?mode=channel')}
              aria-label="Create channel"
              style={headerIconStyle}
            >
              <Plus size={19} />
            </button>
          </div>
        </IonToolbar>
        {searching && (
          <IonToolbar className="gist-toolbar" style={{ minHeight: 54 }}>
            <IonSearchbar
              className="gist-search"
              value={query}
              onIonInput={(event) => setQuery(event.detail.value ?? '')}
              placeholder="Search channels"
              debounce={150}
            />
          </IonToolbar>
        )}
      </IonHeader>

      <IonContent className="gist-content">
        {loading ? (
          <div style={{ display: 'grid', placeItems: 'center', padding: 60 }}>
            <IonSpinner name="crescent" />
          </div>
        ) : (
          <div style={{ padding: 14 }}>
            <button
              type="button"
              onClick={() => navigate('/new?mode=channel')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                width: '100%',
                padding: 14,
                textAlign: 'left',
                background: 'linear-gradient(135deg,#efe9ff,#ffffff)',
                border: '1px solid #e2d6ff',
                borderRadius: 18,
              }}
            >
              <span
                style={{
                  display: 'grid',
                  placeItems: 'center',
                  width: 46,
                  height: 46,
                  color: '#ffffff',
                  background: 'linear-gradient(135deg,#8b5cf6,#c026d3)',
                  borderRadius: 14,
                }}
              >
                <Megaphone size={21} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14.5, fontWeight: 750, color: '#211a2e' }}>
                  Create a channel
                </span>
                <span style={{ display: 'block', marginTop: 2, fontSize: 12, color: '#8b8299' }}>
                  Broadcast updates to your subscribers
                </span>
              </span>
              <Plus size={18} color="#7c3aed" />
            </button>

            <div className="section-title" style={{ padding: '0 4px' }}>
              Your channels
            </div>

            {visible.length === 0 ? (
              <div className="empty-state">
                <div className="halo">
                  <Megaphone size={28} />
                </div>
                <h3>{query ? 'No channels found' : 'No channels yet'}</h3>
                <p>
                  {query
                    ? 'Try a different name.'
                    : 'Channels you join or create will show up here.'}
                </p>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                {visible.map((channel) => (
                  <button
                    key={channel.id}
                    type="button"
                    className="channel-card"
                    onClick={() => navigate(`/chats/${channel.id}`)}
                  >
                    <Avatar
                      name={channel.title}
                      photoUrl={channel.photoUrl}
                      size={50}
                    />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <h3 className="ellipsis" style={{ flex: 1 }}>
                          {channel.title}
                        </h3>
                        {channel.lastMessageAt && (
                          <span style={{ fontSize: 10.5, color: '#8b8299' }}>
                            {timeAgo(channel.lastMessageAt)}
                          </span>
                        )}
                      </span>
                      <p className="ellipsis">
                        {channel.lastMessage?.preview ||
                          channel.description ||
                          'No updates yet'}
                      </p>
                      <span
                        style={{
                          display: 'block',
                          marginTop: 4,
                          fontSize: 11,
                          color: '#a99fb8',
                        }}
                      >
                        {channel.memberCount} subscriber
                        {channel.memberCount === 1 ? '' : 's'}
                        {channel.role !== 'member' ? ` · ${channel.role}` : ''}
                      </span>
                    </span>
                    {channel.unreadCount > 0 && (
                      <span className="unread-pill">
                        {channel.unreadCount > 99 ? '99+' : channel.unreadCount}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
            <div style={{ height: 20 }} />
          </div>
        )}
      </IonContent>
    </IonPage>
  );
}

const headerIconStyle = {
  display: 'grid',
  placeItems: 'center',
  width: 38,
  height: 38,
  color: '#ffffff',
  background: 'rgba(255,255,255,0.16)',
  border: 'none',
  borderRadius: 12,
} as const;
