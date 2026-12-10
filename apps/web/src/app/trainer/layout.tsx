import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { RequireRole } from '@/components/auth/RequireRole';

const ROLES = ['TRAINER'] as const;

export default function TrainerLayout({ children }: { children: ReactNode }) {
  return (
    <RequireRole roles={ROLES}>
      <AppShell>{children}</AppShell>
    </RequireRole>
  );
}
