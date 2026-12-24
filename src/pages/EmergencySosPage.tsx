import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Navigation,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SosStatusText } from '../components/StatusLabels';
import { useAuth } from '../context/AuthContext';
import {
  db,
  formatTimestamp,
  handleFirestoreError,
  OperationType,
  safeClamp,
} from '../lib/firebase';
import {
  DEFAULT_MAP_CENTER,
  FIELD_LIMITS,
  SOS_DEMO_NOTICE,
  type EmergencyEvent,
  type GuardianLink,
} from '../types/mehfooz';

export function EmergencySosPage() {
  const { user, profile } = useAuth();
  const [activeLinks, setActiveLinks] = useState<GuardianLink[]>([]);
  const [events, setEvents] = useState<EmergencyEvent[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [locationSource, setLocationSource] = useState<'gps' | 'manual'>('gps');
  const [locationText, setLocationText] = useState('');
  const [lat, setLat] = useState<number>(DEFAULT_MAP_CENTER[0]);
  const [lng, setLng] = useState<number>(DEFAULT_MAP_CENTER[1]);
  const [note, setNote] = useState('');
  const [locStatus, setLocStatus] = useState<string>('');
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    const unsubLinks = onSnapshot(
      query(
        collection(db, 'guardian_links'),
        where('citizenId', '==', user.uid),
        limit(20),
      ),
      (snap) => {
        setActiveLinks(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<GuardianLink, 'id'>) }))
            .filter((l) => l.status === 'active'),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'guardian_links'),
    );

    const unsubEvents = onSnapshot(
      query(
        collection(db, 'emergency_events'),
        where('citizenId', '==', user.uid),
        limit(20),
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<EmergencyEvent, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setEvents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'emergency_events'),
    );

    return () => {
      unsubLinks();
      unsubEvents();
    };
  }, [user]);

  const requestGps = () => {
    if (!navigator.geolocation) {
      setLocationSource('manual');
      setLocStatus('Browser geolocation is unavailable. Enter your location manually below.');
      return;
    }
    setLocating(true);
    setLocStatus('Requesting device location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        setLat(nextLat);
        setLng(nextLng);
        setLocationSource('gps');
        setLocationText(`GPS location (${nextLat.toFixed(4)}, ${nextLng.toFixed(4)})`);
        setLocStatus('GPS coordinates captured successfully.');
        setLocating(false);
      },
      () => {
        setLocationSource('manual');
        setLocStatus(
          'Location permission denied or unavailable. Please enter your landmark or street manually.',
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const openConfirmDialog = () => {
    setError('');
    setConfirmOpen(true);
    if (!locationText) {
      requestGps();
    }
  };

  const handleConfirmSos = async () => {
    if (!user || !profile) return;
    const finalText = locationText.trim() || 'Manual demo location (coordinates attached)';
    setSubmitting(true);
    setError('');
    try {
      const guardianIds = activeLinks.slice(0, 10).map((l) => l.guardianId);
      const eventRef = doc(collection(db, 'emergency_events'));
      const batch = writeBatch(db);

      batch.set(eventRef, {
        citizenId: user.uid,
        citizenName: safeClamp(profile.displayName, FIELD_LIMITS.displayNameMax),
        guardianIds,
        status: 'active',
        lat: Number.isFinite(lat) ? Math.max(-90, Math.min(90, lat)) : DEFAULT_MAP_CENTER[0],
        lng: Number.isFinite(lng) ? Math.max(-180, Math.min(180, lng)) : DEFAULT_MAP_CENTER[1],
        locationSource,
        locationText: safeClamp(finalText, FIELD_LIMITS.sosLocationTextMax),
        note: safeClamp(note, FIELD_LIMITS.sosNoteMax),
        isDemo: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (const link of activeLinks.slice(0, 10)) {
        const notifRef = doc(collection(db, 'notifications'));
        batch.set(notifRef, {
          recipientId: link.guardianId,
          senderId: user.uid,
          senderName: safeClamp(profile.displayName, FIELD_LIMITS.displayNameMax),
          type: 'sos_alert',
          title: `SOS Alert from ${profile.displayName}`,
          body: safeClamp(
            `In-app demo SOS triggered at ${finalText}.${note ? ` Note: ${note}` : ''}`,
            FIELD_LIMITS.notifBodyMax,
          ),
          relatedId: eventRef.id,
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setNote('');
      setConfirmOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send SOS alert.');
      handleFirestoreError(err, OperationType.WRITE, 'emergency_events');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (eventId: string, nextStatus: 'resolved' | 'cancelled') => {
    try {
      await updateDoc(doc(db, 'emergency_events', eventId), {
        status: nextStatus,
        resolvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `emergency_events/${eventId}`);
    }
  };

  // Fallback helper so demo works if user also wants to add note via quick action
  const openEvents = events.filter((e) => e.status === 'active' || e.status === 'acknowledged');

  return (
    <AppShell title="Emergency SOS" breadcrumb="Mehfooz / Emergency SOS">
      {/* Clear Demonstration Notice */}
      <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-amber-950">
          <p className="font-semibold">In-App Demonstration Only</p>
          <p className="mt-0.5">{SOS_DEMO_NOTICE}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Trigger Card */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 text-center">
          <h2 className="text-xl font-bold text-[#0F203D] mb-2">Need Immediate Guardian Alert?</h2>
          <p className="text-sm text-slate-600 mb-6 leading-relaxed">
            Press the SOS button to open the confirmation step, capture your GPS or manual
            location, and notify all active linked guardians in real time.
          </p>

          <button
            type="button"
            onClick={openConfirmDialog}
            className="mx-auto w-44 h-44 rounded-full bg-[#C81E1E] hover:bg-[#9B1C1C] active:scale-[0.98] text-white flex flex-col items-center justify-center gap-2 shadow-lg transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-300"
          >
            <ShieldAlert className="w-11 h-11" />
            <span className="font-display text-2xl font-extrabold tracking-wide">SOS</span>
            <span className="text-[11px] text-red-100 font-medium">Tap to alert</span>
          </button>

          <div className="mt-6 pt-5 border-t border-slate-100 text-left space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#0F203D]" />
                Active linked guardians
              </span>
              <span className="font-mono font-bold text-[#0F203D] tabular-nums">
                {activeLinks.length}
              </span>
            </div>
            {activeLinks.length === 0 ? (
              <p className="text-xs text-[#B45309]">
                No active guardians linked yet. You can still log a demo SOS event, or{' '}
                <Link to="/dashboard" className="underline font-semibold">
                  link a guardian on your dashboard
                </Link>
                .
              </p>
            ) : (
              <p className="text-xs text-slate-500">
                Will notify: {activeLinks.map((l) => l.guardianName).join(', ')}
              </p>
            )}
          </div>
        </section>

        {/* Live Status & Event History */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-[#0F203D] mb-1">Your SOS Event Status</h2>
          <p className="text-xs text-slate-500 mb-5">
            Updates live via Cloud Firestore when a linked guardian acknowledges your alert.
          </p>

          {events.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-200 rounded-lg">
              <CheckCircle2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">No SOS alerts triggered yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Press the SOS button to test the live confirmation and Guardian acknowledgement flow.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {events.map((ev) => {
                const isOpen = ev.status === 'active' || ev.status === 'acknowledged';
                return (
                  <div
                    key={ev.id}
                    className={`rounded-xl border p-4 ${
                      ev.status === 'active'
                        ? 'border-red-200 bg-red-50/40'
                        : ev.status === 'acknowledged'
                          ? 'border-amber-200 bg-amber-50/40'
                          : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                      <SosStatusText status={ev.status} />
                      <span className="text-xs text-slate-500 tabular-nums">
                        {formatTimestamp(ev.createdAt)}
                      </span>
                    </div>

                    <p className="text-sm text-slate-800 flex items-start gap-1.5">
                      <MapPin className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      <span>
                        {ev.locationText} ({ev.locationSource.toUpperCase()} ·{' '}
                        <span className="font-mono text-xs tabular-nums">
                          {ev.lat.toFixed(4)}, {ev.lng.toFixed(4)}
                        </span>
                        )
                      </span>
                    </p>

                    {ev.note ? (
                      <p className="text-xs text-slate-600 mt-1.5">Note: {ev.note}</p>
                    ) : null}

                    {ev.acknowledgedByName ? (
                      <p className="text-xs font-medium text-[#15803D] mt-2">
                        Acknowledged by {ev.acknowledgedByName} · {formatTimestamp(ev.acknowledgedAt)}
                      </p>
                    ) : ev.status === 'active' ? (
                      <p className="text-xs text-slate-600 mt-2">
                        Notified {ev.guardianIds.length}{' '}
                        {ev.guardianIds.length === 1 ? 'guardian' : 'guardians'} — waiting for
                        acknowledgement.
                      </p>
                    ) : null}

                    {isOpen ? (
                      <div className="flex flex-wrap items-center gap-2 mt-4">
                        <button
                          onClick={() => handleUpdateStatus(ev.id, 'resolved')}
                          className="px-3.5 py-2 bg-[#15803D] hover:bg-green-800 text-white text-xs font-semibold rounded-lg transition-colors"
                        >
                          Mark Resolved
                        </button>
                        <button
                          onClick={() => handleUpdateStatus(ev.id, 'cancelled')}
                          className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
                        >
                          Cancel Alert
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          {openEvents.length > 0 ? (
            <p className="text-xs text-slate-500 mt-4">
              Tip: Open a second session signed in as your linked Guardian to acknowledge the active
              alert in real time.
            </p>
          ) : null}
        </section>
      </div>

      {/* Confirmation / Cancellation Dialog */}
      {confirmOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#091326]/65">
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2 className="text-lg font-bold text-[#0F203D]">Confirm SOS Alert (Demo)</h2>
                <p className="text-xs text-slate-600 mt-1">{SOS_DEMO_NOTICE}</p>
              </div>
              <button
                onClick={() => setConfirmOpen(false)}
                aria-label="Cancel dialog"
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">Your Location</label>
                  <button
                    type="button"
                    onClick={requestGps}
                    disabled={locating}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F203D] hover:underline disabled:opacity-60"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    {locating ? 'Locating…' : 'Use GPS Location'}
                  </button>
                </div>
                <input
                  type="text"
                  value={locationText}
                  onChange={(e) => {
                    setLocationText(e.target.value);
                    setLocationSource('manual');
                  }}
                  maxLength={240}
                  placeholder="Enter street, landmark, or area (fallback if GPS unavailable)"
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0F203D]/20"
                />
                {locStatus ? <p className="text-xs text-slate-500 mt-1">{locStatus}</p> : null}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Latitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    value={lat}
                    onChange={(e) => {
                      setLat(Number(e.target.value));
                      setLocationSource('manual');
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Longitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    value={lng}
                    onChange={(e) => {
                      setLng(Number(e.target.value));
                      setLocationSource('manual');
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Optional note for guardians
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Briefly describe what is happening or what help you need…"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0F203D]/20"
                />
              </div>

              {error ? <p className="text-xs text-[#C81E1E]">{error}</p> : null}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 mt-6">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-2.5 border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-semibold rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSos}
                className="px-5 py-2.5 bg-[#C81E1E] hover:bg-[#9B1C1C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg"
              >
                {submitting ? 'Sending Alert…' : 'Confirm & Send SOS Demo'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
