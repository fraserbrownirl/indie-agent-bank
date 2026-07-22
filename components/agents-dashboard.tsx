"use client";

import { useState, useCallback } from "react";
import { formatCents } from "@/lib/format";

// ---- Types ----

export type AgentRow = {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  status: "active" | "frozen";
  monthly_budget_cents: number;
  per_tx_cap_cents: number;
  auto_approve_threshold_cents: number;
  allowlist_only: boolean;
  api_key_prefix: string | null;
  created_at: string;
};

export type AgentWithMeta = AgentRow & {
  spent_cents: number;
  payee_ids: string[];
};

export type PayeeRow = {
  id: string;
  name: string;
  account_number: string;
  routing_number: string;
  account_type: string;
};

type AgentFormData = {
  name: string;
  description: string;
  monthly_budget: string;
  per_tx_cap: string;
  auto_approve_threshold: string;
  allowlist_only: boolean;
};

const emptyForm: AgentFormData = {
  name: "",
  description: "",
  monthly_budget: "0.00",
  per_tx_cap: "0.00",
  auto_approve_threshold: "0.00",
  allowlist_only: true,
};

// ---- Helpers ----

function dollarsToCents(s: string): number {
  const v = parseFloat(s);
  return isNaN(v) ? 0 : Math.round(v * 100);
}

function centsToDisplay(cents: number): string {
  return (cents / 100).toFixed(2);
}

function agentToFormData(a: AgentRow): AgentFormData {
  return {
    name: a.name,
    description: a.description ?? "",
    monthly_budget: centsToDisplay(a.monthly_budget_cents),
    per_tx_cap: centsToDisplay(a.per_tx_cap_cents),
    auto_approve_threshold: centsToDisplay(a.auto_approve_threshold_cents),
    allowlist_only: a.allowlist_only,
  };
}

// ---- Sub-components ----

