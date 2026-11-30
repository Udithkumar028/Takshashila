import VerificationDetail from "./VerificationDetail";

export default async function VerificationDetailPage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  const { applicationId } = await params;
  return <VerificationDetail applicationId={applicationId} />;
}
