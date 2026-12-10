import { Hammer } from 'lucide-react';
import { Badge, Card } from '@/components/ui';

export interface ComingSoonProps {
  title: string;
  description: string;
  /** Pantallas de Figma que va a implementar esta sección. */
  figma: string;
}

/** Placeholder de las secciones privadas que todavía no están construidas. */
export function ComingSoon({ title, description, figma }: ComingSoonProps) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      <header className="mb-8">
        <h1 className="font-display text-3xl font-medium tracking-[-0.02em] text-text sm:text-4xl">
          {title}
        </h1>
        <p className="mt-2 text-sm text-text-muted">{description}</p>
      </header>
      <Card padding="lg" className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent-text">
          <Hammer aria-hidden="true" className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-semibold text-text">Sección en construcción</p>
          <p className="mt-0.5 text-sm text-text-muted">
            Esta pantalla se habilita en una próxima entrega.
          </p>
        </div>
        <Badge variant="neutral" mono size="sm">
          FIGMA {figma}
        </Badge>
      </Card>
    </div>
  );
}
