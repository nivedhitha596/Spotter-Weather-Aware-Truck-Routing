import React from 'react';
import { AlertTriangle, Route, Shield } from 'lucide-react';
import { CheckpointTable } from '../components/CheckpointTable';
import { RecommendedRouteCard } from '../components/RecommendedRouteCard';
import { RouteComparisonCards } from '../components/RouteComparisonCards';
import { RouteMap } from '../components/RouteMap';
import { RoutePlanningForm } from '../components/RoutePlanningForm';
import { useRoutePlanner } from '../hooks/useRoutePlanner';

const CORRIDOR_PRESETS = [
  {
    label: 'Chicago, IL → Minneapolis, MN',
    origin: 'Chicago, IL',
    originCoords: { lat: 41.8781, lon: -87.6298 },
    destination: 'Minneapolis, MN',
    destinationCoords: { lat: 44.9778, lon: -93.265 },
  },
  {
    label: 'Denver, CO → Salt Lake City, UT',
    origin: 'Denver, CO',
    originCoords: { lat: 39.7392, lon: -104.9903 },
    destination: 'Salt Lake City, UT',
    destinationCoords: { lat: 40.7608, lon: -111.891 },
  },
  {
    label: 'Dallas, TX → Kansas City, MO',
    origin: 'Dallas, TX',
    originCoords: { lat: 32.7767, lon: -96.797 },
    destination: 'Kansas City, MO',
    destinationCoords: { lat: 39.0997, lon: -94.5786 },
  },
];

export const RoutePlannerPage: React.FC = () => {
  const { plan, setDraft } = useRoutePlanner();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Route className="h-6 w-6 text-teal-600" />
            Route Planner Studio
          </h1>
          <p className="text-sm text-slate-500">
            Configure corridor parameters, load weights, and checkpoint intervals.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {CORRIDOR_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() =>
                setDraft((prev) => ({
                  ...prev,
                  origin: preset.origin,
                  originCoords: preset.originCoords,
                  destination: preset.destination,
                  destinationCoords: preset.destinationCoords,
                }))
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-400 hover:text-teal-700 transition cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <RoutePlanningForm />

      {/* Load Rules Quick Reference */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex items-start gap-3">
          <div className="rounded-xl bg-amber-50 p-2.5 text-amber-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Heavy-Load Wind Escalation</h3>
            <p className="text-xs text-slate-600 mt-1">
              Loads over <strong>40,000 lb</strong> escalate 35–44 mph winds from High to{' '}
              <strong>Severe</strong>. Loads over <strong>30,000 lb</strong> escalate 45–54 mph
              winds from Severe to <strong>No Travel</strong>.
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex items-start gap-3">
          <div className="rounded-xl bg-teal-50 p-2.5 text-teal-600">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Recommendation Ranking Engine</h3>
            <p className="text-xs text-slate-600 mt-1">
              Routes are ranked strictly by: (1) Fewest Severe miles, (2) Fewest High miles, (3)
              Lowest average risk, and (4) Shortest travel time.
            </p>
          </div>
        </div>
      </div>

      {plan && (
        <>
          <RecommendedRouteCard />
          <RouteComparisonCards />
          <RouteMap />
          <CheckpointTable />
        </>
      )}
    </div>
  );
};
