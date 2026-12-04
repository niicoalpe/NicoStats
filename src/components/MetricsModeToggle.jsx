import React from 'react';

export function MetricsModeToggle({ metricsMode = 'real', onChangeMetricsMode }) {
  if (typeof onChangeMetricsMode !== 'function') return null;

  return (
    <div
      className="grid w-full grid-cols-2 items-center gap-1 rounded-xl border border-slate-800 bg-[#131A2A] p-1 text-xs sm:inline-flex sm:w-auto"
      role="group"
      aria-label="Modo de métricas"
    >
      <button
        type="button"
        onClick={() => onChangeMetricsMode('real')}
        className={`flex min-h-[40px] items-center justify-center whitespace-nowrap rounded-lg px-2.5 py-1.5 font-semibold transition cursor-pointer sm:min-h-0 ${
          metricsMode === 'real'
            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
            : 'text-slate-400 hover:text-slate-200 border border-transparent'
        }`}
      >
        Solo partido
      </button>
      <button
        type="button"
        onClick={() => onChangeMetricsMode('total')}
        className={`flex min-h-[40px] items-center justify-center whitespace-nowrap rounded-lg px-2.5 py-1.5 font-semibold transition cursor-pointer sm:min-h-0 ${
          metricsMode !== 'real'
            ? 'bg-slate-700/80 text-white border border-slate-600'
            : 'text-slate-400 hover:text-slate-200 border border-transparent'
        }`}
      >
        Toda la sesión
      </button>
    </div>
  );
}
