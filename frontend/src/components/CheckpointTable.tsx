import React, { useMemo, useState } from 'react';
import { Filter, ListChecks } from 'lucide-react';
import { useRoutePlanner } from '../hooks/useRoutePlanner';
import type { RiskLevel } from '../types/routing';
import { formatLocalTime, getCheckpointForecastAtOffset } from '../utils/risk';
import { RiskBadge } from './RiskBadge';

const RISK_FILTERS: ('All' | RiskLevel)[] = [
  'All',
  'No Travel',
  'Severe',
  'High',
  'Moderate',
  'Low',
];

export const CheckpointTable: React.FC = () => {
  const { selectedRoute, forecastOffsetHours } = useRoutePlanner();
  const [filterRisk, setFilterRisk] = useState<'All' | RiskLevel>('All');

  const rows = useMemo(() => {
    if (!selectedRoute) return [];
    return selectedRoute.checkpoints
      .map((cp) => ({
        ...cp,
        active: getCheckpointForecastAtOffset(cp, forecastOffsetHours),
      }))
      .filter((row) => filterRisk === 'All' || row.active.risk_level === filterRisk);
  }, [selectedRoute, forecastOffsetHours, filterRisk]);

  if (!selectedRoute) return null;

  return (
    <div className="rounded-2xl bg-white border border-slate-200/80 shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200/80">
        <div className="flex items-center gap-2">
          <ListChecks className="h-4.5 w-4.5 text-teal-600" />
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Weather Checkpoints — {selectedRoute.name}
            </h3>
            <p className="text-xs text-slate-500">
              {selectedRoute.checkpoints.length} checkpoints sampled along corridor
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Filter className="h-3.5 w-3.5 text-slate-400 mr-1" />
          {RISK_FILTERS.map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setFilterRisk(level)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                filterRisk === level
                  ? 'bg-[#0B1426] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {level}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto max-h-[420px]">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[11px]">
            <tr>
              <th className="px-4 py-3 font-semibold">Mile</th>
              <th className="px-4 py-3 font-semibold">Coordinates</th>
              <th className="px-4 py-3 font-semibold">Est. Arrival</th>
              <th className="px-4 py-3 font-semibold">Condition</th>
              <th className="px-4 py-3 font-semibold">Wind</th>
              <th className="px-4 py-3 font-semibold">Rain</th>
              <th className="px-4 py-3 font-semibold">Snow</th>
              <th className="px-4 py-3 font-semibold">Risk</th>
              <th className="px-4 py-3 font-semibold">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                  No checkpoints match the "{filterRisk}" risk filter.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.index} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-4 py-3 font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    {row.distance_from_start_miles} mi
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                    {row.lat.toFixed(3)}, {row.lon.toFixed(3)}
                  </td>
                  <td className="px-4 py-3 text-slate-700 whitespace-nowrap tabular-nums">
                    {formatLocalTime(row.estimated_arrival)}
                  </td>
                  <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                    {row.active.condition}
                    {row.active.temperature_f !== null ? ` (${row.active.temperature_f}°F)` : ''}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {row.active.wind_mph !== null ? `${row.active.wind_mph} mph` : 'N/A'}
                  </td>
                  <td className="px-4 py-3 text-slate-700 tabular-nums whitespace-nowrap">
                    {row.active.rain_in_hr !== null
                      ? `${row.active.rain_in_hr.toFixed(2)} in/hr`
                      : 'N/A'}
                  </td>
                  <td className="px-4 py-3 text-slate-700 tabular-nums whitespace-nowrap">
                    {row.active.snow_in_hr !== null
                      ? `${row.active.snow_in_hr.toFixed(2)} in/hr`
                      : 'N/A'}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <RiskBadge level={row.active.risk_level} />
                  </td>
                  <td className="px-4 py-3 text-slate-500 max-w-xs truncate">
                    {row.load_adjusted && forecastOffsetHours === 0
                      ? 'Load rule escalated • '
                      : ''}
                    {row.risk_reasons?.[0] || 'Normal'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
