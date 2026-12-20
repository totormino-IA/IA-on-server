-- Les contenus sont chiffrés côté navigateur (AES-GCM) : Supabase ne stocke que du texte illisible.
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title_enc text not null,
  created_at timestamptz not null default now()
);
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  role text not null check (role in ('user','assistant')),
  content_enc text not null,
  created_at timestamptz not null default now()
);
create index on public.messages (conversation_id, created_at);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;

create policy "conv: propriétaire" on public.conversations
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "msg: propriétaire" on public.messages
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
