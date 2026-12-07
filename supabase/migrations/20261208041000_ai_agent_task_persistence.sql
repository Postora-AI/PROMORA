-- Durable AI Agent task ownership and generated plan persistence.
alter table public.ai_tasks
  add column if not exists actor_id uuid references auth.users(id) on delete set null,
  add column if not exists plan jsonb not null default '{}'::jsonb,
  add column if not exists error_code text,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists completed_at timestamptz;

alter table public.ai_tasks
  add constraint ai_tasks_plan_object check (jsonb_typeof(plan) = 'object');

create index if not exists ai_tasks_workspace_created_idx
  on public.ai_tasks(workspace_id, created_at desc);
create index if not exists ai_tasks_actor_created_idx
  on public.ai_tasks(actor_id, created_at desc);

comment on column public.ai_tasks.actor_id is
  'Authenticated user who initiated the AI Agent task; nullable only for legacy rows.';
comment on column public.ai_tasks.plan is
  'Validated structured AI campaign plan and execution summary. Generated content is persisted separately in content_items.';
