import { createClient } from "@/lib/supabase/server";
import { executePayout } from "@/lib/payouts";
import { z } from "zod";

const DecideBodySchema = z.object({
  action: z.enum(["approve", "deny"]),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 422 });
  }

  const parsed = DecideBodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues }, { status: 422 });
  }

  const { action } = parsed.data;

  // Load transaction — RLS ensures owner_id = auth.uid()
  const { data: tx, error: txErr } = await supabase
    .from("agent_transactions")
    .select("id, owner_id, agent_id, amount_cents, status")
    .eq("id", id)
    .single();

  if (txErr || !tx) {
    return Response.json({ error: "Transaction not found" }, { status: 404 });
  }

  // Belt-and-suspenders ownership check (RLS already enforces this)
  if (tx.owner_id !== user.id) {
    return Response.json({ error: "Transaction not found" }, { status: 404 });
  }

  if (tx.status !== "pending_approval") {
    return Response.json(
      { error: `Transaction is already ${tx.status}` },
      { status: 409 },
    );
  }

  if (action === "deny") {
    const { data: denied, error: updateErr } = await supabase
      .from("agent_transactions")
      .update({ status: "denied", decided_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "pending_approval")
      .select("id");

    if (updateErr) {
      return Response.json({ error: updateErr.message }, { status: 500 });
    }
    if (!denied || denied.length === 0) {
      return Response.json(
        { error: "Transaction was already decided" },
        { status: 409 },
      );
    }

    return Response.json({ status: "denied" });
  }

  // action === "approve" — re-check budget before proceeding
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const { data: spendRows } = await supabase
    .from("agent_transactions")
    .select("amount_cents")
    .eq("agent_id", tx.agent_id)
    .in("status", ["auto_approved", "approved", "executing", "settled"])
    .gte("created_at", monthStart);

  const currentSpentCents = (spendRows ?? []).reduce(
    (sum: number, row: { amount_cents: number }) => sum + row.amount_cents,
    0,
  );

  const { data: agent } = await supabase
    .from("agents")
    .select("monthly_budget_cents")
    .eq("id", tx.agent_id)
    .single();

  if (agent && (agent.monthly_budget_cents as number) > 0) {
    const projectedSpend = currentSpentCents + (tx.amount_cents as number);
    if (projectedSpend > (agent.monthly_budget_cents as number)) {
      return Response.json(
        {
          error: `Budget exceeded: approving this transaction would bring the agent's monthly spend to $${(projectedSpend / 100).toFixed(2)}, exceeding the $${((agent.monthly_budget_cents as number) / 100).toFixed(2)} monthly budget.`,
        },
        { status: 409 },
      );
    }
  }

  // Mark approved — conditional on still being pending so concurrent decide
  // calls (e.g. a double-clicked Approve button) cannot both trigger a payout.
  const { data: approvedRows, error: approveErr } = await supabase
    .from("agent_transactions")
    .update({ status: "approved", decided_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending_approval")
    .select("id");

  if (approveErr) {
    return Response.json({ error: approveErr.message }, { status: 500 });
  }
  if (!approvedRows || approvedRows.length === 0) {
    return Response.json(
      { error: "Transaction was already decided" },
      { status: 409 },
    );
  }

  // Execute payout (handles all Dakota work + further status transitions)
  const result = await executePayout(id);

  return Response.json({
    status: result.status,
    ...(result.dakotaTransactionId
      ? { dakota_transaction_id: result.dakotaTransactionId }
      : {}),
  });
}