function Spinner() {
  return (
    <svg
      className="h-4 w-4 animate-spin"
      viewBox="0 0 24 24"
      fill="none"
    >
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

function StatusBadge({ status }: { status: "active" | "frozen" }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
        status === "active"
          ? "bg-emerald-950/60 text-emerald-400"
          : "bg-red-950/60 text-red-400"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === "active" ? "bg-emerald-400" : "bg-red-400"
        }`}
      />
      {status}
    </span>
  );
}

function ErrorBanner({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss: () => void;
}) {
  return (
    <div className="mb-4 flex items-start justify-between rounded-lg border border-red-900/50 bg-red-950/40 px-4 py-3 text-sm text-red-300">
      <span>{message}</span>
      <button onClick={onDismiss} className="ml-4 text-red-500 hover:text-red-300">
        ✕
      </button>
    </div>
  );
}

function DollarInput({
  label,
  value,
  onChange,
  id,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  id: string;
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-medium text-neutral-400 mb-1"
      >
        {label}
      </label>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 text-sm">
          $
        </span>
        <input
          id={id}
          type="number"
          min="0"
          step="0.01"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-lg border border-neutral-700 bg-neutral-800 pl-7 pr-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-indigo-500 focus:outline-none"
          placeholder="0.00"
        />
      </div>
    </div>
  );
}

function AgentPolicyForm({
  initial,
  onSubmit,
  onCancel,
  submitLabel,
  loading,
}: {
  initial: AgentFormData;
  onSubmit: (data: AgentFormData) => void;
  onCancel: () => void;
  submitLabel: string;
  loading: boolean;
}) {
  const [form, setForm] = useState<AgentFormData>(initial);
  const set = (k: keyof AgentFormData, v: string | boolean) =>
    setForm((f) => ({ ...f, [k]: v }));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(form);
      }}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-neutral-400 mb-1">
            Name *
          </label>
          <input
            type="text"
            required
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-indigo-500 focus:outline-none"
            placeholder="GPT-4 Agent"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-neutral-400 mb-1">
            Description
          </label>
          <input
            type="text"
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
            className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-indigo-500 focus:outline-none"
            placeholder="Optional description"
          />
        </div>

        <DollarInput
          id="monthly_budget"
          label="Monthly budget"
          value={form.monthly_budget}
          onChange={(v) => set("monthly_budget", v)}
        />
        <DollarInput
          id="per_tx_cap"
          label="Per-tx cap"
          value={form.per_tx_cap}
          onChange={(v) => set("per_tx_cap", v)}
        />
        <DollarInput
          id="auto_approve"
          label="Auto-approve threshold"
          value={form.auto_approve_threshold}
          onChange={(v) => set("auto_approve_threshold", v)}
        />

        <div className="flex items-center gap-3">
          <input
            id="allowlist_only"
            type="checkbox"
            checked={form.allowlist_only}
            onChange={(e) => set("allowlist_only", e.target.checked)}
            className="h-4 w-4 rounded border-neutral-700 bg-neutral-800 accent-indigo-500"
          />
          <label
            htmlFor="allowlist_only"
            className="text-sm text-neutral-300 select-none"
          >
            Allowlist only (payees must be explicitly added)
          </label>
        </div>
      </div>

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (
            <span className="flex items-center gap-2">
              <Spinner /> Saving…
            </span>
          ) : (
            submitLabel
          )}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-neutral-700 px-4 py-2 text-sm font-medium text-neutral-300 transition-colors hover:border-neutral-500 hover:text-neutral-100"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function ApiKeyPanel({
  apiKey,
  agentName,
  onDismiss,
}: {
  apiKey: string;
  agentName: string;
  onDismiss: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    await navigator.clipboard.writeText(apiKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [apiKey]);

  return (
    <div className="mb-8 rounded-xl border border-amber-800/60 bg-amber-950/30 p-6">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-sm font-semibold text-amber-300">
            API key for &ldquo;{agentName}&rdquo;
          </h3>
          <p className="mt-1 text-xs text-amber-500">
            Copy this key now — you won&apos;t see it again. Paste it into your
            agent runtime.
          </p>
        </div>
        <button
          onClick={onDismiss}
          className="text-amber-600 hover:text-amber-400 text-lg leading-none"
        >
          ✕
        </button>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <code className="flex-1 overflow-x-auto rounded-lg border border-neutral-800 bg-neutral-950 px-4 py-3 font-mono text-xs text-emerald-400 whitespace-nowrap">
          {apiKey}
        </code>
        <button
          onClick={handleCopy}
          className="shrink-0 rounded-lg bg-amber-700/60 px-4 py-3 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-700"
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function PayeeManagementPanel({
  agent,
  payees,
  onClose,
  onToggle,
}: {
  agent: AgentWithMeta;
  payees: PayeeRow[];
  onClose: () => void;
  onToggle: (agentId: string, payeeId: string, add: boolean) => Promise<void>;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [localErr, setLocalErr] = useState<string | null>(null);

  const toggle = async (payeeId: string, checked: boolean) => {
    setPending(payeeId);
    setLocalErr(null);
    try {
      await onToggle(agent.id, payeeId, checked);
    } catch (e) {
      setLocalErr(e instanceof Error ? e.message : "Failed to update");
    } finally {
      setPending(null);
    }
  };

  if (payees.length === 0) {
    return (
      <div className="mt-4 rounded-lg border border-dashed border-neutral-700 px-4 py-6 text-center text-sm text-neutral-500">
        No payees yet — add some in the Payees section below.
        <button
          onClick={onClose}
          className="mt-3 block mx-auto text-xs text-neutral-600 underline hover:text-neutral-400"
        >
          Close
        </button>
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-lg border border-neutral-700 bg-neutral-900 p-4">
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
          Payee allowlist
        </h4>
        <button
          onClick={onClose}
          className="text-xs text-neutral-600 hover:text-neutral-400"
        >
          Close
        </button>
      </div>
      {localErr && (
        <p className="mb-2 text-xs text-red-400">{localErr}</p>
      )}
      <div className="space-y-2">
        {payees.map((p) => {
          const isChecked = agent.payee_ids.includes(p.id);
          return (
            <label
              key={p.id}
              className="flex items-center gap-3 rounded-lg border border-neutral-800 px-3 py-2 hover:border-neutral-700 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={isChecked}
                disabled={pending === p.id}
                onChange={(e) => toggle(p.id, e.target.checked)}
                className="h-4 w-4 rounded border-neutral-700 bg-neutral-800 accent-indigo-500"
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-neutral-200 truncate">{p.name}</p>
                <p className="text-xs text-neutral-500">
                  {p.account_type} ···{p.account_number.slice(-4)} /{" "}
                  {p.routing_number}
                </p>
              </div>
              {pending === p.id && <Spinner />}
            </label>
          );
        })}
      </div>
    </div>
  );
}

function AgentCard({
  agent,
  payees,
  isEditing,
  isManagingPayees,
  isConfirmingDelete,
  actionLoading,
  onEdit,
  onCancelEdit,
  onSaveEdit,
  onFreeze,
  onRotateKey,
  onDelete,
  onConfirmDelete,
  onCancelDelete,
  onManagePayees,
  onClosePayees,
  onTogglePayee,
}: {
  agent: AgentWithMeta;
  payees: PayeeRow[];
  isEditing: boolean;
  isManagingPayees: boolean;
  isConfirmingDelete: boolean;
  actionLoading: boolean;
  onEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: (data: AgentFormData) => void;
  onFreeze: () => void;
  onRotateKey: () => void;
  onDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onManagePayees: () => void;
  onClosePayees: () => void;
  onTogglePayee: (agentId: string, payeeId: string, add: boolean) => Promise<void>;
}) {
  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <h3 className="text-base font-semibold text-neutral-100 truncate">
              {agent.name}
            </h3>
            <StatusBadge status={agent.status} />
          </div>
          {agent.description && (
            <p className="mt-1 text-sm text-neutral-500 truncate">
              {agent.description}
            </p>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat
          label="Spent this month"
          value={`${formatCents(agent.spent_cents)} / ${formatCents(agent.monthly_budget_cents)}`}
        />
        <Stat label="Per-tx cap" value={formatCents(agent.per_tx_cap_cents)} />
        <Stat
          label="Auto-approve ≤"
          value={formatCents(agent.auto_approve_threshold_cents)}
        />
        <Stat
          label="Allowlist"
          value={
            agent.allowlist_only
              ? `${agent.payee_ids.length} payee${agent.payee_ids.length !== 1 ? "s" : ""}`
              : "Open"
          }
        />
      </div>

      {/* Key prefix */}
      <p className="mt-3 text-xs text-neutral-600">
        Key prefix:{" "}
        <code className="font-mono text-neutral-500">
          {agent.api_key_prefix ?? "—"}…
        </code>
      </p>

      {/* Actions */}
      {!isEditing && !isConfirmingDelete && (
        <div className="mt-4 flex flex-wrap gap-2">
          <ActionBtn
            onClick={onFreeze}
            loading={actionLoading}
            variant={agent.status === "active" ? "danger" : "primary"}
          >
            {agent.status === "active" ? "Freeze" : "Unfreeze"}
          </ActionBtn>
          <ActionBtn onClick={onRotateKey} loading={actionLoading} variant="secondary">
            Rotate key
          </ActionBtn>
          <ActionBtn onClick={onEdit} loading={false} variant="secondary">
            Edit policy
          </ActionBtn>
          <ActionBtn
            onClick={onManagePayees}
            loading={false}
            variant="secondary"
          >
            Manage payees
          </ActionBtn>
          <ActionBtn onClick={onDelete} loading={false} variant="ghost-danger">
            Delete
          </ActionBtn>
        </div>
      )}

      {/* Confirm delete */}
      {isConfirmingDelete && (
        <div className="mt-4 flex items-center gap-3">
          <p className="text-sm text-red-400">
            Delete &ldquo;{agent.name}&rdquo;? This cannot be undone.
          </p>
          <button
            onClick={onConfirmDelete}
            disabled={actionLoading}
            className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-600 disabled:opacity-50"
          >
            {actionLoading ? "Deleting…" : "Yes, delete"}
          </button>
          <button
            onClick={onCancelDelete}
            className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-300 hover:border-neutral-500"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Edit form */}
      {isEditing && (
        <div className="mt-6 border-t border-neutral-800 pt-6">
          <h4 className="mb-4 text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Edit policy
          </h4>
          <AgentPolicyForm
            initial={agentToFormData(agent)}
            onSubmit={onSaveEdit}
            onCancel={onCancelEdit}
            submitLabel="Save changes"
            loading={actionLoading}
          />
        </div>
      )}

      {/* Payee management */}
      {isManagingPayees && (
        <PayeeManagementPanel
          agent={agent}
          payees={payees}
          onClose={onClosePayees}
          onToggle={onTogglePayee}
        />
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wider text-neutral-500">
        {label}
      </p>
      <p className="mt-1 text-sm font-medium text-neutral-200 tabular-nums">
        {value}
      </p>
    </div>
  );
}

type BtnVariant = "primary" | "secondary" | "danger" | "ghost-danger";

function ActionBtn({
  onClick,
  loading,
  variant,
  children,
}: {
  onClick: () => void;
  loading: boolean;
  variant: BtnVariant;
  children: React.ReactNode;
}) {
  const cls = {
    primary:
      "bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-50",
    secondary:
      "border border-neutral-700 text-neutral-300 hover:border-neutral-500 hover:text-neutral-100",
    danger:
      "bg-red-900/60 text-red-300 hover:bg-red-900 disabled:opacity-50",
    "ghost-danger":
      "border border-transparent text-neutral-600 hover:text-red-400 hover:border-red-900/50",
  }[variant];

  return (
    <button
      onClick={onClick}
      disabled={loading}
      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed ${cls}`}
    >
      {children}
    </button>
  );
}

