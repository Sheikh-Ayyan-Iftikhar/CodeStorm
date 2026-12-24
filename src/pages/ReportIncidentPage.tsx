import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { AlertCircle, MapPin, Navigation } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SafetyMapView } from '../components/SafetyMapView';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType, safeClamp } from '../lib/firebase';
import {
  COMMUNITY_DISCLAIMER,
  DEFAULT_MAP_CENTER,
  FIELD_LIMITS,
  INCIDENT_CATEGORIES,
  type IncidentCategory,
  type IncidentSeverity,
} from '../types/mehfooz';

export function ReportIncidentPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  const [category, setCategory] = useState<IncidentCategory>('Snatching / Robbery');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [area, setArea] = useState(profile?.area || '');
  const [locationText, setLocationText] = useState('');
  const [severity, setSeverity] = useState<IncidentSeverity>('high');
  const [lat, setLat] = useState<number>(DEFAULT_MAP_CENTER[0]);
  const [lng, setLng] = useState<number>(DEFAULT_MAP_CENTER[1]);
  const [locMsg, setLocMsg] = useState('Click anywhere on the map to move the incident pin.');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setLocMsg('Geolocation is unavailable. Click on the map or enter coordinates manually.');
      return;
    }
    setLocMsg('Requesting your current location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        setLat(nextLat);
        setLng(nextLng);
        if (!locationText) setLocationText(`Near (${nextLat.toFixed(4)}, ${nextLng.toFixed(4)})`);
        setLocMsg('GPS pin placed on the map.');
      },
      () => {
        setLocMsg('Permission denied. Click on the map to set the pin manually.');
      },
      { timeout: 8000 },
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;
    setError('');

    if (title.trim().length < 3 || description.trim().length < 5) {
      setError('Please enter a descriptive title and at least a short description.');
      return;
    }
    if (area.trim().length < 2 || locationText.trim().length < 2) {
      setError('Please provide both neighborhood/area and a specific landmark or street.');
      return;
    }

    setSubmitting(true);
    try {
      await addDoc(collection(db, 'incident_reports'), {
        reporterId: user.uid,
        reporterName: safeClamp(profile.displayName, FIELD_LIMITS.displayNameMax),
        category,
        title: safeClamp(title, FIELD_LIMITS.titleMax),
        description: safeClamp(description, FIELD_LIMITS.descriptionMax),
        area: safeClamp(area, FIELD_LIMITS.areaMax),
        locationText: safeClamp(locationText, FIELD_LIMITS.locationTextMax),
        lat: Number.isFinite(lat) ? Math.max(-90, Math.min(90, lat)) : DEFAULT_MAP_CENTER[0],
        lng: Number.isFinite(lng) ? Math.max(-180, Math.min(180, lng)) : DEFAULT_MAP_CENTER[1],
        severity,
        status: 'New',
        officialNote: '',
        isDemoData: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      navigate('/map');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
      handleFirestoreError(err, OperationType.CREATE, 'incident_reports');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell title="Report Incident" breadcrumb="Mehfooz / Report Incident">
      <div className="mb-5 text-xs sm:text-sm text-slate-600 bg-white border border-slate-200 rounded-xl p-4">
        {COMMUNITY_DISCLAIMER}
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#0F203D]">Incident Details</h2>

          {error ? (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-[#9B1C1C]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="rep-category" className="block text-xs font-semibold text-slate-700 mb-1">
                Category
              </label>
              <select
                id="rep-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as IncidentCategory)}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm bg-white"
              >
                {INCIDENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rep-severity" className="block text-xs font-semibold text-slate-700 mb-1">
                Severity
              </label>
              <select
                id="rep-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="rep-title" className="block text-xs font-semibold text-slate-700 mb-1">
              Short title
            </label>
            <input
              id="rep-title"
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Phone snatching near Main Boulevard crossing"
              className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
            />
          </div>

          <div>
            <label htmlFor="rep-desc" className="block text-xs font-semibold text-slate-700 mb-1">
              Description
            </label>
            <textarea
              id="rep-desc"
              rows={4}
              required
              minLength={5}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what happened, approximate time, and any helpful context for neighbors or reviewers."
              className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="rep-area" className="block text-xs font-semibold text-slate-700 mb-1">
                Neighborhood / Area
              </label>
              <input
                id="rep-area"
                type="text"
                required
                maxLength={100}
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="e.g. Gulberg III"
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label htmlFor="rep-loc" className="block text-xs font-semibold text-slate-700 mb-1">
                Landmark / Street
              </label>
              <input
                id="rep-loc"
                type="text"
                required
                maxLength={200}
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                placeholder="e.g. Near pedestrian bridge"
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-6 py-3 bg-[#0F203D] hover:bg-[#17305A] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {submitting ? 'Submitting Report…' : 'Submit Incident Report'}
            </button>
          </div>
        </div>

        {/* Map Location Picker */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0F203D] flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#C81E1E]" />
              Pin Location on Map
            </h2>
            <button
              type="button"
              onClick={handleUseGps}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-[#0F203D]"
            >
              <Navigation className="w-3.5 h-3.5" />
              Use GPS
            </button>
          </div>

          <SafetyMapView
            center={[lat, lng]}
            pickerCoords={[lat, lng]}
            onPickLocation={(newLat, newLng) => {
              setLat(newLat);
              setLng(newLng);
              setLocMsg(`Pin set to ${newLat.toFixed(4)}, ${newLng.toFixed(4)}.`);
            }}
            heightClassName="h-[340px]"
          />

          <p className="text-xs text-slate-600">{locMsg}</p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Latitude</label>
              <input
                type="number"
                step="0.0001"
                value={lat}
                onChange={(e) => setLat(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Longitude</label>
              <input
                type="number"
                step="0.0001"
                value={lng}
                onChange={(e) => setLng(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
              />
            </div>
          </div>
        </div>
      </form>
    </AppShell>
  );
}
