# IndieAgentBank

IndieAgentBank is a Dakota-powered treasury console where a human owner completes KYB and provisions budgeted, policy-walled wallets for AI agents. Agents authenticate with scoped API keys and spend autonomously within hard limits — every transaction carries a reason and a full policy verdict in the audit ledger. Built with Next.js App Router, Supabase (auth, Postgres, RLS), and the Dakota TypeScript SDK.

## Live demo

- **App:** https://indie-agent-bank.vercel.app (Dakota sandbox — sign up to provision your own treasury)
- **Demo agent:** exercises the auto-approve (201), queued-for-approval (202), and policy-blocked (403) spend paths:

  ```bash
  BASE_URL=https://indie-agent-bank.vercel.app AGENT_API_KEY=<agent key> npm run demo:agent
  ```

  Over-threshold spends land in the Approvals queue; approving one signs a USDC transfer from the Dakota treasury wallet (Sepolia) that funds an off-ramp payout.

## How money moves

1. Owner signs up, completes sandbox KYB, and gets a Dakota business wallet (treasury) plus an on-ramp account. Onboarding registers a P-256 signer and attaches a wallet policy (single-signature allow + $10k hard deny).
2. Simulated USD deposits convert to USDC in the treasury wallet.
3. An agent calls `POST /api/agent/pay` with its API key, a payee, an amount, and a reason. The policy engine checks: agent active, per-transaction cap, monthly budget, payee allowlist, auto-approve threshold.
4. Auto-approved (or owner-approved) spends create a Dakota off-ramp transaction, then sign and send USDC from the treasury wallet to fund it. Settlement status reconciles back into the ledger.

## Setup

1. Copy environment variables:

   ```bash
   cp .env.example .env.local
   ```

   Fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `DAKOTA_API_KEY`.

2. Apply the database migration to your Supabase project (SQL Editor or Supabase CLI):

   ```bash
   supabase db push
   ```

   Or run the SQL in `supabase/migrations/20250722102400_initial_schema.sql` manually.

3. Start the development server:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000), create an account, and sign in to reach the dashboard.

## Stack

- **Next.js** (App Router) + Tailwind CSS
- **Supabase** — email/password auth, Postgres, row-level security
- **Dakota TypeScript SDK** — server-only treasury operations (`lib/dakota.ts`)

## Project layout

- `app/` — routes (auth, dashboard stubs, logout handler)
- `lib/supabase/` — browser/server Supabase clients and middleware helper
- `lib/dakota.ts` — Dakota SDK singleton (server-only)
- `supabase/migrations/` — SQL schema migrations

## Security notes

- Real keys belong in `.env.local` (gitignored). Never commit `SUPABASE_SERVICE_ROLE_KEY` or `DAKOTA_API_KEY`.
- The Dakota treasury signing key (P-256) is stored in `profiles.dakota_signer_private_key`, readable **only by the service role** — column-level grants (`supabase/migrations/20250722130500_lock_signer_key.sql`) block it from PostgREST client queries. This is a sandbox-demo tradeoff; a production deployment should keep signing keys in a KMS/HSM and never in Postgres.
- Sandbox-only flows (KYB auto-approval, simulated deposits) are gated behind `DAKOTA_ENV !== "production"`.
- Agent API keys are shown once at creation and stored as SHA-256 hashes.
- Payout execution uses an atomic status claim so retried or concurrent approvals cannot double-spend.

## Acknowledgements

Built for the Dakota agentic-payments challenge. The use case was inspired by [jeffdag/indiebank-challenge](https://github.com/jeffdag/indiebank-challenge); this codebase was written from scratch and shares no code with it.

## License

[MIT](./LICENSE)
