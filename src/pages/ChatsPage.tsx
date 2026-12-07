import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IonButtons,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonPage,
  IonRefresher,
  IonRefresherContent,
  IonSearchbar,
  IonTitle,
  IonToolbar,
  useIonViewWillEnter,
  type RefresherEventDetail,
} from '@ionic/react';
import { useNavigate } from 'react-router-dom';
import { add, notificationsOutline } from 'ionicons/icons';
import { BellOff, Megaphone, MessageCircle, Search, Users2 } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { readChats, writeChats } from '../lib/localdb';
import { timeAgo } from '../lib/format';
import type { ChatSummary, Message } from '../lib/types';
import { useAuth } from '../state/AuthContext';
import { useSocket } from '../state/SocketContext';
import { useToast } from '../components/Toast';
import { Avatar } from '../components/Avatar';
import { NotificationsSheet } from '../components/NotificationsSheet';

function previewText(chat: ChatSummary): string {
  const last = chat.lastMessage;
  if (!last) return chat.type === 'channel' ? 'Channel created' : 'Say hello 👋';
  if (last.deleted) return 'Message deleted';
  switch (last.type) {
    case 'photo':
      return 'Photo';
    case 'video':
      return 'Video';
    case 'audio':
      return 'Voice note';
    case 'file':
      return 'File';
    default:
      return last.preview || last.text || '';
  }
}

function livePreview(message: Message): string {
  if (message.deleted) return 'Message deleted';
  switch (message.type) {
    case 'photo':
      return 'Photo';
    case 'video':
      return 'Video';
    case 'audio':
      return 'Voice note';
    case 'file':
      return 'File';
    default:
      return message.text ?? '';
  }
}

