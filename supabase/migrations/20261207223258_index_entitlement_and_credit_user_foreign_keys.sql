-- Index nullable user-reference columns used by FK checks and admin entitlement lookups.
-- Keep partial indexes aligned with nullable FK semantics.
CREATE INDEX IF NOT EXISTS ai_credit_transactions_subject_user_id_idx
  ON public.ai_credit_transactions (subject_user_id)
  WHERE subject_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS user_entitlements_updated_by_idx
  ON public.user_entitlements (updated_by)
  WHERE updated_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS workspace_entitlements_updated_by_idx
  ON public.workspace_entitlements (updated_by)
  WHERE updated_by IS NOT NULL;
