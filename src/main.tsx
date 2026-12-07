import React from 'react';
import { createRoot } from 'react-dom/client';
import { setupIonicReact } from '@ionic/react';

/* Ionic core styles */
import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import '@ionic/react/css/padding.css';
import '@ionic/react/css/float-elements.css';
import '@ionic/react/css/text-alignment.css';
import '@ionic/react/css/text-transformation.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';

import './index.css';
import App from './App';
import { hydrateSession } from './lib/session';
import { initLocalDb } from './lib/localdb';

setupIonicReact({
  mode: 'md',
  animated: true,
});

async function boot() {
  document.body.classList.add('sg-booting');

  // Restore the persisted session before the first paint so a signed-in user
  // never sees the auth screen for a split second.
  await hydrateSession();

  createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );

  // Warm the offline database in the background (native SQLite / IndexedDB).
  void initLocalDb();

  requestAnimationFrame(() => {
    const splash = document.getElementById('boot-splash');
    if (splash) {
      splash.classList.add('hide');
      window.setTimeout(() => splash.remove(), 450);
    }
    window.setTimeout(() => document.body.classList.remove('sg-booting'), 500);
  });
}

void boot();
