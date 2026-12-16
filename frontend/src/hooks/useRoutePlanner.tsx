import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ApiError, spotterApi } from '../services/api';
import type {
  AppSettings,
  BackendHealth,
  CheckpointInterval,
  Coordinates,
  EvaluatedRoute,
  RoutePlanRequest,
  RoutePlanResponse,
} from '../types/routing';

const SETTINGS_STORAGE_KEY = 'spotter_settings_v1';

const DEFAULT_SETTINGS: AppSettings = {
  defaultLoadWeightLbs: 38000,
  defaultIntervalMiles: 25,
};

function loadStoredSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      defaultLoadWeightLbs:
        typeof parsed.defaultLoadWeightLbs === 'number'
          ? parsed.defaultLoadWeightLbs
          : DEFAULT_SETTINGS.defaultLoadWeightLbs,
      defaultIntervalMiles:
        parsed.defaultIntervalMiles === 10 ||
        parsed.defaultIntervalMiles === 25 ||
        parsed.defaultIntervalMiles === 50
          ? parsed.defaultIntervalMiles
          : DEFAULT_SETTINGS.defaultIntervalMiles,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export interface RouteFormDraft {
  origin: string;
  destination: string;
  originCoords?: Coordinates;
  destinationCoords?: Coordinates;
  departureDate: string;
  departureTime: string;
  loadWeightLbs: string;
  checkpointInterval: CheckpointInterval;
}

function getDefaultDateAndTime() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${min}` };
}

interface RoutePlannerContextValue {
  health: BackendHealth | null;
  plan: RoutePlanResponse | null;
  selectedRouteId: string | null;
  selectedRoute: EvaluatedRoute | null;
  forecastOffsetHours: number;
  isPlanning: boolean;
  error: string | null;
  settings: AppSettings;
  draft: RouteFormDraft;
  setDraft: React.Dispatch<React.SetStateAction<RouteFormDraft>>;
  setSelectedRouteId: (id: string) => void;
  setForecastOffsetHours: (hours: number) => void;
  clearError: () => void;
  submitPlan: (req: RoutePlanRequest) => Promise<boolean>;
  updateSettings: (next: AppSettings) => void;
  refreshHealth: () => Promise<void>;
}

const RoutePlannerContext = createContext<RoutePlannerContextValue | undefined>(undefined);

export const RoutePlannerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(() => loadStoredSettings());
  const [health, setHealth] = useState<BackendHealth | null>(null);
  const [plan, setPlan] = useState<RoutePlanResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [forecastOffsetHours, setForecastOffsetHours] = useState<number>(0);
  const [isPlanning, setIsPlanning] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef<boolean>(false);

  const [draft, setDraft] = useState<RouteFormDraft>(() => {
    const dt = getDefaultDateAndTime();
    const initialSettings = loadStoredSettings();
    return {
      origin: '',
      destination: '',
      departureDate: dt.date,
      departureTime: dt.time,
      loadWeightLbs: String(initialSettings.defaultLoadWeightLbs),
      checkpointInterval: initialSettings.defaultIntervalMiles,
    };
  });

  const refreshHealth = useCallback(async () => {
    try {
      const h = await spotterApi.getHealth();
      setHealth(h);
    } catch {
      setHealth(null);
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  const submitPlan = useCallback(async (req: RoutePlanRequest): Promise<boolean> => {
    if (inFlightRef.current) {
      return false;
    }
    inFlightRef.current = true;
    setIsPlanning(true);
    setError(null);
    try {
      const result = await spotterApi.planRoute({
        ...req,
        timezone_offset_minutes: new Date().getTimezoneOffset(),
      });
      setPlan(result);
      setForecastOffsetHours(0);
      setSelectedRouteId(
        result.recommendation?.recommended_route_id || result.routes[0]?.id || null
      );
      return true;
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('An unexpected error occurred while planning the route.');
      }
      return false;
    } finally {
      inFlightRef.current = false;
      setIsPlanning(false);
    }
  }, []);

  const updateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const selectedRoute =
    plan?.routes.find((r) => r.id === selectedRouteId) ?? plan?.routes[0] ?? null;

  return (
    <RoutePlannerContext.Provider
      value={{
        health,
        plan,
        selectedRouteId,
        selectedRoute,
        forecastOffsetHours,
        isPlanning,
        error,
        settings,
        draft,
        setDraft,
        setSelectedRouteId,
        setForecastOffsetHours,
        clearError: () => setError(null),
        submitPlan,
        updateSettings,
        refreshHealth,
      }}
    >
      {children}
    </RoutePlannerContext.Provider>
  );
};

export function useRoutePlanner(): RoutePlannerContextValue {
  const ctx = useContext(RoutePlannerContext);
  if (!ctx) {
    throw new Error('useRoutePlanner must be used within a RoutePlannerProvider');
  }
  return ctx;
}
