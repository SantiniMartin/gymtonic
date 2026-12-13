'use client';

import { useState, type FormEvent } from 'react';
import { LogOut, Moon, Sun } from 'lucide-react';
import { api, ApiError, describeApiError, type AuthUser } from '@/lib/api';
import { PASSWORD_MAX_LENGTH, evaluatePassword } from '@/lib/password-strength';
import { useTheme, type ThemeMode } from '@/lib/theme-context';
import { Alert, Button, cn, Input, Modal } from '@/components/ui';
import { PasswordStrengthMeter } from './auth/PasswordStrengthMeter';

export interface AccountSecurityModalProps {
  open: boolean;
  onClose: () => void;
  user: AuthUser;
  onLogout: () => void;
  loggingOut?: boolean;
  /** Cambiar la contraseña revoca todas las sesiones, también esta: el padre cierra y redirige. */
  onPasswordChanged: () => void;
}

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** "2000-05-14" → "14/05/2000" */
const formatIsoDate = (iso: string) => iso.split('-').reverse().join('/');

/** Figma 23 · Mi cuenta y seguridad: perfil, cambio de contraseña, tema y cierre de sesión. */
export function AccountSecurityModal({
  open,
  onClose,
  user,
  onLogout,
  loggingOut,
  onPasswordChanged,
}: AccountSecurityModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Mi cuenta y seguridad"
      subtitle="Editá tus datos personales, actualizá tu contraseña y elegí la apariencia del portal."
      size="xl"
    >
      <div className="flex flex-col gap-5">
        <div className="grid gap-5 md:grid-cols-2">
          <ProfileSection user={user} />
          <PasswordSection onChanged={onPasswordChanged} />
        </div>
        <PreferencesSection onLogout={onLogout} loggingOut={loggingOut} />
      </div>
    </Modal>
  );
}

function SectionCard({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-[14px] border border-border bg-surface-inset p-5">
      <header>
        <p className="font-mono text-[10px] tracking-[0.08em] text-text-muted uppercase">
          {eyebrow}
        </p>
        <h3 className="font-display text-lg font-medium text-text">{title}</h3>
      </header>
      {children}
    </section>
  );
}

// ───────────────────────────── Perfil ─────────────────────────────

