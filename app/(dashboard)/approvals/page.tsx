import { PageShell } from "@/components/page-shell";
import { ApprovalsQueue, type PendingTransaction } from "@/components/approvals-queue";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export default async function ApprovalsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: rows } = await supabase
    .from("agent_transactions")
    .select(
      "id, amount_cents, reason, created_at, policy_verdict, agents(id, name), payees(id, name)",
    )
    .eq("status", "pending_approval")
    .order("created_at", { ascending: true });

  const transactions: PendingTransaction[] = (rows ?? []).map((row) => ({
    id: row.id as string,
    amount_cents: row.amount_cents as number,
    reason: row.reason as string,
    created_at: row.created_at as string,
    policy_verdict: row.policy_verdict as PendingTransaction["policy_verdict"],
    agent_name: Array.isArray(row.agents)
      ? ((row.agents[0] as { name: string } | undefined)?.name ?? "Unknown agent")
      : ((row.agents as { name: string } | null)?.name ?? "Unknown agent"),
    payee_name: Array.isArray(row.payees)
      ? ((row.payees[0] as { name: string } | undefined)?.name ?? "Unknown payee")
      : ((row.payees as { name: string } | null)?.name ?? "Unknown payee"),
  }));

  return (
    <PageShell
      title="Approvals"
      description="Review agent payment requests that exceed auto-approve thresholds or fail policy checks."
    >
      <ApprovalsQueue initialTransactions={transactions} />
    </PageShell>
  );
}
