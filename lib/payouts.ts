import "server-only";

import { getDakotaClient } from "@/lib/dakota";
import { getAdminClient } from "@/lib/supabase/admin";
import { APIError, canonicalJSON } from "@dakota-xyz/ts-sdk";
import { createSign, createPrivateKey, randomUUID } from "crypto";

const NETWORK_ID = "ethereum-sepolia";
const CAIP2_SEPOLIA = "eip155:11155111";

const SETTLEMENT_POLL_ATTEMPTS = 10;
const SETTLEMENT_POLL_INTERVAL_MS = 2000;

function dakotaErrorMessage(err: unknown): string {
  if (err instanceof APIError) {
    return err.message || `Dakota API error ${err.statusCode}: ${err.code}`;
  }
  return err instanceof Error ? err.message : "Unknown error";
}

function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}

/**
 * Strip trailing zeros from a decimal amount string ("1.50" → "1.5",
 * "1.00" → "1"). Dakota's policy engine re-canonicalizes the signed
 * intent and normalizes decimals, so non-minimal amounts fail
 * signature verification with "signatures do not satisfy signer
 * group requirements".
 */
function normalizeAmount(amount: string): string {
  return amount.includes(".")
    ? amount.replace(/0+$/, "").replace(/\.$/, "")
    : amount;
}

