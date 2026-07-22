"use client";

import { useState } from "react";
import { formatCents } from "@/lib/format";

// ---- Types ----

type PolicyCheck = {
  check: string;
  pass: boolean;
  detail: string;
};

type PolicyVerdict = {
  outcome: string;
  reasons: PolicyCheck[];
} | null;

export type PendingTransaction = {
  id: string;
  amount_cents: number;
  reason: string;
  created_at: string;
  policy_verdict: PolicyVerdict;
  agent_name: string;
  payee_name: string;
};

type CardState =
  | { phase: "idle" }
  | { phase: "loading"; action: "approve" | "deny" }
  | { phase: "done"; message: string; success: boolean };

// ---- Helpers ----

function relativeTime(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function checkLabel(check: string): string {
  const labels: Record<string, string> = {
    agent_active: "Agent active",
    positive_amount: "Positive amount",
    per_tx_cap: "Per-tx cap",
    monthly_budget: "Monthly budget",
    allowlist: "Payee allowlist",
    auto_approve_threshold: "Auto-approve threshold",
  };
  return labels[check] ?? check.replace(/_/g, " ");
}

// ---- Sub-components ----

function Spinner() {
  return (
    <svg className="h-3.5 w-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
      />
    </svg>
  );
}

function PolicyChecks({ verdict }: { verdict: PolicyVerdict }) {
  if (!verdict || !verdict.reasons || verdict.reasons.length === 0) return null;

  return (
    <div className="mt-3 space-y-1">
      <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
        Policy checks
      </p>
      {verdict.reasons.map((r, i) => (
        <div key={i} className="flex items-start gap-2 text-xs">
          <span
            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${
              r.pass
                ? "bg-emerald-950/60 text-emerald-400"
                : "bg-red-950/60 text-red-400"
            }`}
          >
            {r.pass ? "✓" : "✕"}
          </span>
          <div className="min-w-0">
            <span className="font-medium text-neutral-300">
              {checkLabel(r.check)}
            </span>
            {r.detail && (
              <span className="ml-1.5 text-neutral-500">{r.detail}</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function TransactionCard({
  tx,
  onDecide,
}: {
  tx: PendingTransaction;
  onDecide: (id: string, action: "approve" | "deny") => Promise<void>;
}) {
  const [state, setState] = useState<CardState>({ phase: "idle" });

  const handle = async (action: "approve" | "deny") => {
    setState({ phase: "loading", action });
    await onDecide(tx.id, action);
  };

  const isLoading = state.phase === "loading";
  const isDone = state.phase === "done";

  return (
    <div
      className={`rounded-xl border bg-neutral-900/60 p-6 transition-all ${
        isDone
          ? state.success
            ? "border-emerald-800/50"
            : "border-red-900/50"
          : "border-neutral-800"
      }`}
    >
      {/* Header row: agent, amount, payee, time */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-neutral-100">
              {tx.agent_name}
            </span>
            <span className="text-neutral-600">→</span>
            <span className="text-base font-semibold text-neutral-200">
              {tx.payee_name}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-neutral-500">
            Requested {relativeTime(tx.created_at)}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-2xl font-bold tabular-nums text-neutral-100">
            {formatCents(tx.amount_cents)}
          </p>
        </div>
      </div>

      {/* Reason */}
      <div className="mt-4 rounded-lg border border-neutral-800 bg-neutral-950/40 px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-1">
          Reason
        </p>
        <p className="text-sm text-neutral-200 leading-relaxed">{tx.reason}</p>
      </div>

      {/* Policy verdict checks */}
      <PolicyChecks verdict={tx.policy_verdict} />

      {/* Actions / result */}
      <div className="mt-5">
        {isDone ? (
          <p
            className={`text-sm font-medium ${
              state.success ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {state.message}
          </p>
        ) : (
          <div className="flex gap-3">
            <button
              onClick={() => handle("approve")}
              disabled={isLoading}
              className="flex items-center gap-2 rounded-lg bg-emerald-700/60 px-4 py-2 text-sm font-medium text-emerald-200 transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading && state.action === "approve" ? (
                <>
                  <Spinner /> Approving…
                </>
              ) : (
                "Approve"
              )}
            </button>
            <button
              onClick={() => handle("deny")}
              disabled={isLoading}
              className="flex items-center gap-2 rounded-lg bg-red-900/50 px-4 py-2 text-sm font-medium text-red-300 transition-colors hover:bg-red-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading && state.action === "deny" ? (
                <>
                  <Spinner /> Denying…
                </>
              ) : (
                "Deny"
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---- Main Component ----

export function ApprovalsQueue({
  initialTransactions,
}: {
  initialTransactions: PendingTransaction[];
}) {
  const [cards, setCards] = useState<
    (PendingTransaction & { result?: { message: string; success: boolean } })[]
  >(initialTransactions);

  const handleDecide = async (
    id: string,
    action: "approve" | "deny",
  ): Promise<void> => {
    try {
      const res = await fetch(`/api/transactions/${id}/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });

      const data = (await res.json()) as { status?: string; error?: string };

      if (!res.ok) {
        const errMsg = data.error ?? "Request failed";
        setCards((prev) =>
          prev.map((c) =>
            c.id === id
              ? { ...c, result: { message: errMsg, success: false } }
              : c,
          ),
        );
        return;
      }

      let message: string;
      if (action === "deny") {
        message = "Denied — request rejected.";
      } else {
        const finalStatus = data.status ?? "approved";
        const statusLabel: Record<string, string> = {
          executing: "Approved — payout executing.",
          settled: "Approved — payout settled.",
          failed: "Approved — payout failed. Check Dakota logs.",
          approved: "Approved — awaiting execution.",
        };
        message = statusLabel[finalStatus] ?? `Approved — status: ${finalStatus}.`;
      }

      // Show result briefly, then remove card
      setCards((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, result: { message, success: true } } : c,
        ),
      );

      setTimeout(() => {
        setCards((prev) => prev.filter((c) => c.id !== id));
      }, 2500);
    } catch {
      setCards((prev) =>
        prev.map((c) =>
          c.id === id
            ? { ...c, result: { message: "Network error — please retry.", success: false } }
            : c,
        ),
      );
    }
  };

  if (cards.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-neutral-800 bg-neutral-900/40 px-6 py-12 text-center text-sm text-neutral-500">
        No pending approvals.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {cards.map((tx) => {
        if (tx.result) {
          return (
            <div
              key={tx.id}
              className={`rounded-xl border px-6 py-5 ${
                tx.result.success
                  ? "border-emerald-800/50 bg-emerald-950/20"
                  : "border-red-900/50 bg-red-950/20"
              }`}
            >
              <p
                className={`text-sm font-medium ${
                  tx.result.success ? "text-emerald-400" : "text-red-400"
                }`}
              >
                {tx.result.message}
              </p>
            </div>
          );
        }

        return (
          <TransactionCard key={tx.id} tx={tx} onDecide={handleDecide} />
        );
      })}
    </div>
  );
}
