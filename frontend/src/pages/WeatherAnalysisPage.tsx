import React from 'react';
import { CloudLightning } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CheckpointTable } from '../components/CheckpointTable';
import { RouteMap } from '../components/RouteMap';
import { WeatherForecastChart } from '../components/WeatherForecastChart';
import { WeatherRiskSummary } from '../components/WeatherRiskSummary';
import { useRoutePlanner } from '../hooks/useRoutePlanner';

export const WeatherAnalysisPage: React.FC = () => {
  const { plan } = useRoutePlanner();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 flex items-center gap-2">
            <CloudLightning className="h-6 w-6 text-teal-600" />
            Corridor Weather Analysis
          </h1>
          <p className="text-sm text-slate-500">
            Inspect 0–48h forecast shifts, corridor heatmaps, and checkpoint weather telemetry.
          </p>
        </div>

        {!plan && (
          <Link
            to="/planner"
            className="rounded-xl bg-[#0B1426] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
          >
            Open Route Planner
          </Link>
        )}
      </div>

      {!plan ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center">
          <CloudLightning className="h-10 w-10 text-teal-600 mx-auto mb-3" />
          <h3 className="font-display text-base font-bold text-slate-900">
            Plan a Route to View Weather Telemetry
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Weather checkpoints, Open-Meteo 48-hour forecast charts, and corridor risk heatmaps are
            generated once you analyze a route.
          </p>
          <Link
            to="/"
            className="mt-4 inline-flex items-center rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-500"
          >
            Go to Dashboard
          </Link>
        </div>
      ) : (
        <>
          <RouteMap />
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
