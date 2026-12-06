-- Blog posts / project journal for the Hdpeduct website.
-- Run this once in the Supabase SQL Editor (or via `supabase db push`).
-- Until it is applied, the website keeps blog posts in browser localStorage.

create table if not exists public.blog_posts (
  id text primary key,
  title text not null,
  category text not null default 'Project Update',
  status text not null default 'Upcoming',
  content text not null default '',
  image text not null default '',
  post_date date,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.blog_posts enable row level security;

drop policy if exists "Public can read blog posts" on public.blog_posts;
create policy "Public can read blog posts"
  on public.blog_posts for select
  to anon, authenticated
  using (true);

drop policy if exists "Admins can manage blog posts" on public.blog_posts;
create policy "Admins can manage blog posts"
  on public.blog_posts for all
  to authenticated
  using (exists (select 1 from public.admin_users where admin_users.user_id = (select auth.uid())))
  with check (exists (select 1 from public.admin_users where admin_users.user_id = (select auth.uid())));

grant select on public.blog_posts to anon, authenticated;
grant insert, update, delete on public.blog_posts to authenticated;
