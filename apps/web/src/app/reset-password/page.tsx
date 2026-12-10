'use client';

import { Suspense, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check } from 'lucide-react';
import { api, ApiError, describeApiError } from '@/lib/api';
import { evaluatePassword, PASSWORD_MAX_LENGTH, type PasswordLevel } from '@/lib/password-strength';
import { AuthHeading, AuthLayout } from '@/components/auth/AuthLayout';
import { Alert, Button, cn, Input } from '@/components/ui';

const PANEL = {
  tag: 'FUERZA · CONSTANCIA · PROGRESO',
  tagStyle: 'plain',
  headline: ['Un nuevo comienzo.', 'La misma fuerza.'],
  body: ['Recuperá tu acceso. Volvé a enfocarte en vos.'],
} as const;

const BAR_COLOR: Record<PasswordLevel, string> = {
  empty: 'bg-transparent',
  weak: 'bg-danger-text',
  medium: 'bg-warning-text',
  strong: 'bg-accent-text',
};

function ResetPasswordForm() {
  const router = useRouter();
  const token = useSearchParams().get('token')?.trim() ?? '';

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linkInvalid, setLinkInvalid] = useState(false);

  const strength = evaluatePassword(password);
  const mismatch = confirm.length > 0 && confirm !== password;

  if (!token || linkInvalid) {
    return (
      <div className="flex flex-col gap-6">
        <AuthHeading
          size="lg"
          eyebrow="PASO 2 DE 2 · NUEVA CONTRASEÑA"
          title="El enlace no es válido"
          description="Puede que haya vencido o que ya se haya usado. Pedí uno nuevo para restablecer tu contraseña."
        />
        <Link
          href="/forgot-password"
          className="inline-flex h-12 items-center justify-center rounded-[8px] bg-accent px-5 text-sm font-medium text-accent-fg hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Pedir un enlace nuevo
        </Link>
        <Link
          href="/login"
          className="w-fit text-[13px] text-text hover:text-accent-text focus-visible:outline-2 focus-visible:outline-accent"
        >
          Volver al inicio de sesión
        </Link>
      </div>
    );
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!strength.isValid) {
      setError('La contraseña todavía no cumple todos los requisitos.');
      return;
    }
    if (password !== confirm) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api('/auth/reset-password', {
        method: 'POST',
        auth: false,
        json: { token, newPassword: password },
      });
      router.replace('/login?reset=1');
    } catch (err) {
      const tokenRejected =
        err instanceof ApiError &&
        (err.code === 'BAD_REQUEST' ||
          (err.code === 'VALIDATION_ERROR' &&
            Array.isArray(err.details) &&
            err.details.some((d) => String(d).startsWith('token'))));
      if (tokenRejected) {
        setLinkInvalid(true);
      } else {
        setError(describeApiError(err, 'No pudimos guardar la contraseña. Probá de nuevo.'));
      }
      setSubmitting(false);
    }
  };

  const toggle = (
    <button
      type="button"
      onClick={() => setShowPassword((v) => !v)}
      aria-label={showPassword ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
      aria-pressed={showPassword}
      className="cursor-pointer text-sm text-text hover:text-accent-text focus-visible:outline-2 focus-visible:outline-accent"
    >
      {showPassword ? 'Ocultar' : 'Mostrar'}
    </button>
  );

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
      <AuthHeading
        size="lg"
        eyebrow="PASO 2 DE 2 · NUEVA CONTRASEÑA"
        title="Definí tu nueva contraseña"
        description="Elegí una clave segura para tu cuenta. Al guardar se cerrarán las sesiones anteriores."
      />

      <Input
        fieldSize="lg"
        containerClassName="gap-1.5"
        label="Nueva contraseña"
        type={showPassword ? 'text' : 'password'}
        name="new-password"
        autoComplete="new-password"
        maxLength={PASSWORD_MAX_LENGTH}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        aria-describedby="password-strength"
        required
        rightAddon={toggle}
      />

      <div id="password-strength" className="flex flex-col gap-2.5" aria-live="polite">
        <div className="flex items-start justify-between gap-2.5 text-[13px] leading-[1.45] text-text-muted">
          <span>Nivel de seguridad</span>
          <span className="whitespace-nowrap">
            {strength.label} ({strength.metCount}/{strength.rules.length} requisitos)
          </span>
        </div>
        <div className="h-0.5 w-full overflow-hidden rounded-[3px] bg-border">
          <div
            className={cn('h-full rounded-[3px] transition-[width]', BAR_COLOR[strength.level])}
            style={{ width: `${(strength.metCount / strength.rules.length) * 100}%` }}
          />
        </div>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs leading-[1.45]">
          {strength.rules.map((rule) => (
            <li
              key={rule.id}
              className={cn(
                'flex items-center gap-1',
                rule.met ? 'text-text-secondary' : 'text-text-muted',
              )}
            >
              <Check
                aria-hidden="true"
                className={cn('size-3', rule.met ? 'text-accent-text' : 'opacity-30')}
              />
              <span>
                {rule.label}
                <span className="sr-only">{rule.met ? ' (cumplido)' : ' (pendiente)'}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <Input
        fieldSize="lg"
        containerClassName="gap-1.5"
        label="Confirmar nueva contraseña"
        type={showPassword ? 'text' : 'password'}
        name="confirm-password"
        autoComplete="new-password"
        maxLength={PASSWORD_MAX_LENGTH}
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        error={mismatch ? 'Las contraseñas no coinciden.' : undefined}
        required
      />

      {error && <Alert variant="danger">{error}</Alert>}

      <Button type="submit" size="lg" fullWidth loading={submitting}>
        Guardar nueva contraseña
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthLayout panel={PANEL}>
      <Suspense fallback={null}>
        <ResetPasswordForm />
      </Suspense>
    </AuthLayout>
  );
}
