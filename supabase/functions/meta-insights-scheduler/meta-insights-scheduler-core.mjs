export function buildSyncRequestBody(cursor, pageSize = 25) {
  if (cursor !== null && (typeof cursor !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cursor))) {
    throw new Error("invalid_scheduler_cursor");
  }
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new Error("invalid_scheduler_page_size");
  }
  return cursor ? { after_account_id: cursor, page_size: pageSize } : { page_size: pageSize };
}

export function parseSyncPageResult(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
      !Number.isSafeInteger(payload.accounts) || payload.accounts < 0 ||
      !Number.isSafeInteger(payload.observations) || payload.observations < 0 ||
      !Number.isSafeInteger(payload.failed_accounts ?? 0) || (payload.failed_accounts ?? 0) < 0 ||
      !(payload.next_account_cursor === null ||
        (typeof payload.next_account_cursor === "string" &&
         /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.next_account_cursor)))) {
    throw new Error("invalid_sync_response");
  }
  return {
    accounts: payload.accounts,
    observations: payload.observations,
    failedAccounts: payload.failed_accounts ?? 0,
    nextCursor: payload.next_account_cursor,
  };
}

export function resolveReleaseCursor(persistedCursor, candidateCursor, progressWriteSucceeded) {
  return progressWriteSucceeded ? candidateCursor : persistedCursor;
}
