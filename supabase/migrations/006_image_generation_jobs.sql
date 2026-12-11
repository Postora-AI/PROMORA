-- Add a distinct ledger kind for text-to-image generation.
-- Existing image_edit rows and idempotency constraints are unchanged.
alter table public.generation_jobs
  drop constraint if exists generation_jobs_kind_check;

alter table public.generation_jobs
  add constraint generation_jobs_kind_check
  check (kind in ('video_clip', 'image_edit', 'image_generate', 'stt', 'render'));
