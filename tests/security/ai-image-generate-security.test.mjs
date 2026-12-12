import test from "node:test";
import assert from "node:assert/strict";
import { isAllowedImageOrigin, isValidImageBytes, resolveImageOrigins, validateImagePayload } from "../../supabase/functions/ai-image-generate/ai-image-security.mjs";

const base = {
  workspace_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  request_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  prompt: "Create a premium product image for a coffee brand.",
  aspect_ratio: "4:3",
};

test("image endpoint accepts configured and exact Preview origins only", () => {
  const allowed = resolveImageOrigins("https://preview.example.test,http://localhost:5173");
  assert.equal(isAllowedImageOrigin("https://preview.example.test", allowed), true);
  assert.equal(isAllowedImageOrigin("https://abc123.promora-preview.pages.dev", allowed), true);
  assert.equal(isAllowedImageOrigin("https://promora-preview.jawadazimkhan.workers.dev", allowed), true);
  assert.equal(isAllowedImageOrigin("https://44d1ba1f-promora-preview.jawadazimkhan.workers.dev", allowed), true);
  assert.equal(isAllowedImageOrigin("https://not-a-version-promora-preview.jawadazimkhan.workers.dev", allowed), false);
  assert.equal(isAllowedImageOrigin("https://promora-preview.pages.dev.attacker.test", allowed), false);
  assert.equal(isAllowedImageOrigin("null", allowed), false);
});

test("image request validates UUIDs, prompt size and supported aspect ratios", () => {
  assert.equal(validateImagePayload(base).ok, true);
  assert.equal(validateImagePayload({ ...base, request_id: "bad" }).reason, "invalid_request_id");
  assert.equal(validateImagePayload({ ...base, prompt: "tiny" }).reason, "invalid_prompt");
  assert.equal(validateImagePayload({ ...base, prompt: "x".repeat(4001) }).reason, "invalid_prompt");
  for (const ratio of ["1:1","2:3","3:2","3:4","4:3","4:5","5:4","9:16","16:9","21:9"]) assert.equal(validateImagePayload({ ...base, aspect_ratio: ratio }).ok, true, ratio);
  assert.equal(validateImagePayload({ ...base, aspect_ratio: "100:1" }).reason, "invalid_aspect_ratio");
  assert.equal(validateImagePayload({ ...base, source_media_id: "bad" }).reason, "invalid_source_media_id");
  assert.equal(validateImagePayload({ ...base, extra: true }).reason, "invalid_payload");
});

test("image signature checks reject spoofed or unsupported bytes", () => {
  assert.equal(isValidImageBytes(new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), "image/png"), true);
  assert.equal(isValidImageBytes(new Uint8Array([0xff,0xd8,0xff]), "image/jpeg"), true);
  assert.equal(isValidImageBytes(new TextEncoder().encode("<html>"), "image/png"), false);
  assert.equal(isValidImageBytes(new Uint8Array([1,2,3]), "image/gif"), false);
});

test("image edit requests accept a valid workspace media UUID",()=>{assert.equal(validateImagePayload({...base,source_media_id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc"}).ok,true);});

import { shouldRetryPendingImageEditRefund } from "../../supabase/functions/ai-image-edit/refund-recovery.mjs";

test("image edit retries a failed credit refund only when a debit transaction is recorded", () => {
  assert.equal(shouldRetryPendingImageEditRefund({
    status: "failed",
    error_code: "edit_failed_refund_pending",
    credit_transaction_id: "debit-123",
  }), true);
  assert.equal(shouldRetryPendingImageEditRefund({
    status: "failed",
    error_code: "edit_failed_refunded",
    credit_transaction_id: "debit-123",
  }), false);
  assert.equal(shouldRetryPendingImageEditRefund({
    status: "pending",
    error_code: "edit_failed_refund_pending",
    credit_transaction_id: "debit-123",
  }), false);
  assert.equal(shouldRetryPendingImageEditRefund({
    status: "failed",
    error_code: "edit_failed_refund_pending",
    credit_transaction_id: null,
  }), false);
});
