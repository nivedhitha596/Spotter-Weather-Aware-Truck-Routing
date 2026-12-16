import React, { useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Clock,
  Compass,
  Loader2,
  Navigation,
  Scale,
} from 'lucide-react';
import { useRoutePlanner } from '../hooks/useRoutePlanner';
import type { CheckpointInterval } from '../types/routing';
import { LocationAutocomplete } from './LocationAutocomplete';

const INTERVAL_OPTIONS: CheckpointInterval[] = [10, 25, 50];

interface RoutePlanningFormProps {
  onSuccess?: () => void;
}

export const RoutePlanningForm: React.FC<RoutePlanningFormProps> = ({ onSuccess }) => {
  const { draft, setDraft, submitPlan, isPlanning, error, clearError } = useRoutePlanner();
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const numericWeight = Number(draft.loadWeightLbs);
  const weightWarning =
    !Number.isNaN(numericWeight) && numericWeight > 40000
      ? 'Heavy load (>40,000 lb): 35–44 mph winds escalate to Severe; 45–54 mph escalate to No Travel.'
      : !Number.isNaN(numericWeight) && numericWeight > 30000
        ? 'Medium-heavy load (>30,000 lb): 45–54 mph winds escalate to No Travel.'
        : null;

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!draft.origin.trim()) next.origin = 'Origin city or address is required.';
    if (!draft.destination.trim()) next.destination = 'Destination city or address is required.';
    if (
      draft.origin.trim() &&
      draft.destination.trim() &&
      draft.origin.trim().toLowerCase() === draft.destination.trim().toLowerCase()
    ) {
      next.destination = 'Destination must differ from origin.';
    }
    if (!draft.departureDate) next.departureDate = 'Departure date is required.';
    if (!draft.departureTime) next.departureTime = 'Departure time is required.';

    const w = Number(draft.loadWeightLbs);
    if (draft.loadWeightLbs === '' || Number.isNaN(w) || w < 0 || w > 200000) {
      next.loadWeightLbs = 'Enter a valid load weight between 0 and 200,000 lb.';
    }

    setValidationErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    if (!validate()) return;

    const ok = await submitPlan({
      origin: draft.origin.trim(),
      destination: draft.destination.trim(),
      origin_coords: draft.originCoords,
      destination_coords: draft.destinationCoords,
      departure_date: draft.departureDate,
      departure_time: draft.departureTime,
      load_weight_lbs: Number(draft.loadWeightLbs),
      checkpoint_interval_miles: draft.checkpointInterval,
    });

    if (ok && onSuccess) {
      onSuccess();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl bg-white border border-slate-200/80 shadow-sm p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
        <div>
          <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
            Plan Weather-Aware Truck Route
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Generates 3 Mapbox route alternatives, weather checkpoints, and load-adjusted safety rankings.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setDraft((prev) => ({
                ...prev,
                origin: 'Chicago, IL',
                originCoords: { lat: 41.8781, lon: -87.6298 },
                destination: 'Minneapolis, MN',
                destinationCoords: { lat: 44.9778, lon: -93.265 },
              }))
            }
            className="text-xs font-medium text-teal-700 hover:text-teal-800 bg-teal-50 hover:bg-teal-100/80 px-2.5 py-1.5 rounded-lg transition-colors"
          >
            Fill Sample Corridor
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
          <div className="flex-1">{error}</div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-4">
        <div className="xl:col-span-2">
          <LocationAutocomplete
            id="origin-input"
            label="Origin"
            placeholder="e.g., Chicago, IL"
            value={draft.origin}
            error={validationErrors.origin}
            onChange={(val, coords) =>
              setDraft((prev) => ({ ...prev, origin: val, originCoords: coords }))
            }
          />
        </div>

        <div className="xl:col-span-2">
          <LocationAutocomplete
            id="destination-input"
            label="Destination"
            placeholder="e.g., Denver, CO"
            value={draft.destination}
            error={validationErrors.destination}
            onChange={(val, coords) =>
              setDraft((prev) => ({ ...prev, destination: val, destinationCoords: coords }))
            }
          />
        </div>

        <div>
          <label
            htmlFor="departure-date"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5"
          >
            Departure Date
          </label>
          <div className="relative">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              id="departure-date"
              type="date"
              value={draft.departureDate}
              onChange={(e) => setDraft((prev) => ({ ...prev, departureDate: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>
          {validationErrors.departureDate && (
            <p className="mt-1 text-xs text-red-600">{validationErrors.departureDate}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="departure-time"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5"
          >
            Departure Time
          </label>
          <div className="relative">
            <Clock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              id="departure-time"
              type="time"
              value={draft.departureTime}
              onChange={(e) => setDraft((prev) => ({ ...prev, departureTime: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>
          {validationErrors.departureTime && (
            <p className="mt-1 text-xs text-red-600">{validationErrors.departureTime}</p>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
        <div>
          <label
            htmlFor="load-weight"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5"
          >
            Truck Load Weight (lb)
          </label>
          <div className="relative">
            <Scale className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              id="load-weight"
              type="number"
              min={0}
              max={200000}
              step={500}
              value={draft.loadWeightLbs}
              onChange={(e) => setDraft((prev) => ({ ...prev, loadWeightLbs: e.target.value }))}
              placeholder="38000"
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-12 py-2.5 text-sm text-slate-900 tabular-nums focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
              lb
            </span>
          </div>
          {validationErrors.loadWeightLbs && (
            <p className="mt-1 text-xs text-red-600">{validationErrors.loadWeightLbs}</p>
          )}
        </div>

        <div>
          <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
            Weather Checkpoint Interval
          </span>
          <div className="grid grid-cols-3 gap-2">
            {INTERVAL_OPTIONS.map((interval) => {
              const active = draft.checkpointInterval === interval;
              return (
                <button
                  key={interval}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, checkpointInterval: interval }))}
                  className={`flex items-center justify-center gap-1 rounded-xl border py-2.5 text-xs font-semibold transition-all ${
                    active
                      ? 'bg-[#0B1426] text-white border-[#0B1426] shadow-sm'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-teal-300 hover:text-slate-900'
                  }`}
                >
                  <Compass className={`h-3.5 w-3.5 ${active ? 'text-teal-400' : 'text-slate-400'}`} />
                  {interval} mi
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <button
            type="submit"
            disabled={isPlanning}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-teal-500 hover:from-teal-500 hover:to-teal-400 disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-teal-600/20 transition-all cursor-pointer"
          >
            {isPlanning ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Analyzing Routes & Weather...
              </>
            ) : (
              <>
                <Navigation className="h-4 w-4" />
                Analyze & Recommend Route
              </>
            )}
          </button>
        </div>
      </div>

      {weightWarning && (
        <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2 text-[11px] text-slate-600">
          <span className="font-semibold text-slate-800">Load Rule Active:</span> {weightWarning}
        </div>
      )}
    </form>
  );
};
