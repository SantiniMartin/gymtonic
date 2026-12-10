'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { RequireRole } from '@/components/auth/RequireRole';
import { Button, Card, DumbbellLoader } from '@/components/ui';

const ROLES = ['MEMBER'] as const;

/** Placeholder de "04 · Bienvenida" + "29": el alta en 2 pasos se construye aparte. */
function OnboardingPending() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const done = user?.onboardingCompleted === true;

  // Un socio que ya completó el alta no tiene nada que hacer acá.
  useEffect(() => {
    if (done) router.replace('/member');
  }, [done, router]);

  if (!user || done) return <DumbbellLoader fullScreen label="Cargando…" />;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-4 py-10">
      <Card padding="lg" className="w-full max-w-lg">
        <p className="text-xs tracking-[0.06em] text-text-muted">BIENVENIDA · PASO 1 DE 2</p>
        <h1 className="mt-3 font-display text-3xl font-medium tracking-[-0.02em] text-text">
          ¡Hola, {user.firstName}!
        </h1>
        <p className="mt-2 text-sm text-text-muted">
          Para empezar a usar la app falta completar tu alta: tu fecha de nacimiento, tus horarios y
          la elección de tu entrenador. Esta pantalla se habilita en una próxima entrega.
        </p>
        <div className="mt-6 flex justify-end">
          <Button
            variant="ghost"
            leftIcon={<LogOut className="size-4" />}
            onClick={async () => {
              await logout();
              router.replace('/login');
            }}
          >
            Cerrar sesión
          </Button>
        </div>
      </Card>
    </main>
  );
}

export default function OnboardingPage() {
  return (
    <RequireRole roles={ROLES}>
      <OnboardingPending />
    </RequireRole>
  );
}
