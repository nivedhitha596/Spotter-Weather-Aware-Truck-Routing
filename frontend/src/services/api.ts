import type {
  BackendHealth,
  GeocodeResult,
  RouteHistoryItem,
  RoutePlanRequest,
  RoutePlanResponse,
  RouteRecommendation,
  EvaluatedRoute,
  WeatherCheckpoint,
} from '../types/routing';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${API_BASE.replace(/\/$/, '')}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(
      'Unable to reach the Spotter backend API. Ensure the Django server is running on port 8000.',
      0
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message =
      (data?.error as string) ||
      (data?.detail as string) ||
      `Request failed with HTTP ${response.status}`;
    throw new ApiError(message, response.status, data?.details);
  }

  return data as unknown as T;
}

export const spotterApi = {
  getHealth(): Promise<BackendHealth> {
    return requestJson<BackendHealth>('/health/');
  },

  geocode(query: string): Promise<{ results: GeocodeResult[] }> {
    const params = new URLSearchParams({ q: query });
    return requestJson<{ results: GeocodeResult[] }>(`/routes/geocode/?${params.toString()}`);
  },

  planRoute(payload: RoutePlanRequest): Promise<RoutePlanResponse> {
    return requestJson<RoutePlanResponse>('/routes/plan/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getWeatherCheckpoints(params: {
    lat?: number;
    lon?: number;
    points?: string;
    departure_time?: string;
    load_weight_lbs?: number;
    forecast_hours?: number;
  }): Promise<{ count: number; checkpoints: WeatherCheckpoint[] }> {
    const qs = new URLSearchParams();
    if (params.points) qs.set('points', params.points);
    if (params.lat !== undefined) qs.set('lat', String(params.lat));
    if (params.lon !== undefined) qs.set('lon', String(params.lon));
    if (params.departure_time) qs.set('departure_time', params.departure_time);
    if (params.load_weight_lbs !== undefined) {
      qs.set('load_weight_lbs', String(params.load_weight_lbs));
    }
    if (params.forecast_hours !== undefined) {
      qs.set('forecast_hours', String(params.forecast_hours));
    }
    return requestJson<{ count: number; checkpoints: WeatherCheckpoint[] }>(
      `/weather/checkpoints/?${qs.toString()}`
    );
  },

  recommendRoutes(payload: {
    routes: Partial<EvaluatedRoute>[];
    load_weight_lbs: number;
  }): Promise<{ ranked_routes: EvaluatedRoute[]; recommendation: RouteRecommendation }> {
    return requestJson<{ ranked_routes: EvaluatedRoute[]; recommendation: RouteRecommendation }>(
      '/routes/recommend/',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  getHistory(): Promise<{ history: RouteHistoryItem[] }> {
    return requestJson<{ history: RouteHistoryItem[] }>('/routes/history/');
  },

  deleteHistoryItem(id: number): Promise<void> {
    return requestJson<void>(`/routes/history/${id}/`, {
      method: 'DELETE',
    });
  },
};
