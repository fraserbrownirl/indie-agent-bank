import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { getDakotaClient, isDakotaSandbox } from "@/lib/dakota";
import { APIError } from "@dakota-xyz/ts-sdk";
import { generateKeyPairSync } from "crypto";
import { NextResponse } from "next/server";

type Profile = {
  id: string;
  email: string | null;
  display_name: string | null;
  dakota_customer_id: string | null;
  dakota_wallet_id: string | null;
  dakota_wallet_address: string | null;
  dakota_onramp_account_id: string | null;
  onboarding_status: string;
};

function dakotaErrorMessage(err: unknown): string {
  if (err instanceof APIError) {
    return err.message || `Dakota API error ${err.statusCode}: ${err.code}`;
  }
  return err instanceof Error ? err.message : "Unknown error";
}

const NETWORK_ID = "ethereum-sepolia";

export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile, error: profileErr } = await supabase
    .from("profiles")
    .select(
      "id, email, display_name, dakota_customer_id, dakota_wallet_id, dakota_wallet_address, dakota_onramp_account_id, onboarding_status",
    )
    .eq("id", user.id)
    .single<Profile>();

  if (profileErr || !profile) {
    return NextResponse.json(
      { error: "Profile not found" },
      { status: 404 },
    );
  }

  if (profile.onboarding_status === "active") {
    return NextResponse.json({
      status: "active",
      customerId: profile.dakota_customer_id,
      walletId: profile.dakota_wallet_id,
      walletAddress: profile.dakota_wallet_address,
      onrampAccountId: profile.dakota_onramp_account_id,
    });
  }

  await supabase
    .from("profiles")
    .update({ onboarding_status: "provisioning" })
    .eq("id", user.id);

  try {
    const dakota = getDakotaClient();

    // --- Step 1: Create or resume customer ---
    let customerId = profile.dakota_customer_id;
    let applicationId: string | undefined;

    if (customerId) {
      const existing = await dakota.customers.get(customerId);
      applicationId = existing.application_id;

      if (existing.kyb_status !== "active") {
        if (!applicationId) {
          throw new Error("Customer exists but has no application_id");
        }
        if (!isDakotaSandbox()) {
          // In production KYB is a real compliance review — never auto-approve.
          throw new Error(
            `KYB review is still pending (status=${existing.kyb_status}); retry once compliance approves`,
          );
        }
        await dakota.sandbox.simulateOnboarding({
          type: "kyb_approve",
          applicant_id: applicationId,
          simulation_id: `sim_kyb_${customerId}`,
        });
        for (let i = 0; i < 8; i++) {
          await new Promise((r) => setTimeout(r, 300));
          const polled = await dakota.customers.get(customerId);
          if (polled.kyb_status === "active") break;
          if (i === 7) throw new Error(`KYB did not activate (status=${polled.kyb_status})`);
        }
      }
    } else {
      const customer = await dakota.customers.create({
        name: profile.display_name || profile.email || "Agent Bank Owner",
        customer_type: "business",
        external_id: user.id,
      });
      customerId = customer.id;
      applicationId = customer.application_id;

      await supabase
        .from("profiles")
        .update({ dakota_customer_id: customerId })
        .eq("id", user.id);

      if (!applicationId) {
        throw new Error("Customer created but missing application_id");
      }
      if (!isDakotaSandbox()) {
        // In production KYB is a real compliance review — never auto-approve.
        throw new Error(
          "KYB application submitted; retry onboarding once compliance approves",
        );
      }
      await dakota.sandbox.simulateOnboarding({
        type: "kyb_approve",
        applicant_id: applicationId,
        simulation_id: `sim_kyb_${customerId}`,
      });

      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 300));
        const polled = await dakota.customers.get(customerId);
        if (polled.kyb_status === "active") break;
        if (i === 7) throw new Error(`KYB did not activate (status=${polled.kyb_status})`);
      }
    }

    // --- Step 2: Signer → Signer Group → Wallet (if not already provisioned) ---
    let walletId = profile.dakota_wallet_id;
    let walletAddress = profile.dakota_wallet_address;

    if (!walletId || !walletAddress) {
      const { publicKey, privateKey } = generateKeyPairSync("ec", {
        namedCurve: "P-256",
        publicKeyEncoding: { type: "spki", format: "der" },
        privateKeyEncoding: { type: "pkcs8", format: "der" },
      });
      const memberKey = Buffer.from(publicKey).toString("base64");
      const privateKeyBase64 = Buffer.from(privateKey).toString("base64");

      await dakota.signers.create({
        name: `${customerId} Operator Signer`,
        public_key: memberKey,
        key_type: "ES256",
      });

      const group = await dakota.signerGroups.create({
        name: `${customerId} Operator Group ${Date.now() % 100000}`,
        member_keys: [memberKey],
      });

      // Dakota's policy engine default-denies wallet transactions when no
      // applicable policy is attached, so every treasury ships with a
      // single-signature allow policy plus a hard-deny above $10,000.
      const policy = await dakota.policies.create({
        name: `Treasury guardrail ${customerId}`,
        description:
          "Allow with one operator signature; hard-deny transactions of $10,000 or more",
        signer_group_id: group.id,
        rules: [
          {
            rule_type: "approval_threshold",
            action: "allow",
            definition: { threshold: 1 },
          },
          {
            rule_type: "amount_threshold",
            action: "deny",
            definition: {
              // min_amount is in the asset's smallest unit; USDC has 6
              // decimals, so $10,000 = 10_000_000_000.
              min_amount: 10_000_000_000,
              threshold: 0, // 0 approvals = hard deny
              asset: { id: "USDC", name: "USD Coin" },
            },
          },
        ],
      } as unknown as Parameters<typeof dakota.policies.create>[0]);

      const wallet = await dakota.wallets.create({
        customer_id: customerId,
        family: "evm",
        name: `Treasury ${customerId}`,
        signer_groups: [group.id],
        policies: [policy.id],
      });

      walletId = wallet.id;
      walletAddress = wallet.address;

      // The signer key column is locked to the service role (see the
      // lock_signer_key migration), so this write must use the admin client.
      await getAdminClient()
        .from("profiles")
        .update({
          dakota_wallet_id: walletId,
          dakota_wallet_address: walletAddress,
          dakota_signer_private_key: privateKeyBase64,
        })
        .eq("id", user.id);
    }

    // --- Step 3: Destination → On-ramp account (if not already provisioned) ---
    let onrampAccountId = profile.dakota_onramp_account_id;

    if (!onrampAccountId) {
      const recipients = await dakota.recipients.list(customerId).toArray();
      const treasury = recipients[0];
      if (!treasury) {
        throw new Error("No auto-created recipient found after KYB activation");
      }

      const cryptoDestination = await dakota.destinations.create(treasury.id, {
        destination_type: "crypto",
        name: "Treasury USDC",
        crypto_address: walletAddress,
        network_id: NETWORK_ID,
      });

      const account = await dakota.accounts.create({
        account_type: "onramp",
        crypto_destination_id: cryptoDestination.id,
        source_asset: "USD",
        destination_asset: "USDC",
        destination_network_id: NETWORK_ID,
        rail: "us_bank_account",
        capabilities: ["ach"],
      });

      onrampAccountId = account.id;

      await supabase
        .from("profiles")
        .update({ dakota_onramp_account_id: onrampAccountId })
        .eq("id", user.id);
    }

    // --- Mark active ---
    await supabase
      .from("profiles")
      .update({ onboarding_status: "active" })
      .eq("id", user.id);

    return NextResponse.json({
      status: "active",
      customerId,
      walletId,
      walletAddress,
      onrampAccountId,
    });
  } catch (err) {
    const message = dakotaErrorMessage(err);
    await supabase
      .from("profiles")
      .update({ onboarding_status: "failed" })
      .eq("id", user.id);

    return NextResponse.json(
      { error: message, status: "failed" },
      { status: 500 },
    );
  }
}
