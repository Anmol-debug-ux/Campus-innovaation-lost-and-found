import { notFound } from 'next/navigation';
import { ReportForm } from '@/components/reports/ReportForm';

interface ReportPageProps {
  params: Promise<{ type: string }>;
  searchParams: Promise<{ edit?: string }>;
}

export default async function ReportPage({ params, searchParams }: ReportPageProps) {
  const { type } = await params;
  if (type !== 'lost' && type !== 'found') {
    notFound();
  }
  const { edit } = await searchParams;
  return <ReportForm kind={type} editItemId={edit} />;
}
