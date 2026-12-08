import test from 'node:test';
import assert from 'node:assert/strict';
import {
  updateWorkspaceName,
  updateSocialAccountPublishingMode,
  markWorkspaceNotificationRead,
  markAllWorkspaceNotificationsRead,
  listSocialAccounts,
  listNotifications,
} from '../../src/lib/workspaceData.ts';

function fakeClient() {
  const calls = [];
  const client = {
    from(table) {
      calls.push({ method: 'from', table });
      const builder = {
        update(payload) { calls.push({ method: 'update', payload }); return this; },
        select(columns) { calls.push({ method: 'select', columns }); return this; },
        eq(column, value) { calls.push({ method: 'eq', column, value }); return this; },
        order(column, options) { calls.push({ method: 'order', column, options }); return this; },
        single() { calls.push({ method: 'single' }); return Promise.resolve({ data: { id: 'row-1', name: 'New name' }, error: null }); },
        then(resolve, reject) { return Promise.resolve({ data: [{ id: 'row-1' }], error: null }).then(resolve, reject); },
      };
      return builder;
    },
    rpc(name, args) {
      calls.push({ method: 'rpc', name, args });
      return Promise.resolve({ data: true, error: null });
    },
  };
  return { client, calls };
}

test('workspace rename uses selected workspace id and requires Owner role', async () => {
  const { client, calls } = fakeClient();
  await updateWorkspaceName('workspace-a', 'workspace_owner', '  Agency Alpha  ', client);
  assert.deepEqual(calls.filter(call => call.method === 'from'), [{ method: 'from', table: 'workspaces' }]);
  assert.ok(calls.some(call => call.method === 'update' && call.payload.name === 'Agency Alpha'));
  assert.ok(calls.some(call => call.method === 'eq' && call.column === 'id' && call.value === 'workspace-a'));
  for (const role of ['workspace_admin', 'workspace_member', 'workspace_client']) {
    await assert.rejects(updateWorkspaceName('workspace-a', role, 'Forbidden', client), /WORKSPACE_SETTINGS_FORBIDDEN/);
  }
});

test('social publishing-mode update is scoped by workspace and account and rejects Member/Client', async () => {
  const { client, calls } = fakeClient();
  await updateSocialAccountPublishingMode('workspace-a', 'workspace_admin', 'account-a', 'approval_required', client);
  assert.ok(calls.some(call => call.method === 'from' && call.table === 'social_accounts'));
  assert.ok(calls.some(call => call.method === 'eq' && call.column === 'workspace_id' && call.value === 'workspace-a'));
  assert.ok(calls.some(call => call.method === 'eq' && call.column === 'id' && call.value === 'account-a'));
  await assert.rejects(updateSocialAccountPublishingMode('workspace-a', 'workspace_member', 'account-a', 'automatic', client), /SOCIAL_ACCOUNT_WRITE_FORBIDDEN/);
  await assert.rejects(updateSocialAccountPublishingMode('workspace-a', 'workspace_client', 'account-a', 'automatic', client), /SOCIAL_ACCOUNT_WRITE_FORBIDDEN/);
});

test('notification read update includes workspace, user and notification identifiers', async () => {
  const { client, calls } = fakeClient();
  await markWorkspaceNotificationRead('workspace-a', 'user-a', 'notification-a', client);
  assert.ok(calls.some(call => call.method === 'from' && call.table === 'notifications'));
  for (const [column, value] of [['workspace_id', 'workspace-a'], ['user_id', 'user-a'], ['id', 'notification-a']]) {
    assert.ok(calls.some(call => call.method === 'eq' && call.column === column && call.value === value));
  }
  await assert.rejects(markWorkspaceNotificationRead('workspace-a', '', 'notification-a', client), /AUTHENTICATED_USER_REQUIRED/);
});

test('mark-all notifications is limited to current workspace and user', async () => {
  const { client, calls } = fakeClient();
  const count = await markAllWorkspaceNotificationsRead('workspace-a', 'user-a', client);
  assert.equal(count, 1);
  assert.ok(calls.some(call => call.method === 'eq' && call.column === 'workspace_id' && call.value === 'workspace-a'));
  assert.ok(calls.some(call => call.method === 'eq' && call.column === 'user_id' && call.value === 'user-a'));
});

test('Client role never triggers a social-account database query', async () => {
  const client = { from() { throw new Error('CLIENT_QUERY_MUST_NOT_RUN'); } };
  assert.deepEqual(await listSocialAccounts('workspace-a', 'workspace_client', client), []);
});

test('social account reads include selected workspace and omit the token vault reference', async () => {
  const { client, calls } = fakeClient();
  await listSocialAccounts('workspace-a', 'workspace_member', client);
  assert.ok(calls.some(call => call.method === 'from' && call.table === 'social_accounts'));
  assert.ok(calls.some(call => call.method === 'eq' && call.column === 'workspace_id' && call.value === 'workspace-a'));
  assert.ok(calls.some(call => call.method === 'select' && !call.columns.includes('token_ref')));
});

test('notification reads include both active workspace and authenticated user', async () => {
  const { client, calls } = fakeClient();
  await listNotifications('workspace-a', 'user-a', 'workspace_member', client);
  assert.ok(calls.some(call => call.method === 'from' && call.table === 'notifications'));
  assert.ok(calls.some(call => call.method === 'eq' && call.column === 'workspace_id' && call.value === 'workspace-a'));
  assert.ok(calls.some(call => call.method === 'eq' && call.column === 'user_id' && call.value === 'user-a'));
});
