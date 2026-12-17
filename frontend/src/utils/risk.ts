import type { HourlyForecastPoint, RiskLevel, WeatherCheckpoint } from '../types/routing';

export const RISK_COLORS: Record<
  RiskLevel,
  {
    hex: string;
    bg: string;
    text: string;
    border: string;
    dot: string;
  }
> = {
  Low: {
    hex: '#10B981',
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    dot: 'bg-emerald-500',
  },
  Moderate: {
    hex: '#EAB308',
    bg: 'bg-yellow-50',
    text: 'text-yellow-800',
    border: 'border-yellow-200',
    dot: 'bg-yellow-500',
  },
  High: {
    hex: '#F97316',
    bg: 'bg-orange-50',
    text: 'text-orange-700',
    border: 'border-orange-200',
    dot: 'bg-orange-500',
  },
  Severe: {
    hex: '#EF4444',
    bg: 'bg-red-50',
    text: 'text-red-700',
    border: 'border-red-200',
    dot: 'bg-red-500',
  },
  'No Travel': {
    hex: '#7F1D1D',
    bg: 'bg-red-950/10',
    text: 'text-red-950',
    border: 'border-red-300',
    dot: 'bg-red-900',
  },
  Unavailable: {
    hex: '#64748B',
    bg: 'bg-slate-100',
    text: 'text-slate-600',
    border: 'border-slate-300',
    dot: 'bg-slate-400',
  },
};

export function getRiskStyle(level: RiskLevel | string) {
  return RISK_COLORS[(level as RiskLevel) || 'Unavailable'] ?? RISK_COLORS.Unavailable;
}

export function getCheckpointForecastAtOffset(
  cp: WeatherCheckpoint,
  offsetHours: number
): HourlyForecastPoint {
  if (offsetHours <= 0 || !cp.hourly_forecast?.length) {
    return {
      offset_hour: 0,
      forecast_time: cp.forecast_time,
      wind_mph: cp.wind_mph,
      rain_in_hr: cp.rain_in_hr,
      snow_in_hr: cp.snow_in_hr,
      temperature_f: cp.temperature_f,
      condition: cp.condition,
      risk_level: cp.risk_level,
      risk_score: cp.risk_score,
    };
  }
  const exact = cp.hourly_forecast.find((h) => h.offset_hour === offsetHours);
  if (exact) return exact;
  return cp.hourly_forecast[Math.min(offsetHours, cp.hourly_forecast.length - 1)];
}

export function formatLocalTime(isoString: string): string {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatShortTime(isoString: string): string {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatWeight(lbs: number): string {
  return `${Math.round(lbs).toLocaleString()} lb`;
}
