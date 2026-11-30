import "server-only";

import { getServerEnv } from "@/server/env";
import { createSupabaseServiceClient } from "@/server/supabase";

export async function createIdCardDownloadUrl(path: string, downloadName: string) {
  const supabase = createSupabaseServiceClient();
  return supabase.storage
    .from("id-cards")
    .createSignedUrl(path, getServerEnv().SIGNED_URL_TTL_SECONDS, {
      download: downloadName,
    });
}
