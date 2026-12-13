'use client';

import { useState } from 'react';
import { Alert, Button, Modal, Select } from '@/components/ui';
import { api, type Role } from '@/lib/api';
import { ROLE_LABELS, studentsAtRisk, userErrorMessage, type AdminUser } from '@/lib/users';

export type UserAction =
  | { kind: 'role'; user: AdminUser; role: Role }
  | { kind: 'status'; user: AdminUser }
  | { kind: 'delete'; user: AdminUser }
  | { kind: 'qr'; user: AdminUser };

interface Props {
  action: UserAction;
  /** Entrenadores activos, para transferir alumnos. */
  trainers: AdminUser[];
  onClose: () => void;
  onDone: (message: string) => void;
}

const studentsText = (n: number) => (n === 1 ? '1 alumno activo' : `${n} alumnos activos`);

function describe(action: UserAction): { title: string; text: string; confirm: string } {
  const { user } = action;
  switch (action.kind) {
    case 'role':
      return {
        title: 'Cambiar rol',
        text: `${user.fullName} pasa a ser ${ROLE_LABELS[action.role].toLowerCase()}.`,
        confirm: 'Aplicar cambio de rol',
      };
    case 'status':
      return user.status === 'ACTIVE'
        ? {
            title: 'Desactivar cuenta',
            text: `${user.fullName} no va a poder ingresar hasta que la reactives.`,
            confirm: 'Desactivar',
          }
        : {
            title: 'Reactivar cuenta',
            text: `${user.fullName} va a poder volver a ingresar.`,
            confirm: 'Reactivar',
          };
    case 'delete':
      return {
        title: 'Dar de baja',
        text: `${user.fullName} deja de aparecer en el sistema. El historial se conserva, pero su email no se puede volver a usar.`,
        confirm: 'Dar de baja',
      };
    case 'qr':
      return {
        title: 'Forzar rotación de token QR',
        text: `Los códigos QR emitidos para ${user.fullName} dejan de ser válidos al instante.`,
        confirm: 'Rotar token',
      };
  }
}

function run(action: UserAction, reassignTo: string): Promise<unknown> {
  const { user } = action;
  const reassign = reassignTo ? { reassignStudentsTo: reassignTo } : {};
  switch (action.kind) {
    case 'role':
      return api(`/admin/users/${user.id}/role`, {
        method: 'PATCH',
        json: { role: action.role, ...reassign },
      });
    case 'status':
      return api(`/admin/users/${user.id}/status`, {
        method: 'PATCH',
        json: { status: user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE', ...reassign },
      });
    case 'delete': {
      const query = reassignTo ? `?reassignStudentsTo=${reassignTo}` : '';
      return api(`/admin/users/${user.id}${query}`, { method: 'DELETE' });
    }
    case 'qr':
      return api(`/admin/members/${user.id}/qr/rotate`, { method: 'POST' });
  }
}

/** Confirmación de las acciones sensibles sobre un usuario, con la transferencia de cartera. */
export function ConfirmUserAction({ action, trainers, onClose, onDone }: Props) {
  const [reassignTo, setReassignTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { title, text, confirm } = describe(action);
  const { user } = action;
  // Reactivar o rotar el QR no le sacan alumnos a nadie.
  const releases =
    action.kind === 'role' ||
    action.kind === 'delete' ||
    (action.kind === 'status' && user.status === 'ACTIVE');
  const students = releases ? studentsAtRisk(user) : 0;
  const targets = trainers.filter((t) => t.id !== user.id);
  const mustChoose = students > 0 && targets.length > 0;

  async function apply() {
    setBusy(true);
    setError(null);
    try {
      await run(action, students > 0 ? reassignTo : '');
      onDone(`${title}: listo para ${user.fullName}.`);
    } catch (err) {
      setError(userErrorMessage(err, 'No se pudo completar la acción.'));
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant={action.kind === 'delete' ? 'danger' : 'primary'}
            onClick={() => void apply()}
            loading={busy}
            disabled={mustChoose && !reassignTo}
          >
            {confirm}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-text-secondary">{text}</p>

        {releases && user.role === 'TRAINER' && (action.kind !== 'status' || reassignTo) && (
          <p className="text-xs text-text-muted">
            Las rutinas activas que armó quedan desactivadas.
          </p>
        )}

        {students > 0 &&
          (targets.length > 0 ? (
            <Select
              label={`Reasignar sus ${studentsText(students)} a: *`}
              value={reassignTo}
              onChange={(e) => setReassignTo(e.target.value)}
              placeholder="Elegí un entrenador"
              options={targets.map((t) => ({
                value: t.id,
                label: `${t.fullName} (${studentsAtRisk(t)} alumnos${
                  t.trainerProfile?.specialty ? ` · ${t.trainerProfile.specialty}` : ''
                })`,
              }))}
              required
            />
          ) : (
            <Alert variant="warning">
              No hay otro entrenador activo: sus {studentsText(students)}{' '}
              {action.kind === 'status'
                ? 'siguen asignados a esta cuenta inactiva.'
                : 'van a quedar sin entrenador.'}
            </Alert>
          ))}

        {error && <Alert variant="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}