export function ChatsPage() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const load = useCallback(async () => {
    // Show the offline copy instantly, then reconcile with the server.
    if (user?.id) {
      const cached = await readChats(user.id);
      if (cached?.length) {
        setChats(cached);
        setLoading(false);
      }
    }

    try {
      const data = await api.get<ChatSummary[]>('/chats');
      setChats(data);
      if (user?.id) void writeChats(user.id, data);
    } catch (err) {
      if (err instanceof ApiError && err.status !== 401) toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast, user?.id]);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await api.get<{ unreadCount: number }>('/notifications?limit=1');
      setUnreadNotifications(data.unreadCount);
    } catch {
      /* non-critical */
    }
  }, []);

  useIonViewWillEnter(() => {
    void load();
    void loadNotifications();
  });

  useEffect(() => {
    if (!socket) return;

    const onNewMessage = (payload: { message: Message; chatId: string }) => {
      setChats((current) => {
        const index = current.findIndex((chat) => chat.id === payload.chatId);
        if (index === -1) {
          void load();
          return current;
        }
        const chat = current[index];
        const fromMe = payload.message.senderId === user?.id;
        const preview = livePreview(payload.message);
        const next = [...current];
        next[index] = {
          ...chat,
          lastMessageAt: payload.message.createdAt,
          unreadCount: fromMe ? chat.unreadCount : chat.unreadCount + 1,
          lastMessage: {
            id: payload.message.id,
            type: payload.message.type,
            text: payload.message.text,
            preview,
            senderId: payload.message.senderId,
            createdAt: payload.message.createdAt,
            deleted: payload.message.deleted,
          },
        };
        next.sort(
          (a, b) =>
            new Date(b.lastMessageAt ?? b.createdAt).getTime() -
            new Date(a.lastMessageAt ?? a.createdAt).getTime(),
        );
        if (user?.id) void writeChats(user.id, next);
        return next;
      });
    };

    socket.on('message:new', onNewMessage);
    return () => {
      socket.off('message:new', onNewMessage);
    };
  }, [socket, user?.id, load]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return chats;
    return chats.filter(
      (chat) =>
        chat.title.toLowerCase().includes(needle) ||
        chat.members.some(
          (member) =>
            member.name.toLowerCase().includes(needle) ||
            member.username.toLowerCase().includes(needle),
        ),
    );
  }, [chats, query]);

  const refresh = async (event: CustomEvent<RefresherEventDetail>) => {
    await Promise.all([load(), loadNotifications()]);
    event.detail.complete();
  };

  return (
    <IonPage>
      <IonHeader translucent={false}>
        <IonToolbar className="gist-toolbar">
          <IonTitle>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <img
                src="/brand-icon-round.png"
                alt=""
                style={{ width: 26, height: 26, borderRadius: '50%', flex: 'none' }}
              />
              <span>SocialGist</span>
            </div>
          </IonTitle>
          <IonButtons slot="end">
            <button
              type="button"
              className="icon-btn"
              aria-label="Search"
              onClick={() => setSearching((value) => !value)}
              style={iconButtonStyle}
            >
              <Search size={19} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Notifications"
              onClick={() => setNotificationsOpen(true)}
              style={{ ...iconButtonStyle, position: 'relative' }}
            >
              <IonIcon icon={notificationsOutline} style={{ fontSize: 22 }} />
              {unreadNotifications > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: 4,
                    right: 4,
                    width: 7,
                    height: 7,
                    background: '#f472b6',
                    border: '1.5px solid #7c3aed',
                    borderRadius: 99,
                  }}
                />
              )}
            </button>
          </IonButtons>
        </IonToolbar>
        {searching && (
          <IonToolbar className="gist-toolbar" style={{ minHeight: 54 }}>
            <IonSearchbar
              className="gist-search"
              value={query}
              onIonInput={(event) => setQuery(event.detail.value ?? '')}
              placeholder="Search chats"
              debounce={150}
            />
          </IonToolbar>
        )}
      </IonHeader>

      <IonContent className="gist-content">
        <IonRefresher slot="fixed" onIonRefresh={refresh}>
          <IonRefresherContent pullingText="Pull to refresh" refreshingSpinner="crescent" />
        </IonRefresher>

        {loading ? (
          <div style={{ padding: 16, display: 'grid', gap: 12 }}>
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <div className="skeleton" style={{ width: 52, height: 52, borderRadius: 99 }} />
                <div style={{ flex: 1, display: 'grid', gap: 7 }}>
                  <div className="skeleton" style={{ width: '46%', height: 12 }} />
                  <div className="skeleton" style={{ width: '72%', height: 10 }} />
                </div>
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="empty-state">
            <div className="halo">
              <MessageCircle size={30} />
            </div>
            <h3>{query ? 'No chats found' : 'No chats yet'}</h3>
            <p>
              {query
                ? 'Try a different name or username.'
                : 'Start a conversation with a friend, or create a group to get going.'}
            </p>
          </div>
        ) : (
          <div>
            {visible.map((chat) => {
              const preview = previewText(chat);
              const mine = chat.lastMessage?.senderId === user?.id;
              return (
                <button
                  key={chat.id}
                  type="button"
                  className="chat-row"
                  onClick={() => navigate(`/chats/${chat.id}`)}
                >
                  <Avatar
                    name={chat.title}
                    photoUrl={chat.photoUrl}
                    size={52}
                    online={chat.type === 'private' ? chat.members[0]?.isOnline : undefined}
                  />
                  <div className="chat-main">
                    <div className="chat-top">
                      <span className="chat-title">
                        {chat.title}
                        {chat.type === 'group' && (
                          <Users2
                            size={13}
                            style={{ marginLeft: 6, color: '#a985f5', verticalAlign: '-1px' }}
                          />
                        )}
                        {chat.type === 'channel' && (
                          <Megaphone
                            size={13}
                            style={{ marginLeft: 6, color: '#a985f5', verticalAlign: '-1px' }}
                          />
                        )}
                      </span>
                      <span className={`chat-time ${chat.unreadCount > 0 ? 'unread' : ''}`}>
                        {timeAgo(chat.lastMessageAt)}
                      </span>
                    </div>
                    <div className="chat-preview">
                      {chat.lastMessage?.deleted && <BellOff size={12} />}
                      <span className="ellipsis">
                        {mine && !chat.lastMessage?.deleted ? 'You: ' : ''}
                        {preview}
                      </span>
                    </div>
                  </div>
                  <div className="chat-side">
                    {chat.unreadCount > 0 ? (
                      <span className="unread-pill">
                        {chat.unreadCount > 99 ? '99+' : chat.unreadCount}
                      </span>
                    ) : (
                      <span style={{ height: 20 }} />
                    )}
                    {chat.muted && <BellOff size={13} color="#b3aac0" />}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div style={{ height: 84 }} />
        <IonFab vertical="bottom" horizontal="end" slot="fixed">
          <IonFabButton className="gist-fab" routerLink="/new" aria-label="New chat">
            <IonIcon icon={add} />
          </IonFabButton>
        </IonFab>
      </IonContent>

      <NotificationsSheet
        isOpen={notificationsOpen}
        onClose={() => {
          setNotificationsOpen(false);
          setUnreadNotifications(0);
        }}
      />
    </IonPage>
  );
}

const iconButtonStyle = {
  display: 'grid',
  placeItems: 'center',
  width: 38,
  height: 38,
  color: '#ffffff',
  background: 'rgba(255,255,255,0.16)',
  border: 'none',
  borderRadius: 12,
  marginLeft: 4,
} as const;