/** ACH payment references only allow letters, numbers, and spaces. */
function sanitizePaymentReference(reason: string): string {
  const cleaned = reason.replace(/[^a-zA-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  return (cleaned || "Agent payout").slice(0, 10);
}

type TransactionRow = {
  id: string;
  agent_id: string;
  owner_id: string;
  payee_id: string;
  amount_cents: number;
  reason: string;
  status: string;
  policy_verdict: Record<string, unknown> | null;
  dakota_transaction_id: string | null;
};

type PayeeRow = {
  id: string;
  owner_id: string;
  name: string;
  account_number: string;
  routing_number: string;
  account_type: string;
  dakota_recipient_id: string | null;
  dakota_destination_id: string | null;
  dakota_account_id: string | null;
};

type ProfileRow = {
  id: string;
  dakota_customer_id: string | null;
  dakota_wallet_id: string | null;
  dakota_wallet_address: string | null;
  dakota_signer_private_key: string | null;
};

/**
 * Sign a wallet transfer intent using the stored P-256 private key.
 * Follows the Dakota signing protocol: RFC 8785 canonicalize → SHA-256 → ECDSA P-256 → base64.
 */
function signIntent(
  intent: Record<string, unknown>,
  privateKeyDerBase64: string,
): string {
  const canonical = canonicalJSON(intent);
  const sigDer = createSign("SHA256").update(canonical).sign({
    key: createPrivateKey({
      key: Buffer.from(privateKeyDerBase64, "base64"),
      format: "der",
      type: "pkcs8",
    }),
    dsaEncoding: "der",
  });
  return sigDer.toString("base64");
}

/**
 * Execute a payout for a transaction that has been approved (auto or manual).
 * Callable from the pay endpoint (auto_approved) or the approvals flow (approved).
 *
 * Dakota call sequence:
 *   1. recipients.create  — lazy, cached on payees.dakota_recipient_id
 *   2. destinations.create — lazy, cached on payees.dakota_destination_id
 *   3. accounts.create     — lazy, cached on payees.dakota_account_id
 *   4. transactions.create — creates the off-ramp transaction (returns crypto_address)
 *   5. wallets.createTransaction — signed USDC transfer from treasury to crypto_address
 *   6. Poll transactions.get for completion
 */
export async function executePayout(
  txId: string,
): Promise<{ dakotaTransactionId: string; status: string }> {
  const supabase = getAdminClient();
  const dakota = getDakotaClient();

  // --- Load transaction ---
  const { data: tx, error: txErr } = await supabase
    .from("agent_transactions")
    .select("*")
    .eq("id", txId)
    .single<TransactionRow>();

  if (txErr || !tx) {
    throw new Error(`Transaction ${txId} not found: ${txErr?.message}`);
  }

  if (!tx.payee_id) {
    throw new Error(`Transaction ${txId} has no payee_id`);
  }

  // --- Load payee ---
  const { data: payee, error: payeeErr } = await supabase
    .from("payees")
    .select("*")
    .eq("id", tx.payee_id)
    .single<PayeeRow>();

  if (payeeErr || !payee) {
    throw new Error(`Payee ${tx.payee_id} not found: ${payeeErr?.message}`);
  }

  // --- Load owner profile ---
  const { data: profile, error: profileErr } = await supabase
    .from("profiles")
    .select("id, dakota_customer_id, dakota_wallet_id, dakota_wallet_address, dakota_signer_private_key")
    .eq("id", tx.owner_id)
    .single<ProfileRow>();

  if (profileErr || !profile) {
    throw new Error(`Owner profile ${tx.owner_id} not found: ${profileErr?.message}`);
  }

  if (!profile.dakota_customer_id) {
    throw new Error("Owner has not completed Dakota onboarding (no customer_id)");
  }

  const customerId = profile.dakota_customer_id;

  // --- Atomically claim the transaction for execution ---
  // Only one caller can move approved/auto_approved → executing; concurrent
  // retries (double-clicked Approve, agent client retries) get zero rows back
  // and return the existing state instead of creating a second payout.
  const { data: claimed } = await supabase
    .from("agent_transactions")
    .update({ status: "executing" })
    .eq("id", txId)
    .in("status", ["approved", "auto_approved"])
    .is("dakota_transaction_id", null)
    .select("id");

  if (!claimed || claimed.length === 0) {
    return {
      dakotaTransactionId: tx.dakota_transaction_id ?? "",
      status: tx.status,
    };
  }

  try {
    // --- Step 1: Ensure recipient ---
    let recipientId = payee.dakota_recipient_id;
    if (!recipientId) {
      const recipientName = `${payee.name} (${payee.id.slice(0, 8)})`;
      // Required for fiat (ACH) destinations. Sandbox placeholder;
      // production would collect the payee's real address.
      const recipientAddress = {
        street1: "123 Market St",
        city: "San Francisco",
        region: "CA",
        postal_code: "94105",
        country: "US",
      };
      try {
        const recipient = await dakota.recipients.create(customerId, {
          name: recipientName,
          address: recipientAddress,
        });
        recipientId = recipient.id;
      } catch (err) {
        // Idempotency: recipient may already exist from a prior attempt.
        if (err instanceof APIError && err.statusCode === 409) {
          const existing = (await dakota.recipients.list(customerId).toArray()).find(
            (r) => r.name === recipientName,
          );
          if (!existing) throw err;
          recipientId = existing.id;
        } else {
          throw err;
        }
      }
      await supabase
        .from("payees")
        .update({ dakota_recipient_id: recipientId })
        .eq("id", payee.id);
    }

    // --- Step 2: Ensure bank destination ---
    let destinationId = payee.dakota_destination_id;
    if (!destinationId) {
      const destination = await dakota.destinations.create(recipientId, {
        destination_type: "fiat_us" as const,
        name: `${payee.name} Bank`,
        account_number: payee.account_number,
        aba_routing_number: payee.routing_number,
        account_type: payee.account_type as "checking" | "savings",
        account_holder_name: payee.name,
        bank_name: "Bank",
      });
      destinationId =
        (destination as unknown as { destination_id?: string }).destination_id ??
        destination.id;
      await supabase
        .from("payees")
        .update({ dakota_destination_id: destinationId })
        .eq("id", payee.id);
    }

    // --- Step 3: Ensure offramp account ---
    let accountId = payee.dakota_account_id;
    if (!accountId) {
      const offramp = await dakota.accounts.create({
        account_type: "offramp",
        fiat_destination_id: destinationId,
        source_asset: "USDC",
        source_network_id: NETWORK_ID,
        destination_asset: "USD",
        rail: "ach",
        capabilities: ["ach"],
      } as Parameters<typeof dakota.accounts.create>[0]);
      accountId = offramp.id;
      await supabase
        .from("payees")
        .update({ dakota_account_id: accountId })
        .eq("id", payee.id);
    }

    // --- Step 4: Create the off-ramp transaction ---
    const dakotaTx = await dakota.transactions.create({
      customer_id: customerId,
      source_asset: "USDC",
      source_network_id: NETWORK_ID,
      destination_id: destinationId,
      destination_asset: "USD",
      destination_payment_rail: "ach",
      amount: centsToDollars(tx.amount_cents),
      payment_reference: sanitizePaymentReference(tx.reason),
    });

    const dakotaTransactionId = dakotaTx.id;

    await supabase
      .from("agent_transactions")
      .update({
        dakota_transaction_id: dakotaTransactionId,
        status: "executing",
      })
      .eq("id", txId);

    // --- Step 5: Send USDC from treasury wallet to the transaction's crypto_address ---
    if (!profile.dakota_signer_private_key) {
      const existingVerdict = (tx.policy_verdict as Record<string, unknown> | null) ?? {};
      await supabase
        .from("agent_transactions")
        .update({
          policy_verdict: {
            ...existingVerdict,
            execution_note: "no signer key; manual settlement required",
          },
        })
        .eq("id", txId);
      return { dakotaTransactionId, status: "executing" };
    }

    if (!profile.dakota_wallet_id || !profile.dakota_wallet_address) {
      const existingVerdict = (tx.policy_verdict as Record<string, unknown> | null) ?? {};
      await supabase
        .from("agent_transactions")
        .update({
          policy_verdict: {
            ...existingVerdict,
            execution_note: "no wallet configured; manual settlement required",
          },
        })
        .eq("id", txId);
      return { dakotaTransactionId, status: "executing" };
    }

    const walletId = profile.dakota_wallet_id;
    const walletAddress = profile.dakota_wallet_address;
    const transferAmount = normalizeAmount(
      dakotaTx.send_amount ?? centsToDollars(tx.amount_cents),
    );

    const intent = {
      wallet_id: walletId,
      caip2: CAIP2_SEPOLIA,
      operation: {
        kind: "transfer",
        from: walletAddress,
        to: dakotaTx.crypto_address,
        amount: transferAmount,
        asset_id: "USDC",
      },
      idempotency_key: randomUUID(),
    };

    const signature = signIntent(
      intent as unknown as Record<string, unknown>,
      profile.dakota_signer_private_key,
    );

    try {
      await dakota.wallets.createTransaction(walletId, {
        signatures: [signature],
        intent,
      } as Parameters<typeof dakota.wallets.createTransaction>[1]);
    } catch (walletErr) {
      const errMsg = dakotaErrorMessage(walletErr);
      const statusCode =
        walletErr instanceof APIError ? walletErr.statusCode : undefined;
      const existingVerdict = (tx.policy_verdict as Record<string, unknown> | null) ?? {};

      // A 5xx response is indeterminate — Dakota may have executed the send
      // anyway. Leave the transaction executing and let the reconcile sync
      // (lib/sync-transactions.ts) settle or fail it from the one-off
      // transaction's actual status.
      if (statusCode === undefined || statusCode >= 500) {
        await supabase
          .from("agent_transactions")
          .update({
            status: "executing",
            policy_verdict: {
              ...existingVerdict,
              execution_note: `Wallet send returned an indeterminate error; awaiting reconciliation: ${errMsg}`,
            },
          })
          .eq("id", txId);
        return { dakotaTransactionId, status: "executing" };
      }

      const isBalanceError =
        errMsg.toLowerCase().includes("insufficient") ||
        errMsg.toLowerCase().includes("balance");
      await supabase
        .from("agent_transactions")
        .update({
          status: "failed",
          policy_verdict: {
            ...existingVerdict,
            execution_error: isBalanceError
              ? `Insufficient USDC balance in treasury wallet: ${errMsg}`
              : `Wallet transaction failed: ${errMsg}`,
          },
        })
        .eq("id", txId);
      return { dakotaTransactionId, status: "failed" };
    }

    // --- Step 6: Poll for settlement ---
    let finalStatus = "executing";
    for (let i = 0; i < SETTLEMENT_POLL_ATTEMPTS; i++) {
      await new Promise((r) => setTimeout(r, SETTLEMENT_POLL_INTERVAL_MS));
      try {
        const polled = await dakota.transactions.get(dakotaTransactionId);
        if (polled.status === "completed") {
          finalStatus = "settled";
          break;
        }
        if (polled.status === "failed") {
          finalStatus = "failed";
          const existingVerdict = (tx.policy_verdict as Record<string, unknown> | null) ?? {};
          await supabase
            .from("agent_transactions")
            .update({
              status: "failed",
              policy_verdict: {
                ...existingVerdict,
                execution_error: `Dakota transaction failed: ${polled.failure_reason ?? "unknown"}`,
              },
            })
            .eq("id", txId);
          return { dakotaTransactionId, status: "failed" };
        }
      } catch {
        // Polling error — continue trying
      }
    }

    await supabase
      .from("agent_transactions")
      .update({ status: finalStatus })
      .eq("id", txId);

    return { dakotaTransactionId, status: finalStatus };
  } catch (err) {
    const message = dakotaErrorMessage(err);
    const existingVerdict =
      (tx.policy_verdict as Record<string, unknown> | null) ?? {};
    await supabase
      .from("agent_transactions")
      .update({
        status: "failed",
        policy_verdict: { ...existingVerdict, execution_error: message },
      })
      .eq("id", txId);
    return { dakotaTransactionId: "", status: "failed" };
  }
}
