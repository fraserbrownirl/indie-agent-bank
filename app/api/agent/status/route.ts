import { hashAgentKey } from "@/lib/agent-keys";
import { getAdminClient } from "@/lib/supabase/admin";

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

export async function GET(request: Request) {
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

  // --- Compute month spent ---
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

  const remainingBudgetCents =
    agent.monthly_budget_cents === 0
      ? null
      : Math.max(0, agent.monthly_budget_cents - monthSpentCents);

  // --- Allowlisted payees ---
  const { data: allowlistRows } = await supabase
    .from("agent_payees")
    .select("payee_id")
    .eq("agent_id", agent.id);

  const payeeIds = (allowlistRows ?? []).map((r) => r.payee_id as string);

  let allowlistedPayees: { id: string; name: string }[] = [];
  if (payeeIds.length > 0) {
    const { data: payees } = await supabase
      .from("payees")
      .select("id, name")
      .in("id", payeeIds);
    allowlistedPayees = (payees ?? []) as { id: string; name: string }[];
  }

  return Response.json({
    agent_name: agent.name,
    status: agent.status,
    per_tx_cap_cents: agent.per_tx_cap_cents,
    monthly_budget_cents: agent.monthly_budget_cents,
    auto_approve_threshold_cents: agent.auto_approve_threshold_cents,
    allowlist_only: agent.allowlist_only,
    month_spent_cents: monthSpentCents,
    remaining_budget_cents: remainingBudgetCents,
    allowlisted_payees: allowlistedPayees,
  });
}
