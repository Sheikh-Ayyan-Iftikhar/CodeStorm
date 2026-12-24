import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertOctagon,
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  ShieldAlert,
  UserCheck,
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
  FIELD_LIMITS,
  SOS_DEMO_NOTICE,
  type EmergencyEvent,
  type GuardianLink,
} from '../types/mehfooz';

export function GuardianDashboardPage() {
  const { user, profile } = useAuth();
  const [links, setLinks] = useState<GuardianLink[]>([]);
  const [events, setEvents] = useState<EmergencyEvent[]>([]);
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    if (!user) return;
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
        setEvents(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'emergency_events'),
    );

    return () => {
      unsubLinks();
      unsubEvents();
    };
  }, [user]);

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

      {/* Incoming Active SOS Alerts Banner */}
      {activeAlerts.length > 0 ? (
        <div className="mb-6 bg-red-50 border border-red-300 rounded-xl p-5">
          <div className="flex items-center gap-2 text-[#C81E1E] font-bold text-sm mb-3">
            <AlertOctagon className="w-5 h-5" />
            {activeAlerts.length} Incoming Active SOS{' '}
            {activeAlerts.length === 1 ? 'Alert' : 'Alerts'}
          </div>
          <div className="space-y-3">
            {activeAlerts.map((ev) => (
              <div
                key={ev.id}
                className="bg-white border border-red-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <p className="text-base font-bold text-slate-900">{ev.citizenName}</p>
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
                    Triggered {formatTimestamp(ev.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId === ev.id}
                  onClick={() => handleAcknowledge(ev)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#C81E1E] hover:bg-[#9B1C1C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <UserCheck className="w-4 h-4" />
                  {busyId === ev.id ? 'Acknowledging…' : 'Acknowledge Alert'}
                </button>
              </div>
            ))}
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
              {events.map((ev) => (
                <div key={ev.id} className="py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-3">
                      <p className="text-sm font-bold text-slate-900">{ev.citizenName}</p>
                      <SosStatusText status={ev.status} />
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
                  {ev.status === 'active' ? (
                    <button
                      disabled={busyId === ev.id}
                      onClick={() => handleAcknowledge(ev)}
                      className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 bg-[#C81E1E] hover:bg-[#9B1C1C] text-white text-xs font-semibold rounded-lg"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Acknowledge Alert
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
