'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { needsOnboarding } from '@/lib/auth-routes';
import { DumbbellLoader } from '@/components/ui';

/**
 * Para las rutas del socio: si todavía no completó el alta (`onboardingCompleted === false`),
 * lo manda a `/onboarding`. Se usa dentro de `RequireRole`.
 */
export function RequireOnboarding({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();
  const pending = user !== null && needsOnboarding(user);

  useEffect(() => {
    if (pending) router.replace('/onboarding');
  }, [pending, router]);

  if (!user || pending) return <DumbbellLoader fullScreen label="Cargando…" />;
  return <>{children}</>;
}
