import type { ReactNode } from 'react';
import Image from 'next/image';
import { cn } from '@/components/ui';

export interface AuthPanelContent {
  /** Texto superior del panel de la foto. */
  tag: string;
  /** `pill`: etiqueta con fondo (Figma 01). `plain`: texto suelto (Figma 02 y 03). */
  tagStyle?: 'pill' | 'plain';
  /** Cada elemento es una línea del título. */
  headline: readonly string[];
  /** Cada elemento es una línea del texto de apoyo. */
  body: readonly string[];
  signature?: string;
}

export interface AuthLayoutProps {
  children: ReactNode;
  panel: AuthPanelContent;
  /** Muestra el punto de acento junto a la marca (solo en el login). */
  brandAccent?: boolean;
  /** Variante de Figma 01 (paneles más compactos y acento grueso) frente a 02/03. */
  variant?: 'login' | 'recovery';
}

const YEAR = new Date().getFullYear();

/**
 * Estructura común de las pantallas públicas 01 · Login, 02 · Recuperar contraseña y
 * 03 · Nueva contraseña: columna del formulario a la izquierda y foto del gimnasio a la derecha.
 * En pantallas chicas (< lg) la foto se oculta y queda solo el formulario.
 */
export function AuthLayout({
  children,
  panel,
  brandAccent = false,
  variant = 'recovery',
}: AuthLayoutProps) {
  const isLogin = variant === 'login';

  return (
    <div
      className={cn(
        'flex min-h-dvh items-stretch lg:py-6 lg:pr-6',
        isLogin ? 'bg-bg' : 'bg-bg-deep',
      )}
    >
      <div
        className={cn(
          'flex w-full flex-col px-6 pt-6 pb-4 sm:px-10 lg:w-1/2 lg:max-w-[720px] lg:shrink-0 lg:pr-[88px] lg:pl-[72px]',
          isLogin ? 'lg:pb-4' : 'lg:pb-5',
        )}
      >
        <div className="flex items-center gap-2.5">
          <span className="font-display text-2xl leading-[1.15] font-bold tracking-[-0.03em] text-text">
            GYM TONIC
          </span>
          {brandAccent && (
            <img src="/assets/brand-accent.svg" alt="" width={4} height={4} className="size-1" />
          )}
        </div>

        <main className="flex flex-1 flex-col justify-center py-10">
          <div className="w-full max-w-[560px]">{children}</div>
        </main>

        <footer className="flex items-start justify-between gap-5 text-xs leading-[1.45] text-text-muted">
          <p>© {YEAR} GYM TONIC</p>
          <p className="whitespace-nowrap">¿Necesitás ayuda?</p>
        </footer>
      </div>

      <aside
        aria-hidden="true"
        className={cn(
          'relative hidden min-w-0 flex-1 flex-col justify-between overflow-hidden rounded-[16px] pt-10 lg:flex',
          isLogin ? 'px-12 pb-12' : 'px-16 pb-14',
        )}
      >
        <Image
          src="/assets/login-gym.jpg"
          alt=""
          fill
          // La columna del formulario es 50vw hasta un tope de 720px; desde 1440px la foto ocupa el resto.
          sizes="(min-width: 1440px) calc(100vw - 744px), (min-width: 1024px) 50vw, 1px"
          loading="eager"
          quality={85}
          className="object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              'linear-gradient(180deg, rgba(11, 13, 15, 0.12) 0%, rgba(11, 13, 15, 0) 50%, rgba(11, 13, 15, 0.82) 100%), linear-gradient(90deg, rgba(11, 13, 15, 0.35) 0%, rgba(11, 13, 15, 0.35) 100%)',
          }}
        />

        {/* El texto va sobre la foto: se mantiene claro en ambos temas, igual que en Figma. */}
        <div className="relative flex">
          <p
            className={cn(
              'text-xs leading-[1.45] tracking-[0.06em] text-[#f4f4f5]',
              panel.tagStyle === 'pill' &&
                'rounded-full border border-white/6 bg-[#0e1012]/55 px-3.5 py-2',
            )}
          >
            {panel.tag}
          </p>
        </div>

        <div className="relative flex flex-col gap-5 text-[#f4f4f5]">
          <span className={cn('block bg-[#f4f4f5]/35', isLogin ? 'h-1 w-12' : 'h-px w-8')} />
          <h2 className="font-display text-[clamp(2.25rem,3.4vw,3rem)] leading-[1.15] font-medium tracking-[-0.02em]">
            {panel.headline.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </h2>
          <p className={cn('leading-[1.45]', isLogin ? 'text-[17px]' : 'text-base')}>
            {panel.body.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </p>
          {panel.signature && (
            <p className="pt-3 text-xs leading-[1.45] tracking-[0.06em]">{panel.signature}</p>
          )}
        </div>
      </aside>
    </div>
  );
}

/** Encabezado de las pantallas de acceso: etiqueta superior, título y descripción. */
export function AuthHeading({
  eyebrow,
  title,
  description,
  size = 'md',
}: {
  eyebrow: string;
  title: ReactNode;
  description?: ReactNode;
  size?: 'md' | 'lg';
}) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs leading-[1.45] tracking-[0.06em] text-text-muted">{eyebrow}</p>
      <h1
        className={cn(
          'font-display leading-[1.1] font-medium tracking-[-0.02em] text-text',
          size === 'lg' ? 'text-[34px] sm:text-[48px]' : 'text-[34px] sm:text-[44px]',
        )}
      >
        {title}
      </h1>
      {description && <p className="text-base leading-[1.45] text-text-muted">{description}</p>}
    </div>
  );
}
