import { createClient } from "@/lib/supabase/server";
import { getDakotaClient } from "@/lib/dakota";
import { APIError } from "@dakota-xyz/ts-sdk";
import { NextResponse } from "next/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarding_status, dakota_wallet_id, dakota_wallet_address")
    .eq("id", user.id)
    .single<{
      onboarding_status: string;
      dakota_wallet_id: string | null;
      dakota_wallet_address: string | null;
    }>();

  if (
    !profile ||
    profile.onboarding_status !== "active" ||
    !profile.dakota_wallet_id
  ) {
    return NextResponse.json(
      { error: "Treasury not active" },
      { status: 400 },
    );
  }

  try {
    const dakota = getDakotaClient();
    const balances = await dakota.wallets.getBalances(profile.dakota_wallet_id);

    const usdcAsset = balances.balances.find((b) => b.asset.id === "USDC");
    const usdcBalance = usdcAsset?.amount_usd ?? "0.00";

    return NextResponse.json({
      usdcBalance,
      walletAddress: balances.address,
    });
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
