"use client";

import Link from "next/link";
import { useCallback, useState, useTransition } from "react";
import { AgentBudgetBars, RecentActivity } from "@/components/budget-bars";
import type { AgentBudgetInfo, RecentTransaction } from "@/components/budget-bars";

type ProfileState = {
  onboardingStatus: string;
  walletAddress: string | null;
  usdcBalance: string | null;
  onrampAccountId: string | null;
};

export type { AgentBudgetInfo, RecentTransaction };

export function TreasuryDashboard({
  initial,
  agentBudgets,
  pendingApprovalsCount,
  recentTransactions,
}: {
  initial: ProfileState;
  agentBudgets: AgentBudgetInfo[];
  pendingApprovalsCount: number;
  recentTransactions: RecentTransaction[];
}) {
  const [state, setState] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [depositPending, setDepositPending] = useState(false);

  const handleOnboard = useCallback(() => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/onboarding", { method: "POST" });
        const body = await res.json();
        if (!res.ok) {
          setError(body.error ?? "Onboarding failed");
          setState((s) => ({ ...s, onboardingStatus: body.status ?? "failed" }));
          return;
        }
        setState({
          onboardingStatus: body.status,
          walletAddress: body.walletAddress ?? null,
          usdcBalance: null,
          onrampAccountId: body.onrampAccountId ?? null,
        });
      } catch {
        setError("Network error — please try again");
      }
    });
  }, []);

  const handleDeposit = useCallback(async () => {
    setError(null);
    setDepositPending(true);
    try {
      const res = await fetch("/api/account/simulate-deposit", {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? "Deposit simulation failed");
        return;
      }
      const balRes = await fetch("/api/account/balance");
      if (balRes.ok) {
        const bal = await balRes.json();
        setState((s) => ({ ...s, usdcBalance: bal.usdcBalance }));
      }
    } catch {
      setError("Network error — please try again");
    } finally {
      setDepositPending(false);
    }
  }, []);

  const refreshBalance = useCallback(async () => {
    try {
      const res = await fetch("/api/account/balance");
      if (res.ok) {
        const body = await res.json();
        setState((s) => ({ ...s, usdcBalance: body.usdcBalance }));
      }
    } catch {
      /* swallow */
    }
  }, []);

  if (state.onboardingStatus === "not_started") {
    return (
      <div className="space-y-6">
        <Card>
          <h2 className="text-lg font-medium text-neutral-100">
            Activate your treasury
          </h2>
          <p className="mt-2 text-sm text-neutral-400">
            Complete sandbox KYB verification to provision your USDC treasury
            wallet and USD on-ramp. This creates a Dakota business customer,
            a non-custodial EVM wallet, and an ACH account that converts
            incoming USD to USDC.
          </p>
          {error && <ErrorBanner message={error} />}
          <button
            onClick={handleOnboard}
            disabled={isPending}
            className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isPending ? (
              <span className="flex items-center gap-2">
                <Spinner /> Provisioning…
              </span>
            ) : (
              "Activate treasury (sandbox KYB)"
            )}
          </button>
        </Card>
      </div>
    );
  }

  if (
    state.onboardingStatus === "provisioning" ||
    state.onboardingStatus === "failed"
  ) {
    return (
      <div className="space-y-6">
        <Card>
          <h2 className="text-lg font-medium text-neutral-100">
            {state.onboardingStatus === "provisioning"
              ? "Provisioning in progress…"
              : "Onboarding failed"}
          </h2>
          <p className="mt-2 text-sm text-neutral-400">
            {state.onboardingStatus === "provisioning"
              ? "Your treasury is being set up. You can retry if this takes too long."
              : "Something went wrong during onboarding. Please retry — the process is idempotent and will resume where it left off."}
          </p>
          {error && <ErrorBanner message={error} />}
          <button
            onClick={handleOnboard}
            disabled={isPending}
            className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isPending ? (
              <span className="flex items-center gap-2">
                <Spinner /> Retrying…
              </span>
            ) : (
              "Retry onboarding"
            )}
          </button>
        </Card>
      </div>
    );
  }

  const truncatedAddress = state.walletAddress
    ? `${state.walletAddress.slice(0, 6)}…${state.walletAddress.slice(-4)}`
    : "—";

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} />}

      {/* Treasury cards */}
      <div className="grid gap-6 sm:grid-cols-2">
        <Card>
          <p className="text-xs font-medium uppercase tracking-wider text-neutral-500">
            Treasury balance
          </p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-neutral-100">
            ${state.usdcBalance ?? "—"}
            <span className="ml-1 text-base font-normal text-neutral-500">
              USDC
            </span>
          </p>
          <button
            onClick={refreshBalance}
            className="mt-3 text-xs text-neutral-500 underline decoration-neutral-700 underline-offset-2 transition-colors hover:text-neutral-300"
          >
            Refresh balance
          </button>
        </Card>

        <Card>
          <p className="text-xs font-medium uppercase tracking-wider text-neutral-500">
            Wallet address
          </p>
          <p
            className="mt-2 text-lg font-mono text-neutral-300"
            title={state.walletAddress ?? undefined}
          >
            {truncatedAddress}
          </p>
          <div className="mt-3 flex items-center gap-3">
            <StatusPill label="On-ramp" active={!!state.onrampAccountId} />
            <StatusPill label="Wallet" active={!!state.walletAddress} />
          </div>
        </Card>
      </div>

      <Card>
        <h2 className="text-lg font-medium text-neutral-100">
          Simulate a deposit
        </h2>
        <p className="mt-1 text-sm text-neutral-400">
          Send a simulated $2.00 ACH inbound to your on-ramp account.
          Sandbox cap is $2 per simulation.
        </p>
        <button
          onClick={handleDeposit}
          disabled={depositPending}
          className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {depositPending ? (
            <span className="flex items-center gap-2">
              <Spinner /> Simulating…
            </span>
          ) : (
            "Simulate $2 deposit"
          )}
        </button>
      </Card>

      {/* Agent budgets */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-neutral-100">
            Agent budgets
          </h2>
          <span className="text-xs text-neutral-500">Month-to-date</span>
        </div>
        <AgentBudgetBars agents={agentBudgets} />
      </div>

      {/* Recent activity */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-neutral-100">
            Recent activity
          </h2>
          <div className="flex items-center gap-3">
            {pendingApprovalsCount > 0 && (
              <Link
                href="/approvals"
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-950/60 px-3 py-1 text-xs font-medium text-amber-400 transition-colors hover:bg-amber-950"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                {pendingApprovalsCount} pending
              </Link>
            )}
            <Link
              href="/ledger"
              className="text-xs text-neutral-500 underline underline-offset-2 hover:text-neutral-300"
            >
              View all
            </Link>
          </div>
        </div>
        <RecentActivity transactions={recentTransactions} />
      </div>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-6">
      {children}
    </div>
  );
}

function Spinner() {
  return (
    <svg
      className="h-4 w-4 animate-spin"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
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

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="mt-3 rounded-lg border border-red-900/50 bg-red-950/40 px-4 py-3 text-sm text-red-300">
      {message}
    </div>
  );
}

function StatusPill({ label, active }: { label: string; active: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
        active
          ? "bg-emerald-950/60 text-emerald-400"
          : "bg-neutral-800 text-neutral-500"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          active ? "bg-emerald-400" : "bg-neutral-600"
        }`}
      />
      {label}
    </span>
  );
}
