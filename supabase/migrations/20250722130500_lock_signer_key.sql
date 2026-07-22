-- Lock down profiles.dakota_signer_private_key with column-level privileges.
-- RLS is row-scoped only: without this, any authenticated owner could read
-- their treasury signing key from the browser (select('*') via PostgREST)
-- and sign Dakota transfers outside the app's policy engine.
--
-- Table-level grants override column-level revokes, so we revoke the table
-- grants and re-grant only the safe columns. The service role bypasses this
-- (it retains full access), which is what lib/payouts.ts and the onboarding
-- key write use.

REVOKE SELECT, INSERT, UPDATE ON public.profiles FROM anon, authenticated;

GRANT SELECT (
  id,
  email,
  display_name,
  dakota_customer_id,
  dakota_wallet_id,
  dakota_wallet_address,
  dakota_onramp_account_id,
  onboarding_status,
  created_at
) ON public.profiles TO authenticated;

GRANT UPDATE (
  display_name,
  dakota_customer_id,
  dakota_wallet_id,
  dakota_wallet_address,
  dakota_onramp_account_id,
  onboarding_status
) ON public.profiles TO authenticated;
