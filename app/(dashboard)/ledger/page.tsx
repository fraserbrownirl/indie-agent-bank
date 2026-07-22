import { PageShell } from "@/components/page-shell";
import { LedgerTable, type LedgerRow, type PolicyVerdict } from "@/components/ledger-table";
import { createClient } from "@/lib/supabase/server";
import { syncExecutingTransactions } from "@/lib/sync-transactions";
import { redirect } from "next/navigation";

export default async function LedgerPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  await syncExecutingTransactions(user.id);

  // Fetch last 200 transactions (newest first)
  const { data: txnsRaw } = await supabase
    .from("agent_transactions")
    .select(
      "id, agent_id, payee_id, amount_cents, reason, status, policy_verdict, dakota_transaction_id, receipt_url, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(200);

  const txns = (txnsRaw ?? []) as Array<{
    id: string;
    agent_id: string;
    payee_id: string | null;
    amount_cents: number;
    reason: string;
    status: string;
    policy_verdict: unknown;
    dakota_transaction_id: string | null;
    receipt_url: string | null;
    created_at: string;
  }>;

  // Collect unique agent and payee IDs
  const agentIds = [...new Set(txns.map((t) => t.agent_id).filter(Boolean))];
  const payeeIds = [
    ...new Set(
      txns.map((t) => t.payee_id).filter((id): id is string => id != null),
    ),
  ];

  // Fetch names in parallel
  const [agentsData, payeesData] = await Promise.all([
    agentIds.length > 0
      ? supabase.from("agents").select("id, name").in("id", agentIds).then((r) => r.data)
      : Promise.resolve(null),
    payeeIds.length > 0
      ? supabase.from("payees").select("id, name").in("id", payeeIds).then((r) => r.data)
      : Promise.resolve(null),
  ]);

  const agentLookup: Record<string, string> = {};
  for (const a of agentsData ?? []) {
    agentLookup[a.id as string] = a.name as string;
  }

  const payeeLookup: Record<string, string> = {};
  for (const p of payeesData ?? []) {
    payeeLookup[p.id as string] = p.name as string;
  }

  // Build unique agents list for filter dropdown
  const agentsList = Object.entries(agentLookup)
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Build typed ledger rows
  const rows: LedgerRow[] = txns.map((tx) => ({
    id: tx.id,
    created_at: tx.created_at,
    agent_id: tx.agent_id,
    agent_name: agentLookup[tx.agent_id] ?? "Unknown agent",
    payee_id: tx.payee_id,
    payee_name: tx.payee_id ? (payeeLookup[tx.payee_id] ?? null) : null,
    amount_cents: tx.amount_cents,
    reason: tx.reason,
    status: tx.status,
    policy_verdict: (tx.policy_verdict as PolicyVerdict | null) ?? null,
    dakota_transaction_id: tx.dakota_transaction_id,
    receipt_url: tx.receipt_url,
  }));

  return (
    <PageShell
      title="Ledger"
      description="Immutable history of agent transactions, policy verdicts, and settlement status."
    >
      <LedgerTable rows={rows} agents={agentsList} />
    </PageShell>
  );
}
