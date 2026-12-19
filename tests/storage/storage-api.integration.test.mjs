import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const projectUrl = process.env.SUPABASE_URL ?? "";
const projectRef = process.env.PROMORA_STORAGE_TEST_PROJECT_REF ?? "";
const anonKey = process.env.SUPABASE_ANON_KEY ?? "";
const accessToken = process.env.PROMORA_STORAGE_TEST_ACCESS_TOKEN ?? "";
const nonMemberAccessToken = process.env.PROMORA_STORAGE_TEST_NONMEMBER_ACCESS_TOKEN ?? "";
const clientAccessToken = process.env.PROMORA_STORAGE_TEST_CLIENT_ACCESS_TOKEN ?? "";
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const explicitWriteApproval = process.env.PROMORA_STORAGE_TEST_ALLOW_WRITES === "true";
const disposableApproval = process.env.PROMORA_STORAGE_TEST_DISPOSABLE === "true";
const parsedUrl = (() => { try { return new URL(projectUrl); } catch { return null; } })();
const isLocal = projectRef === "local" && parsedUrl
  && ["127.0.0.1", "localhost"].includes(parsedUrl.hostname);
const isHostedDisposable = /^[a-z0-9]{20}$/.test(projectRef)
  && parsedUrl?.hostname === `${projectRef}.supabase.co`;
const enabled = disposableApproval && explicitWriteApproval && Boolean(parsedUrl)
  && (isLocal || isHostedDisposable) && Boolean(anonKey && accessToken && serviceRoleKey);

const bucket = "workspace-media";
const workspaceId = process.env.PROMORA_STORAGE_TEST_WORKSPACE_ID ?? "";
const validPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p6sAAAAASUVORK5CYII=",
  "base64",
);
const invalidPng = Buffer.from("this is not a PNG signature");

