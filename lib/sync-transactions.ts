import "server-only";

import { getDakotaClient } from "@/lib/dakota";
import { getAdminClient } from "@/lib/supabase/admin";

/**
 * Reconcile "executing" transactions with Dakota. Called opportunistically
 * from server pages (dashboard, ledger) so settled payouts don't stay stuck
 * in "executing" after the pay endpoint's short poll window has passed.
 * Production would use Dakota webhooks instead.
 */
export async function syncExecutingTransactions(ownerId: string): Promise<void> {
  const supabase = getAdminClient();

  const { data: executing } = await supabase
    .from("agent_transactions")
    .select("id, dakota_transaction_id")
    .eq("owner_id", ownerId)
    .eq("status", "executing")
    .not("dakota_transaction_id", "is", null)
    .limit(10);

  if (!executing || executing.length === 0) return;

  const dakota = getDakotaClient();

  await Promise.all(
    executing.map(async (tx) => {
      try {
        const dakotaTx = await dakota.transactions.get(
          tx.dakota_transaction_id as string,
        );
        if (dakotaTx.status === "completed") {
          await supabase
            .from("agent_transactions")
            .update({ status: "settled" })
            .eq("id", tx.id);
        } else if (
          dakotaTx.status === "failed" ||
          dakotaTx.status === "cancelled"
        ) {
          await supabase
            .from("agent_transactions")
            .update({ status: "failed" })
            .eq("id", tx.id);
        }
      } catch {
        // Best-effort sync; leave status unchanged on API errors.
      }
    }),
  );
}
