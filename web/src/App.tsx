import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useApp } from './lib/store.ts';
import { get, setCsrf, onAuthProblem } from './lib/api.ts';
import { resetData, useCollection } from './lib/data.ts';
import { Background } from './components/Background.tsx';
import { Dock, RadialMenu, StatusBar, Toasts, PageTransition, useShortcuts, useAutoLock, useReminderWatcher } from './components/Shell.tsx';
import { CommandPalette } from './components/CommandPalette.tsx';
import { ConfirmHost } from './components/ui.tsx';
import { BootScreen, LockScreen } from './boot/Boot.tsx';
import { applyTheme } from './lib/theme.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';

const modules = {
  command: lazy(() => import('./modules/CommandCentre.tsx')),
  identity: lazy(() => import('./modules/Identity.tsx')),
  mind: lazy(() => import('./modules/MindArchive.tsx')),
  vault: lazy(() => import('./modules/Vault.tsx')),
  missions: lazy(() => import('./modules/MissionControl.tsx')),
  projects: lazy(() => import('./modules/ProjectLab.tsx')),
  knowledge: lazy(() => import('./modules/KnowledgeMatrix.tsx')),
  finance: lazy(() => import('./modules/Finance.tsx')),
  memories: lazy(() => import('./modules/MemoryUniverse.tsx')),
  evolution: lazy(() => import('./modules/Evolution.tsx')),
  ideas: lazy(() => import('./modules/IdeaEngine.tsx')),
  settings: lazy(() => import('./modules/Settings.tsx')),
  system: lazy(() => import('./modules/System.tsx')),
};

interface AuthStatus {
  initialized: boolean;
  authenticated: boolean;
  locked: boolean;
  csrfToken: string | null;
  username: string | null;
}

export default function App() {
  const session = useApp((s) => s.session);
  const route = useApp((s) => s.route);
  const settings = useApp((s) => s.settings);
  const focusMode = useApp((s) => s.focusMode);
  const [booted, setBooted] = useState(false);

  useEffect(() => applyTheme(settings, focusMode), [settings, focusMode]);

  useEffect(() => {
    get<AuthStatus>('/auth/status')
      .then((s) => {
        setCsrf(s.csrfToken);
        useApp.getState().setSession(!s.initialized ? 'uninitialized' : !s.authenticated ? 'login' : s.locked ? 'locked' : 'ready', s.username);
      })
      .catch(() => useApp.getState().setSession('login'));
    const off = onAuthProblem((status) => {
      if (status === 423) useApp.getState().setSession('locked');
      else {
        setCsrf(null);
        resetData();
        useApp.getState().setSession('login');
        setBooted(false);
      }
    });
    return () => {
      off();
    };
  }, []);

  // Load preferences whenever we (re)gain an unlocked session.
  useEffect(() => {
    if (session === 'ready') void useApp.getState().loadSettings().catch(() => {});
  }, [session]);

  const finishBoot = useCallback(() => setBooted(true), []);
  const Module = modules[route.module];
  const showOS = booted && (session === 'ready' || session === 'locked');

  return (
    <ErrorBoundary label="core">
      <Background />
      {!showOS && session !== 'loading' && session !== 'locked' && <BootScreen onDone={finishBoot} />}
      {!booted && session === 'locked' && <LockedBoot onReady={finishBoot} />}
      {showOS && (
        <>
          <OSHooks />
          <StatusBar />
          <div className="h-full overflow-y-auto overflow-x-hidden" id="nx-scroll">
            <div className={focusMode ? 'max-w-4xl mx-auto px-4 md:px-8 pt-16 pb-16' : 'max-w-[1500px] mx-auto px-4 md:px-8 pt-16 pb-28'}>
              <PageTransition id={route.module}>
                <Suspense fallback={<div className="py-24 text-center font-mono text-xs tracking-[0.3em] text-accent nx-pulse">LOADING MODULE…</div>}>
                  {session === 'ready' && (
                    <ErrorBoundary key={route.module} label={route.module}>
                      <Module />
                    </ErrorBoundary>
                  )}
                </Suspense>
              </PageTransition>
            </div>
          </div>
          <Dock />
          <RadialMenu />
          <CommandPalette />
        </>
      )}
      {session === 'locked' && <LockScreen />}
      <Toasts />
      <ConfirmHost />
    </ErrorBoundary>
  );
}

function LockedBoot({ onReady }: { onReady: () => void }) {
  useEffect(onReady, [onReady]);
  return null;
}

function OSHooks() {
  useShortcuts();
  useAutoLock();
  const { items } = useCollection('reminders');
  useReminderWatcher(items);
  return null;
}
