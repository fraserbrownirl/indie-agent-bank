"use client";

import { useState } from "react";
import { formatCents } from "@/lib/format";
import { TransactionStatusBadge } from "@/components/transaction-status-badge";

// ---- Types ----

export type PolicyCheck = {
  check: string;
  pass: boolean;
  detail: string;
};

export type PolicyVerdict = {
  outcome: string;
  reasons: PolicyCheck[];
};

export type LedgerRow = {
  id: string;
  created_at: string;
  agent_id: string;
  agent_name: string;
  payee_id: string | null;
  payee_name: string | null;
  amount_cents: number;
  reason: string;
  status: string;
  policy_verdict: PolicyVerdict | null;
  dakota_transaction_id: string | null;
  receipt_url: string | null;
};

type StatusGroup = "all" | "needs_approval" | "executed" | "blocked";

const STATUS_GROUPS: {
  value: StatusGroup;
  label: string;
  statuses: string[];
}[] = [
  { value: "all", label: "All", statuses: [] },
  { value: "needs_approval", label: "Needs approval", statuses: ["pending_approval"] },
  {
    value: "executed",
    label: "Executed",
    statuses: ["auto_approved", "approved", "executing", "settled"],
  },
  {
    value: "blocked",
    label: "Blocked / Denied / Failed",
    statuses: ["denied", "blocked", "failed"],
  },
];

// ---- Helpers ----

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ---- Sub-components ----

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        void handleCopy();
      }}
      className="ml-1 rounded px-1.5 py-0.5 text-xs text-neutral-500 hover:bg-neutral-800 hover:text-neutral-300 transition-colors"
      title="Copy to clipboard"
    >
      {copied ? "✓" : "copy"}
    </button>
  );
}

