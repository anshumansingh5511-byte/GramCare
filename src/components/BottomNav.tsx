import React from 'react';
import { useGramCare } from '../context/GramCareContext';
import { t } from '../lib/i18n';
import type { AppRoute } from '../types/gramcare';

export const BottomNav: React.FC = () => {
  const { session, setRoute, openNewTriage } = useGramCare();
  const active = session.activeRoute;
  const lang = session.lang;

  const items: Array<{ route: AppRoute; icon: string; label: string }> =
    session.role === 'patient'
      ? [
          { route: 'patient-home', icon: 'home', label: t(lang, 'navHome') },
          { route: 'patient-triage', icon: 'healing', label: t(lang, 'navSymptoms') },
          { route: 'patient-consult', icon: 'call', label: t(lang, 'navDoctorCall') },
          { route: 'patient-medicines', icon: 'medication', label: t(lang, 'navMedicine') },
        ]
      : [
          { route: 'worker-queue', icon: 'patient_list', label: t(lang, 'navPatients') },
          { route: 'worker-triage', icon: 'add_box', label: t(lang, 'navAddNew') },
          { route: 'worker-consult', icon: 'call', label: t(lang, 'navDoctorCall') },
          { route: 'worker-plans', icon: 'medication', label: t(lang, 'navPlans') },
        ];

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 max-w-[430px] mx-auto z-30 bg-surface-card border-t border-outline-variant"
    >
      <div className="grid grid-cols-4">
        {items.map((item) => {
          const isCurrent = active === item.route;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() =>
                item.route === 'worker-triage' ? openNewTriage() : setRoute(item.route)
              }
              aria-current={isCurrent ? 'page' : undefined}
              className={`flex flex-col items-center justify-center min-h-[56px] py-gutter-xs transition-colors duration-state-change ${
                isCurrent
                  ? 'text-primary bg-primary-container'
                  : 'text-on-surface-muted hover:bg-surface-muted'
              }`}
            >
              <span
                className={`material-symbols-outlined ${isCurrent ? 'material-icon-filled' : ''}`}
                aria-hidden="true"
              >
                {item.icon}
              </span>
              <span className="font-label text-label-sm">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
