import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { StoreProvider } from './lib/store';
import { AuthProvider } from './lib/auth';
import { WorkspaceProvider, useWorkspace } from './lib/WorkspaceProvider';
import { useAuth } from './lib/auth';
import { resolveWorkspaceStorageNamespace } from './lib/workspaceStorage';
import './index.css';

function ScopedStoreProvider({ children }: { children: React.ReactNode }) {
  const { configured, demoEnabled, user } = useAuth();
  const { status, activeWorkspaceId } = useWorkspace();
  const storageNamespace = resolveWorkspaceStorageNamespace({
    configured, demoEnabled, status, userId: user?.id ?? null, workspaceId: activeWorkspaceId,
  });
  const scopeKey = storageNamespace ?? `locked:${user?.id ?? 'anonymous'}:${status}`;
  return <StoreProvider key={scopeKey} storageNamespace={storageNamespace} demoMode={!configured && demoEnabled}>{children}</StoreProvider>;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <WorkspaceProvider>
          <StoreProvider>
            <App />
          </StoreProvider>
        </WorkspaceProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
