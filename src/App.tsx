import { useEffect } from 'react';
import {
  IonApp,
  IonIcon,
  IonLabel,
  IonRouterOutlet,
  IonTabBar,
  IonTabButton,
  IonTabs,
  setupIonicReact,
} from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { Route, Navigate, useNavigate } from 'react-router-dom';
import {
  chatbubblesOutline,
  megaphoneOutline,
  personOutline,
  radioOutline,
} from 'ionicons/icons';
import { AuthProvider, useAuth } from './state/AuthContext';
import { SocketProvider } from './state/SocketContext';
import { PushProvider } from './state/PushContext';
import { ToastProvider } from './components/Toast';
import { NativeShell } from './components/NativeShell';
import { AuthPage } from './pages/AuthPage';
import { ChatsPage } from './pages/ChatsPage';
import { ChatPage } from './pages/ChatPage';
import { StatusPage } from './pages/StatusPage';
import { ChannelsPage } from './pages/ChannelsPage';
import { ProfilePage } from './pages/ProfilePage';
import { NewChatPage } from './pages/NewChatPage';

setupIonicReact({ mode: 'md' });

function Tabs() {
  return (
    <IonTabs>
      <IonRouterOutlet>
        <Route path="/tabs/chats" element={<ChatsPage />} />
        <Route path="/tabs/status" element={<StatusPage />} />
        <Route path="/tabs/channels" element={<ChannelsPage />} />
        <Route path="/tabs/profile" element={<ProfilePage />} />
        <Route path="/tabs" element={<Navigate to="/tabs/chats" replace />} />
        <Route index element={<Navigate to="/tabs/chats" replace />} />
      </IonRouterOutlet>
      <IonTabBar slot="bottom" className="gist-tabbar">
        <IonTabButton tab="chats" href="/tabs/chats">
          <IonIcon icon={chatbubblesOutline} />
          <IonLabel>Chats</IonLabel>
        </IonTabButton>
        <IonTabButton tab="status" href="/tabs/status">
          <IonIcon icon={radioOutline} />
          <IonLabel>Status</IonLabel>
        </IonTabButton>
        <IonTabButton tab="channels" href="/tabs/channels">
          <IonIcon icon={megaphoneOutline} />
          <IonLabel>Channels</IonLabel>
        </IonTabButton>
        <IonTabButton tab="profile" href="/tabs/profile">
          <IonIcon icon={personOutline} />
          <IonLabel>Profile</IonLabel>
        </IonTabButton>
      </IonTabBar>
    </IonTabs>
  );
}

function Guarded() {
  const { session } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!session) navigate('/auth', { replace: true });
  }, [session, navigate]);

  if (!session) return null;
  return <Tabs />;
}

/** Opens the right chat when the user taps a push notification. */
function PushNavigator() {
  const navigate = useNavigate();

  useEffect(() => {
    const handler = (event: Event) => {
      const chatId = (event as CustomEvent<{ chatId?: string }>).detail?.chatId;
      if (chatId) navigate(`/chats/${chatId}`);
    };
    window.addEventListener('socialgist:push-open', handler);
    return () => window.removeEventListener('socialgist:push-open', handler);
  }, [navigate]);

  return null;
}

export default function App() {
  return (
    <IonApp>
      <AuthProvider>
        <ToastProvider>
          <PushProvider>
            <SocketProvider>
              <NativeShell />
              <IonReactRouter>
                <PushNavigator />
                <IonRouterOutlet>
                  <Route path="/auth" element={<AuthPage />} />
                  <Route path="/tabs/*" element={<Guarded />} />
                  <Route path="/chats/:id" element={<ChatPage />} />
                  <Route path="/new" element={<NewChatPage />} />
                  <Route path="/" element={<Navigate to="/tabs/chats" replace />} />
                  <Route path="*" element={<Navigate to="/tabs/chats" replace />} />
                </IonRouterOutlet>
              </IonReactRouter>
            </SocketProvider>
          </PushProvider>
        </ToastProvider>
      </AuthProvider>
    </IonApp>
  );
}
