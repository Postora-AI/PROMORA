-- PROMORA migration 006 — indexes for four-role RBAC foreign keys
-- Adds covering indexes identified by Supabase Database Advisor after migration 005.
create index if not exists client_content_assignments_content_fk_idx
  on public.client_content_assignments(workspace_id, content_item_id);
create index if not exists client_content_assignments_assigned_by_idx
  on public.client_content_assignments(assigned_by);
create index if not exists content_reviews_content_fk_idx
  on public.content_reviews(workspace_id, content_item_id);
