import React, { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin } from 'lucide-react';
import { spotterApi } from '../services/api';
import type { Coordinates, GeocodeResult } from '../types/routing';

interface LocationAutocompleteProps {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string, coords?: Coordinates) => void;
  error?: string;
}

export const LocationAutocomplete: React.FC<LocationAutocompleteProps> = ({
  id,
  label,
  placeholder,
  value,
  onChange,
  error,
}) => {
  const [suggestions, setSuggestions] = useState<GeocodeResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const skipNextFetchRef = useRef(false);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setIsOpen(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      setIsLoading(true);
      try {
        const res = await spotterApi.geocode(trimmed);
        setSuggestions(res.results || []);
        setIsOpen((res.results || []).length > 0);
      } catch {
        setSuggestions([]);
      } finally {
        setIsLoading(false);
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [value]);

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={id} className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
        {label}
      </label>
      <div className="relative">
        <MapPin className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value, undefined)}
          onFocus={() => {
            if (suggestions.length > 0) setIsOpen(true);
          }}
          placeholder={placeholder}
          autoComplete="off"
          className={`w-full rounded-xl border bg-white pl-9 pr-9 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition ${
            error
              ? 'border-red-300 focus:border-red-500 focus:ring-red-500/20'
              : 'border-slate-200 focus:border-teal-500 focus:ring-teal-500/20'
          }`}
        />
        {isLoading && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-teal-600" />
        )}
      </div>

      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}

      {isOpen && suggestions.length > 0 && (
        <ul className="absolute z-40 mt-1.5 w-full rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl max-h-60 overflow-auto">
          {suggestions.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  skipNextFetchRef.current = true;
                  onChange(item.place_name, { lat: item.lat, lon: item.lon });
                  setIsOpen(false);
                }}
                className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-sm hover:bg-teal-50 transition-colors"
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 truncate">{item.name}</div>
                  <div className="text-xs text-slate-500 truncate">{item.place_name}</div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
