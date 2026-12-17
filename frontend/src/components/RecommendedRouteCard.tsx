import React from 'react';
import { Award, CheckCircle2, Clock, ShieldCheck } from 'lucide-react';
import { useRoutePlanner } from '../hooks/useRoutePlanner';
import { formatLocalTime } from '../utils/risk';
import { RiskBadge } from './RiskBadge';

export const RecommendedRouteCard: React.FC = () => {
  const { plan, setSelectedRouteId } = useRoutePlanner();

  if (!plan?.recommendation) {
    return null;
  }

  const rec = plan.recommendation;

  return (
    <section className="rounded-2xl bg-[#0B1426] text-white shadow-lg overflow-hidden border border-slate-800">
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/15 border border-teal-400/30 px-3 py-1 text-xs font-semibold text-teal-300">
              <Award className="h-3.5 w-3.5" />
              Recommended Dispatch Route
            </div>
            <h3 className="mt-2.5 font-display text-xl sm:text-2xl font-bold text-white">
              {rec.recommended_route_name}
            </h3>
            <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">{rec.reason}</p>
          </div>

          <button
            type="button"
            onClick={() => setSelectedRouteId(rec.recommended_route_id)}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-500 hover:bg-teal-400 px-4 py-2 text-xs font-bold text-slate-950 transition cursor-pointer shrink-0"
          >
            <CheckCircle2 className="h-4 w-4" />
            Focus on Map
          </button>
        </div>

        {/* Key Recommendation Metrics */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Severe Miles
            </div>
            <div className="mt-1 text-xl font-bold text-white tabular-nums">
              {rec.severe_miles ?? 'N/A'}{' '}
              {rec.severe_miles !== null && (
                <span className="text-xs font-normal text-slate-400">mi</span>
              )}
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              High Risk Miles
            </div>
            <div className="mt-1 text-xl font-bold text-white tabular-nums">
              {rec.high_miles ?? 'N/A'}{' '}
              {rec.high_miles !== null && (
                <span className="text-xs font-normal text-slate-400">mi</span>
              )}
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Average Risk
            </div>
            <div className="mt-1 text-xl font-bold text-teal-300 tabular-nums">
              {rec.average_risk !== null ? rec.average_risk.toFixed(2) : 'N/A'}{' '}
              {rec.average_risk !== null && (
                <span className="text-xs font-normal text-slate-400">/ 5.0</span>
              )}
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Clock className="h-3 w-3 text-teal-400" />
              ETA
            </div>
            <div className="mt-1 text-xl font-bold text-white tabular-nums">
              {rec.eta_display}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {formatLocalTime(rec.estimated_arrival)}
            </div>
          </div>
        </div>

        {/* Risk Comparison Matrix */}
        <div className="mt-5 rounded-xl bg-slate-900/70 border border-slate-800 overflow-x-auto">
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-800 text-xs font-semibold text-slate-300">
            <ShieldCheck className="h-4 w-4 text-teal-400" />
            Ranking Priority: 1. Fewest Severe Miles → 2. Fewest High Miles → 3. Lowest Avg Risk → 4. Shortest Time
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-slate-800/80">
                <th className="px-4 py-2.5 font-medium">Rank</th>
                <th className="px-4 py-2.5 font-medium">Route</th>
                <th className="px-4 py-2.5 font-medium">Distance</th>
                <th className="px-4 py-2.5 font-medium">Severe mi</th>
                <th className="px-4 py-2.5 font-medium">High mi</th>
                <th className="px-4 py-2.5 font-medium">Avg Risk</th>
                <th className="px-4 py-2.5 font-medium">ETA</th>
                <th className="px-4 py-2.5 font-medium">Peak Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {rec.risk_comparison.map((row) => (
                <tr
                  key={row.route_id}
                  className={row.is_recommended ? 'bg-teal-500/10' : ''}
                >
                  <td className="px-4 py-2.5 font-bold tabular-nums text-teal-300">
                    #{row.rank}
                  </td>
                  <td className="px-4 py-2.5 font-semibold text-white">{row.name}</td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-300">
                    {row.distance_miles} mi
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-200">
                    {row.severe_miles ?? 'N/A'}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-200">
                    {row.high_miles ?? 'N/A'}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums font-semibold text-white">
                    {row.average_risk !== null ? row.average_risk.toFixed(2) : 'N/A'}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-300">
                    {row.eta_display}
                  </td>
                  <td className="px-4 py-2.5">
                    <RiskBadge level={row.max_risk_level} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
