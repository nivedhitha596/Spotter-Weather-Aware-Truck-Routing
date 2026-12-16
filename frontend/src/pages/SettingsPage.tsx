import React, { useState } from 'react';
import { CheckCircle2, Server, Settings, ShieldAlert } from 'lucide-react';
import { useRoutePlanner } from '../hooks/useRoutePlanner';
import type { CheckpointInterval } from '../types/routing';

export const SettingsPage: React.FC = () => {
  const { settings, updateSettings, health, refreshHealth } = useRoutePlanner();
  const [weight, setWeight] = useState(String(settings.defaultLoadWeightLbs));
  const [interval, setInterval] = useState<CheckpointInterval>(settings.defaultIntervalMiles);
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Math.max(0, Math.min(200000, Number(weight) || 0));
    updateSettings({
      defaultLoadWeightLbs: numeric,
      defaultIntervalMiles: interval,
    });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Settings className="h-6 w-6 text-teal-600" />
          Dispatch Settings & Risk Thresholds
        </h1>
        <p className="text-sm text-slate-500">
          Configure default truck parameters and verify backend API integrations.
        </p>
      </div>

      {/* Default Preferences */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl bg-white border border-slate-200/80 shadow-sm p-6 space-y-4"
      >
        <h2 className="font-display text-base font-bold text-slate-900">
          Default Route Preferences
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
              Default Load Weight (lb)
            </label>
            <input
              type="number"
              min={0}
              max={200000}
              step={500}
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm tabular-nums focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
              Default Checkpoint Interval
            </label>
            <select
              value={interval}
              onChange={(e) => setInterval(Number(e.target.value) as CheckpointInterval)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            >
              <option value={10}>10 miles (High Granularity)</option>
              <option value={25}>25 miles (Standard)</option>
              <option value={50}>50 miles (Long Haul)</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="rounded-xl bg-[#0B1426] hover:bg-slate-800 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
          >
            Save Defaults
          </button>
          {saved && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
              <CheckCircle2 className="h-4 w-4" />
              Saved to browser preferences
            </span>
          )}
        </div>
      </form>

      {/* Integration Telemetry */}
      <div className="rounded-2xl bg-white border border-slate-200/80 shadow-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
            <Server className="h-4.5 w-4.5 text-teal-600" />
            Backend Service Health
          </h2>
          <button
            type="button"
            onClick={() => void refreshHealth()}
            className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Re-check
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5">
            <div className="text-slate-500">Django API</div>
            <div className="mt-1 font-bold text-slate-900">
              {health?.status === 'ok' ? 'Connected' : 'Unreachable'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5">
            <div className="text-slate-500">Mapbox Server Token</div>
            <div className="mt-1 font-bold text-slate-900">
              {health?.mapbox_configured ? 'Configured' : 'Missing in backend/.env'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5">
            <div className="text-slate-500">Open-Meteo Endpoint</div>
            <div className="mt-1 font-bold text-slate-900 truncate">
              {health?.open_meteo_url || 'https://api.open-meteo.com/v1/forecast'}
            </div>
          </div>
        </div>
      </div>

      {/* Weather Risk Rules Reference */}
      <div className="rounded-2xl bg-white border border-slate-200/80 shadow-sm p-6">
        <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2 mb-4">
          <ShieldAlert className="h-4.5 w-4.5 text-teal-600" />
          Spotter Weather Risk Matrix
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4 font-semibold">Risk Level</th>
                <th className="py-2 pr-4 font-semibold">Wind (mph)</th>
                <th className="py-2 pr-4 font-semibold">Rain (in/hr)</th>
                <th className="py-2 pr-4 font-semibold">Snow (in/hr)</th>
                <th className="py-2 font-semibold">Load Weight Override</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              <tr>
                <td className="py-2.5 pr-4 font-semibold text-emerald-700">Low</td>
                <td className="py-2.5 pr-4">&lt; 25 mph</td>
                <td className="py-2.5 pr-4">&lt; 0.10</td>
                <td className="py-2.5 pr-4">&lt; 0.5</td>
                <td className="py-2.5">—</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-semibold text-amber-700">Moderate</td>
                <td className="py-2.5 pr-4">25–34 mph</td>
                <td className="py-2.5 pr-4">0.10–0.25</td>
                <td className="py-2.5 pr-4">0.5–1.0</td>
                <td className="py-2.5">—</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-semibold text-orange-700">High</td>
                <td className="py-2.5 pr-4">35–44 mph</td>
                <td className="py-2.5 pr-4">0.25–0.50</td>
                <td className="py-2.5 pr-4">1.0–2.0</td>
                <td className="py-2.5">Escalates to Severe if Load &gt; 40,000 lb</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-semibold text-red-700">Severe</td>
                <td className="py-2.5 pr-4">45–54 mph</td>
                <td className="py-2.5 pr-4">0.50–1.00</td>
                <td className="py-2.5 pr-4">2.0–3.0</td>
                <td className="py-2.5">Escalates to No Travel if Load &gt; 30,000 lb</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-semibold text-rose-900">No Travel</td>
                <td className="py-2.5 pr-4">&ge; 55 mph</td>
                <td className="py-2.5 pr-4">&gt; 1.00</td>
                <td className="py-2.5 pr-4">&gt; 3.0</td>
                <td className="py-2.5">No Travel for any load</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
