-- Durable website inquiries for shadow and direct delivery.
-- n8n mode does not read or write these tables.
-- Apply this migration before setting AIFA_INQUIRY_DELIVERY_MODE to shadow or direct.
-- The service role bypasses RLS. anon and authenticated have no grants and no policies.

create table if not exists public.website_inquiries (
  id uuid primary key default gen_random_uuid(),
  form_type text not null check (char_length(form_type) between 1 and 200),
  fields jsonb not null,
  created_at timestamptz not null default now(),
  alert_sent_at timestamptz,
  autoreply_sent_at timestamptz,
  digested_at timestamptz,
  shadow boolean not null default false,
  alert_attempts integer not null default 0 check (alert_attempts >= 0),
  autoreply_attempts integer not null default 0 check (autoreply_attempts >= 0)
);

create index if not exists website_inquiries_undigested_idx
  on public.website_inquiries (shadow, created_at)
  where digested_at is null;

create table if not exists public.digest_runs (
  run_key text primary key check (run_key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  sent_at timestamptz not null default now()
);

alter table public.website_inquiries enable row level security;
alter table public.website_inquiries force row level security;
alter table public.digest_runs enable row level security;
alter table public.digest_runs force row level security;

revoke all on table public.website_inquiries from public, anon, authenticated;
revoke all on table public.digest_runs from public, anon, authenticated;

grant select, insert, update, delete on table public.website_inquiries to service_role;
grant select, insert, update, delete on table public.digest_runs to service_role;
