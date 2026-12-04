import React from 'react';

const ACCENT_CLASSES = {
  emerald: 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/20',
  amber: 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/20',
  slate: 'text-slate-300 bg-slate-800/70 border-slate-700/60',
};

export function StatCard({
  title,
  value,
  unit,
  subtitle,
  icon: Icon,
  accent = 'emerald',
  badge,
}) {
  const iconStyle = ACCENT_CLASSES[accent] || ACCENT_CLASSES.emerald;

  return (
    <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-3.5 transition-colors hover:border-slate-700/80 sm:p-4">
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400 sm:text-xs">
            {title}
          </p>
          <div className="mt-1.5 flex items-baseline gap-1 sm:mt-2 sm:gap-1.5">
            <span className="text-xl font-bold tracking-tight text-slate-100 sm:text-2xl">
              {value}
            </span>
            {unit && <span className="text-[11px] font-medium text-slate-400 sm:text-xs">{unit}</span>}
          </div>
        </div>
        {Icon && (
          <div className={`shrink-0 rounded-xl border p-2 sm:p-2.5 ${iconStyle}`}>
            <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
        )}
      </div>

      {(subtitle || badge) && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 sm:mt-3 sm:gap-2">
          {subtitle && <p className="text-[11px] text-slate-400 sm:text-xs">{subtitle}</p>}
          {badge && (
            <span
              className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium sm:text-[11px] ${
                accent === 'amber'
                  ? 'bg-[#F59E0B]/15 text-[#F59E0B]'
                  : 'bg-[#10B981]/15 text-[#10B981]'
              }`}
            >
              {badge}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
