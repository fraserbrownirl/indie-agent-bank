import { PageShell } from "@/components/page-shell";
import { TreasuryDashboard } from "@/components/treasury-dashboard";
import type { AgentBudgetInfo, RecentTransaction } from "@/components/budget-bars";
import { createClient } from "@/lib/supabase/server";
import { syncExecutingTransactions } from "@/lib/sync-transactions";
import { redirect } from "next/navigation";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  await syncExecutingTransactions(user.id);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  // Fetch all data in parallel
  const [profileResult, agentsResult, spendingResult, pendingResult, recentTxnsResult] =
    await Promise.all([
      supabase
        .from("profiles")
        .select(
          "onboarding_status, dakota_wallet_address, dakota_onramp_account_id",
        )
        .eq("id", user.id)
        .single<{
          onboarding_status: string;
          dakota_wallet_address: string | null;
          dakota_onramp_account_id: string | null;
        }>(),
      supabase
        .from("agents")
        .select("id, name, status, monthly_budget_cents")
        .order("created_at", { ascending: false }),
      supabase
        .from("agent_transactions")
        .select("agent_id, amount_cents")
        .in("status", ["auto_approved", "approved", "executing", "settled"])
        .gte("created_at", monthStart),
      supabase
        .from("agent_transactions")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending_approval"),
      supabase
        .from("agent_transactions")
        .select("id, agent_id, payee_id, amount_cents, status, created_at")
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

  const profile = profileResult.data;
  const onboardingStatus = profile?.onboarding_status ?? "not_started";

  // Build agent lookup: id → { name, status, monthly_budget_cents }
  const agentLookup: Record<string, { name: string; status: string; monthly_budget_cents: number }> = {};
  for (const a of agentsResult.data ?? []) {
    agentLookup[a.id as string] = {
      name: a.name as string,
      status: a.status as string,
      monthly_budget_cents: a.monthly_budget_cents as number,
    };
  }

  // Aggregate spending per agent for current month
  const spendingMap: Record<string, number> = {};
  for (const tx of spendingResult.data ?? []) {
    const id = tx.agent_id as string;
    spendingMap[id] = (spendingMap[id] ?? 0) + (tx.amount_cents as number);
  }

  // Build agent budget bars
  const agentBudgets: AgentBudgetInfo[] = (agentsResult.data ?? []).map((a) => ({
    id: a.id as string,
    name: a.name as string,
    status: a.status as "active" | "frozen",
    monthly_budget_cents: a.monthly_budget_cents as number,
    spent_cents: spendingMap[a.id as string] ?? 0,
  }));

  const pendingApprovalsCount = pendingResult.count ?? 0;

  // Resolve payee names for the recent transactions
  const recentRaw = (recentTxnsResult.data ?? []) as Array<{
    id: string;
    agent_id: string;
    payee_id: string | null;
    amount_cents: number;
    status: string;
    created_at: string;
  }>;

  const payeeIds = [
    ...new Set(
      recentRaw
        .map((t) => t.payee_id)
        .filter((id): id is string => id != null),
    ),
  ];

  const payeeLookup: Record<string, string> = {};
  if (payeeIds.length > 0) {
    const { data: payeesData } = await supabase
      .from("payees")
      .select("id, name")
      .in("id", payeeIds);
    for (const p of payeesData ?? []) {
      payeeLookup[p.id as string] = p.name as string;
    }
  }

  const recentTransactions: RecentTransaction[] = recentRaw.map((tx) => ({
    id: tx.id,
    agent_name: agentLookup[tx.agent_id]?.name ?? "Unknown agent",
    amount_cents: tx.amount_cents,
    payee_name: tx.payee_id ? (payeeLookup[tx.payee_id] ?? null) : null,
    status: tx.status,
    created_at: tx.created_at,
  }));

  return (
    <PageShell
      title="Dashboard"
      description="Treasury overview for your AI agent wallets — balances, onboarding status, and recent activity."
    >
      <TreasuryDashboard
        initial={{
          onboardingStatus,
          walletAddress: profile?.dakota_wallet_address ?? null,
          usdcBalance: null,
          onrampAccountId: profile?.dakota_onramp_account_id ?? null,
        }}
        agentBudgets={agentBudgets}
        pendingApprovalsCount={pendingApprovalsCount}
        recentTransactions={recentTransactions}
      />
    </PageShell>
  );
}
