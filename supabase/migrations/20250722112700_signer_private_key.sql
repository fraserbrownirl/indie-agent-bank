-- Store the P-256 signer private key (PKCS8 DER, base64-encoded) so
-- executePayout can sign wallet transfer intents to settle off-ramp
-- transactions via Dakota's wallets.createTransaction endpoint.
--
-- PRODUCTION NOTE: This column is a sandbox/demo convenience. In
-- production, private keys MUST live in a KMS (AWS KMS, GCP Cloud KMS,
-- HashiCorp Vault) — never in the application database. Migrate to a
-- KMS reference (e.g. KMS key ARN) before going live.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS dakota_signer_private_key text;

-- No additional RLS policy needed: profiles already has RLS enabled and
-- all existing select policies use explicit column lists or are scoped to
-- auth.uid(). The service-role client (used by agent-facing routes)
-- bypasses RLS. Browser-facing queries select specific columns and will
-- never include this column.
