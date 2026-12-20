-- RuangMateri schema for a dedicated Supabase project (separate from Komplain Jabar).
-- Live backend currently: Vercel Function api/db.js + private Vercel Blob document.
-- Run this in the new Supabase project SQL editor when migrating; enable RLS and
-- expose writes only through RPC/service role, reads of approved content publicly.
create extension if not exists pgcrypto;
create table if not exists public.profiles (
  id uuid primary key, username text unique not null, display_name text not null,
  email text unique, role text not null default 'user' check (role in ('user','moderator','admin')),
  trusted boolean not null default false, kind text, level text, semester int,
  verified boolean not null default false, bio text, created_at timestamptz default now());
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(), author_id uuid references public.profiles(id),
  title text not null, body text not null, topic text not null, category text not null,
  semester int, scope text, tags text[] default '{}', class_id uuid,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  hidden boolean default false, hide_reason text, best_answer_id uuid,
  created_at timestamptz default now(), edited_at timestamptz);
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(), post_id uuid references public.posts(id) on delete cascade,
  author_id uuid references public.profiles(id), parent_id uuid references public.comments(id),
  body text not null, created_at timestamptz default now());
create table if not exists public.votes (
  post_id uuid references public.posts(id) on delete cascade,
  user_id uuid references public.profiles(id), value int check (value in (-1,1)),
  primary key (post_id, user_id));
create table if not exists public.follows (
  follower_id uuid references public.profiles(id), following_id uuid references public.profiles(id),
  primary key (follower_id, following_id));
create table if not exists public.topic_follows (
  user_id uuid references public.profiles(id), topic text, primary key (user_id, topic));
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(), owner_id uuid references public.profiles(id),
  name text not null, description text, topic text, schedule text, capacity int default 30,
  price int default 0, materials text[] default '{}', created_at timestamptz default now());
create table if not exists public.bookings (
  class_id uuid references public.classes(id) on delete cascade,
  user_id uuid references public.profiles(id),
  status text check (status in ('terdaftar','menunggu-pembayaran','lunas','batal')),
  created_at timestamptz default now(), primary key (class_id, user_id));
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id),
  icon text, text text, route text, read boolean default false, created_at timestamptz default now());
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(), actor_id uuid, action text, target text,
  reason text, created_at timestamptz default now());
alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.votes enable row level security;
alter table public.follows enable row level security;
alter table public.topic_follows enable row level security;
alter table public.classes enable row level security;
alter table public.bookings enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log enable row level security;
create policy "approved posts public" on public.posts for select using (status='approved' and not hidden);
create policy "comments public" on public.comments for select using (true);
create policy "classes public" on public.classes for select using (true);
create policy "profiles public" on public.profiles for select using (true);
