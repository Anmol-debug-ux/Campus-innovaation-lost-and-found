import { notFound } from 'next/navigation';
import { LoginForm, type LoginRoleSlug } from '@/components/auth/LoginForm';

const ALLOWED: readonly LoginRoleSlug[] = ['student', 'visitor', 'admin', 'superadmin'];

export default async function LoginRolePage({
  params,
  searchParams,
}: {
  params: Promise<{ role: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const { role } = await params;
  const { next } = await searchParams;

  if (!ALLOWED.includes(role as LoginRoleSlug)) {
    notFound();
  }

  return <LoginForm role={role as LoginRoleSlug} nextPath={next} />;
}
