import React from 'react';
import { AlertTriangle, Compass, ShieldCheck, Truck, Wind } from 'lucide-react';
import { CheckpointTable } from '../components/CheckpointTable';
import { RecommendedRouteCard } from '../components/RecommendedRouteCard';
import { RouteComparisonCards } from '../components/RouteComparisonCards';
import { RouteMap } from '../components/RouteMap';
import { RoutePlanningForm } from '../components/RoutePlanningForm';
import { WeatherForecastChart } from '../components/WeatherForecastChart';
import { WeatherRiskSummary } from '../components/WeatherRiskSummary';
import { useRoutePlanner } from '../hooks/useRoutePlanner';

export const DashboardPage: React.FC = () => {
  const { plan, isPlanning } = useRoutePlanner();

  return (
    <div className="space-y-6">
      {/* Welcome Header */}
      <section className="rounded-2xl bg-gradient-to-r from-[#0B1426] via-[#0F1F3D] to-[#113146] text-white p-6 shadow-md border border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-teal-500/15 border border-teal-400/30 px-3 py-1 text-xs font-semibold text-teal-300">
              <Truck className="h-3.5 w-3.5" />
              Spotter Dispatch Intelligence
            </div>
            <h1 className="mt-2.5 font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Weather-Aware Truck Routing
            </h1>
            <p className="mt-1 text-sm text-slate-300 max-w-2xl">
              Evaluate up to 3 alternative corridors against real-time wind, rain, snow, and cargo
              load thresholds before dispatching.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            <div className="rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 text-center">
              <Compass className="h-4 w-4 text-teal-400 mx-auto" />
              <div className="mt-1 text-sm font-bold tabular-nums">3 Routes</div>
              <div className="text-[10px] text-slate-400">Mapbox Alternatives</div>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 text-center">
              <Wind className="h-4 w-4 text-teal-400 mx-auto" />
              <div className="mt-1 text-sm font-bold tabular-nums">0–48 hr</div>
              <div className="text-[10px] text-slate-400">Open-Meteo Slider</div>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 text-center">
              <ShieldCheck className="h-4 w-4 text-teal-400 mx-auto" />
              <div className="mt-1 text-sm font-bold tabular-nums">Load Rules</div>
              <div className="text-[10px] text-slate-400">30k / 40k lb Checks</div>
            </div>
          </div>
        </div>
      </section>

      {/* Route Planning Form */}
      <RoutePlanningForm />

      {/* Interactive Map + Weather Heatmap */}
      <RouteMap />

      {/* Empty State or Planned Results */}
      {!plan && !isPlanning && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
            <Truck className="h-6 w-6" />
          </div>
          <h3 className="mt-3 font-display text-base font-bold text-slate-900">
            No Route Analyzed Yet
          </h3>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Enter an origin, destination, departure time, truck load weight, and checkpoint interval
            above (or click <strong>Fill Sample Corridor</strong>) to compare alternative routes and
            weather hazards.
          </p>
        </div>
      )}

      {plan && (
        <>
          {plan.weather_warning && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-xs text-amber-900 shadow-xs">
              <AlertTriangle className="h-4.5 w-4.5 shrink-0 text-amber-600 mt-0.5" />
              <div>
                <div className="font-bold">Weather Telemetry Notice</div>
                <div className="mt-0.5">{plan.weather_warning}</div>
              </div>
            </div>
          )}
          <RecommendedRouteCard />
          <RouteComparisonCards />
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-5">
              <WeatherRiskSummary />
            </div>
            <div className="xl:col-span-7">
              <WeatherForecastChart />
            </div>
          </div>
          <CheckpointTable />
        </>
      )}
    </div>
  );
};
