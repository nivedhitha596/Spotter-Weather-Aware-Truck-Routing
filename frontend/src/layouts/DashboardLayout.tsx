import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  CloudLightning,
  History,
  LayoutDashboard,
  Menu,
  Navigation,
  Route,
  Settings,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { useRoutePlanner } from '../hooks/useRoutePlanner';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/planner', label: 'Route Planner', icon: Route },
  { to: '/weather', label: 'Weather Analysis', icon: CloudLightning },
  { to: '/history', label: 'Route History', icon: History },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export const DashboardLayout: React.FC = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { health, plan } = useRoutePlanner();

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav className="mt-6 space-y-1.5 px-3">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150 ${
                isActive
                  ? 'bg-teal-500/15 text-teal-300 shadow-sm ring-1 ring-teal-400/30'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`
            }
          >
            <Icon className="h-4.5 w-4.5 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0B1426] text-white border-r border-slate-800/80 z-30">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-800/80">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-teal-600 text-slate-950 shadow-lg shadow-teal-500/20">
            <Navigation className="h-5 w-5" />
          </div>
          <div>
            <div className="font-display text-lg font-bold tracking-tight text-white">
              SPOTTER
            </div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-teal-400">
              Weather Freight OS
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-2">{renderNavLinks()}</div>

        <div className="m-3 rounded-xl bg-slate-900/90 border border-slate-800 p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 font-medium">API Telemetry</span>
            <span
              className={`inline-flex items-center gap-1.5 font-semibold ${
                health?.status === 'ok' ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  health?.status === 'ok' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              {health?.status === 'ok' ? 'Online' : 'Checking'}
            </span>
          </div>
          <div className="mt-2.5 space-y-1 text-[11px] text-slate-400">
            <div className="flex items-center justify-between">
              <span>Mapbox Engine</span>
              <span
                className={
                  health?.mapbox_configured
                    ? 'text-teal-300'
                    : health
                      ? 'text-amber-300'
                      : 'text-slate-400'
                }
              >
                {health ? (health.mapbox_configured ? 'Ready' : 'Token Needed') : 'Backend Offline'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Open-Meteo Feed</span>
              <span className="text-teal-300">Connected</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative flex w-72 max-w-[80vw] flex-col h-full bg-[#0B1426] text-white shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-teal-600 text-slate-950">
                  <Navigation className="h-4.5 w-4.5" />
                </div>
                <span className="font-display text-base font-bold">SPOTTER</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {renderNavLinks(() => setMobileOpen(false))}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="flex items-center justify-between gap-4 max-w-[1440px] mx-auto">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Truck className="h-4 w-4 text-teal-600 shrink-0 hidden sm:block" />
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {plan
                      ? `${plan.origin.label} → ${plan.destination.label}`
                      : 'Spotter Weather-Aware Truck Dispatch'}
                  </p>
                </div>
                <p className="text-xs text-slate-500 truncate">
                  {plan
                    ? `Load ${plan.load_weight_lbs.toLocaleString()} lb • ${plan.checkpoint_interval_miles}-mi checkpoints • Recommended: ${plan.recommendation.recommended_route_name}`
                    : 'Real-time Mapbox corridors, Open-Meteo forecasts & load-adjusted safety scoring'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 border border-slate-200">
                <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
                Load Risk Rules Active
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
