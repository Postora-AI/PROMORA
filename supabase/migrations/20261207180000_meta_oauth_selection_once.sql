-- PROMORA migration 017 — make Meta account selection one-time and replay-safe.
alter table public.meta_oauth_sessions
  add column if not exists selection_claimed_at timestamptz;

create index if not exists meta_oauth_sessions_unclaimed_idx
  on public.meta_oauth_sessions (expires_at)
  where consumed_at is not null and selection_claimed_at is null;

comment on column public.meta_oauth_sessions.selection_claimed_at is
  'Set atomically before saving a selected Meta account; prevents replay and concurrent selection using the same OAuth session.';
