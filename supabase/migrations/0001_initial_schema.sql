-- Ryne initial PostgreSQL schema & Row-Level Security
-- Run this migration in your Supabase SQL Editor or via Supabase CLI.

create extension if not exists pgcrypto;

-- 1. Voice Profiles
create table if not exists public.voice_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  preset text not null default 'Academic',
  is_active boolean not null default false,
  total_words integer not null default 0,
  model_data jsonb not null default '{}'::jsonb,
  feedback_weights jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists voice_profiles_user_id_idx
  on public.voice_profiles (user_id);

-- 2. Training Documents (user-owned original papers, deletable anytime)
create table if not exists public.training_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  voice_profile_id uuid not null references public.voice_profiles(id) on delete cascade,
  filename text not null,
  source_type text not null default 'upload',
  content text not null,
  word_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists training_documents_user_id_idx
  on public.training_documents (user_id);

create index if not exists training_documents_profile_id_idx
  on public.training_documents (voice_profile_id);

-- 3. Paraphrase History
create table if not exists public.paraphrase_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  voice_profile_id uuid references public.voice_profiles(id) on delete set null,
  voice_name text not null,
  original_text text not null,
  rewritten_text text not null,
  strength text not null default 'balanced',
  freeze_words text[] not null default '{}'::text[],
  match_before integer not null default 0,
  match_after integer not null default 0,
  breakdown jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists paraphrase_history_user_created_idx
  on public.paraphrase_history (user_id, created_at desc);

-- Updated_at trigger (SECURITY INVOKER with empty search_path)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists voice_profiles_set_updated_at on public.voice_profiles;
create trigger voice_profiles_set_updated_at
  before update on public.voice_profiles
  for each row
  execute function public.set_updated_at();

-- Enable Row-Level Security on all exposed tables
alter table public.voice_profiles enable row level security;
alter table public.training_documents enable row level security;
alter table public.paraphrase_history enable row level security;

-- RLS Policies: voice_profiles
create policy "voice_profiles_select_own"
  on public.voice_profiles for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "voice_profiles_insert_own"
  on public.voice_profiles for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "voice_profiles_update_own"
  on public.voice_profiles for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "voice_profiles_delete_own"
  on public.voice_profiles for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

-- RLS Policies: training_documents
create policy "training_documents_select_own"
  on public.training_documents for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "training_documents_insert_own"
  on public.training_documents for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "training_documents_update_own"
  on public.training_documents for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "training_documents_delete_own"
  on public.training_documents for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

-- RLS Policies: paraphrase_history
create policy "paraphrase_history_select_own"
  on public.paraphrase_history for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "paraphrase_history_insert_own"
  on public.paraphrase_history for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "paraphrase_history_update_own"
  on public.paraphrase_history for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "paraphrase_history_delete_own"
  on public.paraphrase_history for delete
  to authenticated
  using ( (select auth.uid()) = user_id );
