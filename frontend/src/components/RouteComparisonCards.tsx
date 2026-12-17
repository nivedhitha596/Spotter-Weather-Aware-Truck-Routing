import React from 'react';
import { Award, Clock, MapPin, ShieldAlert } from 'lucide-react';
import { useRoutePlanner } from '../hooks/useRoutePlanner';
import { formatLocalTime } from '../utils/risk';
import { RiskBadge } from './RiskBadge';

export const RouteComparisonCards: React.FC = () => {
  const { plan, selectedRouteId, setSelectedRouteId } = useRoutePlanner();

  if (!plan || plan.routes.length === 0) {
    return null;
  }

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900">
            Alternative Route Comparison
          </h3>
          <p className="text-xs text-slate-500">
            Click any route card to inspect its corridor checkpoints, heatmap, and forecast chart.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {plan.routes.map((route) => {
          const isSelected = route.id === selectedRouteId;
          return (
            <button
              key={route.id}
              type="button"
              onClick={() => setSelectedRouteId(route.id)}
              className={`text-left rounded-2xl border p-5 transition-all cursor-pointer ${
                isSelected
                  ? 'bg-white border-teal-500 ring-2 ring-teal-500/20 shadow-md'
                  : 'bg-white border-slate-200/80 hover:border-slate-300 shadow-sm'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-3 w-3 rounded-full shrink-0"
                    style={{ backgroundColor: route.color }}
                  />
                  <span className="font-display text-sm font-bold text-slate-900 truncate">
                    {route.name}
                  </span>
                </div>
                {route.is_recommended ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[11px] font-bold text-teal-700 shrink-0">
                    <Award className="h-3 w-3" />
                    #1 Recommended
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 shrink-0">
                    Rank #{route.rank}
                  </span>
                )}
              </div>

              <p className="mt-1.5 text-xs text-slate-500 truncate">{route.summary}</p>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3.5">
                <div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1">
                    <MapPin className="h-3 w-3 text-slate-400" />
                    Distance
                  </div>
                  <div className="text-base font-bold text-slate-900 tabular-nums">
                    {route.distance_miles.toLocaleString()} mi
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1">
                    <Clock className="h-3 w-3 text-slate-400" />
                    Est. Travel Time
                  </div>
                  <div className="text-base font-bold text-slate-900 tabular-nums">
                    {route.eta_display}
                  </div>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                <div>
                  <div className="text-[10px] font-medium text-slate-500">Severe mi</div>
                  <div className="text-xs font-bold text-red-600 tabular-nums">
                    {route.risk_summary.severe_miles ?? 'N/A'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-medium text-slate-500">High mi</div>
                  <div className="text-xs font-bold text-orange-600 tabular-nums">
                    {route.risk_summary.high_miles ?? 'N/A'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-medium text-slate-500">Avg Risk</div>
                  <div className="text-xs font-bold text-slate-800 tabular-nums">
                    {route.risk_summary.average_risk !== null
                      ? route.risk_summary.average_risk.toFixed(2)
                      : 'N/A'}
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between text-xs">
                <span className="text-slate-500 flex items-center gap-1">
                  <ShieldAlert className="h-3.5 w-3.5 text-slate-400" />
                  Peak Risk
                </span>
                <RiskBadge level={route.risk_summary.max_risk_level} />
              </div>

              <div className="mt-2 text-[11px] text-slate-400">
                ETA: {formatLocalTime(route.estimated_arrival)}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
