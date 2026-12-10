'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from './cn';

export interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
  totalItems?: number;
  pageSize?: number;
  className?: string;
}

function buildPageTokens(page: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }

  const tokens: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(totalPages - 1, page + 1);

  if (start > 2) tokens.push('ellipsis');
  for (let p = start; p <= end; p++) tokens.push(p);
  if (end < totalPages - 1) tokens.push('ellipsis');

  tokens.push(totalPages);
  return tokens;
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
  totalItems,
  pageSize,
  className,
}: PaginationProps) {
  const safeTotalPages = Math.max(1, totalPages);
  const currentPage = Math.min(Math.max(1, page), safeTotalPages);
  const tokens = buildPageTokens(currentPage, safeTotalPages);

  const rangeLabel =
    totalItems !== undefined && pageSize !== undefined && totalItems > 0
      ? `Mostrando ${(currentPage - 1) * pageSize + 1}–${Math.min(
          currentPage * pageSize,
          totalItems,
        )} de ${totalItems}`
      : `Página ${currentPage} de ${safeTotalPages}`;

  return (
    <nav
      aria-label="Paginación"
      className={cn('flex flex-wrap items-center justify-between gap-3', className)}
    >
      <p className="font-mono text-xs text-text-muted">{rangeLabel}</p>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          aria-label="Página anterior"
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[6px] border border-border bg-surface-muted px-2.5 text-xs font-medium text-text transition-colors hover:border-border-strong disabled:pointer-events-none disabled:opacity-45"
        >
          <ChevronLeft className="size-3.5" />
          <span className="hidden sm:inline">Anterior</span>
        </button>

        {tokens.map((token, idx) =>
          token === 'ellipsis' ? (
            <span
              key={`ellipsis-${idx}`}
              aria-hidden="true"
              className="px-1 font-mono text-xs text-text-muted"
            >
              …
            </span>
          ) : (
            <button
              key={token}
              type="button"
              onClick={() => onPageChange(token)}
              aria-current={token === currentPage ? 'page' : undefined}
              className={cn(
                'inline-flex size-8 cursor-pointer items-center justify-center rounded-[6px] font-mono text-xs font-medium transition-colors',
                token === currentPage
                  ? 'bg-accent text-accent-fg'
                  : 'border border-border bg-surface text-text-secondary hover:bg-surface-muted hover:text-text',
              )}
            >
              {token}
            </button>
          ),
        )}

        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= safeTotalPages}
          aria-label="Página siguiente"
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[6px] border border-border bg-surface-muted px-2.5 text-xs font-medium text-text transition-colors hover:border-border-strong disabled:pointer-events-none disabled:opacity-45"
        >
          <span className="hidden sm:inline">Siguiente</span>
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    </nav>
  );
}
