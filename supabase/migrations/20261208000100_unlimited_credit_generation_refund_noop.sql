-- Unlimited-credit requests are recorded with delta=0. If generation later fails,
-- no credit was deducted, so treat refund as a successful no-op and avoid a false
-- refund-pending state. Real negative debits retain the idempotent reversal path.
CREATE OR REPLACE FUNCTION public.refund_workspace_ai_credits(
  p_debit_transaction_id uuid,
  p_reason text DEFAULT 'ai_generation_refund'
)
RETURNS TABLE(transaction_id uuid, balance_after integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  debit_workspace uuid;
  debit_delta integer;
  debit_user uuid;
  debit_reason text;
  debit_balance integer;
  existing_id uuid;
  existing_balance integer;
  current_balance bigint;
  refund_id uuid;
  refund_amount integer;
BEGIN
  IF p_debit_transaction_id IS NULL THEN
    RAISE EXCEPTION 'debit_transaction_required' USING errcode = '22023';
  END IF;

  SELECT t.workspace_id, t.delta, t.subject_user_id, t.reason, t.balance_after
    INTO debit_workspace, debit_delta, debit_user, debit_reason, debit_balance
  FROM public.ai_credit_transactions t
  WHERE t.id = p_debit_transaction_id;

  IF debit_workspace IS NULL THEN
    RAISE EXCEPTION 'refundable_debit_not_found' USING errcode = '22023';
  END IF;

  IF debit_delta = 0 AND debit_reason LIKE 'unlimited_usage:%' THEN
    RETURN QUERY SELECT p_debit_transaction_id, debit_balance;
    RETURN;
  END IF;

  IF debit_delta >= 0 THEN
    RAISE EXCEPTION 'refundable_debit_not_found' USING errcode = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(debit_workspace::text, 0)
  );

  SELECT t.id, t.balance_after
    INTO existing_id, existing_balance
  FROM public.ai_credit_transactions t
  WHERE t.reverses_transaction_id = p_debit_transaction_id;

  IF existing_id IS NOT NULL THEN
    RETURN QUERY SELECT existing_id, existing_balance;
    RETURN;
  END IF;

  SELECT coalesce(sum(t.delta), 0)
    INTO current_balance
  FROM public.ai_credit_transactions t
  WHERE t.workspace_id = debit_workspace
    AND t.subject_user_id IS NOT DISTINCT FROM debit_user;

  refund_amount := -debit_delta;
  IF current_balance + refund_amount > 2147483647 THEN
    RAISE EXCEPTION 'credit_balance_out_of_range' USING errcode = '22003';
  END IF;

  INSERT INTO public.ai_credit_transactions (
    workspace_id, subject_user_id, delta, reason, balance_after, reverses_transaction_id
  ) VALUES (
    debit_workspace,
    debit_user,
    refund_amount,
    left(coalesce(nullif(trim(p_reason), ''), 'ai_generation_refund'), 120),
    (current_balance + refund_amount)::integer,
    p_debit_transaction_id
  )
  RETURNING id INTO refund_id;

  RETURN QUERY SELECT refund_id, (current_balance + refund_amount)::integer;
END;
$function$;
