import React, { useEffect, useMemo, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import {
  AlertTriangle,
  Flame,
  Layers,
  Map as MapIcon,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useRoutePlanner } from '../hooks/useRoutePlanner';
import {
  formatLocalTime,
  getCheckpointForecastAtOffset,
  RISK_COLORS,
} from '../utils/risk';
import type { RiskLevel } from '../types/routing';

const RAW_MAPBOX_TOKEN =
  (import.meta.env.VITE_MAPBOX_ACCESS_TOKEN as string | undefined) || '';

// Strip accidental whitespace or surrounding quotes (common when pasted into Vercel UI)
const MAPBOX_PUBLIC_TOKEN = RAW_MAPBOX_TOKEN.trim().replace(/^['"]+|['"]+$/g, '').trim();

const HAS_VALID_TOKEN =
  Boolean(MAPBOX_PUBLIC_TOKEN) &&
  MAPBOX_PUBLIC_TOKEN !== 'your_mapbox_public_token_here' &&
  MAPBOX_PUBLIC_TOKEN.startsWith('pk.');

const LEGEND_ITEMS: { level: RiskLevel; color: string }[] = [
  { level: 'Low', color: RISK_COLORS.Low.hex },
  { level: 'Moderate', color: RISK_COLORS.Moderate.hex },
  { level: 'High', color: RISK_COLORS.High.hex },
  { level: 'Severe', color: RISK_COLORS.Severe.hex },
  { level: 'No Travel', color: RISK_COLORS['No Travel'].hex },
];

export const RouteMap: React.FC = () => {
  const {
    plan,
    selectedRoute,
    selectedRouteId,
    setSelectedRouteId,
    forecastOffsetHours,
    setForecastOffsetHours,
  } = useRoutePlanner();

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const popupRef = useRef<mapboxgl.Popup | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showMarkers, setShowMarkers] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);

  // Auto-play 0-48h forecast timeline
  useEffect(() => {
    if (!isPlaying || !plan) return;
    const timer = window.setInterval(() => {
      setForecastOffsetHours((forecastOffsetHours + 1) % 49);
    }, 650);
    return () => window.clearInterval(timer);
  }, [isPlaying, plan, forecastOffsetHours, setForecastOffsetHours]);

  // Build GeoJSON for routes
  const routesGeoJson = useMemo(() => {
    if (!plan) {
      return { type: 'FeatureCollection' as const, features: [] };
    }
    const activeId = selectedRouteId || plan.recommendation?.recommended_route_id;
    return {
      type: 'FeatureCollection' as const,
      features: plan.routes.map((r) => ({
        type: 'Feature' as const,
        properties: {
          id: r.id,
          name: r.name,
          color: r.color,
          isRecommended: r.is_recommended,
          isSelected: r.id === activeId,
        },
        geometry: r.geometry,
      })),
    };
  }, [plan, selectedRouteId]);

  // Build GeoJSON for checkpoints at current forecastOffsetHours
  const checkpointsGeoJson = useMemo(() => {
    if (!selectedRoute) {
      return { type: 'FeatureCollection' as const, features: [] };
    }
    return {
      type: 'FeatureCollection' as const,
      features: selectedRoute.checkpoints.map((cp) => {
        const fc = getCheckpointForecastAtOffset(cp, forecastOffsetHours);
        const color = RISK_COLORS[fc.risk_level]?.hex ?? RISK_COLORS.Unavailable.hex;
        return {
          type: 'Feature' as const,
          properties: {
            index: cp.index,
            mile: cp.distance_from_start_miles,
            arrival: cp.estimated_arrival,
            forecast_time: fc.forecast_time,
            wind_mph: fc.wind_mph !== null ? `${fc.wind_mph} mph` : 'N/A',
            rain_in_hr: fc.rain_in_hr !== null ? `${fc.rain_in_hr} in/h` : 'N/A',
            snow_in_hr: fc.snow_in_hr !== null ? `${fc.snow_in_hr} in/h` : 'N/A',
            temperature_f: fc.temperature_f !== null ? `${fc.temperature_f}°F` : 'N/A',
            condition: fc.condition,
            risk_level: fc.risk_level,
            risk_score: fc.risk_score ?? 0,
            color,
          },
          geometry: {
            type: 'Point' as const,
            coordinates: [cp.lon, cp.lat],
          },
        };
      }),
    };
  }, [selectedRoute, forecastOffsetHours]);

  // Build GeoJSON corridor heat segments colored directly by checkpoint risk level
  // so green/yellow/orange/red/dark-red always reflect true weather severity at any zoom.
  const heatCorridorGeoJson = useMemo(() => {
    if (!selectedRoute || selectedRoute.checkpoints.length < 2) {
      return { type: 'FeatureCollection' as const, features: [] };
    }
    const cps = selectedRoute.checkpoints;
    const features = [];
    for (let i = 0; i < cps.length - 1; i++) {
      const a = cps[i];
      const b = cps[i + 1];
      const fcA = getCheckpointForecastAtOffset(a, forecastOffsetHours);
      const fcB = getCheckpointForecastAtOffset(b, forecastOffsetHours);
      const scoreA = fcA.risk_score ?? 0;
      const scoreB = fcB.risk_score ?? 0;
      const worst = scoreA >= scoreB ? fcA : fcB;
      const color = RISK_COLORS[worst.risk_level]?.hex ?? RISK_COLORS.Unavailable.hex;
      features.push({
        type: 'Feature' as const,
        properties: {
          risk_level: worst.risk_level,
          risk_score: worst.risk_score ?? 0,
          color,
        },
        geometry: {
          type: 'LineString' as const,
          coordinates: [
            [a.lon, a.lat],
            [b.lon, b.lat],
          ],
        },
      });
    }
    return { type: 'FeatureCollection' as const, features };
  }, [selectedRoute, forecastOffsetHours]);

  // Initialize Mapbox GL JS
  useEffect(() => {
    if (!HAS_VALID_TOKEN || !mapContainerRef.current || mapRef.current) return;

    mapboxgl.accessToken = MAPBOX_PUBLIC_TOKEN;
    const map = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: 'mapbox://styles/mapbox/light-v11',
      center: [-95.7129, 38.5],
      zoom: 3.7,
    });

    map.addControl(new mapboxgl.NavigationControl(), 'top-right');

    map.on('error', (evt) => {
      const msg = (evt as { error?: { message?: string } })?.error?.message;
      if (msg && /unauthorized|token|401|403/i.test(msg)) {
        setMapError('Mapbox token rejected by tile server. Verify VITE_MAPBOX_ACCESS_TOKEN in frontend/.env.');
      }
    });

    map.on('load', () => {
      map.addSource('routes-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addSource('heat-corridor-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addSource('checkpoints-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      // Corridor Weather Heatmap Band (blurred risk-colored corridor + radial checkpoint heat halos)
      map.addLayer({
        id: 'weather-heat-corridor-line',
        type: 'line',
        source: 'heat-corridor-source',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 3, 20, 8, 34],
          'line-blur': 12,
          'line-opacity': 0.52,
        },
      });

      map.addLayer({
        id: 'weather-heat-halo-circles',
        type: 'circle',
        source: 'checkpoints-source',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 18, 8, 30],
          'circle-color': ['get', 'color'],
          'circle-blur': 0.9,
          'circle-opacity': 0.42,
        },
      });

      // Unselected alternative route lines
      map.addLayer({
        id: 'routes-alt-line',
        type: 'line',
        source: 'routes-source',
        filter: ['!=', ['get', 'isSelected'], true],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 4,
          'line-opacity': 0.65,
        },
      });

      // Recommended route outer highlight ring (always visible even when inspecting another route)
      map.addLayer({
        id: 'routes-recommended-glow',
        type: 'line',
        source: 'routes-source',
        filter: ['==', ['get', 'isRecommended'], true],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#14B8A6',
          'line-width': 11,
          'line-opacity': 0.28,
        },
      });

      // Selected route dark casing + vivid line
      map.addLayer({
        id: 'routes-selected-casing',
        type: 'line',
        source: 'routes-source',
        filter: ['==', ['get', 'isSelected'], true],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#0B1426',
          'line-width': 8.5,
          'line-opacity': 0.35,
        },
      });

      map.addLayer({
        id: 'routes-selected-line',
        type: 'line',
        source: 'routes-source',
        filter: ['==', ['get', 'isSelected'], true],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 5.5,
          'line-opacity': 0.98,
        },
      });

      // Checkpoint markers
      map.addLayer({
        id: 'checkpoint-circles',
        type: 'circle',
        source: 'checkpoints-source',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 5, 8, 8],
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#FFFFFF',
        },
      });

      // Click any alternative route line on the map to select it
      map.on('click', 'routes-alt-line', (e) => {
        const id = e.features?.[0]?.properties?.id as string | undefined;
        if (id) setSelectedRouteId(id);
      });
      map.on('mouseenter', 'routes-alt-line', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'routes-alt-line', () => {
        map.getCanvas().style.cursor = '';
      });

      // Click popup for checkpoints
      map.on('click', 'checkpoint-circles', (e) => {
        const feat = e.features?.[0];
        if (!feat || feat.geometry.type !== 'Point') return;
        const props = feat.properties || {};
        const coords = feat.geometry.coordinates as [number, number];

        popupRef.current?.remove();
        popupRef.current = new mapboxgl.Popup({ offset: 12 })
          .setLngLat(coords)
          .setHTML(
            `
            <div style="font-family: Inter, sans-serif; min-width: 190px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
                <strong style="font-size:12px;color:#0F172A;">Mile ${props.mile}</strong>
                <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:${props.color}20;color:${props.color};">${props.risk_level}</span>
              </div>
              <div style="font-size:11px;color:#475569;margin-bottom:6px;">${props.condition} • ${props.temperature_f}</div>
              <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;font-size:11px;color:#0F172A;">
                <div><span style="color:#64748B;display:block;font-size:10px;">Wind</span><strong>${props.wind_mph}</strong></div>
                <div><span style="color:#64748B;display:block;font-size:10px;">Rain</span><strong>${props.rain_in_hr}</strong></div>
                <div><span style="color:#64748B;display:block;font-size:10px;">Snow</span><strong>${props.snow_in_hr}</strong></div>
              </div>
            </div>
            `
          )
          .addTo(map);
      });

      map.on('mouseenter', 'checkpoint-circles', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'checkpoint-circles', () => {
        map.getCanvas().style.cursor = '';
      });

      setMapReady(true);
    });

    mapRef.current = map;
    return () => {
      popupRef.current?.remove();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [setSelectedRouteId]);

  // Sync GeoJSON sources when routes or slider change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const routesSrc = map.getSource('routes-source') as mapboxgl.GeoJSONSource | undefined;
    routesSrc?.setData(routesGeoJson);

    const heatSrc = map.getSource('heat-corridor-source') as mapboxgl.GeoJSONSource | undefined;
    heatSrc?.setData(heatCorridorGeoJson);

    const cpSrc = map.getSource('checkpoints-source') as mapboxgl.GeoJSONSource | undefined;
    cpSrc?.setData(checkpointsGeoJson);
  }, [mapReady, routesGeoJson, heatCorridorGeoJson, checkpointsGeoJson]);

  // Fit bounds when a new plan loads
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !plan || plan.routes.length === 0) return;

    const bounds = new mapboxgl.LngLatBounds();
    let hasCoords = false;
    plan.routes.forEach((route) => {
      route.geometry.coordinates.forEach(([lon, lat]) => {
        bounds.extend([lon, lat]);
        hasCoords = true;
      });
    });

    if (hasCoords) {
      map.fitBounds(bounds, { padding: 55, duration: 750 });
    }
  }, [mapReady, plan]);

  // Toggle Heatmap & Marker layer visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const heatVis = showHeatmap ? 'visible' : 'none';
    if (map.getLayer('weather-heat-corridor-line')) {
      map.setLayoutProperty('weather-heat-corridor-line', 'visibility', heatVis);
    }
    if (map.getLayer('weather-heat-halo-circles')) {
      map.setLayoutProperty('weather-heat-halo-circles', 'visibility', heatVis);
    }
    if (map.getLayer('checkpoint-circles')) {
      map.setLayoutProperty(
        'checkpoint-circles',
        'visibility',
        showMarkers ? 'visible' : 'none'
      );
    }
  }, [mapReady, showHeatmap, showMarkers]);

  const activeSampleTime = useMemo(() => {
    const firstCp = selectedRoute?.checkpoints?.[0];
    if (!firstCp) return null;
    const fc = getCheckpointForecastAtOffset(firstCp, forecastOffsetHours);
    return fc.forecast_time || firstCp.estimated_arrival;
  }, [selectedRoute, forecastOffsetHours]);

  return (
    <div className="rounded-2xl bg-white border border-slate-200/80 shadow-sm overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200/80 bg-slate-50/60">
        <div className="flex items-center gap-2.5">
          <MapIcon className="h-4.5 w-4.5 text-teal-600" />
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              Interactive Corridor Map & Weather Heatmap
            </h3>
            <p className="text-[11px] text-slate-500">
              {plan
                ? `Showing ${plan.routes.length} routes • Inspecting ${selectedRoute?.name ?? ''} (${selectedRoute?.checkpoint_count ?? 0} checkpoints)`
                : 'Enter an origin and destination above to plot routes and weather hazards'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {plan && (
            <div className="flex items-center gap-1 rounded-xl bg-white border border-slate-200 p-1">
              {plan.routes.map((r) => {
                const isSel = r.id === selectedRoute?.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRouteId(r.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                      isSel
                        ? 'bg-[#0B1426] text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: r.color }}
                    />
                    {r.name}
                    {r.is_recommended && (
                      <span className="text-[10px] text-teal-400 font-bold">★</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowHeatmap((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              showHeatmap
                ? 'bg-teal-50 border-teal-200 text-teal-800'
                : 'bg-white border-slate-200 text-slate-600'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            Heatmap
          </button>

          <button
            type="button"
            onClick={() => setShowMarkers((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              showMarkers
                ? 'bg-teal-50 border-teal-200 text-teal-800'
                : 'bg-white border-slate-200 text-slate-600'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Markers
          </button>
        </div>
      </div>

      {/* Map Viewport */}
      <div className="relative h-[400px] sm:h-[440px] w-full bg-slate-100">
        {HAS_VALID_TOKEN && !mapError ? (
          <div ref={mapContainerRef} className="h-full w-full" />
        ) : (
          <FallbackCorridorCanvas
            planRoutes={plan?.routes ?? []}
            selectedRouteId={selectedRoute?.id ?? null}
            onSelectRoute={setSelectedRouteId}
            forecastOffsetHours={forecastOffsetHours}
            showHeatmap={showHeatmap}
            showMarkers={showMarkers}
            errorMessage={mapError}
          />
        )}

        {/* Map Legend Overlay */}
        <div className="absolute bottom-3 left-3 z-10 rounded-xl bg-white/95 backdrop-blur-sm border border-slate-200 px-3 py-2 shadow-md">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
            Weather Risk Scale
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {LEGEND_ITEMS.map((item) => (
              <div
                key={item.level}
                className="flex items-center gap-1 text-[11px] font-medium text-slate-700"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                {item.level}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 0-48 Hour Forecast Heatmap Slider */}
      <div className="px-5 py-4 border-t border-slate-200/80 bg-slate-50/70">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-lg bg-[#0B1426] px-2.5 py-1 text-xs font-bold text-teal-300 tabular-nums">
              +{forecastOffsetHours}h Forecast
            </span>
            <span className="text-xs font-medium text-slate-600">
              {forecastOffsetHours === 0
                ? 'Checkpoint Arrival Window (Baseline)'
                : `Shifted +${forecastOffsetHours} hours along trip corridor`}
              {activeSampleTime ? ` • ${formatLocalTime(activeSampleTime)}` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!plan}
              onClick={() => setIsPlaying((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? 'Pause' : 'Play 48h'}
            </button>
            <button
              type="button"
              disabled={!plan || forecastOffsetHours === 0}
              onClick={() => {
                setIsPlaying(false);
                setForecastOffsetHours(0);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[11px] font-semibold text-slate-500 tabular-nums">0h</span>
          <input
            type="range"
            min={0}
            max={48}
            step={1}
            disabled={!plan}
            value={forecastOffsetHours}
            onChange={(e) => {
              setIsPlaying(false);
              setForecastOffsetHours(Number(e.target.value));
            }}
            aria-label="0 to 48 hour forecast slider"
            className="w-full accent-teal-600 cursor-pointer disabled:opacity-40"
          />
          <span className="text-[11px] font-semibold text-slate-500 tabular-nums">48h</span>
        </div>
      </div>
    </div>
  );
};

interface FallbackProps {
  planRoutes: NonNullable<ReturnType<typeof useRoutePlanner>['plan']>['routes'];
  selectedRouteId: string | null;
  onSelectRoute: (id: string) => void;
  forecastOffsetHours: number;
  showHeatmap: boolean;
  showMarkers: boolean;
  errorMessage: string | null;
}

const FallbackCorridorCanvas: React.FC<FallbackProps> = ({
  planRoutes,
  selectedRouteId,
  onSelectRoute,
  forecastOffsetHours,
  showHeatmap,
  showMarkers,
  errorMessage,
}) => {
  const allPoints = planRoutes.flatMap((r) => r.geometry.coordinates);
  const selected = planRoutes.find((r) => r.id === selectedRouteId) ?? planRoutes[0];

  let minLon = -125;
  let maxLon = -67;
  let minLat = 25;
  let maxLat = 49;

  if (allPoints.length > 0) {
    minLon = Math.min(...allPoints.map((p) => p[0]));
    maxLon = Math.max(...allPoints.map((p) => p[0]));
    minLat = Math.min(...allPoints.map((p) => p[1]));
    maxLat = Math.max(...allPoints.map((p) => p[1]));
    const padLon = Math.max(0.4, (maxLon - minLon) * 0.15);
    const padLat = Math.max(0.4, (maxLat - minLat) * 0.15);
    minLon -= padLon;
    maxLon += padLon;
    minLat -= padLat;
    maxLat += padLat;
  }

  const project = (lon: number, lat: number): [number, number] => {
    const x = ((lon - minLon) / (maxLon - minLon || 1)) * 760 + 20;
    const y = 360 - ((lat - minLat) / (maxLat - minLat || 1)) * 320 + 20;
    return [x, y];
  };

  return (
    <div className="relative h-full w-full bg-gradient-to-br from-slate-900 via-[#0B1426] to-slate-900 flex flex-col items-center justify-center p-4">
      <div className="absolute top-3 left-3 right-3 z-10 rounded-xl bg-amber-50/95 border border-amber-200 px-3.5 py-2 text-xs text-amber-900 flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
        <span>
          {errorMessage || (
            MAPBOX_PUBLIC_TOKEN &&
            MAPBOX_PUBLIC_TOKEN !== 'your_mapbox_public_token_here' &&
            !MAPBOX_PUBLIC_TOKEN.startsWith('pk.') ? (
              <>
                <strong>Invalid Mapbox Public Token Format:</strong>{' '}
                <code className="font-mono bg-amber-100 px-1 rounded">VITE_MAPBOX_ACCESS_TOKEN</code>{' '}
                must be a Mapbox public token starting with{' '}
                <code className="font-mono bg-amber-100 px-1 rounded">pk.</code>.
              </>
            ) : (
              <>
                <strong>Mapbox GL JS Token Needed:</strong> Set{' '}
                <code className="font-mono bg-amber-100 px-1 rounded">VITE_MAPBOX_ACCESS_TOKEN</code>{' '}
                in <code className="font-mono bg-amber-100 px-1 rounded">frontend/.env</code> (or
                Vercel Production Environment Variables and redeploy) to enable live Mapbox vector
                tiles.
              </>
            )
          )}
        </span>
      </div>

      {planRoutes.length > 0 ? (
        <svg viewBox="0 0 800 400" className="w-full h-full">
          {/* Corridor Heatmap Glow Segments */}
          {showHeatmap &&
            selected &&
            selected.checkpoints.slice(0, -1).map((cp, idx) => {
              const next = selected.checkpoints[idx + 1];
              const [x1, y1] = project(cp.lon, cp.lat);
              const [x2, y2] = project(next.lon, next.lat);
              const fcA = getCheckpointForecastAtOffset(cp, forecastOffsetHours);
              const fcB = getCheckpointForecastAtOffset(next, forecastOffsetHours);
              const worst = (fcA.risk_score ?? 0) >= (fcB.risk_score ?? 0) ? fcA : fcB;
              const stroke = RISK_COLORS[worst.risk_level]?.hex ?? RISK_COLORS.Unavailable.hex;
              return (
                <line
                  key={`heat-${cp.index}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={stroke}
                  strokeWidth={18}
                  strokeOpacity={0.35}
                  strokeLinecap="round"
                />
              );
            })}

          {/* Route Polylines */}
          {planRoutes.map((r) => {
            const pts = r.geometry.coordinates
              .map(([lon, lat]) => project(lon, lat).join(','))
              .join(' ');
            const isSel = r.id === selected?.id;
            return (
              <polyline
                key={r.id}
                fill="none"
                stroke={r.color}
                strokeWidth={isSel ? 5 : 3}
                strokeOpacity={isSel ? 1 : 0.45}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="cursor-pointer"
                onClick={() => onSelectRoute(r.id)}
                points={pts}
              />
            );
          })}

          {/* Checkpoint Heat Halos & Markers */}
          {selected?.checkpoints.map((cp) => {
            const [cx, cy] = project(cp.lon, cp.lat);
            const fc = getCheckpointForecastAtOffset(cp, forecastOffsetHours);
            const fill = RISK_COLORS[fc.risk_level]?.hex ?? RISK_COLORS.Low.hex;
            return (
              <g key={cp.index}>
                {showHeatmap && <circle cx={cx} cy={cy} r={14} fill={fill} fillOpacity={0.28} />}
                {showMarkers && (
                  <circle cx={cx} cy={cy} r={5} fill={fill} stroke="#fff" strokeWidth={1.5} />
                )}
              </g>
            );
          })}
        </svg>
      ) : (
        <div className="text-center text-slate-300 max-w-md mt-8">
          <MapIcon className="h-10 w-10 text-teal-400 mx-auto mb-2 opacity-80" />
          <p className="text-sm font-semibold text-white">Interactive Corridor Viewport</p>
          <p className="text-xs text-slate-400 mt-1">
            Add your Mapbox public token to render full interactive road maps, and plan a route to
            see checkpoints and weather heatmaps.
          </p>
        </div>
      )}
    </div>
  );
};
