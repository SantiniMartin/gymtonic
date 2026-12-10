'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Role } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { homePathFor } from '@/lib/auth-routes';
import { DumbbellLoader } from '@/components/ui';

export interface RequireRoleProps {
  roles: readonly Role[];
  children: ReactNode;
}

/**
 * Muestra el contenido solo si hay sesión y el rol está permitido.
 * - Sin sesión → `/login?next=<ruta actual>`.
 * - Con otro rol → la pantalla de inicio de su propio rol.
 */
export function RequireRole({ roles, children }: RequireRoleProps) {
  const { status, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const allowed = user !== null && roles.includes(user.role);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    } else if (status === 'authenticated' && user && !roles.includes(user.role)) {
      router.replace(homePathFor(user));
    }
  }, [status, user, roles, router, pathname]);

  if (status !== 'authenticated' || !allowed) {
    return <DumbbellLoader fullScreen label="Cargando…" />;
  }
  return <>{children}</>;
}
