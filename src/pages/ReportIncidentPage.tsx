import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { addDoc, collection, serverTimestamp, waitForPendingWrites } from 'firebase/firestore';
import { AlertCircle, MapPin, Navigation } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SafetyMapView } from '../components/SafetyMapView';
import { useAuth } from '../context/AuthContext';
import { db, safeClamp } from '../lib/firebase';
import {
  COMMUNITY_DISCLAIMER,
  DEFAULT_MAP_CENTER,
  FIELD_LIMITS,
  INCIDENT_CATEGORIES,
  type IncidentCategory,
  type IncidentSeverity,
  type LocationSource,
} from '../types/mehfooz';

const SERVER_CONFIRM_TIMEOUT_MS = 10000;

function parseOptionalCoords(
  latStr: string,
  lngStr: string,
): { valid: true; lat: number | null; lng: number | null } | { valid: false; error: string } {
  const lt = latStr.trim();
  const lg = lngStr.trim();
  if (!lt && !lg) return { valid: true, lat: null, lng: null };
  if (!lt || !lg) {
    return { valid: false, error: 'Enter both latitude and longitude, or leave both blank.' };
  }
  const latNum = Number(lt);
  const lngNum = Number(lg);
  if (
    !Number.isFinite(latNum) ||
    !Number.isFinite(lngNum) ||
    latNum < -90 ||
    latNum > 90 ||
    lngNum < -180 ||
    lngNum > 180
  ) {
    return {
      valid: false,
      error: 'Latitude must be between -90 and 90, and longitude between -180 and 180.',
    };
  }
  return {
    valid: true,
    lat: Number(latNum.toFixed(6)),
    lng: Number(lngNum.toFixed(6)),
  };
}

