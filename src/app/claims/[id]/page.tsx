import { ClaimDetailClient } from '@/components/claims/ClaimDetailClient';

interface ClaimDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function ClaimDetailPage({ params }: ClaimDetailPageProps) {
  const { id } = await params;
  return <ClaimDetailClient claimId={id} />;
}
