export type TransactionStatus =
  | "pending_approval"
  | "approved"
  | "denied"
  | "executing"
  | "settled"
  | "failed"
  | "blocked"
  | "auto_approved";

type StatusConfig = {
  label: string;
  className: string;
  dotClass: string;
};

const STATUS_MAP: Record<TransactionStatus, StatusConfig> = {
  settled: {
    label: "Settled",
    className: "bg-emerald-950/60 text-emerald-400",
    dotClass: "bg-emerald-400",
  },
  auto_approved: {
    label: "Auto-approved",
    className: "bg-emerald-950/60 text-emerald-400",
    dotClass: "bg-emerald-400",
  },
  approved: {
    label: "Approved",
    className: "bg-teal-950/60 text-teal-400",
    dotClass: "bg-teal-400",
  },
  executing: {
    label: "Executing",
    className: "bg-blue-950/60 text-blue-400",
    dotClass: "bg-blue-400",
  },
  pending_approval: {
    label: "Pending",
    className: "bg-amber-950/60 text-amber-400",
    dotClass: "bg-amber-400",
  },
  denied: {
    label: "Denied",
    className: "bg-red-950/60 text-red-400",
    dotClass: "bg-red-400",
  },
  blocked: {
    label: "Blocked",
    className: "bg-red-950/60 text-red-400",
    dotClass: "bg-red-400",
  },
  failed: {
    label: "Failed",
    className: "bg-red-950/60 text-red-400",
    dotClass: "bg-red-400",
  },
};

export function TransactionStatusBadge({ status }: { status: string }) {
  const config: StatusConfig = STATUS_MAP[status as TransactionStatus] ?? {
    label: status,
    className: "bg-neutral-800 text-neutral-400",
    dotClass: "bg-neutral-500",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${config.className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${config.dotClass}`} />
      {config.label}
    </span>
  );
}
