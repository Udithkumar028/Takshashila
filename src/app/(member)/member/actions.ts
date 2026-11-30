"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { canDownloadIdCard } from "@/lib/authorization";
import { createIdCardDownloadUrl } from "@/server/id-card-storage";
import { createAuthenticatedSupabaseClient } from "@/server/supabase";

const cardIdSchema = z.string().uuid();

export async function downloadMemberIdCard(formData: FormData): Promise<never> {
  const supabase = await createAuthenticatedSupabaseClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (profileError || !profile) redirect("/member?error=Unable%20to%20verify%20your%20role.");

  const parsed = cardIdSchema.safeParse(formData.get("cardId"));
  if (!parsed.success) redirect("/member?error=Invalid%20ID%20card%20reference.");
  const { data: card, error: cardError } = await supabase
    .from("id_cards")
    .select("id,member_id,status,pdf_path")
    .eq("id", parsed.data)
    .maybeSingle();
  if (cardError || !card || !card.pdf_path
    || !card.pdf_path.startsWith(`${card.member_id}/`)
    || !canDownloadIdCard({
      role: profile.role,
      actorId: authData.user.id,
      memberId: card.member_id,
      cardStatus: card.status,
    })) {
    redirect("/member?error=ID%20card%20not%20found%20or%20download%20not%20authorized.");
  }

  const { error: auditError } = await supabase.rpc("audit_id_card_download", {
    p_card_id: card.id,
  });
  if (auditError) redirect("/member?error=ID%20card%20download%20could%20not%20be%20audited.");

  const { data: signed, error: signedError } = await createIdCardDownloadUrl(
    card.pdf_path,
    "Takshasila-ID-card.pdf",
  );
  if (signedError || !signed) redirect("/member?error=Unable%20to%20create%20a%20secure%20download.");
  redirect(signed.signedUrl);
}
