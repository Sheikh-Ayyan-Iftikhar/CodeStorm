import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  MapPin,
  Navigation,
  Phone,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SosStatusText } from '../components/StatusLabels';
import { useAuth } from '../context/AuthContext';
import { useSosEscalation } from '../hooks/useSosEscalation';
import {
  db,
  formatTimestamp,
  formatTimestampWithSeconds,
  handleFirestoreError,
  OperationType,
  safeClamp,
} from '../lib/firebase';
import {
  FIELD_LIMITS,
  MAX_SOS_GUARDIANS,
  SOS_DEMO_NOTICE,
  SOS_ESCALATION_SECONDS,
  type EmergencyEvent,
  type GuardianLink,
  type LocationSource,
} from '../types/mehfooz';

type SosSendState =
  | { status: 'sending'; message: string }
  | { status: 'sent'; message: string; eventId: string }
  | { status: 'pending_offline'; message: string; eventId: string }
  | { status: 'failed'; message: string };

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

function EmergencyCallLinks({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`flex flex-wrap items-center gap-2 ${compact ? 'mt-2' : 'mt-3'}`}>
      <a
        href="tel:15"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#C81E1E] hover:bg-[#9B1C1C] text-white text-xs font-semibold rounded-lg transition-colors"
      >
        <Phone className="w-3.5 h-3.5 shrink-0" />
        Call Police 15
      </a>
      <a
        href="tel:1122"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0F203D] hover:bg-[#17305A] text-white text-xs font-semibold rounded-lg transition-colors"
      >
        <Phone className="w-3.5 h-3.5 shrink-0" />
        Call Rescue 1122
      </a>
    </div>
  );
}

