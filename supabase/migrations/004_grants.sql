-- Depuis le 30 oct. 2026, Supabase n'accorde plus automatiquement les droits SELECT/INSERT/UPDATE/DELETE
-- sur les nouvelles tables de « public ». Sans GRANT, PostgREST répond 403 (erreur Postgres 42501
-- « permission denied for table ») AVANT même d'évaluer les politiques RLS.
-- Les politiques RLS restent le vrai filtre : chaque utilisateur ne voit que ses lignes.
-- Idempotent : peut être exécuté plusieurs fois, dans le SQL Editor.
grant select, insert, update, delete on public.memories         to authenticated;
grant select, insert, update, delete on public.improve_findings to authenticated;
grant select, insert, update, delete on public.improve_state    to authenticated;
-- Par sécurité, on réaffirme aussi les tables de 001 (sans effet si elles ont déjà ces droits).
grant select, insert, update, delete on public.conversations    to authenticated;
grant select, insert, update, delete on public.messages         to authenticated;

-- Le rôle anonyme (non connecté) n'a toujours rien.
revoke all on public.memories, public.improve_findings, public.improve_state,
              public.conversations, public.messages from anon;
