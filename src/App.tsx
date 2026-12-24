import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { AuthPage } from './pages/AuthPage';
import { CitizenDashboardPage } from './pages/CitizenDashboardPage';
import { EmergencySosPage } from './pages/EmergencySosPage';
import { GuardianDashboardPage } from './pages/GuardianDashboardPage';
import { HelplinesPage } from './pages/HelplinesPage';
import { LandingPage } from './pages/LandingPage';
import { MyReportsPage } from './pages/MyReportsPage';
import { OfficialDashboardPage } from './pages/OfficialDashboardPage';
import { ReportIncidentPage } from './pages/ReportIncidentPage';
import { SafetyMapPage } from './pages/SafetyMapPage';

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<AuthPage />} />
            <Route path="/map" element={<SafetyMapPage />} />
            <Route path="/helplines" element={<HelplinesPage />} />

            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <CitizenDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/sos"
              element={
                <ProtectedRoute>
                  <EmergencySosPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/guardian"
              element={
                <ProtectedRoute>
                  <GuardianDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/report"
              element={
                <ProtectedRoute>
                  <ReportIncidentPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/my-reports"
              element={
                <ProtectedRoute>
                  <MyReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/official"
              element={
                <ProtectedRoute>
                  <OfficialDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
