create index if not exists ai_generation_requests_actor_id_idx
  on public.ai_generation_requests (actor_id);

create index if not exists ai_generation_requests_credit_transaction_id_idx
  on public.ai_generation_requests (credit_transaction_id);

create index if not exists meta_oauth_sessions_workspace_id_idx
  on public.meta_oauth_sessions (workspace_id);
