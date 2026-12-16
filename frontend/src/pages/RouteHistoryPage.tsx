import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { History, Loader2, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { RiskBadge } from '../components/RiskBadge';
import { useRoutePlanner } from '../hooks/useRoutePlanner';
import { spotterApi } from '../services/api';
import type { RouteHistoryItem } from '../types/routing';
import { formatLocalTime } from '../utils/risk';

export const RouteHistoryPage: React.FC = () => {
  const [items, setItems] = useState<RouteHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { setDraft } = useRoutePlanner();
  const navigate = useNavigate();

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await spotterApi.getHistory();
      setItems(res.history || []);
    } catch {
      setError('Could not load route history from backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  const handleDelete = async (id: number) => {
    try {
      await spotterApi.deleteHistoryItem(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch {
      setError('Failed to delete history entry.');
    }
  };

  const handleLoadIntoPlanner = (item: RouteHistoryItem) => {
    setDraft((prev) => ({
      ...prev,
      origin: item.origin,
      originCoords: item.origin_coords,
      destination: item.destination,
      destinationCoords: item.destination_coords,
      loadWeightLbs: String(item.load_weight_lbs),
      checkpointInterval: item.checkpoint_interval_miles,
    }));
    navigate('/');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 flex items-center gap-2">
            <History className="h-6 w-6 text-teal-600" />
            Route History
          </h1>
          <p className="text-sm text-slate-500">
            Previously evaluated truck corridors persisted in the Spotter database.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchHistory()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-12 text-center text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600 mx-auto mb-2" />
          Loading route history...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-12 text-center">
          <History className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <h3 className="font-display text-base font-bold text-slate-900">
            No Saved Routes Yet
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Planned routes automatically appear here once analyzed.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-white border border-slate-200/80 shadow-sm p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-base font-bold text-slate-900">
                    {item.origin} → {item.destination}
                  </span>
                  <RiskBadge level={item.recommended_max_risk} />
                </div>
                <p className="text-xs text-slate-600">{item.recommendation_reason}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                  <span>
                    Recommended: <strong className="text-slate-800">{item.recommended_route_name}</strong>
                  </span>
                  <span>Distance: {item.recommended_distance_miles} mi</span>
                  <span>ETA: {item.recommended_eta_display}</span>
                  <span>Load: {item.load_weight_lbs.toLocaleString()} lb</span>
                  <span>Interval: {item.checkpoint_interval_miles} mi</span>
                  <span>Planned: {formatLocalTime(item.created_at)}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleLoadIntoPlanner(item)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1426] hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Load in Planner
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(item.id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 hover:border-red-300 hover:bg-red-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-red-600 transition cursor-pointer"
                  aria-label="Delete route history item"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
