import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  IonActionSheet,
  IonAlert,
  IonBackButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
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
  Camera,
  Check,
  CheckCheck,
  FileText,
  Image as ImageIcon,
  Info,
  Mic,
  Music,
  Paperclip,
  Search,
  SendHorizontal,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api, ApiError, uploadMedia } from '../lib/api';
import { clockTime, dayLabel, durationLabel } from '../lib/format';
import { readMessages, upsertMessage, writeMessages } from '../lib/localdb';
import type { ChatSummary, MediaDescriptor, Message } from '../lib/types';
import { useAuth } from '../state/AuthContext';
import { useSocket } from '../state/SocketContext';
import { useToast } from '../components/Toast';
import { Avatar } from '../components/Avatar';
import { MessageMedia } from '../components/MessageMedia';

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

function audioExtension(type: string): string {
  if (type.includes('mp4')) return 'm4a';
  if (type.includes('ogg')) return 'ogg';
  if (type.includes('aac')) return 'aac';
  return 'webm';
}

function mergeMessages(first: Message[], second: Message[]): Message[] {
  const byId = new Map<string, Message>();
  for (const message of first) byId.set(message.id, message);
  for (const message of second) byId.set(message.id, message);
  return [...byId.values()].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

export function ChatPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { socket } = useSocket();
  const { toast } = useToast();
  const navigate = useNavigate();

  const contentRef = useRef<HTMLIonContentElement | null>(null);
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const docRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const recordStartRef = useRef(0);
  const recordTimerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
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
  const [attachOpen, setAttachOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const scrollToBottom = useCallback((animated = true) => {
    window.setTimeout(() => {
      void contentRef.current?.scrollToBottom(animated ? 220 : 0);
    }, 60);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);

    // Paint the saved conversation immediately (works with no connection).
    const cached = user?.id ? await readMessages(user.id, id) : [];
    if (cached.length) {
      setMessages(cached);
      setLoading(false);
      scrollToBottom(false);
    }

    try {
      const [details, page] = await Promise.all([
        api.get<ChatSummary>(`/chats/${id}`),
        api.get<{ messages: Message[]; nextCursor: string | null }>(
          `/chats/${id}/messages?limit=${PAGE_SIZE}`,
        ),
      ]);
      setChat(details);
      setMessages((current) => mergeMessages(current, page.messages));
      setNextCursor(page.nextCursor);
      if (user?.id) void writeMessages(user.id, id, page.messages);
      const last = page.messages[page.messages.length - 1];
      if (last) {
        void api.post(`/chats/${id}/read`, { messageId: last.id }).catch(() => undefined);
      }
      scrollToBottom(false);
    } catch (err) {
      if (cached.length) {
        // Offline: keep showing the saved messages instead of kicking the
        // user back to the chat list.
        toast('You are offline — showing saved messages.', 'error');
      } else {
        toast(err instanceof ApiError ? err.message : 'Could not open this chat.', 'error');
        navigate('/tabs/chats', { replace: true });
      }
    } finally {
      setLoading(false);
    }
  }, [id, navigate, scrollToBottom, toast, user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Grow the composer like WhatsApp's field, up to a comfortable limit.
  useEffect(() => {
    const field = textRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, 120)}px`;
  }, [text]);

  useEffect(
    () => () => {
      if (typingTimer.current) window.clearTimeout(typingTimer.current);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      cancelledRef.current = true;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') recorder.stop();
    },
    [],
  );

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
      if (user?.id) void upsertMessage(user.id, payload.message);
      if (payload.message.senderId !== user?.id) {
        void api.post(`/chats/${id}/read`, { messageId: payload.message.id }).catch(() => undefined);
      }
      scrollToBottom();
    };

    const onUpdated = (payload: { message: Message }) => {
      setMessages((current) =>
        current.map((message) => (message.id === payload.message.id ? payload.message : message)),
      );
      if (user?.id) void upsertMessage(user.id, payload.message);
    };

    const onDeleted = (payload: { messageId: string; chatId: string }) => {
      if (payload.chatId !== id) return;
      setMessages((current) =>
        current.map((message) => {
          if (message.id !== payload.messageId) return message;
          const next = { ...message, deleted: true, text: null as string | null };
          if (user?.id) void upsertMessage(user.id, next);
          return next;
        }),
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
    if (user?.id) void upsertMessage(user.id, message);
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

  const sendFile = async (file: File, extra?: { duration?: number }) => {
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
        duration: extra?.duration ?? descriptor.duration,
        width: descriptor.width,
        height: descriptor.height,
      };
      if (kind === 'file') body.text = file.name;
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

  const stopMicrophone = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  };

  const stopRecording = (cancel = false) => {
    cancelledRef.current = cancel;
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      stopMicrophone();
      setRecording(false);
      setRecordSeconds(0);
      return;
    }
    recorder.stop();
  };

  const startRecording = async () => {
    if (recording || uploading) return;
    setAttachOpen(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const candidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
        'audio/aac',
      ];
      const mimeType =
        typeof MediaRecorder !== 'undefined'
          ? candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? ''
          : '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      cancelledRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        const seconds = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const type = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        chunksRef.current = [];
        recorderRef.current = null;
        stopMicrophone();
        setRecording(false);
        setRecordSeconds(0);

        if (cancelledRef.current) return;
        if (blob.size < 800) {
          toast('That recording was too short.', 'error');
          return;
        }

        const file = new File([blob], `voice-note-${Date.now()}.${audioExtension(type)}`, {
          type,
        });
        void sendFile(file, { duration: seconds });
      };

      recorder.start(250);
      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        const seconds = Math.floor((Date.now() - recordStartRef.current) / 1000);
        setRecordSeconds(seconds);
        // WhatsApp-style cap so a forgotten recording never runs forever.
        if (seconds >= 300) stopRecording(false);
      }, 250);
    } catch {
      stopMicrophone();
      toast('Allow microphone access to record a voice note.', 'error');
    }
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
      if (user?.id) void writeMessages(user.id, id, page.messages);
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
                        {(message.mediaUrl || message.thumbnailUrl) && (
                          <MessageMedia message={message} />
                        )}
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
          recording ? (
            <div className="composer-bar recording">
              <button
                type="button"
                className="record-cancel"
                onClick={() => stopRecording(true)}
                aria-label="Cancel recording"
              >
                <Trash2 size={20} />
              </button>
              <div className="record-status">
                <span className="record-dot" aria-hidden />
                <span className="record-time">{recordClock(recordSeconds)}</span>
                <span className="record-hint">Recording voice note…</span>
              </div>
              <button
                type="button"
                className="composer-send"
                onClick={() => stopRecording(false)}
                aria-label="Send voice note"
              >
                <SendHorizontal size={20} />
              </button>
            </div>
          ) : (
            <>
              <input
                ref={mediaRef}
                type="file"
                hidden
                accept="image/*,video/*"
                onChange={onPickFile}
              />
              <input
                ref={cameraRef}
                type="file"
                hidden
                accept="image/*"
                capture="environment"
                onChange={onPickFile}
              />
              <input ref={docRef} type="file" hidden onChange={onPickFile} />
              <input
                ref={audioRef}
                type="file"
                hidden
                accept="audio/*"
                onChange={onPickFile}
              />

              <div className="composer-bar">
                <button
                  type="button"
                  className="composer-attach"
                  onClick={() => setAttachOpen(true)}
                  aria-label="Attach a file"
                  disabled={uploading || sending}
                >
                  {uploading ? (
                    <IonSpinner name="crescent" style={{ width: 18, height: 18 }} />
                  ) : (
                    <Paperclip size={21} />
                  )}
                </button>

                <div className="composer-input">
                  <textarea
                    ref={textRef}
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
                    enterKeyHint="send"
                  />
                  <button
                    type="button"
                    className="composer-inline-icon"
                    onClick={() => cameraRef.current?.click()}
                    aria-label="Take a photo"
                    disabled={uploading}
                  >
                    <Camera size={19} />
                  </button>
                </div>

                {text.trim() ? (
                  <button
                    type="button"
                    className="composer-send"
                    onClick={() => void sendText()}
                    disabled={sending}
                    aria-label="Send message"
                  >
                    {sending ? (
                      <IonSpinner
                        name="crescent"
                        style={{ width: 18, height: 18, color: '#fff' }}
                      />
                    ) : (
                      <SendHorizontal size={20} />
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="composer-send"
                    onClick={() => void startRecording()}
                    disabled={uploading}
                    aria-label="Record a voice note"
                  >
                    {uploading ? (
                      <IonSpinner
                        name="crescent"
                        style={{ width: 18, height: 18, color: '#fff' }}
                      />
                    ) : (
                      <Mic size={21} />
                    )}
                  </button>
                )}
              </div>
            </>
          )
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

      {attachOpen && (
        <div className="attach-scrim" onClick={() => setAttachOpen(false)}>
          <div
            className="attach-sheet"
            role="dialog"
            aria-label="Attach"
            onClick={(event) => event.stopPropagation()}
          >
            <span className="attach-grip" aria-hidden />
            <div className="attach-grid">
              <AttachOption
                icon={<ImageIcon size={22} />}
                label="Photos"
                onClick={() => {
                  setAttachOpen(false);
                  mediaRef.current?.click();
                }}
              />
              <AttachOption
                icon={<Camera size={22} />}
                label="Camera"
                tone="pink"
                onClick={() => {
                  setAttachOpen(false);
                  cameraRef.current?.click();
                }}
              />
              <AttachOption
                icon={<FileText size={22} />}
                label="Document"
                tone="blue"
                onClick={() => {
                  setAttachOpen(false);
                  docRef.current?.click();
                }}
              />
              <AttachOption
                icon={<Music size={22} />}
                label="Audio"
                tone="amber"
                onClick={() => {
                  setAttachOpen(false);
                  audioRef.current?.click();
                }}
              />
            </div>
            <button
              type="button"
              className="attach-cancel"
              onClick={() => setAttachOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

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

function recordClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function AttachOption({
  icon,
  label,
  onClick,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  tone?: 'pink' | 'blue' | 'amber';
}) {
  return (
    <button type="button" className="attach-option" onClick={onClick}>
      <span className={`attach-icon ${tone ?? ''}`}>{icon}</span>
      <span>{label}</span>
    </button>
  );
}
