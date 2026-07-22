-- Indie Agent Bank — initial schema

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  email text,
  display_name text,
  dakota_customer_id text,
  dakota_wallet_id text,
  dakota_wallet_address text,
  dakota_onramp_account_id text,
  onboarding_status text NOT NULL DEFAULT 'not_started'
    CHECK (onboarding_status IN ('not_started', 'provisioning', 'active', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'frozen')),
  monthly_budget_cents int NOT NULL DEFAULT 0,
  per_tx_cap_cents int NOT NULL DEFAULT 0,
  auto_approve_threshold_cents int NOT NULL DEFAULT 0,
  allowlist_only boolean NOT NULL DEFAULT true,
  api_key_hash text UNIQUE,
  api_key_prefix text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE,
  name text NOT NULL,
  account_number text NOT NULL,
  routing_number text NOT NULL,
  account_type text NOT NULL DEFAULT 'checking',
  dakota_recipient_id text,
  dakota_destination_id text,
  dakota_account_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.agent_payees (
  agent_id uuid NOT NULL REFERENCES public.agents ON DELETE CASCADE,
  payee_id uuid NOT NULL REFERENCES public.payees ON DELETE CASCADE,
  PRIMARY KEY (agent_id, payee_id)
);

CREATE TABLE IF NOT EXISTS public.agent_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.agents ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE,
  payee_id uuid REFERENCES public.payees ON DELETE SET NULL,
  amount_cents int NOT NULL,
  reason text NOT NULL,
  receipt_url text,
  status text NOT NULL DEFAULT 'pending_approval'
    CHECK (status IN (
      'pending_approval',
      'approved',
      'denied',
      'executing',
      'settled',
      'failed',
      'blocked',
      'auto_approved'
    )),
  policy_verdict jsonb,
  dakota_transaction_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email)
  VALUES (new.id, new.email);
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_payees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can select own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id);

CREATE POLICY "Owners can select agents"
  ON public.agents FOR SELECT
  USING (owner_id = auth.uid());

CREATE POLICY "Owners can insert agents"
  ON public.agents FOR INSERT
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Owners can update agents"
  ON public.agents FOR UPDATE
  USING (owner_id = auth.uid());

CREATE POLICY "Owners can select payees"
  ON public.payees FOR SELECT
  USING (owner_id = auth.uid());

CREATE POLICY "Owners can insert payees"
  ON public.payees FOR INSERT
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Owners can update payees"
  ON public.payees FOR UPDATE
  USING (owner_id = auth.uid());

CREATE POLICY "Owners can select agent_payees"
  ON public.agent_payees FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.agents
      WHERE agents.id = agent_payees.agent_id
        AND agents.owner_id = auth.uid()
    )
  );

CREATE POLICY "Owners can insert agent_payees"
  ON public.agent_payees FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.agents
      WHERE agents.id = agent_payees.agent_id
        AND agents.owner_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1 FROM public.payees
      WHERE payees.id = agent_payees.payee_id
        AND payees.owner_id = auth.uid()
    )
  );

CREATE POLICY "Owners can update agent_payees"
  ON public.agent_payees FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.agents
      WHERE agents.id = agent_payees.agent_id
        AND agents.owner_id = auth.uid()
    )
  );

CREATE POLICY "Owners can delete agents"
  ON public.agents FOR DELETE
  USING (owner_id = auth.uid());

CREATE POLICY "Owners can delete payees"
  ON public.payees FOR DELETE
  USING (owner_id = auth.uid());

CREATE POLICY "Owners can delete agent_payees"
  ON public.agent_payees FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.agents
      WHERE agents.id = agent_payees.agent_id
        AND agents.owner_id = auth.uid()
    )
  );

CREATE POLICY "Owners can select agent_transactions"
  ON public.agent_transactions FOR SELECT
  USING (owner_id = auth.uid());

CREATE POLICY "Owners can insert agent_transactions"
  ON public.agent_transactions FOR INSERT
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Owners can update agent_transactions"
  ON public.agent_transactions FOR UPDATE
  USING (owner_id = auth.uid());
