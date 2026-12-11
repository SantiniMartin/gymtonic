import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const apiMock = vi.fn();
vi.mock('@/lib/api', () => ({
  api: (...args: unknown[]) => apiMock(...args),
  describeApiError: (_e: unknown, fallback: string) => fallback,
}));

const { QrPassCard } = await import('@/components/member/QrPassCard');

let counter = 0;
function issueToken() {
  counter += 1;
  return {
    token: `token-${counter}-${'x'.repeat(40)}`,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    expiresInSeconds: 60,
  };
}

/** Dispara los timers de 0 ms (las cargas) y deja resolver las promesas, sin avanzar el reloj. */
const flush = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });

describe('QrPassCard', () => {
  beforeEach(() => {
    counter = 0;
    apiMock.mockReset();
    apiMock.mockImplementation(() => Promise.resolve(issueToken()));
    vi.useFakeTimers({ shouldAdvanceTime: false });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('pide el QR al montar y muestra el contador', async () => {
    render(<QrPassCard />);
    await flush();

    expect(apiMock).toHaveBeenCalledTimes(1);
    expect(apiMock).toHaveBeenCalledWith('/me/qr');
    expect(screen.getByRole('img', { name: 'Código QR de ingreso' })).toBeTruthy();
    expect(screen.getByLabelText('Tiempo restante del código').textContent).toBe('01:00 s');
  });

  it('se renueva solo antes de vencer, sin intervención del usuario', async () => {
    render(<QrPassCard />);
    await flush();
    expect(apiMock).toHaveBeenCalledTimes(1);

    // A los 45 s quedan 15 s: todavía no toca renovar.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(apiMock).toHaveBeenCalledTimes(1);

    // A los 50 s quedan 10 s: renueva.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await flush();
    expect(apiMock).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText('Tiempo restante del código').textContent).toBe('01:00 s');
  });

  it('"Actualizar QR" pide un token nuevo', async () => {
    render(<QrPassCard />);
    await flush();

    fireEvent.click(screen.getByRole('button', { name: /Actualizar QR/ }));
    await flush();

    expect(apiMock).toHaveBeenCalledTimes(2);
  });

  it('si falla muestra el error y no reintenta solo', async () => {
    apiMock.mockReset();
    apiMock.mockRejectedValue(new Error('boom'));
    render(<QrPassCard />);
    await flush();

    expect(screen.getByRole('alert').textContent).toContain(
      'No se pudo generar tu pase de ingreso.',
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(apiMock).toHaveBeenCalledTimes(1);
  });

  it('con deuda avisa en lugar de "acceso habilitado"', async () => {
    render(<QrPassCard accessBlocked />);
    await flush();
    expect(screen.getByText(/cuota vencida/i)).toBeTruthy();
    expect(screen.queryByText(/acceso habilitado/i)).toBeNull();
  });
});
