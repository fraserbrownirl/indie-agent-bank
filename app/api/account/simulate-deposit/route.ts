import { createClient } from "@/lib/supabase/server";
import { getDakotaClient, isDakotaSandbox } from "@/lib/dakota";
import { APIError } from "@dakota-xyz/ts-sdk";
import { NextResponse } from "next/server";

export async function POST() {
  if (!isDakotaSandbox()) {
    return NextResponse.json(
      { error: "Simulated deposits are only available in the Dakota sandbox" },
      { status: 403 },
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "onboarding_status, dakota_onramp_account_id, dakota_wallet_id",
    )
    .eq("id", user.id)
    .single<{
      onboarding_status: string;
      dakota_onramp_account_id: string | null;
      dakota_wallet_id: string | null;
    }>();

  if (!profile || profile.onboarding_status !== "active") {
    return NextResponse.json(
      { error: "Treasury not active — complete onboarding first" },
      { status: 400 },
    );
  }

  if (!profile.dakota_onramp_account_id) {
    return NextResponse.json(
      { error: "No on-ramp account provisioned" },
      { status: 400 },
    );
  }

  try {
    const dakota = getDakotaClient();

    await dakota.sandbox.simulateInbound({
      simulation_id: `sim_dep_${Date.now()}`,
      type: "ach_inbound",
      account_id: profile.dakota_onramp_account_id,
      amount: "2.00",
      currency: "USD",
    });

    return NextResponse.json({ success: true, amountCents: 200 });
  } catch (err) {
    const message =
      err instanceof APIError
        ? err.message || `Dakota error ${err.statusCode}`
        : err instanceof Error
          ? err.message
          : "Unknown error";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
