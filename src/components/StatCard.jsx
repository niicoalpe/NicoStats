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
    <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-4 transition-colors hover:border-slate-700/80">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            {title}
          </p>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight text-slate-100">
              {value}
            </span>
            {unit && <span className="text-xs font-medium text-slate-400">{unit}</span>}
          </div>
        </div>
        {Icon && (
          <div className={`rounded-xl border p-2.5 ${iconStyle}`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>

      {(subtitle || badge) && (
        <div className="mt-3 flex items-center justify-between gap-2">
          {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
          {badge && (
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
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
