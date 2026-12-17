import React, { useMemo } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { useRoutePlanner } from '../hooks/useRoutePlanner';
import { getCheckpointForecastAtOffset } from '../utils/risk';

export const WeatherForecastChart: React.FC = () => {
  const { selectedRoute, forecastOffsetHours } = useRoutePlanner();

  const chartData = useMemo(() => {
    if (!selectedRoute) return [];
    return selectedRoute.checkpoints.map((cp) => {
      const fc = getCheckpointForecastAtOffset(cp, forecastOffsetHours);
      return {
        mileLabel: `${cp.distance_from_start_miles} mi`,
        mile: cp.distance_from_start_miles,
        wind: fc.wind_mph,
        rain: fc.rain_in_hr !== null ? Number(fc.rain_in_hr.toFixed(2)) : null,
        snow: fc.snow_in_hr !== null ? Number(fc.snow_in_hr.toFixed(2)) : null,
        riskScore: fc.risk_score,
        riskLevel: fc.risk_level,
      };
    });
  }, [selectedRoute, forecastOffsetHours]);

  if (!selectedRoute) return null;

  return (
    <div className="rounded-2xl bg-white border border-slate-200/80 shadow-sm p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4.5 w-4.5 text-teal-600" />
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Corridor Weather Forecast Profile
            </h3>
            <p className="text-xs text-slate-500">
              Wind speed (mph), rainfall & snowfall (in/hr), and risk score across checkpoints
              {forecastOffsetHours > 0 ? ` (+${forecastOffsetHours}h offset)` : ''}
            </p>
          </div>
        </div>
      </div>

      <div className="h-[290px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="windFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#0D9488" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#0D9488" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
            <XAxis
              dataKey="mileLabel"
              tick={{ fontSize: 11, fill: '#64748B' }}
              tickLine={false}
            />
            <YAxis
              yAxisId="wind"
              tick={{ fontSize: 11, fill: '#64748B' }}
              tickLine={false}
              unit=" mph"
            />
            <YAxis
              yAxisId="precip"
              orientation="right"
              tick={{ fontSize: 11, fill: '#64748B' }}
              tickLine={false}
              domain={[0, 'auto']}
            />
            <Tooltip
              contentStyle={{
                borderRadius: '12px',
                border: '1px solid #E2E8F0',
                boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.12)',
                fontSize: '12px',
              }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Area
              yAxisId="wind"
              type="monotone"
              dataKey="wind"
              name="Wind (mph)"
              stroke="#0D9488"
              strokeWidth={2.5}
              fill="url(#windFill)"
            />
            <Bar
              yAxisId="precip"
              dataKey="rain"
              name="Rain (in/hr)"
              fill="#3B82F6"
              radius={[4, 4, 0, 0]}
              barSize={10}
            />
            <Bar
              yAxisId="precip"
              dataKey="snow"
              name="Snow (in/hr)"
              fill="#06B6D4"
              radius={[4, 4, 0, 0]}
              barSize={10}
            />
            <Line
              yAxisId="precip"
              type="monotone"
              dataKey="riskScore"
              name="Risk Score (1-5)"
              stroke="#EF4444"
              strokeWidth={2}
              dot={{ r: 3 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
