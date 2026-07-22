export type PolicyCheck = {
  check: string;
  pass: boolean;
  detail: string;
};

export type PolicyVerdict =
  | { outcome: "blocked"; reasons: PolicyCheck[] }
  | { outcome: "queued"; reasons: PolicyCheck[] }
  | { outcome: "auto_approved"; reasons: PolicyCheck[] };

export type PolicyInput = {
  agent: {
    status: "active" | "frozen";
    per_tx_cap_cents: number;
    monthly_budget_cents: number;
    auto_approve_threshold_cents: number;
    allowlist_only: boolean;
  };
  amountCents: number;
  payeeAllowlisted: boolean;
  monthSpentCents: number;
};

export function evaluatePolicy(input: PolicyInput): PolicyVerdict {
  const { agent, amountCents, payeeAllowlisted, monthSpentCents } = input;
  const checks: PolicyCheck[] = [];
  let blocked = false;

  // 1. Agent status
  const agentActive = agent.status === "active";
  checks.push({
    check: "agent_active",
    pass: agentActive,
    detail: agentActive
      ? "Agent is active"
      : `Agent is ${agent.status}`,
  });
  if (!agentActive) blocked = true;

  // 2. Positive amount
  const positiveAmount = amountCents > 0;
  checks.push({
    check: "positive_amount",
    pass: positiveAmount,
    detail: positiveAmount
      ? `Amount ${amountCents} cents is positive`
      : `Amount ${amountCents} cents must be > 0`,
  });
  if (!positiveAmount) blocked = true;

  // 3. Per-transaction cap
  const withinTxCap =
    agent.per_tx_cap_cents === 0 || amountCents <= agent.per_tx_cap_cents;
  checks.push({
    check: "per_tx_cap",
    pass: withinTxCap,
    detail: withinTxCap
      ? `Amount ${amountCents}¢ within per-tx cap of ${agent.per_tx_cap_cents}¢`
      : `Amount ${amountCents}¢ exceeds per-tx cap of ${agent.per_tx_cap_cents}¢`,
  });
  if (!withinTxCap) blocked = true;

  // 4. Monthly budget
  const projectedSpend = monthSpentCents + amountCents;
  const withinBudget =
    agent.monthly_budget_cents === 0 ||
    projectedSpend <= agent.monthly_budget_cents;
  checks.push({
    check: "monthly_budget",
    pass: withinBudget,
    detail: withinBudget
      ? `Projected spend ${projectedSpend}¢ within budget of ${agent.monthly_budget_cents}¢`
      : `Projected spend ${projectedSpend}¢ exceeds budget of ${agent.monthly_budget_cents}¢ (already spent ${monthSpentCents}¢)`,
  });
  if (!withinBudget) blocked = true;

  // 5. Allowlist check
  const allowlistOk = !agent.allowlist_only || payeeAllowlisted;
  checks.push({
    check: "allowlist",
    pass: allowlistOk,
    detail: allowlistOk
      ? agent.allowlist_only
        ? "Payee is on the allowlist"
        : "Allowlist enforcement is off"
      : "Payee is not on the allowlist (allowlist_only is enabled)",
  });
  if (!allowlistOk) blocked = true;

  if (blocked) {
    return { outcome: "blocked", reasons: checks };
  }

  // 6. Auto-approve threshold (0 means auto-approve everything)
  const belowAutoThreshold =
    agent.auto_approve_threshold_cents === 0 ||
    amountCents <= agent.auto_approve_threshold_cents;
  checks.push({
    check: "auto_approve_threshold",
    pass: belowAutoThreshold,
    detail: belowAutoThreshold
      ? `Amount ${amountCents}¢ within auto-approve threshold of ${agent.auto_approve_threshold_cents}¢`
      : `Amount ${amountCents}¢ exceeds auto-approve threshold of ${agent.auto_approve_threshold_cents}¢ — requires owner approval`,
  });

  if (!belowAutoThreshold) {
    return { outcome: "queued", reasons: checks };
  }

  return { outcome: "auto_approved", reasons: checks };
}
