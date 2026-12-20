-- Mémoire à long terme de Jarvis. Chaque souvenir est chiffré dans le navigateur (AES-GCM) :
-- Supabase ne voit que du texte illisible, sans catégorie ni nom de projet en clair.
-- L'id est généré côté navigateur et sert de « donnée authentifiée » au chiffrement : un souvenir
-- copié vers une autre ligne (ou vers une autre table) ne se déchiffre plus.
create table public.memories (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  content_enc text not null check (length(content_enc) between 40 and 4000),
  created_at timestamptz not null default now()
);
create index on public.memories (user_id, created_at);

alter table public.memories enable row level security;
alter table public.memories force row level security;
create policy "mem: propriétaire" on public.memories
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Plafond de 200 souvenirs, appliqué côté base (même si le navigateur était contourné).
create or replace function public.memories_cap() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if (select count(*) from public.memories where user_id = new.user_id) >= 200 then
    raise exception 'limite de souvenirs atteinte';
  end if;
  return new;
end $$;
create trigger memories_cap before insert on public.memories
  for each row execute function public.memories_cap();

-- Défense en profondeur : le rôle anonyme (non connecté) n'a aucun droit sur les tables de Jarvis.
revoke all on public.memories, public.conversations, public.messages from anon;
