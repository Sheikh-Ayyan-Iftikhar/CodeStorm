import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { AlertTriangle, List, Map as MapIcon, Navigation, PlusCircle } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SafetyMapView } from '../components/SafetyMapView';
import { IncidentStatusText, SeverityText } from '../components/StatusLabels';
import { useAuth } from '../context/AuthContext';
import { db, formatTimestamp, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  COMMUNITY_DISCLAIMER,
  DEFAULT_MAP_CENTER,
  INCIDENT_CATEGORIES,
  INCIDENT_STATUSES,
  type IncidentCategory,
  type IncidentReport,
  type IncidentStatus,
} from '../types/mehfooz';

export function SafetyMapPage() {
  const { user, authReady } = useAuth();
  const [reports, setReports] = useState<IncidentReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [selectedCategory, setSelectedCategory] = useState<IncidentCategory | 'All'>('All');
  const [selectedStatus, setSelectedStatus] = useState<IncidentStatus | 'All'>('All');
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [mapCenter, setMapCenter] = useState<[number, number]>(DEFAULT_MAP_CENTER);
  const [geoMsg, setGeoMsg] = useState('');

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'incident_reports'),
      where('status', 'in', INCIDENT_STATUSES),
      limit(100),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<IncidentReport, 'id'>),
        }));
        items.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setReports(items);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'incident_reports');
      },
    );
    return unsub;
  }, [authReady, user]);

  const filtered = useMemo(() => {
    return reports.filter((r) => {
      if (selectedCategory !== 'All' && r.category !== selectedCategory) return false;
      if (selectedStatus !== 'All' && r.status !== selectedStatus) return false;
      return true;
    });
  }, [reports, selectedCategory, selectedStatus]);

  const withoutPinCount = useMemo(
    () => filtered.filter((r) => r.lat == null || r.lng == null).length,
    [filtered],
  );

  const indicators = useMemo(() => {
    const openCount = reports.filter((r) => r.status === 'New' || r.status === 'Under Review').length;
    const highCount = reports.filter((r) => r.severity === 'high').length;
    const areaCounts: Record<string, number> = {};
    for (const r of reports) {
      areaCounts[r.area] = (areaCounts[r.area] || 0) + 1;
    }
    const topArea =
      Object.entries(areaCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'No reports yet';
    return { total: reports.length, openCount, highCount, topArea };
  }, [reports]);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setGeoMsg('Geolocation is not supported in this browser.');
      return;
    }
    setGeoMsg('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setUserLocation(coords);
        setMapCenter(coords);
        setGeoMsg('Map centered on your current location.');
      },
      () => {
        setGeoMsg('Location permission unavailable. Showing default map area.');
      },
      { timeout: 8000 },
    );
  };

  const content = (
    <>
      {/* Required Community Safety Disclaimer */}
      <div className="mb-5 bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
        <p className="text-xs sm:text-sm text-amber-950">{COMMUNITY_DISCLAIMER}</p>
      </div>

      {/* Community Indicators */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Submitted Reports</p>
          <p className="text-xl font-bold text-[#0F203D] tabular-nums mt-0.5">{indicators.total}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Open (New / Under Review)</p>
          <p className="text-xl font-bold text-[#B45309] tabular-nums mt-0.5">
            {indicators.openCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">High Severity Reports</p>
          <p className="text-xl font-bold text-[#C81E1E] tabular-nums mt-0.5">
            {indicators.highCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Most Reported Area</p>
          <p className="text-sm font-bold text-[#0F203D] mt-1 truncate">{indicators.topArea}</p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 mb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by category"
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value as IncidentCategory | 'All')}
            className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium bg-white text-slate-800"
          >
            <option value="All">All categories</option>
            {INCIDENT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value as IncidentStatus | 'All')}
            className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium bg-white text-slate-800"
          >
            <option value="All">All statuses</option>
            {INCIDENT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleLocateMe}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-[#0F203D]"
          >
            <Navigation className="w-3.5 h-3.5" />
            My Location
          </button>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'map' ? 'bg-white text-[#0F203D] shadow-sm' : 'text-slate-600'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              Map
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'list' ? 'bg-white text-[#0F203D] shadow-sm' : 'text-slate-600'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              List
            </button>
          </div>

          <Link
            to="/report"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F203D] hover:bg-[#17305A] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Report Incident
          </Link>
        </div>
      </div>

      {geoMsg ? <p className="text-xs text-slate-600 mb-3">{geoMsg}</p> : null}

      {!user ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <h2 className="text-lg font-bold text-[#0F203D] mb-2">
            Sign in to view community incident reports
          </h2>
          <p className="text-sm text-slate-600 mb-5">
            Community incident markers are stored securely in Cloud Firestore and visible to signed-in
            Mehfooz members.
          </p>
          <Link
            to="/login"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F203D] text-white text-sm font-semibold rounded-lg"
          >
            Sign in
          </Link>
        </div>
      ) : loading ? (
        <div className="h-[460px] bg-white border border-slate-200 rounded-xl flex items-center justify-center text-sm text-slate-500">
          Loading community map data…
        </div>
      ) : viewMode === 'map' ? (
        <div className="space-y-3">
          <SafetyMapView
            center={mapCenter}
            reports={filtered}
            userLocation={userLocation}
            heightClassName="h-[480px]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Interactive map powered by OpenStreetMap &amp; Leaflet (no Google Maps API key required).
            </span>
            <span>
              Showing <strong className="tabular-nums text-slate-800">{filtered.length}</strong>{' '}
              {filtered.length === 1 ? 'report' : 'reports'}
              {withoutPinCount > 0 ? (
                <>
                  {' '}
                  · <strong className="tabular-nums text-slate-800">{withoutPinCount}</strong>{' '}
                  without map pin (view in List)
                </>
              ) : null}
            </span>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-slate-700">No matching reports found</p>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                Submit a real test incident to see it appear on both the list and the live map.
              </p>
              <Link
                to="/report"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F203D] text-white text-xs font-semibold rounded-lg"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Report Incident
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((rep) => (
                <div key={rep.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[#0F203D]">{rep.title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {rep.category} · {rep.area} · {rep.locationText} ·{' '}
                      <span className="tabular-nums">{formatTimestamp(rep.createdAt)}</span>
                      {rep.lat == null || rep.lng == null ? ' · Coordinates unavailable' : ''}
                    </p>
                    <p className="text-sm text-slate-700 mt-2 max-w-2xl">{rep.description}</p>
                    {rep.officialNote ? (
                      <p className="text-xs text-[#0F203D] mt-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                        <span className="font-semibold">Official note:</span> {rep.officialNote}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex sm:flex-col items-start sm:items-end gap-2 shrink-0">
                    <IncidentStatusText status={rep.status} />
                    <SeverityText severity={rep.severity} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F5F7FA]">
        <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
          <Link to="/" className="font-display font-bold text-lg text-[#0F203D]">
            Mehfooz
          </Link>
          <Link
            to="/login"
            className="px-4 py-2 bg-[#0F203D] text-white text-xs font-semibold rounded-lg"
          >
            Sign in
          </Link>
        </header>
        <main className="max-w-[1200px] mx-auto px-6 py-8">
          <h1 className="text-2xl font-bold text-[#0F203D] mb-5">Community Safety Map</h1>
          {content}
        </main>
      </div>
    );
  }

  return (
    <AppShell title="Safety Map" breadcrumb="Mehfooz / Safety Map">
      {content}
    </AppShell>
  );
}
