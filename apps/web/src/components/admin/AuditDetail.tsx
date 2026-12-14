import { Badge } from '@/components/ui';
import {
  actionLabel,
  changes,
  dateTime,
  moduleLabel,
  reason,
  reference,
  subject,
  type AuditLog,
  type NameOf,
} from '@/lib/audit-format';

/** Detalle de un movimiento con sus cambios campo por campo (Figma 19). */
export function AuditDetail({ log, nameOf }: { log: AuditLog; nameOf: NameOf }) {
  const fields = changes(log, nameOf);
  const note = reason(log);
  const actor = log.actorId ? (nameOf(log.actorId) ?? 'Usuario eliminado') : 'Sistema';
  const summary = [
    ['Realizado por', actor],
    ['Módulo afectado', moduleLabel(log.entity)],
    ['Registro afectado', subject(log, nameOf)],
    ['Referencia', reference(log)],
  ];

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Badge size="sm" variant="accent">
          {moduleLabel(log.entity)}
        </Badge>
        <h2 className="mt-2 font-display text-[22px] font-medium text-text">
          {actionLabel(log.action)}
        </h2>
        <p className="mt-1 text-[13px] text-text-muted">{dateTime(log.createdAt)} hs</p>
      </div>

      <dl className="flex flex-col gap-2.5 rounded-[12px] border border-border bg-surface-inset p-4 text-xs">
        {summary.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="shrink-0 text-text-muted">{label}</dt>
            <dd className="min-w-0 text-right font-medium break-words text-text">{value}</dd>
          </div>
        ))}
      </dl>

      {fields.length > 0 && (
        <ul aria-label="Cambios aplicados" className="flex flex-col gap-2.5">
          {fields.map((field, i) => (
            <li key={i} className="rounded-[10px] border border-border bg-surface-inset px-4 py-3">
              <p className="text-xs font-medium text-text-muted">{field.label}</p>
              <div className="mt-2 flex items-center gap-3 font-mono text-sm break-words">
                {field.before !== undefined && (
                  <div className="min-w-0 flex-1">
                    <p className="font-sans text-[10px] text-text-muted">ANTES</p>
                    <p className="text-text-muted">{field.before}</p>
                  </div>
                )}
                {field.before !== undefined && field.after !== undefined && (
                  <span aria-hidden="true" className="text-text-muted">
                    →
                  </span>
                )}
                {field.after !== undefined && (
                  <div className="min-w-0 flex-1">
                    {field.before !== undefined && (
                      <p className="font-sans text-[10px] font-medium text-accent-text">AHORA</p>
                    )}
                    <p className="text-text">{field.after}</p>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {note && (
        <p className="rounded-[10px] border border-border px-4 py-3 text-xs text-text">
          <span className="text-text-muted">Motivo: </span>
          {note}
        </p>
      )}
      <p className="text-[11px] text-accent-text">
        ✓ Registro de solo lectura: no admite edición ni borrado.
      </p>
    </div>
  );
}