function createClients() {
  const user = createClient(projectUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(projectUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { user, admin };
}

async function invoke(user, body) {
  const { data, error } = await user.functions.invoke("media-storage", { body });
  if (error) {
    const details = error.context instanceof Response
      ? await error.context.clone().text().catch(() => "")
      : String(error);
    throw new Error(`media-storage invoke failed: ${details || error.message}`);
  }
  return data;
}

test("real Supabase Storage API: signed upload, validation, replay rejection, download and cleanup", {
  skip: !enabled ? "Set explicit disposable-target and write approvals plus isolated Supabase test credentials." : false,
}, async () => {
  assert.match(workspaceId, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    "PROMORA_STORAGE_TEST_WORKSPACE_ID must identify a workspace in the disposable project");
  const { user, admin } = createClients();
  const created = [];
  try {
    // Optional second-user check: the token must belong to a user who is not
    // a member of workspaceId. It is never required for the base smoke test.
    if (nonMemberAccessToken) {
      const nonMember = createClient(projectUrl, anonKey, {
        global: { headers: { Authorization: `Bearer ${nonMemberAccessToken}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      await assert.rejects(
        () => invoke(nonMember, {
          action: "create_upload", workspace_id: workspaceId, kind: "image",
          content_type: "image/png", size_bytes: validPng.byteLength,
        }),
        /workspace_access_denied/,
      );
      await assert.rejects(
        () => invoke(nonMember, {
          action: "create_download", workspace_id: workspaceId,
          media_id: "00000000-0000-4000-8000-000000000001",
        }),
        /workspace_access_denied/,
      );
    }

    // Optional client-role check: this token must belong to a workspace_client
    // in workspaceId. Client users are review-only and cannot upload or download.
    if (clientAccessToken) {
      const client = createClient(projectUrl, anonKey, {
        global: { headers: { Authorization: `Bearer ${clientAccessToken}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      await assert.rejects(
        () => invoke(client, {
          action: "create_upload", workspace_id: workspaceId, kind: "image",
          content_type: "image/png", size_bytes: validPng.byteLength,
        }),
        /media_permission_denied/,
      );
      await assert.rejects(
        () => invoke(client, {
          action: "create_download", workspace_id: workspaceId,
          media_id: "00000000-0000-4000-8000-000000000001",
        }),
        /media_permission_denied/,
      );
    }

    const valid = await invoke(user, {
      action: "create_upload", workspace_id: workspaceId, kind: "image",
      content_type: "image/png", size_bytes: validPng.byteLength,
    });
    if (valid.media_id && valid.storage_key) created.push(valid);
    assert.ok(valid.media_id && valid.storage_key && valid.token && valid.signed_url);
    assert.equal(valid.bucket, bucket);

    const uploaded = await user.storage.from(bucket).uploadToSignedUrl(
      valid.storage_key, valid.token, new Blob([validPng], { type: "image/png" }),
      { contentType: "image/png" },
    );
    assert.equal(uploaded.error, null, uploaded.error?.message);
    const completed = await invoke(user, {
      action: "complete_upload", workspace_id: workspaceId, media_id: valid.media_id,
    });
    assert.equal(completed.validation_status, "validated");

    const replay = await user.storage.from(bucket).uploadToSignedUrl(
      valid.storage_key, valid.token, new Blob([validPng], { type: "image/png" }),
      { contentType: "image/png" },
    );
    assert.ok(replay.error, "replaying the signed upload must not overwrite an existing object");

    const directOverwrite = await user.storage.from(bucket).upload(
      valid.storage_key, new Blob([invalidPng], { type: "image/png" }),
      { contentType: "image/png", upsert: true },
    );
    assert.ok(directOverwrite.error,
      "authenticated Storage UPDATE/upsert must be denied for an existing validated object");

    // Versioning/replacement must allocate a fresh media row and object key.
    // The validated original is immutable and remains downloadable.
    const version = await invoke(user, {
      action: "create_upload", workspace_id: workspaceId, kind: "image",
      content_type: "image/png", size_bytes: validPng.byteLength,
    });
    if (version.media_id && version.storage_key) created.push(version);
    assert.ok(version.media_id && version.storage_key && version.token);
    assert.notEqual(version.media_id, valid.media_id, "a replacement must be a new media asset");
    assert.notEqual(version.storage_key, valid.storage_key, "a replacement must use a fresh Storage object key");
    const versionUpload = await user.storage.from(bucket).uploadToSignedUrl(
      version.storage_key, version.token, new Blob([validPng], { type: "image/png" }),
      { contentType: "image/png" },
    );
    assert.equal(versionUpload.error, null, versionUpload.error?.message);
    const versionCompleted = await invoke(user, {
      action: "complete_upload", workspace_id: workspaceId, media_id: version.media_id,
    });
    assert.equal(versionCompleted.validation_status, "validated");

    const download = await invoke(user, {
      action: "create_download", workspace_id: workspaceId, media_id: valid.media_id,
    });
    assert.ok(download.signed_url);
    const downloaded = await fetch(download.signed_url, { cache: "no-store" });
    assert.equal(downloaded.status, 200);
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), validPng,
      "the original validated object must remain byte-for-byte unchanged after replay rejection");

    const invalid = await invoke(user, {
      action: "create_upload", workspace_id: workspaceId, kind: "image",
      content_type: "image/png", size_bytes: invalidPng.byteLength,
    });
    if (invalid.media_id && invalid.storage_key) created.push(invalid);
    assert.ok(invalid.media_id && invalid.storage_key && invalid.token);
    const invalidUpload = await user.storage.from(bucket).uploadToSignedUrl(
      invalid.storage_key, invalid.token, new Blob([invalidPng], { type: "image/png" }),
      { contentType: "image/png" },
    );
    assert.equal(invalidUpload.error, null, invalidUpload.error?.message);
    await assert.rejects(
      () => invoke(user, {
        action: "complete_upload", workspace_id: workspaceId, media_id: invalid.media_id,
      }),
      /uploaded_media_content_invalid/,
    );

    const deniedDownload = await invoke(user, {
      action: "create_download", workspace_id: workspaceId, media_id: invalid.media_id,
    }).then(() => null, error => error);
    assert.ok(deniedDownload, "rejected media must not receive a signed download URL");
  } finally {
    const cleanupErrors = [];
    for (const item of created) {
      // Attempt every cleanup even if one layer fails, then fail the test with
      // all cleanup errors so a partial failure cannot silently orphan fixtures.
      const results = await Promise.all([
        admin.storage.from(bucket).remove([item.storage_key]),
        admin.from("media_asset_inspections").delete()
          .eq("media_id", item.media_id).eq("workspace_id", workspaceId),
        admin.from("media_assets").delete()
          .eq("id", item.media_id).eq("workspace_id", workspaceId),
      ]);
      for (const result of results) {
        if (result.error) cleanupErrors.push(result.error.message);
      }
    }
    assert.deepEqual(cleanupErrors, [], `fixture cleanup failed: ${cleanupErrors.join("; ")}`);
  }
});
