export type RiskLevel = 'Low' | 'Moderate' | 'High' | 'Severe' | 'No Travel';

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
  wind_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
  temperature_f: number;
  condition: string;
  risk_level: RiskLevel;
  risk_score: number;
}

export interface WeatherCheckpoint {
  index: number;
  lat: number;
  lon: number;
  distance_from_start_miles: number;
  progress_pct?: number;
  eta_minutes: number;
  estimated_arrival: string;
  forecast_time: string;
  temperature_f: number;
  wind_mph: number;
  wind_gusts_mph: number;
  wind_direction_deg: number;
  rain_in_hr: number;
  snow_in_hr: number;
  weather_code: number;
  condition: string;
  risk_level: RiskLevel;
  risk_score: number;
  wind_risk: RiskLevel;
  rain_risk: RiskLevel;
  snow_risk: RiskLevel;
  load_adjusted: boolean;
  risk_reasons: string[];
  hourly_forecast: HourlyForecastPoint[];
}

export interface RouteRiskSummary {
  severe_miles: number;
  severe_only_miles?: number;
  no_travel_miles: number;
  high_miles: number;
  moderate_miles: number;
  low_miles: number;
  average_risk: number;
  max_risk_level: RiskLevel;
  max_risk_score: number;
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
  distance_miles: number;
  duration_minutes: number;
  eta_display: string;
  estimated_arrival: string;
  severe_miles: number;
  no_travel_miles: number;
  high_miles: number;
  moderate_miles: number;
  low_miles: number;
  average_risk: number;
  max_risk_level: RiskLevel;
}

export interface RouteRecommendation {
  recommended_route_id: string;
  recommended_route_name: string;
  reason: string;
  severe_miles: number;
  no_travel_miles: number;
  high_miles: number;
  average_risk: number;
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
  plan_id: number;
  origin: { label: string; lat: number; lon: number };
  destination: { label: string; lat: number; lon: number };
  departure_datetime: string;
  load_weight_lbs: number;
  checkpoint_interval_miles: CheckpointInterval;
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
