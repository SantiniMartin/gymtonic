'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ApiError, describeApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { postLoginPath } from '@/lib/auth-routes';
import { AuthHeading, AuthLayout } from '@/components/auth/AuthLayout';
import { Alert, Button, Input } from '@/components/ui';

const PANEL = {
  tag: 'CLUB DE ENTRENAMIENTO',
  tagStyle: 'pill',
  headline: ['La fuerza empieza', 'con una decisión.'],
  body: ['Hoy es un buen día para superarte.', 'Nos vemos en el entrenamiento.'],
  signature: 'ENTRENÁ CON PROPÓSITO.',
} as const;

function LoginForm() {
  const { status, user, login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get('next');
  const passwordReset = searchParams.get('reset') === '1';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Con una sesión ya activa, el login no tiene sentido: se va directo al inicio del rol.
  useEffect(() => {
    if (status === 'authenticated' && user) router.replace(postLoginPath(user, next));
  }, [status, user, next, router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Completá tu correo y tu contraseña.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const loggedUser = await login(email.trim(), password);
      router.replace(postLoginPath(loggedUser, next));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError('El correo o la contraseña no son correctos.');
      } else if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') {
        setError('Revisá que el correo tenga un formato válido.');
      } else {
        setError(describeApiError(err, 'No pudimos iniciar sesión. Probá de nuevo.'));
      }
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
      <AuthHeading
        eyebrow="TU ESPACIO. TU PROGRESO."
        title="Volvé a tu mejor versión."
        description="Iniciá sesión y da el siguiente paso hacia tus objetivos."
      />

      {passwordReset && !error && (
        <Alert variant="success">Tu contraseña se actualizó. Iniciá sesión con la nueva.</Alert>
      )}

      <div className="flex flex-col gap-5">
        <Input
          fieldSize="lg"
          label="Correo electrónico"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          placeholder="nombre@ejemplo.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <Input
          fieldSize="lg"
          label="Contraseña"
          type={showPassword ? 'text' : 'password'}
          name="password"
          autoComplete="current-password"
          placeholder="Ingresá tu contraseña"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          rightAddon={
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              aria-pressed={showPassword}
              className="cursor-pointer text-sm text-text hover:text-accent-text focus-visible:outline-2 focus-visible:outline-accent"
            >
              {showPassword ? 'Ocultar' : 'Mostrar'}
            </button>
          }
        />
      </div>

      <div className="flex justify-end">
        <Link
          href="/forgot-password"
          className="text-[13px] leading-[1.45] text-text hover:text-accent-text focus-visible:outline-2 focus-visible:outline-accent"
        >
          ¿Olvidaste tu contraseña?
        </Link>
      </div>

      {error && <Alert variant="danger">{error}</Alert>}

      <div className="flex flex-col gap-6">
        <Button type="submit" size="lg" fullWidth loading={submitting}>
          Iniciar sesión
        </Button>
        <p className="text-center text-sm leading-[1.45] text-text-muted">
          ¿Todavía no sos socio? Acercate a recepción para activar tu alta.
        </p>
      </div>
    </form>
  );
}

export default function LoginPage() {
  return (
    <AuthLayout panel={PANEL} brandAccent variant="login">
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </AuthLayout>
  );
}
