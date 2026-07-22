import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluatePolicy, type PolicyInput } from "./policy.ts";

type AgentInput = PolicyInput["agent"];

function agent(overrides: Partial<AgentInput> = {}): AgentInput {
  return {
    status: "active",
    allowlist_only: false,
    per_tx_cap_cents: 0,
    monthly_budget_cents: 0,
    auto_approve_threshold_cents: 0,
    ...overrides,
  };
}

function input(overrides: Partial<PolicyInput> = {}): PolicyInput {
  return {
    agent: agent(),
    amountCents: 1000,
    monthSpentCents: 0,
    payeeAllowlisted: true,
    ...overrides,
  };
}

describe("evaluatePolicy", () => {
  // ── agent_active ──────────────────────────────────────────────

  it("blocks when agent is frozen", () => {
    const v = evaluatePolicy(input({ agent: agent({ status: "frozen" }) }));
    assert.equal(v.outcome, "blocked");
    const check = v.reasons.find((c) => c.check === "agent_active");
    assert.ok(check);
    assert.equal(check.pass, false);
  });

  it("passes when agent is active", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({ auto_approve_threshold_cents: 5000 }),
        amountCents: 1000,
      }),
    );
    assert.equal(v.outcome, "auto_approved");
    const check = v.reasons.find((c) => c.check === "agent_active");
    assert.ok(check);
    assert.equal(check.pass, true);
  });

  // ── allowlist ──────────────────────────────────────────────────

  it("blocks non-allowlisted payee when allowlist_only", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({ allowlist_only: true }),
        payeeAllowlisted: false,
      }),
    );
    assert.equal(v.outcome, "blocked");
  });

  it("allows non-allowlisted payee when allowlist_only is false", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({
          allowlist_only: false,
          auto_approve_threshold_cents: 5000,
        }),
        payeeAllowlisted: false,
        amountCents: 100,
      }),
    );
    assert.equal(v.outcome, "auto_approved");
  });

  it("passes allowlisted payee in allowlist_only mode", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({
          allowlist_only: true,
          auto_approve_threshold_cents: 5000,
        }),
        payeeAllowlisted: true,
        amountCents: 100,
      }),
    );
    assert.equal(v.outcome, "auto_approved");
  });

  // ── per_tx_cap ────────────────────────────────────────────────

  it("blocks when amount exceeds per-tx cap", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({ per_tx_cap_cents: 500 }),
        amountCents: 501,
      }),
    );
    assert.equal(v.outcome, "blocked");
    const check = v.reasons.find((c) => c.check === "per_tx_cap");
    assert.ok(check);
    assert.equal(check.pass, false);
  });

  it("passes when amount equals per-tx cap", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({
          per_tx_cap_cents: 500,
          auto_approve_threshold_cents: 500,
        }),
        amountCents: 500,
      }),
    );
    assert.equal(v.outcome, "auto_approved");
  });

  it("passes when per-tx cap is 0 (disabled)", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({
          per_tx_cap_cents: 0,
          auto_approve_threshold_cents: 999999,
        }),
        amountCents: 999999,
      }),
    );
    const check = v.reasons.find((c) => c.check === "per_tx_cap");
    assert.ok(check);
    assert.equal(check.pass, true);
  });

  // ── monthly_budget ────────────────────────────────────────────

  it("blocks when projected spend exceeds monthly budget", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({ monthly_budget_cents: 10000 }),
        monthSpentCents: 9500,
        amountCents: 501,
      }),
    );
    assert.equal(v.outcome, "blocked");
  });

  it("passes when projected spend equals monthly budget", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({
          monthly_budget_cents: 10000,
          auto_approve_threshold_cents: 500,
        }),
        monthSpentCents: 9500,
        amountCents: 500,
      }),
    );
    assert.equal(v.outcome, "auto_approved");
  });

  it("passes when monthly budget is 0 (disabled)", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({
          monthly_budget_cents: 0,
          auto_approve_threshold_cents: 100000,
        }),
        monthSpentCents: 999999,
        amountCents: 100000,
      }),
    );
    const check = v.reasons.find((c) => c.check === "monthly_budget");
    assert.ok(check);
    assert.equal(check.pass, true);
  });

  // ── auto_approve_threshold ────────────────────────────────────

  it("auto-approves when amount is within threshold", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({ auto_approve_threshold_cents: 5000 }),
        amountCents: 5000,
      }),
    );
    assert.equal(v.outcome, "auto_approved");
  });

  it("queues when amount exceeds threshold", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({ auto_approve_threshold_cents: 5000 }),
        amountCents: 5001,
      }),
    );
    assert.equal(v.outcome, "queued");
  });

  it("auto-approves everything when threshold is 0 (no cap)", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({ auto_approve_threshold_cents: 0 }),
        amountCents: 1,
      }),
    );
    assert.equal(v.outcome, "auto_approved");
  });

  // ── worst-outcome composition ─────────────────────────────────

  it("blocked wins over queued", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({
          allowlist_only: true,
          per_tx_cap_cents: 100,
          auto_approve_threshold_cents: 5000,
        }),
        payeeAllowlisted: false,
        amountCents: 200,
      }),
    );
    assert.equal(v.outcome, "blocked");
  });

  it("queued when above auto-approve threshold but not blocked", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({ auto_approve_threshold_cents: 50 }),
        amountCents: 100,
      }),
    );
    assert.equal(v.outcome, "queued");
  });

  it("collects all check results even when blocked early", () => {
    const v = evaluatePolicy(
      input({
        agent: agent({ status: "frozen", per_tx_cap_cents: 100 }),
        amountCents: 200,
      }),
    );
    assert.equal(v.reasons.length, 5);
    assert.equal(v.outcome, "blocked");
    assert.equal(
      v.reasons.filter((c) => !c.pass).length >= 2,
      true,
    );
  });
});
