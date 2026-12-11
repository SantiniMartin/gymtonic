'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { api, describeApiError } from '@/lib/api';
import {
  RENEW_MARGIN_SECONDS,
  formatCountdown,
  secondsLeft,
  shortToken,
  type QrToken,
} from '@/lib/home';
import { Alert, Button, Card, cn } from '@/components/ui';

export interface QrPassCardProps {
  /** Si la cuenta tiene deuda, el estado "LIVE" pasa a una advertencia. */
  accessBlocked?: boolean;
}

/**
 * Pase de ingreso: QR firmado de corta duración. Se renueva solo `RENEW_MARGIN_SECONDS` antes de
 * vencer y también a pedido, sin recargar el resto de la pantalla. Mientras llega el token nuevo
 * se sigue mostrando el anterior, así el código no parpadea.
 */
export function QrPassCard({ accessBlocked = false }: QrPassCardProps) {
  const [qr, setQr] = useState<QrToken | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const next = await api<QrToken>('/me/qr');
      setQr(next);
      setNow(Date.now());
      setError(null);
    } catch (err) {
      setError(describeApiError(err, 'No se pudo generar tu pase de ingreso.'));
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, []);

  // La carga inicial arranca con `loading = true`, por eso `load` no lo enciende por su cuenta.
  useEffect(() => {
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load]);

  function refreshNow() {
    setLoading(true);
    void load();
  }

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const remaining = qr ? secondsLeft(qr.expiresAt, now) : 0;

  // Renovación automática. Si falla, se frena hasta que el socio toque "Actualizar QR".
  useEffect(() => {
    if (!qr || error || remaining > RENEW_MARGIN_SECONDS) return;
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [qr, error, remaining, load]);

  async function copyToken() {
    if (!qr) return;
    try {
      await navigator.clipboard.writeText(qr.token);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Sin permiso de portapapeles el token igual queda visible para copiarlo a mano.
    }
  }

  const progress = qr ? Math.min(1, remaining / qr.expiresInSeconds) : 0;

  return (
    <Card variant="elevated" padding="lg" className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-display text-xl font-medium tracking-[-0.01em] text-text">
          Mi pase de ingreso
        </h2>
        <span
          className="font-mono text-xs text-text-secondary tabular-nums"
          aria-label="Tiempo restante del código"
        >
          {qr ? `${formatCountdown(remaining)} s` : '--:-- s'}
        </span>
      </div>
      <p className="-mt-3 text-sm text-text-muted">
        Acercá este código a la cámara de recepción. Se renueva solo cada minuto.
      </p>

      <div className="flex justify-center">
        <div
          className="flex size-[248px] items-center justify-center rounded-[14px] bg-white p-3 sm:size-[264px]"
          data-testid="qr-box"
        >
          {qr ? (
            <QRCodeSVG
              value={qr.token}
              size={240}
              level="L"
              marginSize={0}
              bgColor="#ffffff"
              fgColor="#0b0d0f"
              className={cn('size-full transition-opacity', loading && 'opacity-60')}
              role="img"
              aria-label="Código QR de ingreso"
            />
          ) : (
            <span className="text-sm text-neutral-500">
              {error ? 'Sin código' : 'Generando código…'}
            </span>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="danger" role="alert">
          {error}
        </Alert>
      )}

      <div className="flex flex-col gap-2">
        <span
          className={cn(
            'inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] uppercase',
            accessBlocked ? 'text-warning-text' : 'text-accent-text',
          )}
        >
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          {accessBlocked ? 'Cuota vencida · consultá en recepción' : 'Live · acceso habilitado'}
        </span>
        <div
          className="h-0.5 w-full overflow-hidden rounded-full bg-border-strong"
          role="progressbar"
          aria-label="Vigencia del código"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <div
            className="h-full bg-accent transition-[width] duration-1000 ease-linear"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="font-mono text-[11px] tracking-[0.08em] text-text-muted uppercase">
          Token manual de respaldo
        </span>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate font-mono text-sm text-text">
            {qr ? shortToken(qr.token) : '—'}
          </code>
          <button
            type="button"
            onClick={copyToken}
            disabled={!qr}
            aria-label="Copiar token de respaldo"
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[6px] border border-border text-text-secondary transition-colors hover:border-border-strong hover:text-text disabled:pointer-events-none disabled:opacity-50"
          >
            {copied ? (
              <Check aria-hidden="true" className="size-4 text-accent-text" />
            ) : (
              <Copy aria-hidden="true" className="size-4" />
            )}
          </button>
        </div>
        {copied && (
          <p role="status" className="text-xs text-accent-text">
            Token copiado
          </p>
        )}
      </div>

      <Button
        variant="secondary"
        onClick={refreshNow}
        loading={loading && !!qr}
        leftIcon={<RefreshCw aria-hidden="true" className="size-4" />}
        className="self-start"
      >
        Actualizar QR
      </Button>
    </Card>
  );
}
