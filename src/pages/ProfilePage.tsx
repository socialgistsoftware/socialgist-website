import { useCallback, useEffect, useRef, useState } from 'react';
import {
  IonAlert,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonModal,
  IonPage,
  IonSpinner,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/react';
import {
  Bell,
  Camera,
  Check,
  ChevronRight,
  Download,
  Eye,
  LogOut,
  Pencil,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { api, ApiError, uploadMedia } from '../lib/api';
import { getSession, setSession } from '../lib/session';
import type { User, UserSettings } from '../lib/types';
import { useAuth } from '../state/AuthContext';
import { useToast } from '../components/Toast';
import { Avatar } from '../components/Avatar';

type SettingKey = keyof Pick<
  UserSettings,
  | 'pushEnabled'
  | 'readReceiptsEnabled'
  | 'lastSeenVisible'
  | 'autoDownloadWifi'
  | 'autoDownloadMobile'
>;

interface SettingRow {
  key: SettingKey;
  title: string;
  subtitle: string;
  icon: typeof Bell;
}

const GROUPS: { label: string; rows: SettingRow[] }[] = [
  {
    label: 'Privacy',
    rows: [
      {
        key: 'readReceiptsEnabled',
        title: 'Read receipts',
        subtitle: 'Show blue ticks when you read a message',
        icon: Check,
      },
      {
        key: 'lastSeenVisible',
        title: 'Last seen',
        subtitle: 'Let contacts see when you were online',
        icon: Eye,
      },
    ],
  },
  {
    label: 'Notifications',
    rows: [
      {
        key: 'pushEnabled',
        title: 'Push notifications',
        subtitle: 'Alerts for new messages and mentions',
        icon: Bell,
      },
    ],
  },
  {
    label: 'Data and storage',
    rows: [
      {
        key: 'autoDownloadWifi',
        title: 'Auto-download on Wi-Fi',
        subtitle: 'Photos and videos load automatically',
        icon: Download,
      },
      {
        key: 'autoDownloadMobile',
        title: 'Auto-download on mobile data',
        subtitle: 'Uses your data plan when enabled',
        icon: Download,
      },
    ],
  },
];

const EMPTY_SETTINGS: UserSettings = {
  autoDownloadWifi: true,
  autoDownloadMobile: false,
  pushEnabled: true,
  readReceiptsEnabled: true,
  lastSeenVisible: true,
};

export function ProfilePage() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [profile, setProfile] = useState<User | null>(user);
  const [settings, setSettings] = useState<UserSettings>(EMPTY_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) setProfile(user);
  }, [user]);

  useEffect(() => {
    let active = true;
    void api
      .get<UserSettings>('/settings')
      .then((data) => {
        if (active) setSettings({ ...EMPTY_SETTINGS, ...data });
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const persistUser = useCallback((next: User) => {
    setProfile(next);
    const session = getSession();
    if (session) setSession({ ...session, user: next });
  }, []);

  const openEdit = () => {
    if (!profile) return;
    setName(profile.name);
    setUsername(profile.username);
    setBio(profile.bio ?? '');
    setEditOpen(true);
  };

  const saveProfile = async () => {
    if (!name.trim() || !username.trim()) {
      toast('Name and username are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const updated = await api.patch<User>('/users/me', {
        name: name.trim(),
        username: username.trim(),
        bio: bio.trim() || null,
      });
      persistUser(updated);
      setEditOpen(false);
      toast('Profile updated', 'success');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not save your profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const onPickPhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const descriptor = await uploadMedia(file, 'profile');
      const updated = await api.patch<User>('/users/me', {
        profilePhotoUrl: descriptor.mediaUrl,
      });
      persistUser(updated);
      toast('Photo updated', 'success');
    } catch (err) {
      if (err instanceof ApiError && (err.status === 503 || err.code === 'STORAGE_NOT_CONFIGURED')) {
        toast('Photo uploads need Cloudinary keys first.', 'error');
      } else {
        toast(err instanceof ApiError ? err.message : 'Could not upload the photo.', 'error');
      }
    } finally {
      setUploading(false);
    }
  };

  const toggleSetting = async (key: SettingKey, value: boolean) => {
    const previous = settings[key];
    setSettings((current) => ({ ...current, [key]: value }));
    try {
      await api.patch('/settings', { [key]: value });
    } catch (err) {
      setSettings((current) => ({ ...current, [key]: previous }));
      toast(err instanceof ApiError ? err.message : 'Could not update the setting.', 'error');
    }
  };

  const handleLogout = async () => {
    await logout();
  };

  const photo = profile?.profilePhotoUrl ?? null;

  return (
    <IonPage>
      <IonHeader translucent={false}>
        <IonToolbar className="gist-toolbar">
          <IonTitle>Profile</IonTitle>
          <IonButtons slot="end">
            <button
              type="button"
              onClick={openEdit}
              aria-label="Edit profile"
              style={headerIconStyle}
            >
              <Pencil size={17} />
            </button>
          </IonButtons>
        </IonToolbar>
      </IonHeader>

      <IonContent className="gist-content">
        <div className="profile-hero">
          <div style={{ position: 'relative' }}>
            <Avatar name={profile?.name ?? 'You'} photoUrl={photo} size={96} />
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={onPickPhoto}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              aria-label="Change photo"
              style={{
                position: 'absolute',
                right: -2,
                bottom: -2,
                display: 'grid',
                placeItems: 'center',
                width: 34,
                height: 34,
                color: '#ffffff',
                background: 'linear-gradient(135deg,#8b5cf6,#7c3aed)',
                border: '3px solid #f8f6ff',
                borderRadius: '50%',
              }}
            >
              {uploading ? (
                <IonSpinner name="crescent" style={{ width: 15, height: 15 }} />
              ) : (
                <Camera size={15} />
              )}
            </button>
          </div>

          <h2>{profile?.name ?? 'Your profile'}</h2>
          <div className="handle">@{profile?.username ?? 'username'}</div>
          {profile?.bio && <p className="bio">{profile.bio}</p>}

          <button
            type="button"
            onClick={openEdit}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '9px 16px',
              marginTop: 6,
              fontSize: 12.5,
              fontWeight: 700,
              color: '#6d28d9',
              background: '#efe9ff',
              border: 0,
              borderRadius: 999,
            }}
          >
            <UserRound size={14} />
            Edit profile
          </button>
        </div>

        {loading ? (
          <div style={{ display: 'grid', placeItems: 'center', padding: 30 }}>
            <IonSpinner name="crescent" />
          </div>
        ) : (
          <div style={{ padding: '0 16px 24px', display: 'grid', gap: 18 }}>
            {GROUPS.map((group) => (
              <div key={group.label}>
                <div className="section-title" style={{ padding: '0 4px' }}>
                  {group.label}
                </div>
                <div className="settings-group">
                  {group.rows.map((row) => {
                    const Icon = row.icon;
                    return (
                      <div key={row.key} className="settings-row">
                        <span className="ico">
                          <Icon size={17} />
                        </span>
                        <span className="txt">
                          <strong>{row.title}</strong>
                          <span>{row.subtitle}</span>
                        </span>
                        <IonToggle
                          className="gist-toggle"
                          checked={settings[row.key]}
                          onIonChange={(event) =>
                            void toggleSetting(row.key, event.detail.checked)
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            <div>
              <div className="section-title" style={{ padding: '0 4px' }}>
                Account
              </div>
              <div className="settings-group">
                <button type="button" className="settings-row" onClick={openEdit}>
                  <span className="ico">
                    <ShieldCheck size={17} />
                  </span>
                  <span className="txt">
                    <strong>Profile details</strong>
                    <span>Name, username and bio</span>
                  </span>
                  <ChevronRight size={17} color="#b3aac0" />
                </button>
                <button
                  type="button"
                  className="settings-row"
                  onClick={() => setLogoutOpen(true)}
                >
                  <span className="ico" style={{ color: '#dc2626', background: '#fdecec' }}>
                    <LogOut size={17} />
                  </span>
                  <span className="txt">
                    <strong>Log out</strong>
                    <span>Sign out of this device</span>
                  </span>
                  <ChevronRight size={17} color="#b3aac0" />
                </button>
              </div>
            </div>

            <p style={{ margin: 0, fontSize: 11, textAlign: 'center', color: '#a99fb8' }}>
              SocialGist · 1.0.0
            </p>
          </div>
        )}
      </IonContent>

      <IonModal isOpen={editOpen} onDidDismiss={() => setEditOpen(false)} className="gist-modal">
        <IonHeader>
          <IonToolbar className="gist-toolbar">
            <IonTitle>Edit profile</IonTitle>
            <IonButtons slot="end">
              <IonButton onClick={() => setEditOpen(false)}>Cancel</IonButton>
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent>
          <div style={{ padding: 18 }}>
            <label className="field">
              <span>Full name</span>
              <input
                className="field-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={60}
              />
            </label>
            <label className="field">
              <span>Username</span>
              <input
                className="field-input"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoCapitalize="none"
                maxLength={20}
              />
            </label>
            <label className="field">
              <span>Bio</span>
              <textarea
                className="field-input"
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                placeholder="A line about you"
                maxLength={200}
              />
            </label>
            <IonButton
              expand="block"
              className="gist-button"
              disabled={saving}
              onClick={() => void saveProfile()}
            >
              {saving ? <IonSpinner name="crescent" style={{ width: 20, height: 20 }} /> : 'Save changes'}
            </IonButton>
          </div>
        </IonContent>
      </IonModal>

      <IonAlert
        isOpen={logoutOpen}
        onDidDismiss={() => setLogoutOpen(false)}
        header="Log out?"
        message="You can sign back in any time."
        buttons={[
          { text: 'Cancel', role: 'cancel' },
          { text: 'Log out', role: 'destructive', handler: () => void handleLogout() },
        ]}
      />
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
  marginLeft: 4,
} as const;
