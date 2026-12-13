-- ============================================================
-- profiles: role e is_active modificabili solo dal server
--
-- La policy profiles_update_own lascia aggiornare la propria riga, ma i
-- permessi di tabella di Supabase coprono tutte le colonne: un utente
-- poteva impostarsi role = 'admin'. Da qui in poi l'utente aggiorna solo
-- i propri dati personali; role e is_active restano alla service_role
-- (rotta /api/admin/users).
-- ============================================================

REVOKE UPDATE ON public.profiles FROM anon, authenticated;
GRANT UPDATE (full_name, phone, company) ON public.profiles TO authenticated;
