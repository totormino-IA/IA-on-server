-- Auto-amélioration : pistes trouvées par le petit LLM + état de la relecture.
-- Le contenu est chiffré dans le navigateur (AES-GCM, même clé que le reste) : Supabase ne voit ni le titre,
-- ni le fichier concerné, ni le détail. Seul le statut (new/seen/dismissed/applied) est en clair.
create table public.improve_findings (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  content_enc text not null check (length(content_enc) between 40 and 6000),
  status text not null default 'new' check (status in ('new','seen','dismissed','applied')),
  created_at timestamptz not null default now()
);
create index on public.improve_findings (user_id, created_at);

-- Une seule ligne par utilisateur : la liste (chiffrée) de ce qui a déjà été relu.
create table public.improve_state (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  content_enc text not null check (length(content_enc) between 40 and 200000),
  updated_at timestamptz not null default now()
);

alter table public.improve_findings enable row level security;
alter table public.improve_findings force row level security;
alter table public.improve_state enable row level security;
alter table public.improve_state force row level security;
create policy "imp: propriétaire" on public.improve_findings
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "imp state: propriétaire" on public.improve_state
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Plafond de 300 pistes, appliqué côté base.
create or replace function public.improve_cap() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if (select count(*) from public.improve_findings where user_id = new.user_id) >= 300 then
    raise exception 'limite de pistes atteinte';
  end if;
  return new;
end $$;
create trigger improve_cap before insert on public.improve_findings
  for each row execute function public.improve_cap();

revoke all on public.improve_findings, public.improve_state from anon;
