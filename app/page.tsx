import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/dashboard");
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-24">
      <div className="max-w-xl text-center">
        <p className="text-xs font-medium uppercase tracking-widest text-neutral-500">
          IndieAgentBank
        </p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight text-neutral-100">
          Treasury console for AI agents
        </h1>
        <p className="mt-4 text-base leading-7 text-neutral-400">
          Complete KYB, provision budgeted wallets, and enforce payment policies
          for autonomous agents — powered by Dakota.
        </p>
        <div className="mt-8 flex items-center justify-center gap-3">
          <Link
            href="/login"
            className="rounded-lg bg-neutral-100 px-5 py-2.5 text-sm font-medium text-neutral-950 transition-colors hover:bg-white"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="rounded-lg border border-neutral-700 px-5 py-2.5 text-sm font-medium text-neutral-200 transition-colors hover:border-neutral-500 hover:text-white"
          >
            Create account
          </Link>
        </div>
      </div>
    </div>
  );
}
