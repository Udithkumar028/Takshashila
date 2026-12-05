import VerifyEmailForm from "./verify-email-form";

type SearchParams = Promise<{ status?: string; continue?: string }>;

export default async function VerifyEmailPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  return <VerifyEmailForm status={params.status} continueTo={params.continue} />;
}
