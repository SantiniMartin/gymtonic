'use client';

import { useState, type FormEvent } from 'react';
import { Alert, Button, cn, Input, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { AvailabilityEditor } from './AvailabilityEditor';
import {
  createBody,
  formValues,
  PASSWORD_MIN_LENGTH,
  ROLE_LABELS,
  studentsAtRisk,
  updateBody,
  userErrorMessage,
  type AdminUser,
  type UserFormValues,
} from '@/lib/users';
import type { Role } from '@/lib/api';

const ROLE_OPTIONS = (Object.keys(ROLE_LABELS) as Role[]).map((value) => ({
  value,
  label: `${value} (${ROLE_LABELS[value]})`,
}));

interface UserFormProps {
  /** `null` para un alta. */
  user: AdminUser | null;
  /** El admin logueado no puede cambiar su propio rol ni estado, ni darse de baja. */
  isSelf: boolean;
  onSaved: (user: AdminUser, created: boolean) => void;
  onChangeRole: (role: Role) => void;
  onToggleStatus: () => void;
  onDelete: () => void;
}

/** Alta y edición de un usuario (Figma 15 y 26). */
export function UserForm({
  user,
  isSelf,
  onSaved,
  onChangeRole,
  onToggleStatus,
  onDelete,
}: UserFormProps) {
  const [values, setValues] = useState<UserFormValues>(() => formValues(user));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (field: keyof UserFormValues) => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [field]: e.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const saved = user
        ? await api<AdminUser>(`/admin/users/${user.id}`, {
            method: 'PUT',
            json: updateBody(values, user),
          })
        : await api<AdminUser>('/admin/users', { method: 'POST', json: createBody(values) });
      if (!user) setValues(formValues(null));
      onSaved(saved, !user);
    } catch (err) {
      setError(userErrorMessage(err, 'No se pudo guardar el usuario.'));
    } finally {
      setSaving(false);
    }
  }

  const active = user?.status === 'ACTIVE';
  const isTrainer = user?.role === 'TRAINER';

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[10px] text-accent-text uppercase">
            {user ? 'Editando perfil' : 'Formulario rápido'}
          </p>
          <h2 className="font-display text-[22px] leading-tight font-medium text-text">
            {user ? `${user.fullName} (${user.role})` : 'Alta de usuario'}
          </h2>
        </div>
        {user && (
          <button
            type="button"
            role="switch"
            aria-checked={active}
            onClick={onToggleStatus}
            disabled={isSelf}
            className={cn(
              'flex shrink-0 cursor-pointer items-center gap-2 rounded-full border px-2.5 py-1.5 text-[11px] font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50',
              active
                ? 'border-accent/50 bg-accent-soft text-accent-text'
                : 'border-border bg-surface-muted text-text-muted',
            )}
          >
            Estado: {active ? 'Activo' : 'Inactivo'}
            <span
              aria-hidden="true"
              className={cn(
                'flex h-4 w-[30px] items-center rounded-full p-0.5',
                active ? 'justify-end bg-accent' : 'justify-start bg-border-strong',
              )}
            >
              <span className="size-3 rounded-full bg-bg-deep" />
            </span>
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Nombre" value={values.firstName} onChange={set('firstName')} required />
        <Input label="Apellido" value={values.lastName} onChange={set('lastName')} required />
      </div>
      <Input label="Email" type="email" value={values.email} onChange={set('email')} required />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Teléfono" type="tel" value={values.phone} onChange={set('phone')} />
        <Select
          label={user ? 'Rol del sistema' : 'Rol asignado'}
          value={user ? user.role : values.role}
          // En edición el rol tiene su propio endpoint: se confirma aparte.
          onChange={(e) => (user ? onChangeRole(e.target.value as Role) : set('role')(e))}
          disabled={isSelf}
          options={ROLE_OPTIONS}
        />
      </div>

      {!user && (
        <Input
          label="Contraseña inicial"
          type="password"
          autoComplete="new-password"
          value={values.password}
          onChange={set('password')}
          minLength={PASSWORD_MIN_LENGTH}
          hint={`Mínimo ${PASSWORD_MIN_LENGTH} caracteres.`}
          required
        />
      )}

      {isTrainer && (
        <fieldset className="flex flex-col gap-3 rounded-[12px] border border-accent/35 bg-surface-inset p-4">
          <legend className="px-1 font-mono text-[10px] font-medium text-accent-text uppercase">
            Parámetros de liquidación y sala
          </legend>
          <p className="text-xs text-text-muted">{studentsAtRisk(user)} alumnos asignados</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Valor hora ($ ARS)"
              type="number"
              min={0}
              step="0.01"
              mono
              value={values.hourlyRate}
              onChange={set('hourlyRate')}
            />
            <Input
              label="Bono por alumno activo ($ ARS)"
              type="number"
              min={0}
              step="0.01"
              mono
              value={values.perStudentRate}
              onChange={set('perStudentRate')}
            />
          </div>
          <Input
            label="Especialidad"
            maxLength={100}
            value={values.specialty}
            onChange={set('specialty')}
          />
          <label className="flex flex-col gap-1.5 text-xs text-text-muted">
            Biografía corta (visible en el onboarding de socios)
            <textarea
              rows={3}
              maxLength={1000}
              value={values.bio}
              onChange={set('bio')}
              className="rounded-[8px] border border-border bg-field px-3.5 py-2.5 text-sm text-text focus:border-accent focus:outline-none"
            />
          </label>
          <AvailabilityEditor
            value={values.availability}
            onChange={(availability) => setValues((v) => ({ ...v, availability }))}
          />
        </fieldset>
      )}

      {error && <Alert variant="danger">{error}</Alert>}

      <Button type="submit" size="lg" fullWidth loading={saving}>
        {!user
          ? 'Crear cuenta de usuario'
          : isTrainer
            ? 'Guardar perfil de entrenador'
            : 'Guardar cambios'}
      </Button>

      {user && !isSelf && (
        <Button variant="danger" fullWidth onClick={onDelete}>
          Dar de baja
        </Button>
      )}
      {isSelf && (
        <p className="text-xs text-text-muted">
          Es tu cuenta: no podés cambiar tu rol ni tu estado, ni darte de baja.
        </p>
      )}
    </form>
  );
}
