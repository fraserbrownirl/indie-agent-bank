import Link from "next/link";
import { formatCents } from "@/lib/format";
import { TransactionStatusBadge } from "@/components/transaction-status-badge";

export type AgentBudgetInfo = {
  id: string;
  name: string;
  status: "active" | "frozen";
  monthly_budget_cents: number;
  spent_cents: number;
};

export type RecentTransaction = {
  id: string;
  agent_name: string;
  amount_cents: number;
  payee_name: string | null;
  status: string;
  created_at: string;
};

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function AgentStatusBadge({ status }: { status: "active" | "frozen" }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
        status === "active"
          ? "bg-emerald-950/60 text-emerald-400"
          : "bg-neutral-800 text-neutral-500"
      }`}
    >
      <span
        className={`h-1 w-1 rounded-full ${
          status === "active" ? "bg-emerald-400" : "bg-neutral-600"
        }`}
      />
      {status}
    </span>
  );
}

export function AgentBudgetBars({ agents }: { agents: AgentBudgetInfo[] }) {
  if (agents.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-neutral-800 bg-neutral-900/40 px-6 py-8 text-center text-sm text-neutral-500">
        No agents yet —{" "}
        <Link
          href="/agents"
          className="text-indigo-400 underline underline-offset-2 hover:text-indigo-300"
        >
          create your first agent
        </Link>
        .
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {agents.map((agent) => {
        const pct =
          agent.monthly_budget_cents > 0
            ? Math.min(
                (agent.spent_cents / agent.monthly_budget_cents) * 100,
                100,
              )
            : 0;
        const over =
          agent.monthly_budget_cents > 0 &&
          agent.spent_cents > agent.monthly_budget_cents;
        const warning = !over && pct > 80;

        const barColor = over
          ? "bg-red-500"
          : warning
            ? "bg-amber-500"
            : "bg-indigo-500";

        return (
          <div
            key={agent.id}
            className="flex items-center gap-4 rounded-lg border border-neutral-800 bg-neutral-900/40 px-4 py-3"
          >
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex items-center gap-2">
                <span className="truncate text-sm font-medium text-neutral-200">
                  {agent.name}
                </span>
                <AgentStatusBadge status={agent.status} />
              </div>
              <div className="h-1.5 w-full rounded-full bg-neutral-800">
                <div
                  className={`h-1.5 rounded-full transition-all ${barColor}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
            <div className="shrink-0 text-right">
              <span
                className={`text-xs tabular-nums ${
                  over ? "text-red-400" : "text-neutral-400"
                }`}
              >
                {formatCents(agent.spent_cents)} /{" "}
                {formatCents(agent.monthly_budget_cents)}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function RecentActivity({
  transactions,
}: {
  transactions: RecentTransaction[];
}) {
  if (transactions.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-neutral-800 bg-neutral-900/40 px-6 py-8 text-center text-sm text-neutral-500">
        No transactions yet.
      </div>
    );
  }

  return (
    <div className="divide-y divide-neutral-800 overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
      {transactions.map((tx) => (
        <div key={tx.id} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-medium text-neutral-200">
                {tx.agent_name}
              </span>
              <span className="text-neutral-600">→</span>
              <span className="truncate text-sm text-neutral-400">
                {tx.payee_name ?? "unknown payee"}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <TransactionStatusBadge status={tx.status} />
            <span className="text-sm font-medium tabular-nums text-neutral-300">
              {formatCents(tx.amount_cents)}
            </span>
            <time
              suppressHydrationWarning
              className="hidden text-xs text-neutral-600 sm:block"
            >
              {relativeTime(tx.created_at)}
            </time>
          </div>
        </div>
      ))}
    </div>
  );
}