function SosDeliveryTimeline({
  ev,
  isPendingWrite,
  isEscalated,
  remainingSec,
}: {
  ev: EmergencyEvent;
  isPendingWrite: boolean;
  isEscalated: boolean;
  remainingSec: number | null;
}) {
  const sentDone = !isPendingWrite && Boolean(ev.createdAt);
  const deliveredDone = Boolean(ev.deliveredAt);
  const seenDone = Boolean(ev.seenAt);
  const ackDone = ev.status === 'acknowledged' || Boolean(ev.acknowledgedAt);

  const steps = [
    {
      key: 'sent',
      label: 'Sent',
      done: sentDone,
      pending: isPendingWrite,
      detail: sentDone
        ? `Server confirmed · ${formatTimestampWithSeconds(ev.createdAt)}`
        : 'Waiting for server confirmation',
    },
    {
      key: 'delivered',
      label: 'Delivered',
      done: deliveredDone,
      pending: false,
      detail: deliveredDone
        ? `${ev.deliveredByName || 'Guardian'} app received · ${formatTimestampWithSeconds(ev.deliveredAt)}`
        : ev.guardianIds.length === 0
          ? 'No active guardians linked'
          : 'Waiting for guardian app to receive',
    },
    {
      key: 'seen',
      label: 'Seen',
      done: seenDone,
      pending: false,
      detail: seenDone
        ? `Opened by ${ev.seenByName || 'Guardian'} · ${formatTimestampWithSeconds(ev.seenAt)}`
        : 'Waiting for guardian to open alert',
    },
    {
      key: 'acknowledged',
      label: 'Acknowledged',
      done: ackDone,
      pending: false,
      detail: ackDone
        ? `By ${ev.acknowledgedByName || 'Guardian'} · ${formatTimestampWithSeconds(ev.acknowledgedAt)}`
        : isEscalated
          ? 'Unanswered after 60s — escalated'
          : remainingSec !== null
            ? `Waiting (${remainingSec}s until escalation)`
            : 'Waiting for guardian response',
    },
  ];

  return (
    <ol className="mt-3 pt-3 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {steps.map((step) => {
        const icon = step.done ? (
          <Check className="w-3.5 h-3.5 text-white" />
        ) : step.key === 'seen' ? (
          <Eye className="w-3 h-3 text-slate-500" />
        ) : (
          <Clock className="w-3 h-3 text-slate-500" />
        );

        return (
          <li key={step.key} className="flex items-start gap-2.5">
            <span
              className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                step.done
                  ? 'bg-[#15803D]'
                  : step.pending
                    ? 'bg-amber-200 border border-amber-400'
                    : step.key === 'acknowledged' && isEscalated
                      ? 'bg-[#C81E1E] text-white'
                      : 'bg-slate-200'
              }`}
            >
              {step.key === 'acknowledged' && isEscalated && !step.done ? (
                <AlertTriangle className="w-3 h-3 text-white" />
              ) : (
                icon
              )}
            </span>
            <div className="min-w-0">
              <p
                className={`text-xs font-semibold ${
                  step.done
                    ? 'text-[#15803D]'
                    : step.key === 'acknowledged' && isEscalated
                      ? 'text-[#C81E1E]'
                      : 'text-slate-700'
                }`}
              >
                {step.label}
              </p>
              <p className="text-[11px] text-slate-600 tabular-nums">{step.detail}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function EmergencySosPage() {
  const { user, profile } = useAuth();
  const [activeLinks, setActiveLinks] = useState<GuardianLink[]>([]);
  const [events, setEvents] = useState<EmergencyEvent[]>([]);
  const [pendingEventIds, setPendingEventIds] = useState<Set<string>>(() => new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [locationSource, setLocationSource] = useState<LocationSource>('unavailable');
  const [locationText, setLocationText] = useState('');
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [note, setNote] = useState('');
  const [locStatus, setLocStatus] = useState<string>('');
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [sosSendState, setSosSendState] = useState<SosSendState | null>(null);

  const gpsReqIdRef = useRef(0);
  const mountedRef = useRef(true);
  const latestSendAttemptRef = useRef(0);

  const nowMs = useSosEscalation(events, pendingEventIds, user?.uid);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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
        const pending = new Set<string>();
        const list = snap.docs.map((d) => {
          if (d.metadata.hasPendingWrites) pending.add(d.id);
          return {
            id: d.id,
            ...(d.data() as Omit<EmergencyEvent, 'id'>),
          };
        });
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setPendingEventIds(pending);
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
    const reqId = ++gpsReqIdRef.current;
    // Clear any previous coordinates so stale locations are never attached.
    setLatInput('');
    setLngInput('');
    setLocationSource('unavailable');

    if (!navigator.geolocation) {
      setLocating(false);
      setLocStatus(
        'Browser geolocation is unavailable. Enter a landmark manually or send without coordinates.',
      );
      return;
    }

    setLocating(true);
    setLocStatus('Requesting device location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!mountedRef.current || gpsReqIdRef.current !== reqId) return;
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        setLatInput(String(nextLat));
        setLngInput(String(nextLng));
        setLocationSource('gps');
        setLocationText(`GPS location (${nextLat.toFixed(4)}, ${nextLng.toFixed(4)})`);
        setLocStatus('GPS coordinates captured successfully.');
        setLocating(false);
      },
      () => {
        if (!mountedRef.current || gpsReqIdRef.current !== reqId) return;
        setLatInput('');
        setLngInput('');
        setLocationSource('unavailable');
        setLocStatus(
          'Location permission denied or unavailable. Enter a landmark manually or send with location unavailable.',
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
    );
  };

  const resetLocationState = (statusMessage = '') => {
    gpsReqIdRef.current += 1;
    setLocating(false);
    setLocationText('');
    setLatInput('');
    setLngInput('');
    setLocationSource('unavailable');
    setLocStatus(statusMessage);
  };

  const clearLocation = () => {
    resetLocationState('Location cleared. No coordinates will be sent.');
  };

  const openConfirmDialog = () => {
    setError('');
    setConfirmOpen(true);
    if (locationSource === 'manual') {
      return;
    }
    setLocationText('');
    requestGps();
  };

  const parsedCoords = parseOptionalCoords(latInput, lngInput);
  const previewHasCoords = parsedCoords.valid && parsedCoords.lat !== null && parsedCoords.lng !== null;
  const previewSource: LocationSource =
    locationSource === 'gps' && previewHasCoords
      ? 'gps'
      : previewHasCoords || locationText.trim().length > 0
        ? 'manual'
        : 'unavailable';
  const previewText =
    locationText.trim() ||
    (previewHasCoords
      ? `Manual coordinates (${parsedCoords.lat!.toFixed(4)}, ${parsedCoords.lng!.toFixed(4)})`
      : 'Location unavailable');

  const handleConfirmSos = async () => {
    if (!user || !profile || locating) return;
    setError('');

    const coords = parseOptionalCoords(latInput, lngInput);
    if (!coords.valid) {
      setError(coords.error);
      return;
    }

    const finalLat = coords.lat;
    const finalLng = coords.lng;
    const hasCoords = finalLat !== null && finalLng !== null;
    const finalSource: LocationSource =
      locationSource === 'gps' && hasCoords
        ? 'gps'
        : hasCoords || locationText.trim().length > 0
          ? 'manual'
          : 'unavailable';
    const finalText =
      locationText.trim() ||
      (hasCoords
        ? `Manual coordinates (${finalLat.toFixed(4)}, ${finalLng.toFixed(4)})`
        : 'Location unavailable');

    const attemptId = ++latestSendAttemptRef.current;
    setSubmitting(true);
    setSosSendState({ status: 'sending', message: 'Sending SOS alert to server…' });

    const eligibleLinks: GuardianLink[] = [];
    const seenGuardianIds = new Set<string>();
    for (const link of activeLinks) {
      if (link.id !== `${user.uid}_${link.guardianId}`) continue;
      if (seenGuardianIds.has(link.guardianId)) continue;
      seenGuardianIds.add(link.guardianId);
      eligibleLinks.push(link);
      if (eligibleLinks.length >= MAX_SOS_GUARDIANS) break;
    }
    const guardianIds = eligibleLinks.map((l) => l.guardianId);
    const citizenName = safeClamp(profile.displayName, FIELD_LIMITS.displayNameMax);
    const eventRef = doc(collection(db, 'emergency_events'));
    const batch = writeBatch(db);

    batch.set(eventRef, {
      citizenId: user.uid,
      citizenName,
      guardianIds,
      status: 'active',
      lat: finalLat,
      lng: finalLng,
      locationSource: finalSource,
      locationText: safeClamp(finalText, FIELD_LIMITS.sosLocationTextMax),
      note: safeClamp(note, FIELD_LIMITS.sosNoteMax),
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const link of eligibleLinks) {
      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        recipientId: link.guardianId,
        senderId: user.uid,
        senderName: citizenName,
        type: 'sos_alert',
        title: `SOS Alert from ${citizenName}`,
        body: safeClamp(
          `In-app demo SOS triggered. Location: ${finalText}${hasCoords ? ` (${finalLat.toFixed(4)}, ${finalLng.toFixed(4)})` : ' (coordinates unavailable)'}.${note ? ` Note: ${note}` : ''}`,
          FIELD_LIMITS.notifBodyMax,
        ),
        relatedId: eventRef.id,
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    const commitAndConfirm = batch.commit().then(() => waitForPendingWrites(db));

    // If definitely offline, do not block UI or claim "Sent".
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSubmitting(false);
      setNote('');
      resetLocationState();
      setConfirmOpen(false);
      setSosSendState({
        status: 'pending_offline',
        eventId: eventRef.id,
        message:
          'You appear to be offline. This SOS alert has NOT been confirmed by the server yet and is pending locally. Call emergency services directly if you need help now.',
      });

      commitAndConfirm
        .then(() => {
          if (!mountedRef.current || latestSendAttemptRef.current !== attemptId) return;
          setSosSendState({
            status: 'sent',
            eventId: eventRef.id,
            message: 'Sent — confirmed by server.',
          });
        })
        .catch((err) => {
          if (!mountedRef.current || latestSendAttemptRef.current !== attemptId) return;
          const msg =
            err instanceof Error
              ? err.message
              : 'Could not deliver the queued SOS alert once back online.';
          setSosSendState({
            status: 'failed',
            message: `SOS alert failed to send: ${msg}`,
          });
        });
      return;
    }

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const outcome = await Promise.race<'confirmed' | 'timeout'>([
        commitAndConfirm.then(() => 'confirmed' as const),
        new Promise<'timeout'>((resolve) => {
          timeoutId = setTimeout(() => resolve('timeout'), SERVER_CONFIRM_TIMEOUT_MS);
        }),
      ]);
      if (timeoutId) clearTimeout(timeoutId);

      if (!mountedRef.current || latestSendAttemptRef.current !== attemptId) return;

      if (outcome === 'confirmed') {
        setSosSendState({
          status: 'sent',
          eventId: eventRef.id,
          message: 'Sent — confirmed by server.',
        });
        setNote('');
        resetLocationState();
        setConfirmOpen(false);
      } else {
        setSosSendState({
          status: 'pending_offline',
          eventId: eventRef.id,
          message:
            'Still waiting for server confirmation (your connection may be offline or slow). This alert is pending and has NOT been confirmed as sent yet. Call emergency services directly if you need help now.',
        });
        setNote('');
        resetLocationState();
        setConfirmOpen(false);

        commitAndConfirm
          .then(() => {
            if (!mountedRef.current || latestSendAttemptRef.current !== attemptId) return;
            setSosSendState({
              status: 'sent',
              eventId: eventRef.id,
              message: 'Sent — confirmed by server.',
            });
          })
          .catch((err) => {
            if (!mountedRef.current || latestSendAttemptRef.current !== attemptId) return;
            const msg =
              err instanceof Error ? err.message : 'Unable to reach server to send SOS alert.';
            setSosSendState({
              status: 'failed',
              message: `SOS alert failed to send: ${msg}`,
            });
          });
      }
    } catch (err) {
      if (timeoutId) clearTimeout(timeoutId);
      if (!mountedRef.current || latestSendAttemptRef.current !== attemptId) return;
      const msg =
        err instanceof Error ? err.message : 'Could not send SOS alert. Please try again.';
      setError(msg);
      setSosSendState({
        status: 'failed',
        message: `SOS alert failed to send: ${msg}`,
      });
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (eventId: string, nextStatus: 'resolved' | 'cancelled') => {
    setActionError('');
    try {
      await updateDoc(doc(db, 'emergency_events', eventId), {
        status: nextStatus,
        resolvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Could not update SOS event status. Please try again.',
      );
    }
  };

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

      {/* Inline Send Status Banner (server confirmed / pending offline / failed) */}
      {sosSendState && sosSendState.status !== 'sending' ? (
        <div
          role={sosSendState.status === 'failed' ? 'alert' : 'status'}
          className={`mb-6 rounded-xl border p-4 flex items-start justify-between gap-3 ${
            sosSendState.status === 'sent'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : sosSendState.status === 'pending_offline'
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-red-50 border-red-300 text-red-950'
          }`}
        >
          <div className="text-xs sm:text-sm">
            <p className="font-semibold">
              {sosSendState.status === 'sent'
                ? 'SOS Sent'
                : sosSendState.status === 'pending_offline'
                  ? 'Pending — Not Confirmed by Server'
                  : 'SOS Failed to Send'}
            </p>
            <p className="mt-0.5">{sosSendState.message}</p>
            {sosSendState.status === 'failed' || sosSendState.status === 'pending_offline' ? (
              <EmergencyCallLinks />
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setSosSendState(null)}
            aria-label="Dismiss SOS status message"
            className="p-1 opacity-70 hover:opacity-100 rounded-md shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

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
                Will notify:{' '}
                {activeLinks
                  .filter((l) => l.id === `${user?.uid}_${l.guardianId}`)
                  .slice(0, MAX_SOS_GUARDIANS)
                  .map((l) => l.guardianName)
                  .join(', ') || 'No migrated active links'}
                {activeLinks.length > MAX_SOS_GUARDIANS
                  ? ` (max ${MAX_SOS_GUARDIANS} per SOS alert)`
                  : ''}
              </p>
            )}
          </div>
        </section>

        {/* Live Status & Event History */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-[#0F203D] mb-1">Your SOS Event Status</h2>
          <p className="text-xs text-slate-500 mb-5">
            Updates live via Cloud Firestore across Sent, Delivered, Seen, and Acknowledged. Auto-escalation after {SOS_ESCALATION_SECONDS}s runs while the citizen app is open.
          </p>

          {actionError ? (
            <div role="alert" className="mb-4 p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-900">
              <p className="font-semibold">Could not update alert status: {actionError}</p>
              <EmergencyCallLinks compact />
            </div>
          ) : null}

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
                const isPendingWrite = pendingEventIds.has(ev.id);
                const hasCoords = ev.lat !== null && ev.lng !== null;
                const isEscalated =
                  ev.status === 'active' && Boolean(ev.escalated || ev.escalatedAt);
                const createdMs = ev.createdAt?.toMillis?.();
                const remainingSec =
                  ev.status === 'active' && !isEscalated && !isPendingWrite && createdMs
                    ? Math.max(0, SOS_ESCALATION_SECONDS - Math.floor((nowMs - createdMs) / 1000))
                    : null;

                return (
                  <div
                    key={ev.id}
                    className={`rounded-xl border p-4 ${
                      isEscalated
                        ? 'border-2 border-[#C81E1E] bg-red-50'
                        : ev.status === 'active'
                          ? 'border-red-200 bg-red-50/40'
                          : ev.status === 'acknowledged'
                            ? 'border-amber-200 bg-amber-50/40'
                            : 'border-slate-200 bg-white'
                    }`}
                  >
                    {isEscalated ? (
                      <div
                        role="alert"
                        className="mb-3 rounded-lg bg-[#C81E1E] text-white p-3"
                      >
                        <p className="text-xs sm:text-sm font-extrabold uppercase tracking-wide flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          UNANSWERED — Escalated after {SOS_ESCALATION_SECONDS}s
                        </p>
                        <p className="text-xs text-red-100 mt-1">
                          No guardian has acknowledged this alert. Call emergency services directly right now.
                          Escalated {formatTimestampWithSeconds(ev.escalatedAt)}.
                        </p>
                        <EmergencyCallLinks compact />
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                      <SosStatusText status={ev.status} />
                      <span className="text-xs text-slate-500 tabular-nums">
                        {isPendingWrite
                          ? 'Pending offline — not yet confirmed by server'
                          : formatTimestamp(ev.createdAt)}
                      </span>
                    </div>

                    <p className="text-sm text-slate-800 flex items-start gap-1.5">
                      <MapPin className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      <span>
                        {ev.locationText} ({(ev.locationSource || 'unavailable').toUpperCase()} ·{' '}
                        {hasCoords ? (
                          <span className="font-mono text-xs tabular-nums">
                            {ev.lat!.toFixed(4)}, {ev.lng!.toFixed(4)}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">Coordinates unavailable</span>
                        )}
                        )
                      </span>
                    </p>

                    {ev.note ? (
                      <p className="text-xs text-slate-600 mt-1.5">Note: {ev.note}</p>
                    ) : null}

                    <SosDeliveryTimeline
                      ev={ev}
                      isPendingWrite={isPendingWrite}
                      isEscalated={isEscalated}
                      remainingSec={remainingSec}
                    />

                    {ev.status === 'active' && !isEscalated && !isPendingWrite && remainingSec !== null ? (
                      <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-3 tabular-nums">
                        Escalation timer: <strong>{remainingSec}s</strong> remaining until UNANSWERED escalation (runs while the citizen app is open).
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
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 p-6 shadow-xl max-h-[90vh] overflow-y-auto">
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
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">Your Location</label>
                  <div className="flex items-center gap-3">
                    {locationText || latInput || lngInput ? (
                      <button
                        type="button"
                        onClick={clearLocation}
                        className="text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline"
                      >
                        Clear location
                      </button>
                    ) : null}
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
                </div>
                <input
                  type="text"
                  value={locationText}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    // Typing manually invalidates any in-flight or prior GPS coordinates.
                    gpsReqIdRef.current += 1;
                    setLocating(false);
                    setLocationText(nextVal);
                    setLatInput('');
                    setLngInput('');
                    setLocationSource(nextVal.trim() ? 'manual' : 'unavailable');
                    setLocStatus(
                      nextVal.trim()
                        ? 'Using manual location text (no GPS coordinates attached).'
                        : 'No location entered. Coordinates will be sent as unavailable.',
                    );
                  }}
                  maxLength={240}
                  placeholder="Enter street, landmark, or area (optional if GPS unavailable)"
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0F203D]/20"
                />
                {locStatus ? <p className="text-xs text-slate-500 mt-1">{locStatus}</p> : null}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Latitude (optional)
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    value={latInput}
                    placeholder="Unavailable"
                    onChange={(e) => {
                      gpsReqIdRef.current += 1;
                      setLocating(false);
                      setLatInput(e.target.value);
                      const hasAny = e.target.value.trim() || lngInput.trim() || locationText.trim();
                      setLocationSource(hasAny ? 'manual' : 'unavailable');
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Longitude (optional)
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    value={lngInput}
                    placeholder="Unavailable"
                    onChange={(e) => {
                      gpsReqIdRef.current += 1;
                      setLocating(false);
                      setLngInput(e.target.value);
                      const hasAny = latInput.trim() || e.target.value.trim() || locationText.trim();
                      setLocationSource(hasAny ? 'manual' : 'unavailable');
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

              {/* Exact Payload Preview */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700 space-y-1">
                <p className="font-semibold text-[#0F203D]">What will be sent</p>
                <p>
                  <span className="text-slate-500">Location text:</span>{' '}
                  {locating ? 'Waiting for GPS…' : previewText}
                </p>
                <p>
                  <span className="text-slate-500">Coordinates:</span>{' '}
                  {locating ? (
                    'Waiting for GPS…'
                  ) : !parsedCoords.valid ? (
                    <span className="text-[#C81E1E]">{parsedCoords.error}</span>
                  ) : previewHasCoords ? (
                    <span className="font-mono tabular-nums">
                      {parsedCoords.lat!.toFixed(6)}, {parsedCoords.lng!.toFixed(6)}
                    </span>
                  ) : (
                    'None (unavailable)'
                  )}
                </p>
                <p>
                  <span className="text-slate-500">Source:</span>{' '}
                  <span className="font-mono">{locating ? 'locating' : previewSource}</span>
                </p>
              </div>

              {error ? (
                <div
                  role="alert"
                  className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-900"
                >
                  <p className="font-semibold">{error}</p>
                  <EmergencyCallLinks compact />
                </div>
              ) : null}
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
                disabled={submitting || locating}
                onClick={handleConfirmSos}
                className="px-5 py-2.5 bg-[#C81E1E] hover:bg-[#9B1C1C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg"
              >
                {locating
                  ? 'Waiting for GPS…'
                  : submitting
                    ? 'Sending Alert…'
                    : 'Confirm & Send SOS Demo'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
