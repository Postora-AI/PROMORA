import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canUseWorkspaceAi,
  normalizeWorkspaceMembershipRole,
} from "../../supabase/functions/_shared/workspace-role.mjs";

test("workspace role aliases normalize only membership roles", () => {
  const aliases = [
    ["owner", "workspace_owner"],
    ["admin", "workspace_admin"],
    ["member", "workspace_member"],
    ["client", "workspace_client"],
    ["workspace_owner", "workspace_owner"],
    ["workspace_admin", "workspace_admin"],
    ["workspace_member", "workspace_member"],
    ["workspace_client", "workspace_client"],
  ];
  for (const [input, expected] of aliases) {
    assert.equal(normalizeWorkspaceMembershipRole(input), expected);
  }
  assert.equal(normalizeWorkspaceMembershipRole("super_admin"), null);
  assert.equal(normalizeWorkspaceMembershipRole("platform_admin"), null);
  assert.equal(normalizeWorkspaceMembershipRole(null), null);
  assert.equal(normalizeWorkspaceMembershipRole(42), null);
});

test("workspace AI access is limited to owner, admin and member roles", () => {
  for (const role of ["owner", "admin", "member", "workspace_owner", "workspace_admin", "workspace_member"]) {
    assert.equal(canUseWorkspaceAi(role), true, role);
  }
  for (const role of ["client", "workspace_client", "super_admin", "platform_admin", "", null, undefined]) {
    assert.equal(canUseWorkspaceAi(role), false, String(role));
  }
});
