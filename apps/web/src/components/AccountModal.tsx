'use client';

import { LogOut } from 'lucide-react';
import type { AuthUser } from '@/lib/api';
import { ROLE_LABEL } from '@/lib/auth-routes';
import { Button, Modal } from '@/components/ui';
import { ThemeSwitch } from './ThemeSwitch';

export interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  user: AuthUser;
  onLogout: () => void;
  loggingOut?: boolean;
}

/**
 * Datos de la cuenta, tema y cierre de sesión. Base del modal "23 · Mi cuenta y seguridad",
 * que suma la edición de perfil y el cambio de contraseña.
 */
export function AccountModal({ open, onClose, user, onLogout, loggingOut }: AccountModalProps) {
  const rows = [
    { label: 'Nombre', value: user.fullName },
    { label: 'Correo electrónico', value: user.email },
    { label: 'Teléfono', value: user.phone ?? 'Sin cargar' },
    { label: 'Rol', value: ROLE_LABEL[user.role] },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Mi cuenta"
      subtitle="Tus datos de acceso y preferencias."
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cerrar
          </Button>
          <Button
            variant="danger"
            onClick={onLogout}
            loading={loggingOut}
            leftIcon={<LogOut className="size-4" />}
          >
            Cerrar sesión
          </Button>
        </>
      }
    >
      <dl className="divide-y divide-border">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-xs text-text-muted">{row.label}</dt>
            <dd className="min-w-0 truncate text-right text-sm text-text">{row.value}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-4 py-2.5">
          <dt className="text-xs text-text-muted">Tema</dt>
          <dd>
            <ThemeSwitch tone="muted" />
          </dd>
        </div>
      </dl>
    </Modal>
  );
}
