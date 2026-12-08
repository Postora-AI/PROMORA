import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { StoreProvider } from './lib/store';
import { AuthProvider, useAuth } from './lib/auth';
import { WorkspaceProvider, useWorkspace } from './lib/WorkspaceProvider';
import { getWorkspaceStoreMountKey, resolveWorkspaceStorageNamespace } from './lib/workspaceStorage';
import './index.css';

function ScopedStoreProvider({ children }: { children: React.ReactNode }) {
  const { configured, demoEnabled, user } = useAuth();
  const { status, activeWorkspaceId, workspaceRole } = useWorkspace();
  const storageNamespace = resolveWorkspaceStorageNamespace({
    configured, demoEnabled, status, userId: user?.id ?? null, workspaceId: activeWorkspaceId, role: workspaceRole,
  });
  const scopeKey = getWorkspaceStoreMountKey(storageNamespace, user?.id ?? null, status, activeWorkspaceId, workspaceRole);
  return <StoreProvider key={scopeKey} storageNamespace={storageNamespace} demoMode={!configured && demoEnabled}>{children}</StoreProvider>;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <WorkspaceProvider>
          <ScopedStoreProvider>
            <App />
          </ScopedStoreProvider>
        </WorkspaceProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
