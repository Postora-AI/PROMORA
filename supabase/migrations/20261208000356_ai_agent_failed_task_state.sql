alter table public.ai_tasks drop constraint if exists ai_tasks_status_check;
alter table public.ai_tasks
  add constraint ai_tasks_status_check
  check (status = any (array['planning','running','paused','completed','needs_attention','failed']::text[]));
