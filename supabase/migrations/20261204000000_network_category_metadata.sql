alter table public.categories
  add column if not exists image text not null default '';

alter table public.partners
  add column if not exists role text not null default 'Connection',
  add column if not exists link text not null default '';
