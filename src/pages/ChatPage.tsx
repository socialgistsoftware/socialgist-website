import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  IonActionSheet,
  IonAlert,
  IonBackButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonModal,
  IonPage,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  attach,
  send,
} from 'ionicons/icons';
import {
  Check,
  CheckCheck,
  FileText,
  Info,
  Search,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api, ApiError, uploadMedia } from '../lib/api';
import { clockTime, dayLabel, durationLabel, formatBytes } from '../lib/format';
import type { ChatSummary, MediaDescriptor, Message } from '../lib/types';
import { useAuth } from '../state/AuthContext';
import { useSocket } from '../state/SocketContext';
import { useToast } from '../components/Toast';
import { Avatar } from '../components/Avatar';

const PAGE_SIZE = 40;

function typingLabel(chat: ChatSummary | null): string {
  if (!chat) return '';
  if (chat.type === 'private') {
    const other = chat.members[0];
    if (!other) return '';
    if (other.isOnline) return 'online';
    return other.lastSeenAt ? `last seen ${dayLabel(other.lastSeenAt)}` : 'offline';
  }
  return `${chat.memberCount} ${chat.type === 'channel' ? 'subscribers' : 'members'}`;
}

function mediaKind(file: File): 'photo' | 'video' | 'audio' | 'file' {
  if (file.type.startsWith('image/')) return 'photo';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  return 'file';
}

