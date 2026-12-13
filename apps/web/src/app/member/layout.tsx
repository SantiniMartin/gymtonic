import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { RequireOnboarding } from '@/components/auth/RequireOnboarding';
import { RequireRole } from '@/components/auth/RequireRole';
import { OfflineSync } from '@/components/routines/OfflineSync';

const ROLES = ['MEMBER'] as const;

export default function MemberLayout({ children }: { children: ReactNode }) {
  return (
    <RequireRole roles={ROLES}>
      <RequireOnboarding>
        <AppShell>{children}</AppShell>
        <OfflineSync />
      </RequireOnboarding>
    </RequireRole>
  );
}
