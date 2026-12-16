import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RoutePlannerProvider } from './hooks/useRoutePlanner';
import { DashboardLayout } from './layouts/DashboardLayout';
import { DashboardPage } from './pages/DashboardPage';
import { RouteHistoryPage } from './pages/RouteHistoryPage';
import { RoutePlannerPage } from './pages/RoutePlannerPage';
import { SettingsPage } from './pages/SettingsPage';
import { WeatherAnalysisPage } from './pages/WeatherAnalysisPage';

export const App: React.FC = () => {
  return (
    <RoutePlannerProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<DashboardLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/planner" element={<RoutePlannerPage />} />
            <Route path="/weather" element={<WeatherAnalysisPage />} />
            <Route path="/history" element={<RouteHistoryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </RoutePlannerProvider>
  );
};

export default App;
