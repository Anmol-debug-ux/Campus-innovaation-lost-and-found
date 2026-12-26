import { notFound } from 'next/navigation';
import { ReportForm } from '@/components/reports/ReportForm';

export default async function ReportTypePage({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  const { type } = await params;
  if (type !== 'lost' && type !== 'found') {
    notFound();
  }
  return <ReportForm kind={type} />;
}