function AddPayeeForm({
  onAdd,
}: {
  onAdd: (payee: PayeeRow) => void;
}) {
  const [form, setForm] = useState({
    name: "",
    account_number: "",
    routing_number: "",
    account_type: "checking",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/payees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg =
          Array.isArray(data.error)
            ? data.error.map((i: { message: string }) => i.message).join(", ")
            : (data.error ?? "Failed to create payee");
        setError(msg);
        return;
      }
      onAdd(data.payee as PayeeRow);
      setForm({ name: "", account_number: "", routing_number: "", account_type: "checking" });
    } catch {
      setError("Network error — please try again");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-4 space-y-3">
      {error && (
        <p className="text-sm text-red-400">{error}</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-medium text-neutral-400 mb-1">
            Payee name *
          </label>
          <input
            required
            type="text"
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="Acme Corp"
            className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-neutral-400 mb-1">
            Account type
          </label>
          <select
            value={form.account_type}
            onChange={(e) => set("account_type", e.target.value)}
            className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-neutral-100 focus:border-indigo-500 focus:outline-none"
          >
            <option value="checking">Checking</option>
            <option value="savings">Savings</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-neutral-400 mb-1">
            Account number *
          </label>
          <input
            required
            type="text"
            value={form.account_number}
            onChange={(e) => set("account_number", e.target.value)}
            placeholder="000123456789"
            className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-neutral-400 mb-1">
            Routing number * (9 digits)
          </label>
          <input
            required
            type="text"
            pattern="\d{9}"
            value={form.routing_number}
            onChange={(e) => set("routing_number", e.target.value)}
            placeholder="021000021"
            className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>
      <button
        type="submit"
        disabled={loading}
        className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? (
          <span className="flex items-center gap-2">
            <Spinner /> Adding…
          </span>
        ) : (
          "Add payee"
        )}
      </button>
    </form>
  );
}

// ---- Main Component ----

export function AgentsDashboard({
  initialAgents,
  initialPayees,
}: {
  initialAgents: AgentWithMeta[];
  initialPayees: PayeeRow[];
}) {
  const [agents, setAgents] = useState<AgentWithMeta[]>(initialAgents);
  const [payees, setPayees] = useState<PayeeRow[]>(initialPayees);
  const [pendingKey, setPendingKey] = useState<{
    key: string;
    agentName: string;
  } | null>(null);
  const [creatingAgent, setCreatingAgent] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [managingPayeesId, setManagingPayeesId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [createLoading, setCreateLoading] = useState(false);

  const handleCreateAgent = useCallback(
    async (form: AgentFormData) => {
      setCreateLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/agents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: form.name,
            description: form.description || undefined,
            monthly_budget_cents: dollarsToCents(form.monthly_budget),
            per_tx_cap_cents: dollarsToCents(form.per_tx_cap),
            auto_approve_threshold_cents: dollarsToCents(
              form.auto_approve_threshold,
            ),
            allowlist_only: form.allowlist_only,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          const msg = Array.isArray(data.error)
            ? data.error.map((i: { message: string }) => i.message).join(", ")
            : (data.error ?? "Failed to create agent");
          setError(msg);
          return;
        }
        const newAgent: AgentWithMeta = {
          ...(data.agent as AgentRow),
          spent_cents: 0,
          payee_ids: [],
        };
        setAgents((prev) => [newAgent, ...prev]);
        setPendingKey({ key: data.api_key as string, agentName: newAgent.name });
        setCreatingAgent(false);
      } catch {
        setError("Network error — please try again");
      } finally {
        setCreateLoading(false);
      }
    },
    [],
  );

  const handleSaveEdit = useCallback(
    async (agentId: string, form: AgentFormData) => {
      setLoadingId(agentId);
      setError(null);
      try {
        const res = await fetch(`/api/agents/${agentId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: form.name,
            description: form.description || null,
            monthly_budget_cents: dollarsToCents(form.monthly_budget),
            per_tx_cap_cents: dollarsToCents(form.per_tx_cap),
            auto_approve_threshold_cents: dollarsToCents(
              form.auto_approve_threshold,
            ),
            allowlist_only: form.allowlist_only,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Failed to update agent");
          return;
        }
        setAgents((prev) =>
          prev.map((a) =>
            a.id === agentId
              ? { ...a, ...(data.agent as AgentRow) }
              : a,
          ),
        );
        setEditingId(null);
      } catch {
        setError("Network error — please try again");
      } finally {
        setLoadingId(null);
      }
    },
    [],
  );

  const handleToggleFreeze = useCallback(async (agent: AgentWithMeta) => {
    const newStatus = agent.status === "active" ? "frozen" : "active";
    setLoadingId(agent.id);
    setError(null);
    try {
      const res = await fetch(`/api/agents/${agent.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to update status");
        return;
      }
      setAgents((prev) =>
        prev.map((a) =>
          a.id === agent.id ? { ...a, ...(data.agent as AgentRow) } : a,
        ),
      );
    } catch {
      setError("Network error — please try again");
    } finally {
      setLoadingId(null);
    }
  }, []);

  const handleRotateKey = useCallback(async (agent: AgentWithMeta) => {
    setLoadingId(agent.id);
    setError(null);
    try {
      const res = await fetch(`/api/agents/${agent.id}/rotate-key`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to rotate key");
        return;
      }
      setAgents((prev) =>
        prev.map((a) =>
          a.id === agent.id ? { ...a, ...(data.agent as AgentRow) } : a,
        ),
      );
      setPendingKey({ key: data.api_key as string, agentName: agent.name });
    } catch {
      setError("Network error — please try again");
    } finally {
      setLoadingId(null);
    }
  }, []);

  const handleDelete = useCallback(async (agentId: string) => {
    setLoadingId(agentId);
    setError(null);
    try {
      const res = await fetch(`/api/agents/${agentId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError((data as { error?: string }).error ?? "Failed to delete agent");
        return;
      }
      setAgents((prev) => prev.filter((a) => a.id !== agentId));
      setConfirmDeleteId(null);
    } catch {
      setError("Network error — please try again");
    } finally {
      setLoadingId(null);
    }
  }, []);

  const handleTogglePayee = useCallback(
    async (agentId: string, payeeId: string, add: boolean) => {
      const res = await fetch(`/api/agents/${agentId}/payees`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payee_id: payeeId, action: add ? "add" : "remove" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to update allowlist");
      setAgents((prev) =>
        prev.map((a) => {
          if (a.id !== agentId) return a;
          const ids = add
            ? [...a.payee_ids, payeeId]
            : a.payee_ids.filter((id) => id !== payeeId);
          return { ...a, payee_ids: ids };
        }),
      );
    },
    [],
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10">
      {/* Page header */}
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-100">
            Agents
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-400">
            Create and manage budgeted, policy-walled accounts for your AI
            agents. Each agent gets a scoped API key to authenticate payment
            requests.
          </p>
        </div>
        {!creatingAgent && (
          <button
            onClick={() => setCreatingAgent(true)}
            className="shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-500"
          >
            + New agent
          </button>
        )}
      </div>

      {/* Global error */}
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {/* API key display panel */}
      {pendingKey && (
        <ApiKeyPanel
          apiKey={pendingKey.key}
          agentName={pendingKey.agentName}
          onDismiss={() => setPendingKey(null)}
        />
      )}

      {/* New agent form */}
      {creatingAgent && (
        <div className="mb-8 rounded-xl border border-indigo-800/50 bg-neutral-900/60 p-6">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-neutral-500">
            New agent
          </h2>
          <AgentPolicyForm
            initial={emptyForm}
            onSubmit={handleCreateAgent}
            onCancel={() => setCreatingAgent(false)}
            submitLabel="Create agent"
            loading={createLoading}
          />
        </div>
      )}

      {/* Agent cards */}
      {agents.length === 0 && !creatingAgent ? (
        <div className="rounded-xl border border-dashed border-neutral-800 bg-neutral-900/40 px-6 py-12 text-center text-sm text-neutral-500">
          No agents yet — create your first agent to get started.
        </div>
      ) : (
        <div className="space-y-4">
          {agents.map((agent) => (
            <AgentCard
              key={agent.id}
              agent={agent}
              payees={payees}
              isEditing={editingId === agent.id}
              isManagingPayees={managingPayeesId === agent.id}
              isConfirmingDelete={confirmDeleteId === agent.id}
              actionLoading={loadingId === agent.id}
              onEdit={() => {
                setEditingId(agent.id);
                setManagingPayeesId(null);
                setConfirmDeleteId(null);
              }}
              onCancelEdit={() => setEditingId(null)}
              onSaveEdit={(form) => handleSaveEdit(agent.id, form)}
              onFreeze={() => handleToggleFreeze(agent)}
              onRotateKey={() => handleRotateKey(agent)}
              onDelete={() => {
                setConfirmDeleteId(agent.id);
                setEditingId(null);
                setManagingPayeesId(null);
              }}
              onConfirmDelete={() => handleDelete(agent.id)}
              onCancelDelete={() => setConfirmDeleteId(null)}
              onManagePayees={() => {
                setManagingPayeesId((prev) =>
                  prev === agent.id ? null : agent.id,
                );
                setEditingId(null);
                setConfirmDeleteId(null);
              }}
              onClosePayees={() => setManagingPayeesId(null)}
              onTogglePayee={handleTogglePayee}
            />
          ))}
        </div>
      )}

      {/* Payees section */}
      <div className="mt-12">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-neutral-100">Payees</h2>
          <p className="mt-1 text-sm text-neutral-400">
            Add payees to your account before assigning them to agent
            allowlists.
          </p>
        </div>

        {payees.length > 0 && (
          <div className="mb-4 space-y-2">
            {payees.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-4 rounded-lg border border-neutral-800 bg-neutral-900/40 px-4 py-3"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-neutral-200">
                    {p.name}
                  </p>
                  <p className="text-xs text-neutral-500">
                    {p.account_type} ···{p.account_number.slice(-4)} / routing:{" "}
                    {p.routing_number}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-6">
          <h3 className="text-sm font-medium text-neutral-300 mb-0">
            Add a payee
          </h3>
          <AddPayeeForm
            onAdd={(payee) => setPayees((prev) => [...prev, payee])}
          />
        </div>
      </div>
    </div>
  );
}