export function ChatPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { socket } = useSocket();
  const { toast } = useToast();
  const navigate = useNavigate();

  const contentRef = useRef<HTMLIonContentElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const typingTimer = useRef<number | null>(null);

  const [chat, setChat] = useState<ChatSummary | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<Message | null>(null);
  const [actionOpen, setActionOpen] = useState(false);
  const [forwardOpen, setForwardOpen] = useState(false);
  const [forwardTargets, setForwardTargets] = useState<ChatSummary[]>([]);
  const [editTarget, setEditTarget] = useState<Message | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  const scrollToBottom = useCallback((animated = true) => {
    window.setTimeout(() => {
      void contentRef.current?.scrollToBottom(animated ? 220 : 0);
    }, 60);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [details, page] = await Promise.all([
        api.get<ChatSummary>(`/chats/${id}`),
        api.get<{ messages: Message[]; nextCursor: string | null }>(
          `/chats/${id}/messages?limit=${PAGE_SIZE}`,
        ),
      ]);
      setChat(details);
      setMessages(page.messages);
      setNextCursor(page.nextCursor);
      const last = page.messages[page.messages.length - 1];
      if (last) {
        void api.post(`/chats/${id}/read`, { messageId: last.id }).catch(() => undefined);
      }
      scrollToBottom(false);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not open this chat.', 'error');
      navigate('/tabs/chats', { replace: true });
    } finally {
      setLoading(false);
    }
  }, [id, navigate, scrollToBottom, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    socket.emit('chat:join', { chatId: id });

    const onNew = (payload: { message: Message; chatId: string }) => {
      if (payload.chatId !== id) return;
      setMessages((current) =>
        current.some((message) => message.id === payload.message.id)
          ? current
          : [...current, payload.message],
      );
      if (payload.message.senderId !== user?.id) {
        void api.post(`/chats/${id}/read`, { messageId: payload.message.id }).catch(() => undefined);
      }
      scrollToBottom();
    };

    const onUpdated = (payload: { message: Message }) => {
      setMessages((current) =>
        current.map((message) => (message.id === payload.message.id ? payload.message : message)),
      );
    };

    const onDeleted = (payload: { messageId: string; chatId: string }) => {
      if (payload.chatId !== id) return;
      setMessages((current) =>
        current.map((message) =>
          message.id === payload.messageId ? { ...message, deleted: true, text: null } : message,
        ),
      );
    };

    const onTyping = (payload: {
      chatId: string;
      userId: string;
      username: string;
      isTyping: boolean;
    }) => {
      if (payload.chatId !== id || payload.userId === user?.id) return;
      setTypingUser(payload.isTyping ? payload.username : null);
    };

    const onPresence = (payload: { userId: string; isOnline: boolean; lastSeenAt: string | null }) => {
      setChat((current) => {
        if (!current) return current;
        return {
          ...current,
          members: current.members.map((member) =>
            member.id === payload.userId
              ? { ...member, isOnline: payload.isOnline, lastSeenAt: payload.lastSeenAt }
              : member,
          ),
        };
      });
    };

    socket.on('message:new', onNew);
    socket.on('message:updated', onUpdated);
    socket.on('message:deleted', onDeleted);
    socket.on('typing', onTyping);
    socket.on('presence:update', onPresence);

    return () => {
      socket.off('message:new', onNew);
      socket.off('message:updated', onUpdated);
      socket.off('message:deleted', onDeleted);
      socket.off('typing', onTyping);
      socket.off('presence:update', onPresence);
      if (typingTimer.current) window.clearTimeout(typingTimer.current);
    };
  }, [socket, id, user?.id, scrollToBottom]);

  const canPost = useMemo(() => {
    if (!chat) return false;
    if (chat.type !== 'channel') return true;
    return chat.role === 'admin' || chat.role === 'owner';
  }, [chat]);

  const appendMessage = (message: Message) => {
    setMessages((current) =>
      current.some((item) => item.id === message.id) ? current : [...current, message],
    );
    scrollToBottom();
  };

  const emitTyping = (isTyping: boolean) => {
    socket?.emit('typing', { chatId: id, isTyping });
  };

  const onTextChange = (value: string) => {
    setText(value);
    emitTyping(true);
    if (typingTimer.current) window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => emitTyping(false), 1_400);
  };

  const sendText = async () => {
    const value = text.trim();
    if (!value || sending || !canPost) return;
    setSending(true);
    try {
      const body: Record<string, unknown> = { type: 'text', text: value };
      if (replyTo) body.replyToId = replyTo.id;
      const created = await api.post<Message>(`/chats/${id}/messages`, body);
      appendMessage(created);
      setText('');
      setReplyTo(null);
      emitTyping(false);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Message failed to send.', 'error');
    } finally {
      setSending(false);
    }
  };

  const sendFile = async (file: File) => {
    const kind = mediaKind(file);
    const optimistic = URL.createObjectURL(file);
    setUploading(true);
    try {
      let descriptor: MediaDescriptor;
      try {
        descriptor = await uploadMedia(file, 'chat', id);
      } catch (err) {
        if (err instanceof ApiError && (err.status === 503 || err.code === 'STORAGE_NOT_CONFIGURED')) {
          toast('Media uploads are not configured yet. Add Cloudinary keys.', 'error');
          return;
        }
        throw err;
      }

      const body: Record<string, unknown> = {
        type: kind,
        mediaUrl: descriptor.mediaUrl,
        mediaPublicId: descriptor.mediaPublicId,
        mediaResourceType: descriptor.mediaResourceType,
        mediaFormat: descriptor.mediaFormat,
        thumbnailUrl: descriptor.thumbnailUrl ?? descriptor.mediaUrl,
        fileSize: descriptor.fileSize ?? file.size,
        duration: descriptor.duration,
        width: descriptor.width,
        height: descriptor.height,
      };
      if (replyTo) body.replyToId = replyTo.id;

      const created = await api.post<Message>(`/chats/${id}/messages`, body);
      appendMessage({ ...created, thumbnailUrl: created.thumbnailUrl ?? optimistic });
      setReplyTo(null);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const onPickFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void sendFile(file);
  };

  const loadOlder = async (event: CustomEvent) => {
    const target = event.target as HTMLIonInfiniteScrollElement;
    if (!nextCursor) {
      await target.complete();
      return;
    }
    try {
      const page = await api.get<{ messages: Message[]; nextCursor: string | null }>(
        `/chats/${id}/messages?before=${encodeURIComponent(nextCursor)}&limit=30`,
      );
      setMessages((current) => [...page.messages, ...current]);
      setNextCursor(page.nextCursor);
    } catch {
      /* keep silent, user can retry */
    } finally {
      await target.complete();
    }
  };

  const openActions = (message: Message) => {
    setActionMessage(message);
    setActionOpen(true);
  };

  const copyMessage = async (message: Message) => {
    if (!message.text) return;
    try {
      await navigator.clipboard.writeText(message.text);
      toast('Copied to clipboard', 'success');
    } catch {
      toast('Could not copy', 'error');
    }
  };

  const saveEdit = async (message: Message, value: string) => {
    try {
      const updated = await api.patch<Message>(`/messages/${message.id}`, { text: value });
      setMessages((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not edit the message.', 'error');
    } finally {
      setEditTarget(null);
    }
  };

  const removeMessage = async (message: Message) => {
    try {
      await api.delete(`/messages/${message.id}`);
      setMessages((current) =>
        current.map((item) =>
          item.id === message.id ? { ...item, deleted: true, text: null } : item,
        ),
      );
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not delete the message.', 'error');
    }
  };

  const toggleMute = async () => {
    if (!chat) return;
    const next = !chat.muted;
    setChat({ ...chat, muted: next });
    try {
      await api.post(`/chats/${chat.id}/mute`, { muted: next });
      toast(next ? 'Chat muted' : 'Chat unmuted', 'success');
    } catch {
      setChat({ ...chat, muted: !next });
    }
  };

  const loadForwardTargets = useCallback(async () => {
    try {
      const data = await api.get<ChatSummary[]>('/chats');
      setForwardTargets(data.filter((item) => item.id !== id));
    } catch {
      setForwardTargets([]);
    }
  }, [id]);

  const forwardTo = async (target: ChatSummary) => {
    const message = actionMessage;
    if (!message) return;
    try {
      const body: Record<string, unknown> = {
        type: message.type,
        text: message.text ?? undefined,
        mediaUrl: message.mediaUrl ?? undefined,
        mediaPublicId: message.mediaPublicId ?? undefined,
        mediaResourceType: message.mediaResourceType ?? undefined,
        mediaFormat: message.mediaFormat ?? undefined,
        thumbnailUrl: message.thumbnailUrl ?? undefined,
        fileSize: message.fileSize ?? undefined,
        duration: message.duration ?? undefined,
        width: message.width ?? undefined,
        height: message.height ?? undefined,
      };
      await api.post(`/chats/${target.id}/messages`, body);
      toast(`Forwarded to ${target.title}`, 'success');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not forward.', 'error');
    } finally {
      setForwardOpen(false);
      setActionOpen(false);
    }
  };

  const isMineMessage = (message: Message) => message.senderId === user?.id;

  const renderMedia = (message: Message) => {
    if (!message.mediaUrl && !message.thumbnailUrl) return null;

    if (message.type === 'photo') {
      return (
        <div className="bubble-media">
          <img
            src={message.thumbnailUrl ?? message.mediaUrl ?? ''}
            alt="Photo"
            loading="lazy"
            onClick={() => {
              const url = message.downloadUrl ?? message.mediaUrl;
              if (url) window.open(url, '_blank', 'noopener');
            }}
          />
        </div>
      );
    }

    if (message.type === 'video') {
      return (
        <div className="bubble-media">
          <video
            controls
            playsInline
            preload="metadata"
            poster={message.thumbnailUrl ?? undefined}
            src={message.downloadUrl ?? message.mediaUrl ?? undefined}
          />
        </div>
      );
    }

    if (message.type === 'audio') {
      return (
        <audio
          controls
          preload="metadata"
          src={message.downloadUrl ?? message.mediaUrl ?? undefined}
          style={{ width: 220, maxWidth: '100%', marginBottom: 4 }}
        />
      );
    }

    return (
      <a
        className="file-row"
        href={message.downloadUrl ?? message.mediaUrl ?? '#'}
        target="_blank"
        rel="noreferrer"
      >
        <span className="file-icon">
          <FileText size={18} />
        </span>
        <span>
          <strong style={{ display: 'block', fontSize: 13 }}>Attachment</strong>
          <span style={{ fontSize: 11, opacity: 0.75 }}>{formatBytes(message.fileSize)}</span>
        </span>
      </a>
    );
  };

  const actionButtons = useMemo(() => {
    const message = actionMessage;
    if (!message) return [];
    const mine = isMineMessage(message);
    const buttons: {
      text: string;
      icon?: string;
      role?: string;
      handler?: () => void;
    }[] = [
      {
        text: 'Reply',
        icon: 'arrow-undo-outline',
        handler: () => setReplyTo(message),
      },
    ];

    if (message.text) {
      buttons.push({
        text: 'Copy',
        icon: 'copy-outline',
        handler: () => void copyMessage(message),
      });
    }

    buttons.push({
      text: 'Forward',
      icon: 'arrow-redo-outline',
      handler: () => {
        setForwardOpen(true);
        void loadForwardTargets();
      },
    });

    if (mine && message.text && message.type === 'text') {
      buttons.push({
        text: 'Edit',
        icon: 'create-outline',
        handler: () => setEditTarget(message),
      });
    }

    if (mine || chat?.role === 'admin' || chat?.role === 'owner') {
      buttons.push({
        text: 'Delete',
        role: 'destructive',
        icon: 'trash-outline',
        handler: () => void removeMessage(message),
      });
    }

    buttons.push({ text: 'Cancel', role: 'cancel' });
    return buttons;
  }, [actionMessage, chat?.role]);

  return (
    <IonPage>
      <IonHeader translucent={false}>
        <IonToolbar className="gist-toolbar">
          <IonButtons slot="start">
            <IonBackButton defaultHref="/tabs/chats" text="" />
          </IonButtons>
          <IonTitle style={{ paddingInline: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              {chat && (
                <Avatar
                  name={chat.title}
                  photoUrl={chat.photoUrl}
                  size={34}
                  online={chat.type === 'private' ? chat.members[0]?.isOnline : undefined}
                />
              )}
              <div style={{ minWidth: 0 }}>
                <div className="ellipsis" style={{ fontSize: 15, fontWeight: 750 }}>
                  {chat?.title ?? 'Chat'}
                </div>
                <div
                  className="ellipsis"
                  style={{ fontSize: 10.5, fontWeight: 500, color: 'rgba(255,255,255,.76)' }}
                >
                  {typingUser ? `${typingUser} is typing…` : typingLabel(chat)}
                </div>
              </div>
            </div>
          </IonTitle>
          <IonButtons slot="end">
            <button
              type="button"
              onClick={() => void toggleMute()}
              aria-label={chat?.muted ? 'Unmute' : 'Mute'}
              style={headerIconStyle}
            >
              {chat?.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              aria-label="Chat info"
              style={headerIconStyle}
            >
              <Info size={18} />
            </button>
          </IonButtons>
        </IonToolbar>
      </IonHeader>

      <IonContent ref={contentRef} className="chat-content">
        <IonInfiniteScroll position="top" disabled={!nextCursor} onIonInfinite={loadOlder}>
          <IonInfiniteScrollContent loadingSpinner="crescent" />
        </IonInfiniteScroll>

        {loading ? (
          <div style={{ display: 'grid', placeItems: 'center', padding: 60 }}>
            <IonSpinner name="crescent" />
          </div>
        ) : (
          <div className="chat-wallpaper">
            {messages.length === 0 && (
              <div className="empty-state">
                <div className="halo">
                  <Search size={26} />
                </div>
                <h3>No messages yet</h3>
                <p>Send the first message to start the conversation.</p>
              </div>
            )}

            {messages.map((message, index) => {
              const previous = messages[index - 1];
              const showDay =
                !previous ||
                new Date(previous.createdAt).toDateString() !==
                  new Date(message.createdAt).toDateString();
              const mine = isMineMessage(message);
              const system = message.type === 'system';

              return (
                <Fragment key={message.id}>
                  {showDay && <div className="chat-day-divider">{dayLabel(message.createdAt)}</div>}
                  <div
                    className={`chat-bubble ${system ? 'system' : mine ? 'mine' : 'theirs'} ${
                      message.deleted ? 'deleted' : ''
                    } animate-rise`}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      openActions(message);
                    }}
                    onClick={() => {
                      if (system) return;
                      openActions(message);
                    }}
                  >
                    {!mine && !system && chat?.type !== 'private' && (
                      <div className="sender-name">{message.sender.name}</div>
                    )}

                    {message.replyTo && !system && (
                      <div className="reply-strip">
                        <strong>{message.replyTo.senderName}</strong>
                        <div className="ellipsis">
                          {message.replyTo.deleted
                            ? 'Message deleted'
                            : message.replyTo.text || message.replyTo.type}
                        </div>
                      </div>
                    )}

                    {message.deleted ? (
                      <em>This message was deleted</em>
                    ) : (
                      <>
                        {renderMedia(message)}
                        {message.text && (
                          <div style={{ whiteSpace: 'pre-wrap' }}>{message.text}</div>
                        )}
                        {message.type === 'audio' && message.duration ? (
                          <div style={{ fontSize: 10, opacity: 0.7 }}>
                            {durationLabel(message.duration)}
                          </div>
                        ) : null}
                      </>
                    )}

                    {!system && (
                      <div className="bubble-meta">
                        <span>{clockTime(message.createdAt)}</span>
                        {mine &&
                          (message.status === 'read' ? (
                            <CheckCheck size={13} color="#7dd3fc" />
                          ) : message.status === 'delivered' ? (
                            <CheckCheck size={13} />
                          ) : (
                            <Check size={13} />
                          ))}
                      </div>
                    )}
                  </div>
                </Fragment>
              );
            })}
            <div style={{ height: 6 }} />
          </div>
        )}
      </IonContent>

      <IonFooter className="ion-no-border" style={{ background: 'transparent' }}>
        {replyTo && (
          <div className="reply-bar">
            <div className="grow">
              <div style={{ fontSize: 11, fontWeight: 800, color: '#6d28d9' }}>
                Replying to {replyTo.sender.name}
              </div>
              <div className="ellipsis" style={{ fontSize: 12, color: '#6b6279' }}>
                {replyTo.text || replyTo.type}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Cancel reply"
              style={{
                border: 0,
                background: 'transparent',
                color: '#8b8299',
                fontSize: 18,
              }}
            >
              ×
            </button>
          </div>
        )}

        {typingUser && <div className="typing-note">{typingUser} is typing…</div>}

        {canPost ? (
          <div className="composer-bar">
            <input
              ref={fileRef}
              type="file"
              hidden
              accept="image/*,video/*,audio/*,application/*"
              onChange={onPickFile}
            />
            <button
              type="button"
              className="composer-attach"
              onClick={() => fileRef.current?.click()}
              aria-label="Attach media"
              disabled={uploading}
            >
              {uploading ? <IonSpinner name="crescent" style={{ width: 18, height: 18 }} /> : <IonIcon icon={attach} />}
            </button>
            <div className="composer-input">
              <textarea
                rows={1}
                value={text}
                onChange={(event) => onTextChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void sendText();
                  }
                }}
                placeholder={replyTo ? 'Reply…' : 'Message'}
              />
            </div>
            <button
              type="button"
              className="composer-send"
              onClick={() => void sendText()}
              disabled={!text.trim() || sending}
              aria-label="Send message"
            >
              {sending ? <IonSpinner name="crescent" style={{ width: 18, height: 18, color: '#fff' }} /> : <IonIcon icon={send} />}
            </button>
          </div>
        ) : (
          <div
            style={{
              padding: '14px 16px calc(16px + env(safe-area-inset-bottom))',
              fontSize: 12.5,
              textAlign: 'center',
              color: '#8b8299',
              background: '#ffffff',
              borderTop: '1px solid #ece5f7',
            }}
          >
            Only channel admins can post here.
          </div>
        )}
      </IonFooter>

      <IonActionSheet
        isOpen={actionOpen}
        onDidDismiss={() => setActionOpen(false)}
        header={actionMessage?.sender.name}
        buttons={actionButtons}
      />

      <IonAlert
        isOpen={Boolean(editTarget)}
        header="Edit message"
        inputs={[{ name: 'text', type: 'textarea', value: editTarget?.text ?? '' }]}
        buttons={[
          { text: 'Cancel', role: 'cancel', handler: () => setEditTarget(null) },
          {
            text: 'Save',
            handler: (data: { text?: string }) => {
              const value = data.text?.trim();
              if (value && editTarget) void saveEdit(editTarget, value);
              else setEditTarget(null);
            },
          },
        ]}
        onDidDismiss={() => setEditTarget(null)}
      />

      <IonModal
        isOpen={forwardOpen}
        onDidDismiss={() => setForwardOpen(false)}
        className="gist-modal"
      >
        <IonHeader>
          <IonToolbar className="gist-toolbar">
            <IonTitle>Forward to</IonTitle>
            <IonButtons slot="end">
              <button
                type="button"
                onClick={() => setForwardOpen(false)}
                style={headerIconStyle}
                aria-label="Close"
              >
                ×
              </button>
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent>
          {forwardTargets.map((target) => (
            <button
              key={target.id}
              type="button"
              className="chat-row"
              onClick={() => void forwardTo(target)}
            >
              <Avatar name={target.title} photoUrl={target.photoUrl} size={46} />
              <div className="chat-main">
                <div className="chat-title">{target.title}</div>
                <div className="chat-preview">
                  {target.type === 'channel' ? 'Channel' : target.type === 'group' ? 'Group' : 'Chat'}
                </div>
              </div>
            </button>
          ))}
          {forwardTargets.length === 0 && (
            <div className="empty-state">
              <h3>No other chats</h3>
              <p>Start another conversation to forward messages.</p>
            </div>
          )}
        </IonContent>
      </IonModal>

      <IonModal isOpen={infoOpen} onDidDismiss={() => setInfoOpen(false)} className="gist-modal">
        <IonHeader>
          <IonToolbar className="gist-toolbar">
            <IonTitle>Chat info</IonTitle>
            <IonButtons slot="end">
              <button
                type="button"
                onClick={() => setInfoOpen(false)}
                style={headerIconStyle}
                aria-label="Close"
              >
                ×
              </button>
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent>
          {chat && (
            <div style={{ padding: 20, textAlign: 'center' }}>
              <Avatar name={chat.title} photoUrl={chat.photoUrl} size={92} />
              <h2 style={{ margin: '12px 0 4px', fontSize: 20, fontWeight: 800 }}>{chat.title}</h2>
              <p style={{ margin: 0, fontSize: 12.5, color: '#8b8299' }}>
                {chat.type === 'private' ? 'Direct chat' : typingLabel(chat)}
              </p>
              {chat.description && (
                <p style={{ margin: '10px auto 0', maxWidth: 300, fontSize: 13, color: '#6b6279' }}>
                  {chat.description}
                </p>
              )}
            </div>
          )}
          <div className="section-title" style={{ padding: '0 18px' }}>
            {chat?.type === 'private' ? 'Profile' : 'Members'}
          </div>
          {chat?.members.map((member) => (
            <div key={member.id} className="user-row">
              <Avatar
                name={member.name}
                photoUrl={member.profilePhotoUrl}
                size={42}
                online={member.isOnline}
              />
              <div className="grow">
                <div style={{ fontSize: 14, fontWeight: 700 }}>{member.name}</div>
                <div style={{ fontSize: 12, color: '#8b8299' }}>
                  @{member.username}
                  {member.role !== 'member' ? ` · ${member.role}` : ''}
                </div>
              </div>
            </div>
          ))}
          <div style={{ height: 24 }} />
        </IonContent>
      </IonModal>
    </IonPage>
  );
}

const headerIconStyle = {
  display: 'grid',
  placeItems: 'center',
  width: 36,
  height: 36,
  color: '#ffffff',
  background: 'rgba(255,255,255,0.16)',
  border: 'none',
  borderRadius: 11,
  marginLeft: 4,
  fontSize: 22,
  lineHeight: 1,
} as const;
