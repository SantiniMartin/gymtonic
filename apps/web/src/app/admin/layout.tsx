import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { RequireRole } from '@/components/auth/RequireRole';

const ROLES = ['ADMIN'] as const;

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <RequireRole roles={ROLES}>
      <AppShell>{children}</AppShell>
    </RequireRole>
  );
}
