-- ============================================================
-- Funzioni di fatturazione: eseguibili solo dal server
--
-- credit_minutes, increment_outstanding, deduct_outstanding e
-- next_invoice_number sono SECURITY DEFINER e non controllano chi le
-- chiama. Con il permesso EXECUTE di default (PUBLIC) chiunque abbia la
-- chiave pubblica poteva chiamarle da /rest/v1/rpc: accreditarsi minuti,
-- azzerare il debito di un cliente, consumare numeri di fattura.
-- Tutti i chiamanti della dashboard usano la service_role (billingApi.ts).
-- ============================================================

REVOKE EXECUTE ON FUNCTION public.credit_minutes(uuid, numeric, integer, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.increment_outstanding(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.deduct_outstanding(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.next_invoice_number() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.credit_minutes(uuid, numeric, integer, text, text, text, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.increment_outstanding(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.deduct_outstanding(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.next_invoice_number() TO service_role;
