'use client';

import { useEffect, useState } from 'react';
import { fetchMemberPlan, onPlanChanged, planSummary, type MemberPlan } from '@/lib/member-trainer';

/** Bloque "Tu entrenador" del menú lateral del socio (Figma 08). */
export function SidebarTrainer() {
  const [plan, setPlan] = useState<MemberPlan | null>(null);

  useEffect(() => {
    let stale = false;
    const load = () => {
      fetchMemberPlan()
        .then((next) => {
          if (!stale) setPlan(next);
        })
        // Es un dato de apoyo: si falla, el menú queda sin el bloque.
        .catch(() => {});
    };
    load();
    const unsubscribe = onPlanChanged(load);
    return () => {
      stale = true;
      unsubscribe();
    };
  }, []);

  if (!plan?.trainer) return null;

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs tracking-[0.06em] text-text-muted">TU ENTRENADOR</p>
      <p className="truncate text-sm text-text">Prof. {plan.trainer.fullName}</p>
      <p className="font-mono text-xs text-text-muted">{planSummary(plan.schedules)}</p>
    </div>
  );
}
