import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";

const _admin = createSupabaseClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  },
);

export function getAdminClient() {
  return _admin;
}
