import { createClient } from "@/lib/supabase/server";
import {
  AgentsDashboard,
  type AgentWithMeta,
  type PayeeRow,
} from "@/components/agents-dashboard";
import { redirect } from "next/navigation";

export default async function AgentsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Fetch agents
  const { data: agents } = await supabase
    .from("agents")
    .select(
      "id, owner_id, name, description, status, monthly_budget_cents, per_tx_cap_cents, auto_approve_threshold_cents, allowlist_only, api_key_prefix, created_at",
    )
    .order("created_at", { ascending: false });

  // Fetch payees
  const { data: payees } = await supabase
    .from("payees")
    .select("id, name, account_number, routing_number, account_type")
    .order("created_at", { ascending: false });

  // Fetch agent_payees join
  const { data: agentPayeeLinks } = await supabase
    .from("agent_payees")
    .select("agent_id, payee_id");

  // Fetch current month spending per agent
  const now = new Date();
  const monthStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    1,
  ).toISOString();

  const { data: txns } = await supabase
    .from("agent_transactions")
    .select("agent_id, amount_cents")
    .in("status", ["auto_approved", "approved", "executing", "settled"])
    .gte("created_at", monthStart);

  // Aggregate spending per agent
  const spendingMap: Record<string, number> = {};
  for (const tx of txns ?? []) {
    spendingMap[tx.agent_id] =
      (spendingMap[tx.agent_id] ?? 0) + tx.amount_cents;
  }

  // Build payee_ids per agent
  const payeeIdsMap: Record<string, string[]> = {};
  for (const link of agentPayeeLinks ?? []) {
    if (!payeeIdsMap[link.agent_id]) payeeIdsMap[link.agent_id] = [];
    payeeIdsMap[link.agent_id].push(link.payee_id);
  }

  const agentsWithMeta: AgentWithMeta[] = (agents ?? []).map((a) => ({
    id: a.id as string,
    owner_id: a.owner_id as string,
    name: a.name as string,
    description: (a.description ?? null) as string | null,
    status: (a.status as "active" | "frozen"),
    monthly_budget_cents: a.monthly_budget_cents as number,
    per_tx_cap_cents: a.per_tx_cap_cents as number,
    auto_approve_threshold_cents: a.auto_approve_threshold_cents as number,
    allowlist_only: a.allowlist_only as boolean,
    api_key_prefix: (a.api_key_prefix ?? null) as string | null,
    created_at: a.created_at as string,
    spent_cents: spendingMap[a.id as string] ?? 0,
    payee_ids: payeeIdsMap[a.id as string] ?? [],
  }));

  const payeeRows: PayeeRow[] = (payees ?? []).map((p) => ({
    id: p.id as string,
    name: p.name as string,
    account_number: p.account_number as string,
    routing_number: p.routing_number as string,
    account_type: p.account_type as string,
  }));

  return (
    <AgentsDashboard
      initialAgents={agentsWithMeta}
      initialPayees={payeeRows}
    />
  );
}
