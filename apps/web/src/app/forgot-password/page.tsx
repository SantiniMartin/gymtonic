'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check } from 'lucide-react';
import { api, ApiError, describeApiError } from '@/lib/api';
import { AuthHeading, AuthLayout } from '@/components/auth/AuthLayout';
import { Alert, Button, Input } from '@/components/ui';

const PANEL = {
  tag: 'FUERZA · CONSTANCIA · PROGRESO',
  tagStyle: 'plain',
  headline: ['Tu próximo logro', 'te está esperando.'],
  body: ['Recuperá tu acceso. Volvé a enfocarte en vos.'],
} as const;

/** Debe coincidir con `AUTH_CONFIG.PASSWORD_RESET_TOKEN_TTL_SECONDS` de la API (1 hora). */
const RESET_LINK_TTL_MINUTES = 60;

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim()) {
      setError('Ingresá el correo con el que estás registrado.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      // La API responde 202 exista o no el correo, para no revelar qué cuentas existen.
      await api('/auth/forgot-password', {
        method: 'POST',
        auth: false,
        json: { email: email.trim() },
      });
      setSent(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') {
        setError('Revisá que el correo tenga un formato válido.');
      } else {
        setError(describeApiError(err, 'No pudimos enviar el enlace. Probá de nuevo.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout panel={PANEL}>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
        <AuthHeading
          size="lg"
          eyebrow="PASO 1 DE 2 · VERIFICACIÓN"
          title="¿Olvidaste tu contraseña?"
          description={`Escribí el correo con el que estás registrado en el gimnasio y te enviaremos un enlace válido por ${RESET_LINK_TTL_MINUTES} minutos para restablecerla.`}
        />

        <Input
          fieldSize="lg"
          label="Correo electrónico registrado"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          placeholder="nombre@ejemplo.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setSent(false);
          }}
          required
        />

        {error && <Alert variant="danger">{error}</Alert>}

        <Button type="submit" size="lg" fullWidth loading={submitting}>
          {sent ? 'Reenviar enlace de recuperación' : 'Enviar enlace de recuperación'}
        </Button>

        {sent && (
          <div
            role="status"
            className="flex flex-col gap-2 rounded-[12px] border border-border bg-surface p-4"
          >
            <p className="flex items-center gap-2 text-sm text-text">
              <Check aria-hidden="true" className="size-4 text-accent-text" />
              Revisá tu correo
            </p>
            <p className="text-[13px] leading-[1.45] text-text-muted">
              Si el correo existe en nuestra base, recibirás las instrucciones en los próximos
              minutos. Revisá también Spam.
            </p>
          </div>
        )}

        <Link
          href="/login"
          className="inline-flex w-fit items-center gap-2 text-[13px] text-text hover:text-accent-text focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft aria-hidden="true" className="size-3.5" />
          Volver al inicio de sesión
        </Link>
      </form>
    </AuthLayout>
  );
}
