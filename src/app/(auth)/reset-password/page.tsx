import ResetPasswordForm from "./reset-password-form";

type SearchParams = Promise<{ error?: string }>;

export default async function ResetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  return <ResetPasswordForm linkExpired={params.error === "expired"} />;
}
