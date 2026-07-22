import { hashAgentKey } from "@/lib/agent-keys";
import { getAdminClient } from "@/lib/supabase/admin";
import { evaluatePolicy } from "@/lib/policy";
import { executePayout } from "@/lib/payouts";
import { z } from "zod";

const PayBodySchema = z.object({
  payee_id: z.string().uuid(),
  amount_cents: z.number().int().positive(),
  reason: z.string().min(1),
  receipt_url: z.string().url().optional(),
});

type AgentRow = {
  id: string;
  owner_id: string;
  name: string;
  status: "active" | "frozen";
  per_tx_cap_cents: number;
  monthly_budget_cents: number;
  auto_approve_threshold_cents: number;
  allowlist_only: boolean;
};

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice(7);
}

export async function POST(request: Request) {
  const supabase = getAdminClient();

  // --- Authenticate via API key ---
  const apiKey = extractBearerToken(request);
  if (!apiKey || !apiKey.startsWith("iab_live_")) {
    return Response.json({ error: "Missing or invalid API key" }, { status: 401 });
  }

  const keyHash = hashAgentKey(apiKey);
  const { data: agent, error: agentErr } = await supabase
    .from("agents")
    .select("id, owner_id, name, status, per_tx_cap_cents, monthly_budget_cents, auto_approve_threshold_cents, allowlist_only")
    .eq("api_key_hash", keyHash)
    .single<AgentRow>();

  if (agentErr || !agent) {
    return Response.json({ error: "Invalid API key" }, { status: 401 });
  }

  // --- Parse body ---
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 422 });
  }

  const parsed = PayBodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues }, { status: 422 });
  }

  const { payee_id, amount_cents, reason, receipt_url } = parsed.data;

  // --- Verify payee belongs to the same owner ---
  const { data: payee, error: payeeErr } = await supabase
    .from("payees")
    .select("id, owner_id, name")
    .eq("id", payee_id)
    .single();

  if (payeeErr || !payee) {
    return Response.json({ error: "Payee not found" }, { status: 404 });
  }

  if (payee.owner_id !== agent.owner_id) {
    return Response.json({ error: "Payee not found" }, { status: 404 });
  }

  // --- Check allowlist membership ---
  const { count: allowlistCount } = await supabase
    .from("agent_payees")
    .select("*", { count: "exact", head: true })
    .eq("agent_id", agent.id)
    .eq("payee_id", payee_id);

  const payeeAllowlisted = (allowlistCount ?? 0) > 0;

  // --- Compute month spent (calendar month) ---
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const activeStatuses = [
    "auto_approved",
    "approved",
    "executing",
    "settled",
    "pending_approval",
  ];

  const { data: spendRows } = await supabase
    .from("agent_transactions")
    .select("amount_cents")
    .eq("agent_id", agent.id)
    .in("status", activeStatuses)
    .gte("created_at", monthStart);

  const monthSpentCents = (spendRows ?? []).reduce(
    (sum, row) => sum + (row.amount_cents as number),
    0,
  );

  // --- Evaluate policy ---
  const verdict = evaluatePolicy({
    agent: {
      status: agent.status,
      per_tx_cap_cents: agent.per_tx_cap_cents,
      monthly_budget_cents: agent.monthly_budget_cents,
      auto_approve_threshold_cents: agent.auto_approve_threshold_cents,
      allowlist_only: agent.allowlist_only,
    },
    amountCents: amount_cents,
    payeeAllowlisted,
    monthSpentCents,
  });

  // Map verdict outcome to transaction status
  const statusMap = {
    blocked: "blocked",
    queued: "pending_approval",
    auto_approved: "auto_approved",
  } as const;
  const txStatus = statusMap[verdict.outcome];

  // --- Insert transaction ---
  const { data: txRow, error: insertErr } = await supabase
    .from("agent_transactions")
    .insert({
      agent_id: agent.id,
      owner_id: agent.owner_id,
      payee_id,
      amount_cents,
      reason,
      receipt_url: receipt_url ?? null,
      status: txStatus,
      policy_verdict: verdict,
    })
    .select("id")
    .single();

  if (insertErr || !txRow) {
    return Response.json(
      { error: insertErr?.message ?? "Failed to create transaction" },
      { status: 500 },
    );
  }

  // --- If blocked → 403 ---
  if (verdict.outcome === "blocked") {
    return Response.json(
      {
        transaction_id: txRow.id,
        status: "blocked",
        verdict,
      },
      { status: 403 },
    );
  }

  // --- If queued → 202 ---
  if (verdict.outcome === "queued") {
    return Response.json(
      {
        transaction_id: txRow.id,
        status: "pending_approval",
        verdict,
      },
      { status: 202 },
    );
  }

  // --- Auto-approved → execute payout ---
  const result = await executePayout(txRow.id);

  // Reload to get final state
  const { data: finalTx } = await supabase
    .from("agent_transactions")
    .select("id, status, dakota_transaction_id, policy_verdict")
    .eq("id", txRow.id)
    .single();

  return Response.json(
    {
      transaction_id: txRow.id,
      status: finalTx?.status ?? result.status,
      verdict: finalTx?.policy_verdict ?? verdict,
      dakota_transaction_id: finalTx?.dakota_transaction_id ?? (result.dakotaTransactionId || undefined),
    },
    { status: 201 },
  );
}
