import { createClient } from "@supabase/supabase-js";

import { getPublicEnv } from "@/lib/env";

export async function GET() {
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } = getPublicEnv();
  const supabase = createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const { error } = await supabase.from("feature_flags").select("key").limit(1);

  if (error) {
    return Response.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
