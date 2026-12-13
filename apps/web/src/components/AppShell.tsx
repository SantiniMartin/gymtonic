'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Menu, Settings } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ROLE_LABEL } from '@/lib/auth-routes';
import { getInitials, isNavItemActive, NAVIGATION, type NavItem } from '@/lib/navigation';
import { cn, Drawer } from '@/components/ui';
import { AccountSecurityModal } from './AccountSecurityModal';
import { NotificationsPopover } from './NotificationsPopover';
import { SidebarTrainer } from '@/components/member/SidebarTrainer';
import { SidebarShift } from '@/components/trainer/SidebarShift';
import { ThemeSwitch } from './ThemeSwitch';

function SidebarLink({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center gap-3 rounded-[8px] py-3.5 pr-2.5 pl-3 text-[13px] leading-[1.45] transition-colors focus-visible:outline-2 focus-visible:outline-accent',
        active
          ? 'bg-accent/13 text-accent-text dark:bg-accent/6'
          : 'text-text-muted hover:bg-surface-muted hover:text-text',
      )}
    >
      <Icon aria-hidden="true" strokeWidth={1.75} className="size-5 shrink-0" />
      <span className="min-w-0 flex-1">{item.label}</span>
    </Link>
  );
}

/**
 * Estructura de las pantallas privadas:
 * - Desktop (≥ 768px): sidebar fijo de 240px con el menú del rol y el pie de usuario.
 * - Mobile: barra superior y, para el socio, barra inferior con 5 accesos (Figma M01–M03).
 *   Entrenador y administrador abren su menú desde la barra superior.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [accountOpen, setAccountOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  if (!user) return null;

  const nav = NAVIGATION[user.role];
  const rootHref = nav.items[0]?.href ?? '/';
  const isMember = user.role === 'MEMBER';
  const mobileItems = nav.items.filter((item) => item.mobileLabel);
  const subtitle = `${ROLE_LABEL[user.role]} · Activo`;

  const handleLogout = async (destination = '/login') => {
    setLoggingOut(true);
    await logout();
    setAccountOpen(false);
    setLoggingOut(false);
    router.replace(destination);
  };

  const navList = (onNavigate?: () => void) => (
    <nav aria-label="Menú principal" className="flex flex-col gap-2">
      <p className="text-xs leading-[1.45] tracking-[0.06em] text-text-muted">{nav.section}</p>
      {nav.items.map((item) => (
        <SidebarLink
          key={item.href}
          item={item}
          active={isNavItemActive(pathname, item.href, rootHref)}
          onNavigate={onNavigate}
        />
      ))}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-bg">
      {/* Sidebar Desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col gap-[42px] overflow-y-auto border-r border-border bg-bg-deep px-5 pt-12 pb-7 md:flex">
        <div className="flex flex-col gap-[3px]">
          <span className="font-display text-2xl leading-[1.15] font-bold tracking-[-0.03em] text-text">
            GYM TONIC
          </span>
          <span className="text-xs leading-[1.45] tracking-[0.06em] text-text-muted">
            {nav.portal}
          </span>
        </div>

        <div className="flex-1">{navList()}</div>

        {isMember && <SidebarTrainer />}
        {user.role === 'TRAINER' && <SidebarShift />}

        <div className="flex flex-col gap-1.5">
          <p className="truncate text-sm leading-[1.45] text-text">{user.fullName}</p>
          <p className="truncate text-xs leading-[1.45] tracking-[0.06em] text-text-muted">
            {subtitle}
          </p>
          <div className="mt-0.5 flex h-9 items-center gap-2">
            <ThemeSwitch />
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              aria-label="Mi cuenta"
              title="Mi cuenta"
              className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border border-border text-text-secondary transition-colors hover:border-border-strong hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
            >
              <Settings aria-hidden="true" strokeWidth={1.75} className="size-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border border-border text-text-secondary transition-colors hover:border-danger-text/40 hover:text-danger-text focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
            >
              <LogOut aria-hidden="true" strokeWidth={1.75} className="size-[18px]" />
            </button>
          </div>
        </div>
      </aside>

      {/* Barra superior Mobile */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-bg-deep/95 px-4 backdrop-blur-sm md:hidden">
        <div className="flex min-w-0 items-center gap-2">
          {!isMember && (
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menú"
              className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-text focus-visible:outline-2 focus-visible:outline-accent"
            >
              <Menu aria-hidden="true" className="size-5" />
            </button>
          )}
          <div className="min-w-0">
            <p className="font-display text-xl leading-[1.15] font-bold tracking-[-0.03em] text-text">
              GYM TONIC
            </p>
            <p className="truncate font-mono text-[10px] tracking-[0.06em] text-text-muted">
              {nav.portal}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setAccountOpen(true)}
          aria-label="Mi cuenta"
          className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-accent/60 bg-surface text-sm font-medium text-text focus-visible:outline-2 focus-visible:outline-accent"
        >
          {getInitials(user.firstName, user.lastName)}
        </button>
      </header>

      {/* Avisos (una sola instancia): junto al avatar en mobile; arriba a la derecha en desktop (Figma 23). */}
      <div className="fixed top-3 right-[68px] z-40 md:top-6 md:right-6 lg:right-10">
        <NotificationsPopover role={user.role} />
      </div>

      <main
        className={cn(
          'md:pl-60',
          isMember && 'pb-[calc(68px+env(safe-area-inset-bottom))] md:pb-0',
        )}
      >
        {children}
      </main>

      {/* Barra inferior Mobile del socio */}
      {isMember && (
        <nav
          aria-label="Accesos rápidos"
          className="fixed inset-x-0 bottom-0 z-30 flex items-start justify-around border-t border-border bg-bg-deep px-2.5 pt-2 pb-[calc(12px+env(safe-area-inset-bottom))] md:hidden"
        >
          {mobileItems.map((item) => {
            const Icon = item.icon;
            const active = isNavItemActive(pathname, item.href, rootHref);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-12 w-[70px] flex-col items-center justify-center gap-1 rounded-[10px] text-[10px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                  active ? 'bg-accent/13 text-accent-text dark:bg-accent/10' : 'text-text-muted',
                )}
              >
                <Icon aria-hidden="true" strokeWidth={1.75} className="size-5" />
                <span>{item.mobileLabel}</span>
              </Link>
            );
          })}
        </nav>
      )}

      {/* Menú Mobile de entrenador y administrador */}
      {!isMember && (
        <Drawer
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          title="GYM TONIC"
          subtitle={nav.portal}
          size="md"
          className="max-w-xs"
        >
          {navList(() => setMenuOpen(false))}
        </Drawer>
      )}

      <AccountSecurityModal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        user={user}
        onLogout={() => void handleLogout()}
        loggingOut={loggingOut}
        onPasswordChanged={() => void handleLogout('/login?reset=1')}
      />
    </div>
  );
}
