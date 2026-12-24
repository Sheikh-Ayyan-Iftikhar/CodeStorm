import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  MapPin,
  ShieldAlert,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SosStatusText } from '../components/StatusLabels';
import { useAuth } from '../context/AuthContext';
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
  SOS_DEMO_NOTICE,
  SOS_ESCALATION_SECONDS,
  type EmergencyEvent,
  type GuardianLink,
} from '../types/mehfooz';

type AlertToneKind = 'new' | 'escalated' | 'test';

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

export function GuardianDashboardPage() {
  const { user, profile } = useAuth();
  const [links, setLinks] = useState<GuardianLink[]>([]);
  const [events, setEvents] = useState<EmergencyEvent[]>([]);
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [audioUnlocked, setAudioUnlocked] = useState(false);

  const profileRef = useRef(profile);
  profileRef.current = profile;

  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const audioCtxRef = useRef<AudioContext | null>(null);
  const initialLoadDoneRef = useRef(false);
  const knownActiveIdsRef = useRef<Set<string>>(new Set());
  const knownEscalatedIdsRef = useRef<Set<string>>(new Set());
  const deliveredAttemptedRef = useRef<Set<string>>(new Set());
  const seenAttemptedRef = useRef<Set<string>>(new Set());

  const ensureAudioUnlocked = useCallback((): AudioContext | null => {
    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) return null;
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {
          // Will unlock on the next user interaction
        });
      }
      if (ctx.state === 'running') {
        setAudioUnlocked(true);
      }
      return ctx;
    } catch {
      return null;
    }
  }, []);

  const playAlertTone = useCallback(
    (kind: AlertToneKind) => {
      if (!soundEnabledRef.current && kind !== 'test') return;
      const ctx = ensureAudioUnlocked();
      if (!ctx || ctx.state !== 'running') return;

      const pattern =
        kind === 'escalated'
          ? [
              { offset: 0, freq: 980, dur: 0.22 },
              { offset: 0.28, freq: 740, dur: 0.22 },
              { offset: 0.56, freq: 980, dur: 0.28 },
            ]
          : kind === 'new'
            ? [
                { offset: 0, freq: 880, dur: 0.16 },
                { offset: 0.22, freq: 880, dur: 0.16 },
                { offset: 0.44, freq: 1046, dur: 0.24 },
              ]
            : [{ offset: 0, freq: 784, dur: 0.14 }];

      const base = ctx.currentTime;
      for (const note of pattern) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = kind === 'escalated' ? 'sawtooth' : 'sine';
        osc.frequency.setValueAtTime(note.freq, base + note.offset);
        gain.gain.setValueAtTime(0.001, base + note.offset);
        gain.gain.exponentialRampToValueAtTime(0.18, base + note.offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, base + note.offset + note.dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(base + note.offset);
        osc.stop(base + note.offset + note.dur + 0.02);
      }
    },
    [ensureAudioUnlocked],
  );

  // Unlock Web Audio API on the first user gesture on the page.
  useEffect(() => {
    const unlock = () => {
      const ctx = ensureAudioUnlocked();
      if (ctx) {
        void ctx.resume().then(() => {
          if (ctx.state === 'running') setAudioUnlocked(true);
        });
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [ensureAudioUnlocked]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const markEventDelivered = useCallback(
    async (eventId: string) => {
      const currentProfile = profileRef.current;
      if (!user || !currentProfile) return;
      if (deliveredAttemptedRef.current.has(eventId)) return;
      deliveredAttemptedRef.current.add(eventId);
      const deliveredByName = safeClamp(currentProfile.displayName, FIELD_LIMITS.displayNameMax);
      try {
        await runTransaction(db, async (tx) => {
          const ref = doc(db, 'emergency_events', eventId);
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const data = snap.data() as Partial<EmergencyEvent>;
          if (data.status !== 'active' || data.deliveredAt) return;
          tx.update(ref, {
            deliveredAt: serverTimestamp(),
            deliveredById: user.uid,
            deliveredByName,
            updatedAt: serverTimestamp(),
          });
        });
      } catch {
        // Allow retry if a transient connection error occurred.
        deliveredAttemptedRef.current.delete(eventId);
      }
    },
    [user],
  );

  const markEventSeen = useCallback(
    async (eventId: string, needsDeliveredFirst: boolean) => {
      const currentProfile = profileRef.current;
      if (!user || !currentProfile) return;
      if (seenAttemptedRef.current.has(eventId)) return;
      seenAttemptedRef.current.add(eventId);

      if (needsDeliveredFirst) {
        await markEventDelivered(eventId);
      }

      const seenByName = safeClamp(currentProfile.displayName, FIELD_LIMITS.displayNameMax);
      try {
        await runTransaction(db, async (tx) => {
          const ref = doc(db, 'emergency_events', eventId);
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const data = snap.data() as Partial<EmergencyEvent>;
          if (data.status !== 'active' || data.seenAt) return;
          tx.update(ref, {
            seenAt: serverTimestamp(),
            seenById: user.uid,
            seenByName,
            updatedAt: serverTimestamp(),
          });
        });
      } catch {
        seenAttemptedRef.current.delete(eventId);
      }
    },
    [user, markEventDelivered],
  );

  useEffect(() => {
    if (!user) return;
    initialLoadDoneRef.current = false;
    knownActiveIdsRef.current = new Set();
    knownEscalatedIdsRef.current = new Set();

    const unsubLinks = onSnapshot(
      query(collection(db, 'guardian_links'), where('guardianId', '==', user.uid), limit(25)),
      (snap) => {
        setLinks(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<GuardianLink, 'id'>) }))
            .filter((l) => l.status !== 'revoked'),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'guardian_links'),
    );

    const unsubEvents = onSnapshot(
      query(
        collection(db, 'emergency_events'),
        where('guardianIds', 'array-contains', user.uid),
        limit(25),
      ),
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<EmergencyEvent, 'id'>),
        }));
        items.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));

        // Record real delivery receipt when this Guardian app receives a live server event.
        snap.docs.forEach((d) => {
          const data = d.data() as Partial<EmergencyEvent>;
          if (
            !d.metadata.hasPendingWrites &&
            data.status === 'active' &&
            data.createdAt &&
            !data.deliveredAt
          ) {
            void markEventDelivered(d.id);
          }
        });

        let sawNewActive = false;
        let sawNewEscalated = false;
        for (const ev of items) {
          const isEscalated = ev.status === 'active' && Boolean(ev.escalated || ev.escalatedAt);
          if (ev.status === 'active') {
            if (!knownActiveIdsRef.current.has(ev.id)) {
              knownActiveIdsRef.current.add(ev.id);
              if (initialLoadDoneRef.current) sawNewActive = true;
            }
            if (isEscalated && !knownEscalatedIdsRef.current.has(ev.id)) {
              knownEscalatedIdsRef.current.add(ev.id);
              if (initialLoadDoneRef.current) sawNewEscalated = true;
            }
          }
        }
        initialLoadDoneRef.current = true;

        if (sawNewEscalated) {
          playAlertTone('escalated');
        } else if (sawNewActive) {
          playAlertTone('new');
        }

        setEvents(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'emergency_events'),
    );

    return () => {
      unsubLinks();
      unsubEvents();
    };
  }, [user, markEventDelivered, playAlertTone]);

  // Retry marking delivered once profile hydrates (in case events arrived before profile loaded).
  useEffect(() => {
    if (!profile || !user) return;
    for (const ev of events) {
      if (ev.status === 'active' && ev.createdAt && !ev.deliveredAt) {
        void markEventDelivered(ev.id);
      }
    }
  }, [profile, user, events, markEventDelivered]);

  const handleToggleSound = () => {
    const ctx = ensureAudioUnlocked();
    if (ctx) {
      void ctx.resume().then(() => {
        if (ctx.state === 'running') {
          setAudioUnlocked(true);
          if (!soundEnabled) {
            setSoundEnabled(true);
            soundEnabledRef.current = true;
            playAlertTone('test');
          } else {
            setSoundEnabled(false);
          }
        } else {
          setSoundEnabled((prev) => !prev);
        }
      });
    } else {
      setSoundEnabled((prev) => !prev);
    }
  };

  const handleTestSound = () => {
    const ctx = ensureAudioUnlocked();
    if (ctx) {
      void ctx.resume().then(() => {
        if (ctx.state === 'running') {
          setAudioUnlocked(true);
          playAlertTone('test');
        }
      });
    }
  };

  const handleOpenAlert = (ev: EmergencyEvent) => {
    setSelectedAlertId(ev.id);
    if (ev.status === 'active' && !ev.seenAt) {
      void markEventSeen(ev.id, !ev.deliveredAt);
    }
  };

  const handleCopyCode = async () => {
    if (!profile?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(profile.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore if clipboard unavailable
    }
  };

  const handleRespondLink = async (link: GuardianLink, decision: 'active' | 'revoked') => {
    if (!user || !profile) return;
    setActionError('');
    const expectedId = `${link.citizenId}_${user.uid}`;
    if (link.id !== expectedId) {
      setActionError(
        'This is a legacy link created with an older ID format. Ask the citizen to remove it and send a new guardian request using your invite code.',
      );
      return;
    }
    setBusyId(link.id);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'guardian_links', link.id), {
        status: decision,
        updatedAt: serverTimestamp(),
      });
      if (decision === 'active') {
        const senderName = safeClamp(profile.displayName, FIELD_LIMITS.displayNameMax);
        const notifRef = doc(collection(db, 'notifications'));
        batch.set(notifRef, {
          recipientId: link.citizenId,
          senderId: user.uid,
          senderName,
          type: 'guardian_accepted',
          title: 'Guardian Request Accepted',
          body: safeClamp(
            `${senderName} accepted your guardian link and will receive your SOS demo alerts.`,
            FIELD_LIMITS.notifBodyMax,
          ),
          relatedId: link.id,
          read: false,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `guardian_links/${link.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleAcknowledge = async (ev: EmergencyEvent) => {
    if (!user || !profile) return;
    setActionError('');
    setBusyId(ev.id);
    try {
      const senderName = safeClamp(profile.displayName, FIELD_LIMITS.displayNameMax);
      const batch = writeBatch(db);
      batch.update(doc(db, 'emergency_events', ev.id), {
        status: 'acknowledged',
        acknowledgedById: user.uid,
        acknowledgedByName: senderName,
        acknowledgedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        recipientId: ev.citizenId,
        senderId: user.uid,
        senderName,
        type: 'sos_acknowledged',
        title: `SOS Acknowledged by ${senderName}`,
        body: safeClamp(
          `${senderName} has seen and acknowledged your active SOS alert.`,
          FIELD_LIMITS.notifBodyMax,
        ),
        relatedId: ev.id,
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `emergency_events/${ev.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const pendingLinks = links.filter((l) => l.status === 'pending');
  const activeLinks = links.filter((l) => l.status === 'active');
  const activeAlerts = events.filter((e) => e.status === 'active');
  const escalatedAlerts = activeAlerts.filter((e) => Boolean(e.escalated || e.escalatedAt));
  const selectedAlert = selectedAlertId ? events.find((e) => e.id === selectedAlertId) ?? null : null;

  return (
    <AppShell title="Guardian Desk" breadcrumb="Mehfooz / Guardian Desk">
      {/* Notice & Invite Code Card */}
      <div className="mb-6 bg-[#0F203D] text-white rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">Your Guardian Invite Code</h2>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-xl">
            Share this code with a Citizen account so they can link you for real-time SOS demo
            alerts. {SOS_DEMO_NOTICE}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSound}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-md bg-white/15 hover:bg-white/25 text-white transition-colors"
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              {soundEnabled
                ? audioUnlocked
                  ? 'Alert Sound On'
                  : 'Enable Alert Sound'
                : 'Alert Sound Off'}
            </button>
            {soundEnabled ? (
              <button
                type="button"
                onClick={handleTestSound}
                className="text-xs font-medium px-2.5 py-1.5 rounded-md border border-white/25 hover:bg-white/10 text-slate-100 transition-colors"
              >
                Test chime
              </button>
            ) : null}
            {soundEnabled && !audioUnlocked ? (
              <span className="text-[11px] text-amber-200">
                Click anywhere once so your browser allows alert audio.
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-3 bg-white/10 border border-white/20 rounded-lg px-4 py-3 shrink-0">
          <span className="font-mono text-xl font-bold tracking-wider tabular-nums">
            {profile?.inviteCode || '—'}
          </span>
          <button
            type="button"
            onClick={handleCopyCode}
            aria-label="Copy Guardian invite code"
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 bg-white text-[#0F203D] rounded-md hover:bg-slate-100 transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {/* Inline Action Error */}
      {actionError ? (
        <div role="alert" className="mb-6 bg-red-50 border border-red-200 rounded-xl p-4 text-xs sm:text-sm text-red-900">
          {actionError}
        </div>
      ) : null}

      {/* Loud UNANSWERED Escalation Banner */}
      {escalatedAlerts.length > 0 ? (
        <div
          role="alert"
          className="mb-6 bg-[#C81E1E] border-2 border-red-950 text-white rounded-xl p-5 shadow-lg"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-base sm:text-lg font-extrabold uppercase tracking-wider flex items-center gap-2">
                <AlertTriangle className="w-6 h-6 shrink-0 animate-pulse" />
                UNANSWERED SOS {escalatedAlerts.length === 1 ? 'ALERT' : 'ALERTS'} ({escalatedAlerts.length})
              </p>
              <p className="text-xs sm:text-sm text-red-100 mt-1">
                Unacknowledged for over {SOS_ESCALATION_SECONDS} seconds:{' '}
                {escalatedAlerts.map((e) => e.citizenName).join(', ')}. Respond immediately.
              </p>
            </div>
            <button
              type="button"
              disabled={busyId === escalatedAlerts[0].id}
              onClick={() => handleAcknowledge(escalatedAlerts[0])}
              className="inline-flex items-center justify-center gap-2 px-7 py-3.5 bg-white hover:bg-red-50 disabled:opacity-60 text-[#C81E1E] text-base font-extrabold rounded-lg shadow transition-colors whitespace-nowrap shrink-0"
            >
              <UserCheck className="w-5 h-5" />
              {busyId === escalatedAlerts[0].id ? 'Acknowledging…' : 'Acknowledge Now'}
            </button>
          </div>
        </div>
      ) : null}

      {/* Incoming Active SOS Alerts Banner */}
      {activeAlerts.length > 0 ? (
        <div className="mb-6 bg-red-50 border border-red-300 rounded-xl p-5">
          <div className="flex items-center gap-2 text-[#C81E1E] font-bold text-sm mb-3">
            <AlertOctagon className="w-5 h-5" />
            {activeAlerts.length} Incoming Active SOS{' '}
            {activeAlerts.length === 1 ? 'Alert' : 'Alerts'}
          </div>
          <div className="space-y-3">
            {activeAlerts.map((ev) => {
              const isEscalated = Boolean(ev.escalated || ev.escalatedAt);
              return (
                <div
                  key={ev.id}
                  className={`bg-white rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    isEscalated ? 'border-2 border-[#C81E1E]' : 'border border-red-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-base font-bold text-slate-900">{ev.citizenName}</p>
                      {isEscalated ? (
                        <span className="px-2 py-0.5 rounded bg-[#C81E1E] text-white text-[11px] font-extrabold uppercase tracking-wide">
                          UNANSWERED
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-700 mt-1 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#C81E1E] shrink-0" />
                      <span>
                        {ev.locationText} ·{' '}
                        {ev.lat !== null && ev.lng !== null ? (
                          <span className="font-mono tabular-nums">
                            {ev.lat.toFixed(4)}, {ev.lng.toFixed(4)}
                          </span>
                        ) : (
                          <span className="text-slate-500">Coordinates unavailable</span>
                        )}
                      </span>
                    </p>
                    {ev.note ? <p className="text-xs text-slate-600 mt-1">Note: {ev.note}</p> : null}
                    <p className="text-xs text-slate-500 mt-1 tabular-nums">
                      Triggered {formatTimestampWithSeconds(ev.createdAt)}
                      {ev.deliveredAt ? ` · Delivered ${formatTimestampWithSeconds(ev.deliveredAt)}` : ''}
                      {ev.seenAt ? ` · Seen ${formatTimestampWithSeconds(ev.seenAt)}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenAlert(ev)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-3 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Eye className="w-4 h-4" />
                      {ev.seenAt ? 'View Details' : 'Open Alert'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === ev.id}
                      onClick={() => handleAcknowledge(ev)}
                      className="inline-flex items-center justify-center gap-2 px-7 py-3.5 bg-[#C81E1E] hover:bg-[#9B1C1C] disabled:opacity-60 text-white text-base font-extrabold rounded-lg shadow-md transition-colors whitespace-nowrap"
                    >
                      <UserCheck className="w-5 h-5" />
                      {busyId === ev.id ? 'Acknowledging…' : 'Acknowledge Alert'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Pending & Active Citizen Connections */}
        <section className="lg:col-span-5 space-y-6">
          {pendingLinks.length > 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-base font-bold text-[#0F203D] mb-4">Pending Link Requests</h2>
              <div className="space-y-3">
                {pendingLinks.map((link) => (
                  <div
                    key={link.id}
                    className="p-3.5 border border-amber-200 bg-amber-50/50 rounded-lg"
                  >
                    <p className="text-sm font-semibold text-slate-900">{link.citizenName}</p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Relationship: {link.relationship}
                    </p>
                    <div className="flex items-center gap-2 mt-3">
                      <button
                        disabled={busyId === link.id}
                        onClick={() => handleRespondLink(link, 'active')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#15803D] hover:bg-green-800 text-white text-xs font-semibold rounded-lg"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Accept
                      </button>
                      <button
                        disabled={busyId === link.id}
                        onClick={() => handleRespondLink(link, 'revoked')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-lg"
                      >
                        <X className="w-3.5 h-3.5" />
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <Users className="w-5 h-5 text-[#0F203D]" />
              <h2 className="text-base font-bold text-[#0F203D]">Citizens You Protect</h2>
            </div>
            {activeLinks.length === 0 ? (
              <p className="text-sm text-slate-500">
                No active citizens linked yet. Share your invite code above with a Citizen account to
                pair them.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {activeLinks.map((link) => (
                  <div key={link.id} className="py-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{link.citizenName}</p>
                      <p className="text-xs text-slate-500">{link.relationship} · Active</p>
                    </div>
                    <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* All Alert History */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <ShieldAlert className="w-5 h-5 text-[#0F203D]" />
            <h2 className="text-base font-bold text-[#0F203D]">Recent SOS Alert Feed</h2>
          </div>

          {events.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-200 rounded-lg">
              <p className="text-sm font-medium text-slate-700">No alerts received yet</p>
              <p className="text-xs text-slate-500 mt-1">
                When a linked citizen triggers an SOS demo alert, it will appear here instantaneously.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {events.map((ev) => {
                const isEscalated = ev.status === 'active' && Boolean(ev.escalated || ev.escalatedAt);
                return (
                  <div key={ev.id} className="py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <p className="text-sm font-bold text-slate-900">{ev.citizenName}</p>
                        <SosStatusText status={ev.status} />
                        {isEscalated ? (
                          <span className="px-2 py-0.5 rounded bg-[#C81E1E] text-white text-[10px] font-extrabold uppercase tracking-wide">
                            UNANSWERED
                          </span>
                        ) : null}
                      </div>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {formatTimestamp(ev.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {ev.locationText} (
                      {ev.lat !== null && ev.lng !== null
                        ? `${ev.lat.toFixed(4)}, ${ev.lng.toFixed(4)}`
                        : 'Coordinates unavailable'}
                      )
                    </p>
                    {ev.note ? <p className="text-xs text-slate-600 mt-1">Note: {ev.note}</p> : null}
                    <div className="flex flex-wrap items-center gap-2 mt-3">
                      <button
                        type="button"
                        onClick={() => handleOpenAlert(ev)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {ev.status === 'active' && !ev.seenAt ? 'Open Alert' : 'View Details'}
                      </button>
                      {ev.status === 'active' ? (
                        <button
                          disabled={busyId === ev.id}
                          onClick={() => handleAcknowledge(ev)}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#C81E1E] hover:bg-[#9B1C1C] disabled:opacity-60 text-white text-sm font-bold rounded-lg"
                        >
                          <UserCheck className="w-4 h-4" />
                          {busyId === ev.id ? 'Acknowledging…' : 'Acknowledge Alert'}
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Opened Alert Details Modal (Opening marks real Seen timestamp) */}
      {selectedAlert ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#091326]/65">
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-[#0F203D]">{selectedAlert.citizenName}</h2>
                  <SosStatusText status={selectedAlert.status} />
                  {selectedAlert.status === 'active' &&
                  Boolean(selectedAlert.escalated || selectedAlert.escalatedAt) ? (
                    <span className="px-2 py-0.5 rounded bg-[#C81E1E] text-white text-[11px] font-extrabold uppercase">
                      UNANSWERED
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Triggered {formatTimestampWithSeconds(selectedAlert.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAlertId(null)}
                aria-label="Close alert details"
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-slate-800">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Location</p>
                <p className="mt-1 font-medium">{selectedAlert.locationText}</p>
                <p className="text-xs text-slate-600 mt-0.5 font-mono tabular-nums">
                  {selectedAlert.lat !== null && selectedAlert.lng !== null
                    ? `${selectedAlert.lat.toFixed(6)}, ${selectedAlert.lng.toFixed(6)}`
                    : 'Coordinates unavailable'}{' '}
                  ({(selectedAlert.locationSource || 'unavailable').toUpperCase()})
                </p>
              </div>

              {selectedAlert.note ? (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Citizen Note</p>
                  <p className="mt-1">{selectedAlert.note}</p>
                </div>
              ) : null}

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 space-y-1 tabular-nums">
                <p className="font-semibold text-[#0F203D]">Delivery &amp; Response Timeline</p>
                <p>Sent: {formatTimestampWithSeconds(selectedAlert.createdAt)}</p>
                <p>
                  Delivered:{' '}
                  {selectedAlert.deliveredAt
                    ? `${formatTimestampWithSeconds(selectedAlert.deliveredAt)} (${selectedAlert.deliveredByName || 'Guardian'})`
                    : 'Recording…'}
                </p>
                <p>
                  Seen:{' '}
                  {selectedAlert.seenAt
                    ? `${formatTimestampWithSeconds(selectedAlert.seenAt)} (${selectedAlert.seenByName || 'Guardian'})`
                    : 'Recording…'}
                </p>
                <p>
                  Acknowledged:{' '}
                  {selectedAlert.acknowledgedAt
                    ? `${formatTimestampWithSeconds(selectedAlert.acknowledgedAt)} (${selectedAlert.acknowledgedByName || 'Guardian'})`
                    : 'Waiting for acknowledgement'}
                </p>
                {selectedAlert.escalatedAt ? (
                  <p className="font-bold text-[#C81E1E]">
                    Escalated (UNANSWERED): {formatTimestampWithSeconds(selectedAlert.escalatedAt)}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 mt-6">
              <button
                type="button"
                onClick={() => setSelectedAlertId(null)}
                className="px-4 py-2.5 border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-semibold rounded-lg"
              >
                Close
              </button>
              {selectedAlert.status === 'active' ? (
                <button
                  type="button"
                  disabled={busyId === selectedAlert.id}
                  onClick={() => handleAcknowledge(selectedAlert)}
                  className="inline-flex items-center justify-center gap-2 px-7 py-3 bg-[#C81E1E] hover:bg-[#9B1C1C] disabled:opacity-60 text-white text-base font-extrabold rounded-lg shadow"
                >
                  <UserCheck className="w-5 h-5" />
                  {busyId === selectedAlert.id ? 'Acknowledging…' : 'Acknowledge Alert'}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
