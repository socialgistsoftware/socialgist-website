import { useEffect, useState } from 'react';
import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonModal,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { chatbubbleEllipses, heart, megaphone, personAdd } from 'ionicons/icons';
import { BellOff } from 'lucide-react';
import { api } from '../lib/api';
import { timeAgo } from '../lib/format';
import type { User } from '../lib/types';
import { Avatar } from './Avatar';

interface NotificationItem {
  id: string;
  type: string;
  title: string | null;
  body: string | null;
  readAt: string | null;
  createdAt: string;
  actor: User | null;
}

interface NotificationList {
  items: NotificationItem[];
  unreadCount: number;
  nextCursor: string | null;
}

function iconFor(type: string): string {
  if (type.includes('message')) return chatbubbleEllipses;
  if (type.includes('like')) return heart;
  if (type.includes('follow')) return personAdd;
  return megaphone;
}

export function NotificationsSheet({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    void api
      .get<NotificationList>('/notifications?limit=40')
      .then((data) => {
        if (!active) return;
        setItems(data.items);
        if (data.unreadCount > 0) void api.post('/notifications/read-all').catch(() => undefined);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  return (
    <IonModal isOpen={isOpen} onDidDismiss={onClose} className="gist-modal">
      <IonHeader>
        <IonToolbar className="gist-toolbar">
          <IonTitle>Notifications</IonTitle>
          <IonButton slot="end" fill="clear" onClick={onClose}>
            Done
          </IonButton>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        {loading ? (
          <div style={{ display: 'grid', placeItems: 'center', padding: 48 }}>
            <IonSpinner name="crescent" />
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <div className="halo">
              <BellOff size={28} />
            </div>
            <h3>You're all caught up</h3>
            <p>New messages, replies and mentions will show up here.</p>
          </div>
        ) : (
          <div>
            {items.map((item) => (
              <div key={item.id} className="settings-row" style={{ alignItems: 'flex-start' }}>
                {item.actor ? (
                  <Avatar
                    name={item.actor.name}
                    photoUrl={item.actor.profilePhotoUrl}
                    size={38}
                  />
                ) : (
                  <span className="ico">
                    <IonIcon icon={iconFor(item.type)} style={{ fontSize: 18 }} />
                  </span>
                )}
                <div className="txt">
                  <strong>{item.title ?? 'SocialGist'}</strong>
                  <span>{item.body ?? 'You have a new update.'}</span>
                  <span style={{ marginTop: 3, color: '#b3aac0' }}>{timeAgo(item.createdAt)}</span>
                </div>
                {!item.readAt && (
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      marginTop: 6,
                      background: '#ec4899',
                      borderRadius: 99,
                    }}
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </IonContent>
    </IonModal>
  );
}
