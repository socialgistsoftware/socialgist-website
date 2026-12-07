import { useCallback, useEffect, useRef, useState } from 'react';
import {
  IonButtons,
  IonContent,
  IonHeader,
  IonModal,
  IonPage,
  IonSpinner,
  IonTitle,
  IonToolbar,
  useIonViewWillEnter,
} from '@ionic/react';
import { useNavigate } from 'react-router-dom';
import { Camera, Plus, Trash2, Type, X } from 'lucide-react';
import { api, ApiError, uploadMedia } from '../lib/api';
import { timeAgo } from '../lib/format';
import type { Status, StatusFeed, StatusGroup } from '../lib/types';
import { useAuth } from '../state/AuthContext';
import { useToast } from '../components/Toast';
import { Avatar } from '../components/Avatar';

const TEXT_COLORS = ['#6d28d9', '#c026d3', '#db2777', '#0f766e', '#1d4ed8', '#111827'];

interface ViewerState {
  statuses: Status[];
  index: number;
  name: string;
  photoUrl: string | null;
}

export function StatusPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [feed, setFeed] = useState<StatusFeed>({ mine: null, others: [] });
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [viewer, setViewer] = useState<ViewerState | null>(null);

  const load = useCallback(async () => {
    try {
      setFeed(await api.get<StatusFeed>('/statuses'));
    } catch (err) {
      if (err instanceof ApiError && err.status !== 401) toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useIonViewWillEnter(() => {
    void load();
  });

  const markViewed = useCallback(async (status: Status) => {
    if (status.isMine || status.viewed) return;
    try {
      await api.post(`/statuses/${status.id}/view`, {});
    } catch {
      /* non-critical */
    }
  }, []);

  const openGroup = (group: StatusGroup) => {
    if (group.statuses.length === 0) return;
    setViewer({
      statuses: group.statuses,
      index: 0,
      name: group.user.name,
      photoUrl: group.user.profilePhotoUrl,
    });
    void markViewed(group.statuses[0]);
  };

  const step = useCallback((direction: 1 | -1) => {
    setViewer((current) => {
      if (!current) return current;
      const next = current.index + direction;
      if (next < 0 || next >= current.statuses.length) return null;
      void markViewed(current.statuses[next]);
      return { ...current, index: next };
    });
  }, [markViewed]);

  useEffect(() => {
    if (!viewer) return;
    const timer = window.setTimeout(() => step(1), 5_000);
    return () => window.clearTimeout(timer);
  }, [viewer, step]);

  const removeStatus = async (status: Status) => {
    try {
      await api.delete(`/statuses/${status.id}`);
      toast('Status deleted', 'success');
      setViewer(null);
      void load();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not delete it.', 'error');
    }
  };

  return (
    <IonPage>
      <IonHeader translucent={false}>
        <IonToolbar className="gist-toolbar">
          <IonTitle>Status</IonTitle>
          <IonButtons slot="end">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              aria-label="Create status"
              style={headerIconStyle}
            >
              <Camera size={19} />
            </button>
          </IonButtons>
        </IonToolbar>
      </IonHeader>

      <IonContent className="gist-content">
        {loading ? (
          <div style={{ display: 'grid', placeItems: 'center', padding: 60 }}>
            <IonSpinner name="crescent" />
          </div>
        ) : (
          <>
            <div className="section-title" style={{ padding: '0 18px', marginTop: 14 }}>
              My status
            </div>

            <button
              type="button"
              className="status-tile"
              onClick={() => (feed.mine ? openGroup(feed.mine) : setCreateOpen(true))}
            >
              <span style={{ position: 'relative' }}>
                <Avatar
                  name={user?.name ?? 'Me'}
                  photoUrl={user?.profilePhotoUrl}
                  size={52}
                  ring={feed.mine ? 'new' : 'none'}
                />
                {!feed.mine && (
                  <span
                    style={{
                      position: 'absolute',
                      right: -2,
                      bottom: -2,
                      display: 'grid',
                      placeItems: 'center',
                      width: 20,
                      height: 20,
                      color: '#fff',
                      background: '#8b5cf6',
                      border: '2px solid #f8f6ff',
                      borderRadius: 99,
                    }}
                  >
                    <Plus size={12} />
                  </span>
                )}
              </span>
              <span className="meta">
                <strong>My status</strong>
                <span>
                  {feed.mine
                    ? `${feed.mine.statuses.length} update${feed.mine.statuses.length === 1 ? '' : 's'} · ${timeAgo(feed.mine.latestAt)}`
                    : 'Tap to add a status update'}
                </span>
              </span>
              <Plus size={18} color="#a985f5" />
            </button>

            <div className="section-title" style={{ padding: '0 18px' }}>
              Recent updates
            </div>

            {feed.others.length === 0 ? (
              <div className="empty-state">
                <div className="halo">
                  <Camera size={28} />
                </div>
                <h3>No updates yet</h3>
                <p>Statuses from your contacts appear here for 24 hours.</p>
                <button
                  type="button"
                  onClick={() => navigate('/new')}
                  style={ghostButtonStyle}
                >
                  Find contacts
                </button>
              </div>
            ) : (
              feed.others.map((group) => (
                <button
                  key={group.user.id}
                  type="button"
                  className="status-tile"
                  onClick={() => openGroup(group)}
                >
                  <Avatar
                    name={group.user.name}
                    photoUrl={group.user.profilePhotoUrl}
                    size={52}
                    ring={group.allViewed ? 'viewed' : 'new'}
                  />
                  <span className="meta">
                    <strong>{group.user.name}</strong>
                    <span>
                      {timeAgo(group.latestAt)} · {group.statuses.length} update
                      {group.statuses.length === 1 ? '' : 's'}
                    </span>
                  </span>
                </button>
              ))
            )}
            <div style={{ height: 20 }} />
          </>
        )}
      </IonContent>

      <CreateStatusModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          setCreateOpen(false);
          void load();
        }}
      />

      {viewer && (
        <div className="status-viewer">
          <div className="viewer-progress">
            {viewer.statuses.map((status, index) => (
              <span key={status.id}>
                <i
                  style={{
                    width:
                      index < viewer.index ? '100%' : index === viewer.index ? '100%' : '0%',
                    opacity: index === viewer.index ? 0.9 : 1,
                  }}
                />
              </span>
            ))}
          </div>

          <div className="viewer-head">
            <Avatar name={viewer.name} photoUrl={viewer.photoUrl} size={38} />
            <div className="who">
              <strong>{viewer.name}</strong>
              <span>{timeAgo(viewer.statuses[viewer.index]?.createdAt)}</span>
            </div>
            {viewer.statuses[viewer.index]?.isMine && (
              <button
                type="button"
                onClick={() => void removeStatus(viewer.statuses[viewer.index])}
                aria-label="Delete status"
                style={viewerIconStyle}
              >
                <Trash2 size={18} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewer(null)}
              aria-label="Close"
              style={viewerIconStyle}
            >
              <X size={20} />
            </button>
          </div>

          <div
            className={`viewer-canvas ${viewer.statuses[viewer.index]?.type === 'text' ? 'text' : ''}`}
            style={
              viewer.statuses[viewer.index]?.type === 'text'
                ? { background: viewer.statuses[viewer.index]?.backgroundColor ?? '#6d28d9' }
                : undefined
            }
          >
            {viewer.statuses[viewer.index]?.type === 'text' ? (
              viewer.statuses[viewer.index]?.caption
            ) : viewer.statuses[viewer.index]?.type === 'video' ? (
              <video
                src={viewer.statuses[viewer.index]?.downloadUrl ?? undefined}
                autoPlay
                playsInline
                controls
              />
            ) : (
              <img
                src={
                  viewer.statuses[viewer.index]?.downloadUrl ??
                  viewer.statuses[viewer.index]?.mediaUrl ??
                  ''
                }
                alt="Status"
              />
            )}

            <button
              type="button"
              className="viewer-tap left"
              aria-label="Previous"
              onClick={() => step(-1)}
            />
            <button
              type="button"
              className="viewer-tap right"
              aria-label="Next"
              onClick={() => step(1)}
            />
          </div>

          {viewer.statuses[viewer.index]?.type !== 'text' &&
            viewer.statuses[viewer.index]?.caption && (
              <div style={{ padding: '16px 18px calc(24px + env(safe-area-inset-bottom))' }}>
                {viewer.statuses[viewer.index]?.caption}
              </div>
            )}
          {viewer.statuses[viewer.index]?.isMine &&
            viewer.statuses[viewer.index]?.viewsCount !== null && (
              <div
                style={{
                  padding: '14px 18px calc(20px + env(safe-area-inset-bottom))',
                  fontSize: 12,
                  opacity: 0.75,
                }}
              >
                {viewer.statuses[viewer.index]?.viewsCount} view
                {viewer.statuses[viewer.index]?.viewsCount === 1 ? '' : 's'}
              </div>
            )}
        </div>
      )}
    </IonPage>
  );
}

function CreateStatusModal({
  isOpen,
  onClose,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<'text' | 'photo'>('text');
  const [caption, setCaption] = useState('');
  const [color, setColor] = useState(TEXT_COLORS[0]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setMode('text');
      setCaption('');
      setColor(TEXT_COLORS[0]);
      setFile(null);
      setPreview(null);
      setBusy(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const share = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (mode === 'text') {
        if (!caption.trim()) {
          toast('Write something first.', 'error');
          return;
        }
        await api.post('/statuses', {
          type: 'text',
          caption: caption.trim(),
          backgroundColor: color,
        });
      } else {
        if (!file) {
          toast('Choose a photo or video.', 'error');
          return;
        }
        const descriptor = await uploadMedia(file, 'status');
        await api.post('/statuses', {
          type: file.type.startsWith('video/') ? 'video' : 'photo',
          caption: caption.trim() || undefined,
          mediaUrl: descriptor.mediaUrl,
          mediaPublicId: descriptor.mediaPublicId,
          mediaResourceType: descriptor.mediaResourceType,
          mediaFormat: descriptor.mediaFormat,
          thumbnailUrl: descriptor.thumbnailUrl,
          fileSize: descriptor.fileSize,
          duration: descriptor.duration,
        });
      }
      toast('Status shared', 'success');
      onCreated();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not share the status.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <IonModal isOpen={isOpen} onDidDismiss={onClose} className="gist-modal">
      <IonHeader>
        <IonToolbar className="gist-toolbar">
          <IonTitle>New status</IonTitle>
          <IonButtons slot="end">
            <button type="button" onClick={onClose} style={headerIconStyle} aria-label="Close">
              <X size={19} />
            </button>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <div style={{ padding: 16 }}>
          <div className="gist-segment" style={{ display: 'flex', gap: 4, padding: 4 }}>
            {(
              [
                { id: 'text' as const, label: 'Text', icon: Type },
                { id: 'photo' as const, label: 'Photo', icon: Camera },
              ]
            ).map((item) => {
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
                    gap: 6,
                    padding: '9px 0',
                    fontSize: 13,
                    fontWeight: 700,
                    color: active ? '#5b21b6' : '#8b8299',
                    background: active ? '#ffffff' : 'transparent',
                    border: 0,
                    borderRadius: 10,
                    boxShadow: active ? '0 2px 8px rgba(109,40,217,0.12)' : 'none',
                  }}
                >
                  <Icon size={15} />
                  {item.label}
                </button>
              );
            })}
          </div>

          {mode === 'text' ? (
            <>
              <div
                style={{
                  position: 'relative',
                  display: 'grid',
                  placeItems: 'center',
                  minHeight: 220,
                  padding: 22,
                  marginTop: 14,
                  background: color,
                  borderRadius: 20,
                }}
              >
                <textarea
                  value={caption}
                  onChange={(event) => setCaption(event.target.value)}
                  placeholder="Type a status…"
                  maxLength={700}
                  style={{
                    width: '100%',
                    minHeight: 150,
                    fontSize: 20,
                    fontWeight: 700,
                    lineHeight: 1.4,
                    color: '#ffffff',
                    textAlign: 'center',
                    background: 'transparent',
                    border: 0,
                    outline: 0,
                    resize: 'none',
                  }}
                />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 14 }}>
                {TEXT_COLORS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setColor(value)}
                    aria-label={`Use ${value}`}
                    style={{
                      width: 30,
                      height: 30,
                      background: value,
                      border: color === value ? '3px solid #211a2e' : '2px solid #ffffff',
                      borderRadius: 99,
                      boxShadow: '0 2px 8px rgba(33,26,46,0.2)',
                    }}
                  />
                ))}
              </div>
            </>
          ) : (
            <div style={{ marginTop: 14 }}>
              <input
                ref={fileRef}
                type="file"
                accept="image/*,video/*"
                hidden
                onChange={(event) => {
                  const picked = event.target.files?.[0];
                  event.target.value = '';
                  if (picked) setFile(picked);
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                style={{
                  display: 'grid',
                  placeItems: 'center',
                  width: '100%',
                  minHeight: 220,
                  overflow: 'hidden',
                  color: '#7c3aed',
                  background: '#f2ecff',
                  border: '1.5px dashed #c9b2fb',
                  borderRadius: 20,
                }}
              >
                {preview ? (
                  file?.type.startsWith('video/') ? (
                    <video src={preview} muted playsInline style={{ width: '100%', maxHeight: 320 }} />
                  ) : (
                    <img src={preview} alt="Preview" style={{ width: '100%', maxHeight: 320, objectFit: 'cover' }} />
                  )
                ) : (
                  <span style={{ display: 'grid', justifyItems: 'center', gap: 8, fontSize: 13, fontWeight: 700 }}>
                    <Camera size={30} />
                    Choose photo or video
                  </span>
                )}
              </button>
              <label className="field" style={{ marginTop: 14 }}>
                <span>Caption (optional)</span>
                <input
                  className="field-input"
                  value={caption}
                  onChange={(event) => setCaption(event.target.value)}
                  placeholder="Say something about this…"
                  maxLength={700}
                />
              </label>
            </div>
          )}

          <button
            type="button"
            onClick={() => void share()}
            disabled={busy}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              width: '100%',
              height: 48,
              marginTop: 18,
              fontSize: 14,
              fontWeight: 700,
              color: '#ffffff',
              background: busy ? '#c9b2fb' : 'linear-gradient(135deg,#8b5cf6,#7c3aed)',
              border: 0,
              borderRadius: 14,
              boxShadow: '0 12px 24px rgba(109,40,217,.26)',
            }}
          >
            {busy ? <IonSpinner name="crescent" style={{ width: 18, height: 18 }} /> : 'Share status'}
          </button>
        </div>
      </IonContent>
    </IonModal>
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
  marginLeft: 4,
} as const;

const viewerIconStyle = {
  display: 'grid',
  placeItems: 'center',
  width: 36,
  height: 36,
  color: '#ffffff',
  background: 'rgba(255,255,255,0.14)',
  border: 'none',
  borderRadius: 11,
  marginLeft: 6,
} as const;

const ghostButtonStyle = {
  padding: '10px 18px',
  marginTop: 4,
  fontSize: 13,
  fontWeight: 700,
  color: '#6d28d9',
  background: '#efe9ff',
  border: 0,
  borderRadius: 12,
} as const;
