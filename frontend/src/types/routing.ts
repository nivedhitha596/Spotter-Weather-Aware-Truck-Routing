export type RiskLevel = 'Low' | 'Moderate' | 'High' | 'Severe' | 'No Travel' | 'Unavailable';

export type CheckpointInterval = 10 | 25 | 50;

export interface Coordinates {
  lat: number;
  lon: number;
}

export interface GeocodeResult {
  id: string;
  name: string;
  place_name: string;
  lat: number;
  lon: number;
}

export interface HourlyForecastPoint {
  offset_hour: number;
  forecast_time: string;
  wind_mph: number | null;
  rain_in_hr: number | null;
  snow_in_hr: number | null;
  temperature_f: number | null;
  condition: string;
  risk_level: RiskLevel;
  risk_score: number | null;
}

export interface WeatherCheckpoint {
  index: number;
  lat: number;
  lon: number;
  distance_from_start_miles: number;
  progress_pct?: number;
  eta_minutes: number;
  estimated_arrival: string;
  weather_available?: boolean;
  weather_error?: string;
  forecast_time: string;
  temperature_f: number | null;
  wind_mph: number | null;
  wind_gusts_mph?: number | null;
  wind_direction_deg?: number | null;
  rain_in_hr: number | null;
  snow_in_hr: number | null;
  weather_code: number | null;
  condition: string;
  risk_level: RiskLevel;
  risk_score: number | null;
  wind_risk: RiskLevel;
  rain_risk: RiskLevel;
  snow_risk: RiskLevel;
  load_adjusted: boolean;
  risk_reasons: string[];
  hourly_forecast: HourlyForecastPoint[];
}

export interface RouteRiskSummary {
  weather_available?: boolean;
  weather_partial?: boolean;
  unavailable_miles?: number;
  severe_miles: number | null;
  severe_only_miles?: number | null;
  no_travel_miles: number | null;
  high_miles: number | null;
  moderate_miles: number | null;
  low_miles: number | null;
  average_risk: number | null;
  max_risk_level: RiskLevel;
  max_risk_score: number | null;
  has_no_travel: boolean;
}

export interface GeoJsonLineString {
  type: 'LineString';
  coordinates: [number, number][];
}

export interface EvaluatedRoute {
  id: string;
  name: string;
  summary: string;
  color: string;
  distance_miles: number;
  duration_seconds: number;
  duration_minutes: number;
  eta_display: string;
  estimated_arrival: string;
  geometry: GeoJsonLineString;
  checkpoint_count: number;
  checkpoints: WeatherCheckpoint[];
  risk_summary: RouteRiskSummary;
  rank: number;
  is_recommended: boolean;
}

export interface RouteComparisonItem {
  route_id: string;
  name: string;
  rank: number;
  is_recommended: boolean;
  weather_available?: boolean;
  distance_miles: number;
  duration_minutes: number;
  eta_display: string;
  estimated_arrival: string;
  severe_miles: number | null;
  no_travel_miles: number | null;
  high_miles: number | null;
  moderate_miles: number | null;
  low_miles: number | null;
  average_risk: number | null;
  max_risk_level: RiskLevel;
}

export interface RouteRecommendation {
  weather_available?: boolean;
  recommended_route_id: string;
  recommended_route_name: string;
  reason: string;
  severe_miles: number | null;
  no_travel_miles: number | null;
  high_miles: number | null;
  average_risk: number | null;
  max_risk_level: RiskLevel;
  eta_minutes: number;
  eta_display: string;
  estimated_arrival: string;
  distance_miles: number;
  risk_comparison: RouteComparisonItem[];
}

export interface RoutePlanRequest {
  origin: string;
  destination: string;
  origin_coords?: Coordinates;
  destination_coords?: Coordinates;
  departure_date: string;
  departure_time: string;
  timezone_offset_minutes?: number;
  load_weight_lbs: number;
  checkpoint_interval_miles: CheckpointInterval;
}

export interface RoutePlanResponse {
  plan_id: number | null;
  origin: { label: string; lat: number; lon: number };
  destination: { label: string; lat: number; lon: number };
  departure_datetime: string;
  load_weight_lbs: number;
  checkpoint_interval_miles: CheckpointInterval;
  weather_status?: 'ok' | 'partial' | 'unavailable';
  weather_warning?: string | null;
  routes: EvaluatedRoute[];
  recommendation: RouteRecommendation;
}

export interface RouteHistoryItem {
  id: number;
  origin: string;
  destination: string;
  origin_coords: Coordinates;
  destination_coords: Coordinates;
  departure_datetime: string;
  load_weight_lbs: number;
  checkpoint_interval_miles: CheckpointInterval;
  recommended_route_name: string;
  recommended_eta_minutes: number;
  recommended_eta_display: string;
  recommended_distance_miles: number;
  recommended_average_risk: number;
  recommended_max_risk: RiskLevel;
  recommendation_reason: string;
  routes_summary: RouteComparisonItem[];
  created_at: string;
}

export interface BackendHealth {
  status: string;
  service: string;
  mapbox_configured: boolean;
  open_meteo_url: string;
}

export interface AppSettings {
  defaultLoadWeightLbs: number;
  defaultIntervalMiles: CheckpointInterval;
}