function PolicyVerdictPanel({ verdict }: { verdict: PolicyVerdict }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
        Policy checks
      </p>
      <div className="space-y-1.5">
        {verdict.reasons.map((r, i) => (
          <div key={i} className="flex items-start gap-2 text-xs">
            <span
              className={`mt-0.5 shrink-0 font-mono font-bold ${
                r.pass ? "text-emerald-400" : "text-red-400"
              }`}
            >
              {r.pass ? "✓" : "✗"}
            </span>
            <div className="min-w-0">
              <span className="font-medium text-neutral-300">{r.check}</span>
              {r.detail && (
                <span className="text-neutral-500"> — {r.detail}</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ExpandedDetail({ row }: { row: LedgerRow }) {
  return (
    <div className="space-y-4 rounded-lg border border-neutral-800 bg-neutral-950 p-4 text-sm">
      {/* Full reason */}
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-neutral-500">
          Reason
        </p>
        <p className="text-neutral-300">{row.reason}</p>
      </div>

      {/* Receipt URL */}
      {row.receipt_url && (
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Receipt
          </p>
          <a
            href={row.receipt_url}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-indigo-400 underline underline-offset-2 hover:text-indigo-300"
          >
            {row.receipt_url}
          </a>
        </div>
      )}

      {/* Policy verdict */}
      {row.policy_verdict && (
        <PolicyVerdictPanel verdict={row.policy_verdict} />
      )}

      {/* No extra detail at all */}
      {!row.receipt_url && !row.policy_verdict && (
        <p className="text-xs text-neutral-600">No additional detail recorded.</p>
      )}
    </div>
  );
}

function TableRow({ row }: { row: LedgerRow }) {
  const [expanded, setExpanded] = useState(false);

  const truncatedReason =
    row.reason.length > 60 ? `${row.reason.slice(0, 60)}…` : row.reason;

  const truncatedTxId = row.dakota_transaction_id
    ? `${row.dakota_transaction_id.slice(0, 8)}…`
    : null;

  return (
    <>
      <div
        className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-neutral-900/40 transition-colors"
        onClick={() => setExpanded((v) => !v)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") setExpanded((v) => !v);
        }}
        aria-expanded={expanded}
      >
        {/* Expand toggle */}
        <span className="mt-0.5 w-3 shrink-0 text-xs text-neutral-600">
          {expanded ? "▾" : "▸"}
        </span>

        {/* Timestamp */}
        <time
          suppressHydrationWarning
          className="w-36 shrink-0 text-xs tabular-nums text-neutral-500"
        >
          {formatTimestamp(row.created_at)}
        </time>

        {/* Agent */}
        <span className="w-28 truncate text-sm font-medium text-neutral-200">
          {row.agent_name}
        </span>

        {/* Payee */}
        <span className="min-w-0 flex-1 truncate text-sm text-neutral-400">
          {row.payee_name ?? "—"}
        </span>

        {/* Amount */}
        <span className="w-20 shrink-0 text-right text-sm font-medium tabular-nums text-neutral-200">
          {formatCents(row.amount_cents)}
        </span>

        {/* Reason (truncated, hidden on small screens) */}
        <span className="hidden w-44 truncate text-xs text-neutral-500 xl:block">
          {truncatedReason}
        </span>

        {/* Status */}
        <div className="shrink-0">
          <TransactionStatusBadge status={row.status} />
        </div>

        {/* Dakota TX ID */}
        <div className="hidden w-32 shrink-0 items-center lg:flex">
          {truncatedTxId ? (
            <>
              <code className="font-mono text-xs text-neutral-500">
                {truncatedTxId}
              </code>
              <CopyButton value={row.dakota_transaction_id!} />
            </>
          ) : (
            <span className="text-xs text-neutral-700">—</span>
          )}
        </div>
      </div>

      {expanded && (
        <div className="px-4 pb-3">
          <ExpandedDetail row={row} />
        </div>
      )}
    </>
  );
}

// ---- Main Component ----

export function LedgerTable({
  rows,
  agents,
}: {
  rows: LedgerRow[];
  agents: { id: string; name: string }[];
}) {
  const [agentFilter, setAgentFilter] = useState<string>("all");
  const [statusGroup, setStatusGroup] = useState<StatusGroup>("all");

  const filtered = rows.filter((row) => {
    if (agentFilter !== "all" && row.agent_id !== agentFilter) return false;
    if (statusGroup !== "all") {
      const group = STATUS_GROUPS.find((g) => g.value === statusGroup);
      if (group && !group.statuses.includes(row.status)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={agentFilter}
          onChange={(e) => setAgentFilter(e.target.value)}
          className="rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-sm text-neutral-200 focus:border-indigo-500 focus:outline-none"
        >
          <option value="all">All agents</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 rounded-lg border border-neutral-700 bg-neutral-800 p-1">
          {STATUS_GROUPS.map((g) => (
            <button
              key={g.value}
              onClick={() => setStatusGroup(g.value)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                statusGroup === g.value
                  ? "bg-neutral-700 text-neutral-100"
                  : "text-neutral-500 hover:text-neutral-300"
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>

        <span className="text-xs text-neutral-600">
          {filtered.length} transaction{filtered.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-800 bg-neutral-900/40 px-6 py-12 text-center text-sm text-neutral-500">
          No transactions yet.
        </div>
      ) : (
        <div className="divide-y divide-neutral-800 overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
          {/* Header */}
          <div className="flex items-center gap-3 bg-neutral-950 px-4 py-2">
            <span className="w-3 shrink-0" />
            <span className="w-36 shrink-0 text-xs font-semibold uppercase tracking-wider text-neutral-600">
              Time
            </span>
            <span className="w-28 text-xs font-semibold uppercase tracking-wider text-neutral-600">
              Agent
            </span>
            <span className="flex-1 text-xs font-semibold uppercase tracking-wider text-neutral-600">
              Payee
            </span>
            <span className="w-20 shrink-0 text-right text-xs font-semibold uppercase tracking-wider text-neutral-600">
              Amount
            </span>
            <span className="hidden w-44 text-xs font-semibold uppercase tracking-wider text-neutral-600 xl:block">
              Reason
            </span>
            <span className="shrink-0 text-xs font-semibold uppercase tracking-wider text-neutral-600">
              Status
            </span>
            <span className="hidden w-32 shrink-0 text-xs font-semibold uppercase tracking-wider text-neutral-600 lg:block">
              TX ID
            </span>
          </div>

          {/* Rows */}
          {filtered.map((row) => (
            <TableRow key={row.id} row={row} />
          ))}
        </div>
      )}
    </div>
  );
}