function ProfileSection({ user }: { user: AuthUser }) {
  const isMember = user.role === 'MEMBER';
  const [birthDate, setBirthDate] = useState('');
  const [savedDate, setSavedDate] = useState<string | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const future = birthDate !== '' && birthDate > todayIso();

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!birthDate || future) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api<{ birthDate: string | null }>('/me/profile', {
        method: 'PATCH',
        json: { birthDate },
      });
      setSavedDate(res.birthDate);
      setBirthDate('');
    } catch (err) {
      setError(describeApiError(err, 'No pudimos guardar tu perfil. Probá de nuevo.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard eyebrow="Perfil" title="Datos personales">
      <form onSubmit={save} noValidate className="flex flex-col gap-3">
        <Input label="Nombre" value={user.fullName} readOnly />
        <Input label="Email" statusHint="Solo lectura" value={user.email} readOnly mono />
        <Input label="Teléfono" value={user.phone ?? 'Sin cargar'} readOnly />

        {isMember && (
          <>
            <Input
              label="Fecha de nacimiento"
              statusHint="Editable"
              type="date"
              value={birthDate}
              max={todayIso()}
              onChange={(e) => {
                setBirthDate(e.target.value);
                setSavedDate(undefined);
              }}
              error={future ? 'La fecha de nacimiento no puede ser futura.' : undefined}
              hint={
                savedDate
                  ? undefined
                  : 'Por privacidad no mostramos la fecha guardada. Si cargás una nueva, la reemplaza.'
              }
            />
            {savedDate && (
              <p role="status" className="text-xs text-accent-text">
                Perfil actualizado · fecha guardada: {formatIsoDate(savedDate)}
              </p>
            )}
            {error && <Alert variant="danger">{error}</Alert>}
            <Button type="submit" loading={saving} disabled={!birthDate || future} fullWidth>
              Guardar perfil
            </Button>
          </>
        )}
      </form>
    </SectionCard>
  );
}

// ───────────────────────────── Contraseña ─────────────────────────────

function PasswordSection({ onChanged }: { onChanged: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [currentError, setCurrentError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const strength = evaluatePassword(next);
  const mismatch = confirm.length > 0 && confirm !== next;
  const sameAsCurrent = next.length > 0 && next === current;
  const canSubmit =
    current.length > 0 && strength.isValid && confirm === next && !sameAsCurrent && !submitting;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setCurrentError(null);
    setError(null);
    try {
      await api('/auth/password', {
        method: 'PATCH',
        json: { currentPassword: current, newPassword: next },
      });
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 400 && err.code !== 'VALIDATION_ERROR') {
        setCurrentError(err.message || 'La contraseña actual es incorrecta.');
      } else if (err instanceof ApiError && Array.isArray(err.details) && err.details.length > 0) {
        setError(err.details.map(String).join(' · '));
      } else {
        setError(describeApiError(err, 'No pudimos actualizar la contraseña. Probá de nuevo.'));
      }
      setSubmitting(false);
    }
  }

  return (
    <SectionCard eyebrow="Credenciales" title="Cambiar contraseña">
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <Input
          label="Contraseña actual"
          type="password"
          name="current-password"
          autoComplete="current-password"
          maxLength={PASSWORD_MAX_LENGTH}
          value={current}
          onChange={(e) => {
            setCurrent(e.target.value);
            setCurrentError(null);
          }}
          error={currentError ?? undefined}
        />
        <Input
          label="Nueva contraseña"
          type="password"
          name="new-password"
          autoComplete="new-password"
          maxLength={PASSWORD_MAX_LENGTH}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          aria-describedby="account-password-strength"
          error={sameAsCurrent ? 'Tiene que ser distinta de la actual.' : undefined}
        />
        <PasswordStrengthMeter id="account-password-strength" strength={strength} />
        <Input
          label="Confirmar nueva contraseña"
          type="password"
          name="confirm-password"
          autoComplete="new-password"
          maxLength={PASSWORD_MAX_LENGTH}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={mismatch ? 'Las contraseñas no coinciden.' : undefined}
        />
        <p className="text-xs text-text-muted">
          Al actualizar se cerrarán todas tus sesiones, incluida esta: vas a iniciar sesión de nuevo
          con la clave nueva.
        </p>
        {error && <Alert variant="danger">{error}</Alert>}
        <Button
          type="submit"
          variant="outline"
          loading={submitting}
          disabled={!canSubmit}
          fullWidth
        >
          Actualizar contraseña
        </Button>
      </form>
    </SectionCard>
  );
}

// ───────────────────────────── Preferencias ─────────────────────────────

const THEME_OPTIONS: { mode: ThemeMode; label: string; icon: typeof Moon }[] = [
  { mode: 'dark', label: 'Modo Oscuro', icon: Moon },
  { mode: 'light', label: 'Modo Claro', icon: Sun },
];

function PreferencesSection({
  onLogout,
  loggingOut,
}: {
  onLogout: () => void;
  loggingOut?: boolean;
}) {
  const { theme, setTheme } = useTheme();

  return (
    <section className="flex flex-col gap-4 rounded-[14px] border border-border bg-surface-inset p-5 md:flex-row md:items-end md:justify-between">
      <div className="flex flex-col gap-2">
        <p className="font-mono text-[10px] tracking-[0.08em] text-text-muted uppercase">
          Preferencia visual · Tema del portal
        </p>
        <div role="radiogroup" aria-label="Tema del portal" className="flex flex-wrap gap-3">
          {THEME_OPTIONS.map(({ mode, label, icon: Icon }) => {
            const active = theme === mode;
            return (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTheme(mode)}
                className={cn(
                  'flex h-14 min-w-[170px] cursor-pointer items-center gap-3 rounded-[10px] border px-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                  active
                    ? 'border-accent bg-accent-soft'
                    : 'border-border bg-surface hover:border-border-strong',
                )}
              >
                <Icon aria-hidden="true" className="size-4 text-text-secondary" />
                <span className="flex flex-col">
                  <span className="text-sm text-text">{label}</span>
                  <span
                    className={cn('text-[11px]', active ? 'text-accent-text' : 'text-text-muted')}
                  >
                    {active ? '● Activo' : 'Seleccionar'}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <Button
        variant="danger"
        onClick={onLogout}
        loading={loggingOut}
        leftIcon={<LogOut aria-hidden="true" className="size-4" />}
      >
        Cerrar sesión en este dispositivo
      </Button>
    </section>
  );
}
