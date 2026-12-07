-- Server-only media content validation ledger. Preview branch only; do not apply before isolated staging review.
begin;

create table if not exists public.media_asset_inspections (
  media_id uuid primary key references public.media_assets(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  expected_content_type text not null,
  expected_size_bytes bigint not null check (expected_size_bytes between 1 and 52428800),
  validation_status text not null default 'pending'
    check (validation_status in ('pending', 'validated', 'rejected')),
  detected_content_type text,
  actual_size_bytes bigint,
  validated_at timestamptz,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint media_asset_inspections_content_type_check check (
    expected_content_type in ('image/jpeg','image/png','image/webp','image/gif',
      'video/mp4','video/quicktime','application/pdf')
  )
);

create index if not exists media_asset_inspections_workspace_status_idx
  on public.media_asset_inspections(workspace_id, validation_status);

alter table public.media_asset_inspections enable row level security;
revoke all on public.media_asset_inspections from anon, authenticated;
grant all on public.media_asset_inspections to service_role;

create or replace function private.is_media_content_validated(ws uuid, media uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.media_asset_inspections i
    where i.workspace_id = ws
      and i.media_id = media
      and i.validation_status = 'validated'
  );
$function$;

revoke all on function private.is_media_content_validated(uuid, uuid) from public, anon;
grant execute on function private.is_media_content_validated(uuid, uuid) to authenticated, service_role;

-- Direct Storage downloads are blocked until the trusted Edge Function validates
-- the uploaded file's actual signature and size. Signed URLs remain short-lived.
drop policy if exists workspace_media_select on storage.objects;
create policy workspace_media_select
on storage.objects
for select
to authenticated
using (
  bucket_id = 'workspace-media'
  and cardinality(storage.foldername(name)) = 2
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(((storage.foldername(name))[1])::uuid)
  and not private.is_workspace_client(((storage.foldername(name))[1])::uuid)
  and private.is_media_content_validated(
    ((storage.foldername(name))[1])::uuid,
    ((storage.foldername(name))[2])::uuid
  )
);

commit;

  and storage.filename(name) ~ '^[A-Za-z0-9][A-Za-z0-9._-]{15,159}(((storage.foldername(name))[1])::uuid)
  and not private.is_workspace_client(((storage.foldername(name))[1])::uuid)
  and private.is_media_content_validated(
    ((storage.foldername(name))[1])::uuid,
    ((storage.foldername(name))[2])::uuid
  )
);

commit;

  and private.is_workspace_member(((storage.foldername(name))[1])::uuid)
  and not private.is_workspace_client(((storage.foldername(name))[1])::uuid)
  and private.is_media_content_validated(
    ((storage.foldername(name))[1])::uuid,
    ((storage.foldername(name))[2])::uuid
  )
);

commit;
