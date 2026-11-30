import { redirect } from "next/navigation";

export default function LegacyVerifyPage(): never {
  redirect("/admin/verification");
}
