'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { homePathFor } from '@/lib/auth-routes';
import { DumbbellLoader } from '@/components/ui';

/**
 * Redirección según la sesión: `/login` sin sesión, `/onboarding` para el socio con el alta
 * pendiente, y si no, el inicio de su rol (`/member`, `/trainer` o `/admin`).
 */
export default function RootPage() {
  const { status, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/login');
    else if (status === 'authenticated' && user) router.replace(homePathFor(user));
  }, [status, user, router]);

  return <DumbbellLoader fullScreen label="Cargando…" />;
}
