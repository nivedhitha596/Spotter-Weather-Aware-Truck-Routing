import React, { useMemo } from 'react';
import { CloudRain, Snowflake, TriangleAlert, Wind } from 'lucide-react';
import { useRoutePlanner } from '../hooks/useRoutePlanner';
import type { RiskLevel } from '../types/routing';
import { getCheckpointForecastAtOffset } from '../utils/risk';
import { RiskBadge } from './RiskBadge';

export const WeatherRiskSummary: React.FC = () => {
  const { selectedRoute, forecastOffsetHours } = useRoutePlanner();

  const summary = useMemo(() => {
    if (!selectedRoute) return null;

    const cps = selectedRoute.checkpoints.map((cp) => ({
      ...cp,
      active: getCheckpointForecastAtOffset(cp, forecastOffsetHours),
    }));

    const windVals = cps.map((c) => c.active.wind_mph).filter((v): v is number => v !== null);
    const rainVals = cps.map((c) => c.active.rain_in_hr).filter((v): v is number => v !== null);
    const snowVals = cps.map((c) => c.active.snow_in_hr).filter((v): v is number => v !== null);
    const hasAnyWeather = windVals.length > 0 || rainVals.length > 0 || snowVals.length > 0;

    const peakWind = windVals.length > 0 ? Math.max(...windVals) : null;
    const peakRain = rainVals.length > 0 ? Math.max(...rainVals) : null;
    const peakSnow = snowVals.length > 0 ? Math.max(...snowVals) : null;
    const loadEscalatedCount = selectedRoute.checkpoints.filter((c) => c.load_adjusted).length;

    // When slider is at 0h baseline, use exact backend risk_summary;
    // when shifted (+1h..+48h), recompute segment exposure dynamically from hourly forecast.
    let buckets: Record<RiskLevel, number>;
    let maxRiskLevel: RiskLevel = selectedRoute.risk_summary.max_risk_level;

    if (forecastOffsetHours === 0) {
      const rs = selectedRoute.risk_summary;
      buckets = {
        Low: rs.low_miles ?? 0,
        Moderate: rs.moderate_miles ?? 0,
        High: rs.high_miles ?? 0,
        Severe: rs.severe_only_miles ?? rs.severe_miles ?? 0,
        'No Travel': rs.no_travel_miles ?? 0,
        Unavailable: rs.unavailable_miles ?? 0,
      };
    } else {
      buckets = { Low: 0, Moderate: 0, High: 0, Severe: 0, 'No Travel': 0, Unavailable: 0 };
      const totalDist = selectedRoute.distance_miles || 0;
      let maxScore = 0;

      cps.forEach((cp, idx) => {
        const dist = cp.distance_from_start_miles;
        const prevMid = idx === 0 ? 0 : (cps[idx - 1].distance_from_start_miles + dist) / 2;
        const nextMid =
          idx === cps.length - 1
            ? totalDist
            : (dist + cps[idx + 1].distance_from_start_miles) / 2;
        const segMiles = Math.max(0, nextMid - prevMid);

        buckets[cp.active.risk_level] += segMiles;
        if (cp.active.risk_score !== null && cp.active.risk_score > maxScore) {
          maxScore = cp.active.risk_score;
          maxRiskLevel = cp.active.risk_level;
        }
      });

      (Object.keys(buckets) as RiskLevel[]).forEach((k) => {
        buckets[k] = Number(buckets[k].toFixed(1));
      });
    }

    return {
      hasAnyWeather,
      peakWind,
      peakRain,
      peakSnow,
      loadEscalatedCount,
      maxRiskLevel,
      buckets,
    };
  }, [selectedRoute, forecastOffsetHours]);

  if (!selectedRoute || !summary) return null;

  const total = selectedRoute.distance_miles || 1;
  const segments = [
    { label: 'Low', miles: summary.buckets.Low, color: 'bg-emerald-500' },
    { label: 'Moderate', miles: summary.buckets.Moderate, color: 'bg-yellow-500' },
    { label: 'High', miles: summary.buckets.High, color: 'bg-orange-500' },
    { label: 'Severe', miles: summary.buckets.Severe, color: 'bg-red-500' },
    { label: 'No Travel', miles: summary.buckets['No Travel'], color: 'bg-red-900' },
    ...(summary.buckets.Unavailable > 0
      ? [{ label: 'Unavailable', miles: summary.buckets.Unavailable, color: 'bg-slate-400' }]
      : []),
  ];

  return (
    <div className="rounded-2xl bg-white border border-slate-200/80 shadow-sm p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900">
            Weather Risk Summary — {selectedRoute.name}
          </h3>
          <p className="text-xs text-slate-500">
            {forecastOffsetHours === 0
              ? 'Evaluated at projected checkpoint arrival times'
              : `Forecast shifted +${forecastOffsetHours}h from departure`}
          </p>
        </div>
        <RiskBadge level={summary.maxRiskLevel} size="md" />
      </div>

      {/* Corridor Exposure Progress Bar */}
      <div className="mb-4">
        <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex">
          {segments.map((seg) => {
            const pct = (seg.miles / total) * 100;
            if (pct <= 0) return null;
            return (
              <div
                key={seg.label}
                style={{ width: `${pct}%` }}
                className={`${seg.color} h-full transition-all duration-300`}
                title={`${seg.label}: ${seg.miles} mi`}
              />
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
          {segments.map((seg) => (
            <span key={seg.label} className="inline-flex items-center gap-1.5 tabular-nums">
              <span className={`h-2 w-2 rounded-full ${seg.color}`} />
              {seg.label}: <strong>{seg.miles} mi</strong>
            </span>
          ))}
        </div>
      </div>

      {/* Peak Hazard KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Wind className="h-3.5 w-3.5 text-teal-600" />
            Peak Wind
          </div>
          <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
            {summary.peakWind !== null ? (
              <>
                {summary.peakWind.toFixed(1)}{' '}
                <span className="text-xs font-normal text-slate-500">mph</span>
              </>
            ) : (
              'N/A'
            )}
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <CloudRain className="h-3.5 w-3.5 text-blue-600" />
            Peak Rainfall
          </div>
          <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
            {summary.peakRain !== null ? (
              <>
                {summary.peakRain.toFixed(2)}{' '}
                <span className="text-xs font-normal text-slate-500">in/hr</span>
              </>
            ) : (
              'N/A'
            )}
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Snowflake className="h-3.5 w-3.5 text-cyan-600" />
            Peak Snowfall
          </div>
          <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
            {summary.peakSnow !== null ? (
              <>
                {summary.peakSnow.toFixed(2)}{' '}
                <span className="text-xs font-normal text-slate-500">in/hr</span>
              </>
            ) : (
              'N/A'
            )}
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <TriangleAlert className="h-3.5 w-3.5 text-amber-600" />
            Load Escalations
          </div>
          <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
            {summary.loadEscalatedCount}{' '}
            <span className="text-xs font-normal text-slate-500">checkpoints</span>
          </div>
        </div>
      </div>
    </div>
  );
};
