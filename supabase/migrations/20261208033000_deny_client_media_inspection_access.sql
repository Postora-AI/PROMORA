-- Explicitly deny browser roles access to backend-only media validation records.
-- Service-role Edge Functions continue to access the table through their privileged client.
drop policy if exists media_asset_inspections_deny_client_access on public.media_asset_inspections;
create policy media_asset_inspections_deny_client_access
on public.media_asset_inspections
for all
to anon, authenticated
using (false)
with check (false);
