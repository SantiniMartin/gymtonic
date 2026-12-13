'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { CameraOff } from 'lucide-react';
import { Alert, Button, cn } from '@/components/ui';

/** El mismo código no se vuelve a enviar mientras siga delante de la cámara. */
export const RESCAN_COOLDOWN_MS = 5_000;

type State = 'off' | 'starting' | 'on';

function cameraError(err: unknown): string {
  const text = String(err);
  if (/NotAllowedError|Permission/i.test(text)) {
    return 'El navegador no tiene permiso para usar la cámara. Habilitalo desde el candado de la barra de direcciones y volvé a encenderla.';
  }
  if (/NotFoundError|OverconstrainedError/i.test(text)) {
    return 'No se encontró ninguna cámara en este equipo.';
  }
  return 'No se pudo encender la cámara. Verificá que no la esté usando otra aplicación.';
}

/** Lector de QR en vivo con `html5-qrcode`. */
export function QrCameraScanner({ onScan }: { onScan: (token: string) => void }) {
  const elementId = `qr-reader-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [wanted, setWanted] = useState(false);
  const [state, setState] = useState<State>('off');
  const [error, setError] = useState<string | null>(null);

  // La cámara se enciende una sola vez: el callback vigente se lee de una ref.
  const onScanRef = useRef(onScan);
  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);
  const last = useRef({ token: '', at: 0 });
  // Encendidos y apagados en fila, para no apagar una cámara que todavía está arrancando.
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    let stop: (() => Promise<void>) | null = null;

    queue.current = queue.current.then(async () => {
      if (cancelled) return;
      try {
        // Se importa acá porque la librería necesita el navegador.
        const { Html5Qrcode } = await import('html5-qrcode');
        const reader = new Html5Qrcode(elementId);
        await reader.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (token) => {
            const now = Date.now();
            if (token === last.current.token && now - last.current.at < RESCAN_COOLDOWN_MS) {
              last.current.at = now;
              return;
            }
            last.current = { token, at: now };
            onScanRef.current(token);
          },
          undefined,
        );
        stop = async () => {
          await reader.stop();
          reader.clear();
        };
        if (!cancelled) setState('on');
      } catch (err) {
        if (!cancelled) {
          setError(cameraError(err));
          setState('off');
          setWanted(false);
        }
      }
    });

    return () => {
      cancelled = true;
      queue.current = queue.current.then(() => stop?.().catch(() => {}));
    };
  }, [wanted, elementId]);

  function toggle() {
    setError(null);
    setState(wanted ? 'off' : 'starting');
    setWanted(!wanted);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-[22px] leading-tight font-medium text-text">
          Lector de cámara en vivo
        </h2>
        <span
          role="status"
          className={cn(
            'font-mono text-[11px] uppercase',
            state === 'on' ? 'text-accent-text' : 'text-text-muted',
          )}
        >
          ●{' '}
          {state === 'on'
            ? 'Cámara activa'
            : state === 'starting'
              ? 'Encendiendo…'
              : 'Cámara apagada'}
        </span>
      </div>

      <div className="relative flex min-h-[280px] items-center justify-center overflow-hidden rounded-[10px] border border-border bg-bg-deep">
        {/* La librería monta el video dentro de este elemento: React no debe tocar su contenido. */}
        <div id={elementId} className={cn('w-full', state === 'off' && 'hidden')} />
        {state === 'off' && (
          <div className="flex flex-col items-center gap-3 p-6 text-center text-[13px] text-text-muted">
            <CameraOff aria-hidden="true" className="size-8" />
            Encendé la cámara y apuntá el QR del socio dentro del recuadro.
          </div>
        )}
      </div>

      {error && <Alert variant="warning">{error}</Alert>}

      <Button variant={wanted ? 'secondary' : 'primary'} onClick={toggle}>
        {wanted ? 'Apagar cámara' : 'Encender cámara'}
      </Button>
    </div>
  );
}