export function ReportIncidentPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  const [category, setCategory] = useState<IncidentCategory>('Snatching / Robbery');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [area, setArea] = useState(profile?.area || '');
  const [locationText, setLocationText] = useState('');
  const [severity, setSeverity] = useState<IncidentSeverity>('high');
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [locationSource, setLocationSource] = useState<LocationSource>('unavailable');
  const [locating, setLocating] = useState(false);
  const [locMsg, setLocMsg] = useState(
    'Optional: click the map or use GPS to attach a pin. No default coordinates are sent.',
  );
  const [submitting, setSubmitting] = useState(false);
  const [pendingMsg, setPendingMsg] = useState('');
  const [error, setError] = useState('');

  const gpsReqIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const parsedCoords = parseOptionalCoords(latInput, lngInput);
  const activePin: [number, number] | null =
    parsedCoords.valid && parsedCoords.lat !== null && parsedCoords.lng !== null
      ? [parsedCoords.lat, parsedCoords.lng]
      : null;

  const handleUseGps = () => {
    const reqId = ++gpsReqIdRef.current;
    // Clear any prior pin (and auto-filled GPS text) so stale coordinates are never attached.
    if (locationSource === 'gps') {
      setLocationText('');
    }
    setLatInput('');
    setLngInput('');
    setLocationSource('unavailable');

    if (!navigator.geolocation) {
      setLocating(false);
      setLocMsg('Geolocation is unavailable. Click on the map or submit without coordinates.');
      return;
    }

    setLocating(true);
    setLocMsg('Requesting your current location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!mountedRef.current || gpsReqIdRef.current !== reqId) return;
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        setLatInput(String(nextLat));
        setLngInput(String(nextLng));
        setLocationSource('gps');
        setLocationText((prev) =>
          prev.trim() ? prev : `Near (${nextLat.toFixed(4)}, ${nextLng.toFixed(4)})`,
        );
        setLocMsg(`GPS pin attached (${nextLat.toFixed(4)}, ${nextLng.toFixed(4)}).`);
        setLocating(false);
      },
      () => {
        if (!mountedRef.current || gpsReqIdRef.current !== reqId) return;
        setLatInput('');
        setLngInput('');
        setLocationSource('unavailable');
        setLocMsg(
          'Permission denied or location unavailable. Click the map to place a pin or submit without coordinates.',
        );
        setLocating(false);
      },
      { timeout: 8000, maximumAge: 0 },
    );
  };

  const resetLocationState = () => {
    gpsReqIdRef.current += 1;
    setLocating(false);
    setLocationText('');
    setLatInput('');
    setLngInput('');
    setLocationSource('unavailable');
    setLocMsg('Optional: click the map or use GPS to attach a pin. No default coordinates are sent.');
  };

  const handleClearPin = () => {
    gpsReqIdRef.current += 1;
    setLocating(false);
    setLatInput('');
    setLngInput('');
    setLocationSource(locationText.trim() ? 'manual' : 'unavailable');
    setLocMsg('Pin cleared. Report will be submitted without coordinates.');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !profile || locating) return;
    setError('');
    setPendingMsg('');

    if (title.trim().length < 3 || description.trim().length < 5) {
      setError('Please enter a descriptive title and at least a short description.');
      return;
    }
    if (area.trim().length < 2 || locationText.trim().length < 2) {
      setError('Please provide both neighborhood/area and a specific landmark or street.');
      return;
    }

    const coords = parseOptionalCoords(latInput, lngInput);
    if (!coords.valid) {
      setError(coords.error);
      return;
    }

    const hasCoords = coords.lat !== null && coords.lng !== null;
    const finalSource: LocationSource =
      locationSource === 'gps' && hasCoords
        ? 'gps'
        : hasCoords
          ? 'manual'
          : 'unavailable';

    setSubmitting(true);

    const writeAndConfirm = addDoc(collection(db, 'incident_reports'), {
      reporterId: user.uid,
      reporterName: safeClamp(profile.displayName, FIELD_LIMITS.displayNameMax),
      category,
      title: safeClamp(title, FIELD_LIMITS.titleMax),
      description: safeClamp(description, FIELD_LIMITS.descriptionMax),
      area: safeClamp(area, FIELD_LIMITS.areaMax),
      locationText: safeClamp(locationText, FIELD_LIMITS.locationTextMax),
      lat: coords.lat,
      lng: coords.lng,
      locationSource: finalSource,
      severity,
      status: 'New',
      officialNote: '',
      isDemoData: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).then(() => waitForPendingWrites(db));

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSubmitting(false);
      resetLocationState();
      setPendingMsg(
        'You appear to be offline. This report has NOT been confirmed by the server yet and is queued locally.',
      );
      writeAndConfirm
        .then(() => {
          if (!mountedRef.current) return;
          navigate('/map');
        })
        .catch((err) => {
          if (!mountedRef.current) return;
          setPendingMsg('');
          setError(err instanceof Error ? err.message : 'Unable to submit report.');
        });
      return;
    }

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const outcome = await Promise.race<'confirmed' | 'timeout'>([
        writeAndConfirm.then(() => 'confirmed' as const),
        new Promise<'timeout'>((resolve) => {
          timeoutId = setTimeout(() => resolve('timeout'), SERVER_CONFIRM_TIMEOUT_MS);
        }),
      ]);
      if (timeoutId) clearTimeout(timeoutId);
      if (!mountedRef.current) return;

      if (outcome === 'confirmed') {
        resetLocationState();
        navigate('/map');
      } else {
        resetLocationState();
        setPendingMsg(
          'Still waiting for server confirmation (connection may be offline or slow). Your report is pending and has NOT been confirmed yet.',
        );
        writeAndConfirm
          .then(() => {
            if (!mountedRef.current) return;
            navigate('/map');
          })
          .catch((err) => {
            if (!mountedRef.current) return;
            setPendingMsg('');
            setError(err instanceof Error ? err.message : 'Unable to submit report.');
          });
      }
    } catch (err) {
      if (timeoutId) clearTimeout(timeoutId);
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  const submitLocationSummary = locating
    ? 'Waiting for GPS…'
    : !parsedCoords.valid
      ? parsedCoords.error
      : activePin
        ? `${locationSource === 'gps' ? 'GPS' : 'Manual'} coordinates attached: ${activePin[0].toFixed(4)}, ${activePin[1].toFixed(4)}`
        : 'No coordinates attached (will be saved as unavailable)';

  return (
    <AppShell title="Report Incident" breadcrumb="Mehfooz / Report Incident">
      <div className="mb-5 text-xs sm:text-sm text-slate-600 bg-white border border-slate-200 rounded-xl p-4">
        {COMMUNITY_DISCLAIMER}
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#0F203D]">Incident Details</h2>

          {error ? (
            <div role="alert" className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-[#9B1C1C]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          ) : null}

          {pendingMsg ? (
            <div role="status" className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-950">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
              <span>{pendingMsg}</span>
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
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setLocationText(nextVal);
                  // Never leave stale GPS coordinates attached when the user manually edits location text.
                  if (locationSource === 'gps') {
                    gpsReqIdRef.current += 1;
                    setLocating(false);
                    setLatInput('');
                    setLngInput('');
                    setLocationSource(nextVal.trim() ? 'manual' : 'unavailable');
                    setLocMsg(
                      'GPS pin cleared because you edited the location text. Place a manual pin if needed.',
                    );
                  } else if (!activePin) {
                    setLocationSource(nextVal.trim() ? 'manual' : 'unavailable');
                  }
                }}
                placeholder="e.g. Near pedestrian bridge"
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500">
            <span className="font-semibold text-slate-700">Pin status:</span> {submitLocationSummary}
          </p>

          <div className="pt-1">
            <button
              type="submit"
              disabled={submitting || locating}
              className="w-full sm:w-auto px-6 py-3 bg-[#0F203D] hover:bg-[#17305A] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {locating
                ? 'Waiting for GPS…'
                : submitting
                  ? 'Submitting Report…'
                  : 'Submit Incident Report'}
            </button>
          </div>
        </div>

        {/* Map Location Picker */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0F203D] flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#C81E1E]" />
              Pin Location on Map (Optional)
            </h2>
            <div className="flex items-center gap-2">
              {latInput || lngInput ? (
                <button
                  type="button"
                  onClick={handleClearPin}
                  className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-600"
                >
                  Clear pin
                </button>
              ) : null}
              <button
                type="button"
                disabled={locating}
                onClick={handleUseGps}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg text-xs font-semibold text-[#0F203D]"
              >
                <Navigation className="w-3.5 h-3.5" />
                {locating ? 'Locating…' : 'Use GPS'}
              </button>
            </div>
          </div>

          <SafetyMapView
            center={activePin ?? DEFAULT_MAP_CENTER}
            pickerCoords={activePin}
            onPickLocation={(newLat, newLng) => {
              gpsReqIdRef.current += 1;
              setLocating(false);
              setLatInput(String(newLat));
              setLngInput(String(newLng));
              setLocationSource('manual');
              setLocMsg(`Manual pin set to ${newLat.toFixed(4)}, ${newLng.toFixed(4)}.`);
            }}
            heightClassName="h-[340px]"
          />

          <p className="text-xs text-slate-600">{locMsg}</p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Latitude (optional)</label>
              <input
                type="number"
                step="0.0001"
                value={latInput}
                placeholder="Unavailable"
                onChange={(e) => {
                  gpsReqIdRef.current += 1;
                  setLocating(false);
                  setLatInput(e.target.value);
                  const hasAny = e.target.value.trim() || lngInput.trim();
                  setLocationSource(hasAny ? 'manual' : 'unavailable');
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Longitude (optional)</label>
              <input
                type="number"
                step="0.0001"
                value={lngInput}
                placeholder="Unavailable"
                onChange={(e) => {
                  gpsReqIdRef.current += 1;
                  setLocating(false);
                  setLngInput(e.target.value);
                  const hasAny = latInput.trim() || e.target.value.trim();
                  setLocationSource(hasAny ? 'manual' : 'unavailable');
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
              />
            </div>
          </div>
        </div>
      </form>
    </AppShell>
  );
}
