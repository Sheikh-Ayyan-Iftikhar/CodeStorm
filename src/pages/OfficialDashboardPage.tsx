import { useEffect, useState, type FormEvent } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { IncidentStatusText, SeverityText, SosStatusText } from '../components/StatusLabels';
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
  INCIDENT_STATUSES,
  type EmergencyEvent,
  type IncidentReport,
  type IncidentStatus,
} from '../types/mehfooz';

export function OfficialDashboardPage() {
  const { user, profile, isOfficial, isAdmin } = useAuth();
  const [reports, setReports] = useState<IncidentReport[]>([]);
  const [sosEvents, setSosEvents] = useState<EmergencyEvent[]>([]);
  const [statusFilter, setStatusFilter] = useState<IncidentStatus | 'All'>('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nextStatus, setNextStatus] = useState<IncidentStatus>('Under Review');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  const [grantUid, setGrantUid] = useState('');
  const [grantLabel, setGrantLabel] = useState('District Reviewer');
  const [grantMsg, setGrantMsg] = useState('');

  useEffect(() => {
    if (!user || !isOfficial) return;

    const unsubReports = onSnapshot(
      query(collection(db, 'incident_reports'), limit(100)),
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<IncidentReport, 'id'>),
        }));
        items.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setReports(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'incident_reports'),
    );

    const unsubSos = onSnapshot(
      query(collection(db, 'emergency_events'), limit(25)),
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<EmergencyEvent, 'id'>),
        }));
        items.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setSosEvents(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'emergency_events'),
    );

    return () => {
      unsubReports();
      unsubSos();
    };
  }, [user, isOfficial]);

  const selected = reports.find((r) => r.id === selectedId) || null;
  const filtered = reports.filter((r) =>
    statusFilter === 'All' ? true : r.status === statusFilter,
  );

  const handleSelectReport = (rep: IncidentReport) => {
    setSelectedId(rep.id);
    setNextStatus(rep.status);
    setNote(rep.officialNote || '');
    setFeedback('');
  };

  const handleReviewSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !selected || !isOfficial) return;
    setSaving(true);
    setFeedback('');
    try {
      const senderName = safeClamp(profile.displayName, FIELD_LIMITS.displayNameMax);
      const batch = writeBatch(db);
      batch.update(doc(db, 'incident_reports', selected.id), {
        status: nextStatus,
        officialNote: safeClamp(note, FIELD_LIMITS.officialNoteMax),
        reviewedById: user.uid,
        reviewedByName: senderName,
        updatedAt: serverTimestamp(),
      });

      if (selected.reporterId !== user.uid) {
        const notifRef = doc(collection(db, 'notifications'));
        batch.set(notifRef, {
          recipientId: selected.reporterId,
          senderId: user.uid,
          senderName,
          type: 'incident_update',
          title: `Report Updated: ${nextStatus}`,
          body: safeClamp(
            `Your report "${selected.title}" is now marked ${nextStatus}.${note ? ` Note: ${note}` : ''}`,
            FIELD_LIMITS.notifBodyMax,
          ),
          relatedId: selected.id,
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();

      setFeedback(
        selected.reporterId !== user.uid
          ? `Updated "${selected.title}" to ${nextStatus} and notified the reporter.`
          : `Updated "${selected.title}" to ${nextStatus}.`,
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `incident_reports/${selected.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleGrantOfficial = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const cleanUid = grantUid.trim();
    if (!cleanUid) return;
    setGrantMsg('');
    try {
      await setDoc(doc(db, 'officials', cleanUid), {
        uid: cleanUid,
        label: safeClamp(grantLabel || 'Authorized Official', 120),
        createdAt: serverTimestamp(),
      });
      setGrantUid('');
      setGrantMsg(`Authorized UID ${cleanUid} as a Verified Official.`);
    } catch (err) {
      setGrantMsg(err instanceof Error ? err.message : 'Unable to authorize UID.');
    }
  };

  if (!isOfficial) {
    return (
      <AppShell title="Official Desk" breadcrumb="Mehfooz / Official Desk">
        <div className="max-w-xl bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-3 text-[#0F203D] mb-3">
            <Lock className="w-6 h-6 shrink-0" />
            <h2 className="text-xl font-bold">Authorized Officials Only</h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            To protect community report integrity, normal Citizen and Guardian accounts cannot
            self-assign the Official role or update report review statuses.
          </p>
          <div className="bg-[#F5F7FA] border border-slate-200 rounded-lg p-4 text-xs text-slate-700 space-y-1.5">
            <p className="font-semibold text-[#0F203D]">How to test official review in your demo:</p>
            <p>
              Sign in with the configured administrator account (verified email) or ask the admin to
              add your Firebase UID below:
            </p>
            <p className="font-mono text-[11px] bg-white border border-slate-200 rounded px-2 py-1 mt-1 select-all">
              {user?.uid || '—'}
            </p>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Official Desk" breadcrumb="Mehfooz / Official Desk">
      {/* Verified Official Header Bar */}
      <div className="mb-6 bg-[#0F203D] text-white rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <BadgeCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            <span className="text-sm font-bold text-white">Verified Official</span>
            <span className="text-xs text-slate-300">
              · Admin-authorized reviewer account
            </span>
          </div>
          <p className="text-xs text-slate-300 mt-1">
            Review community-submitted incidents, update statuses, and notify citizens automatically.
          </p>
        </div>
        <div className="flex items-center gap-5 text-xs shrink-0">
          <div>
            <p className="text-slate-300">Total Reports</p>
            <p className="text-lg font-bold tabular-nums">{reports.length}</p>
          </div>
          <div>
            <p className="text-slate-300">SOS Events</p>
            <p className="text-lg font-bold tabular-nums">{sosEvents.length}</p>
          </div>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 mb-5">
        {(['All', ...INCIDENT_STATUSES] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              statusFilter === st
                ? 'bg-[#0F203D] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Incident List */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F203D] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              Submitted Incident Reports
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">{filtered.length} shown</span>
          </div>
          {filtered.length === 0 ? (
            <p className="p-8 text-sm text-slate-500 text-center">
              No incident reports in this status bucket.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((rep) => {
                const isSelected = selected?.id === rep.id;
                return (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => handleSelectReport(rep)}
                    className={`w-full text-left p-4 transition-colors ${
                      isSelected ? 'bg-[#F0F4FA]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="text-sm font-bold text-[#0F203D]">{rep.title}</p>
                      <IncidentStatusText status={rep.status} />
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {rep.category} · {rep.area} · Reported by {rep.reporterName} ·{' '}
                      <span className="tabular-nums">{formatTimestamp(rep.createdAt)}</span>
                    </p>
                    <div className="mt-2">
                      <SeverityText severity={rep.severity} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Review Editor */}
        <section className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-[#0F203D] mb-4">Review Panel</h2>
            {!selected ? (
              <p className="text-sm text-slate-500">
                Select any incident report on the left to review details and update its status.
              </p>
            ) : (
              <form onSubmit={handleReviewSave} className="space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{selected.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selected.category} · {selected.locationText} ({selected.area})
                  </p>
                  <p className="text-xs text-slate-700 mt-2 leading-relaxed">
                    {selected.description}
                  </p>
                </div>

                <div>
                  <label htmlFor="off-status" className="block text-xs font-semibold text-slate-700 mb-1">
                    Review status
                  </label>
                  <select
                    id="off-status"
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as IncidentStatus)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    {INCIDENT_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="off-note" className="block text-xs font-semibold text-slate-700 mb-1">
                    Official review note (visible to citizen)
                  </label>
                  <textarea
                    id="off-note"
                    rows={3}
                    maxLength={500}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Record verification findings, next steps, or dispute reason…"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>

                {feedback ? <p className="text-xs text-[#15803D]">{feedback}</p> : null}

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-2.5 px-4 bg-[#0F203D] hover:bg-[#17305A] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {saving ? 'Updating Status…' : 'Update Status & Notify Citizen'}
                </button>
              </form>
            )}
          </div>

          {sosEvents.length > 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-sm font-bold text-[#0F203D] flex items-center gap-1.5 mb-3">
                <ShieldAlert className="w-4 h-4 text-[#C81E1E]" />
                Recent Demo SOS Events
              </h2>
              <div className="divide-y divide-slate-100">
                {sosEvents.slice(0, 5).map((ev) => (
                  <div key={ev.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">{ev.citizenName}</span>
                      <SosStatusText status={ev.status} />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">{ev.locationText}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {isAdmin ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-sm font-bold text-[#0F203D] flex items-center gap-1.5 mb-2">
                <UserPlus className="w-4 h-4" />
                Authorize Official Account (Admin)
              </h2>
              <p className="text-xs text-slate-500 mb-3">
                Grant verified official review privileges to a specific Firebase UID.
              </p>
              <form onSubmit={handleGrantOfficial} className="space-y-2.5">
                <input
                  type="text"
                  required
                  value={grantUid}
                  onChange={(e) => setGrantUid(e.target.value)}
                  placeholder="Firebase User UID"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                />
                <input
                  type="text"
                  value={grantLabel}
                  onChange={(e) => setGrantLabel(e.target.value)}
                  placeholder="Department / Role label"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#0F203D] text-white text-xs font-semibold rounded-lg"
                >
                  Grant Official Access
                </button>
                {grantMsg ? <p className="text-xs text-[#15803D]">{grantMsg}</p> : null}
              </form>
            </div>
          ) : null}
        </section>
      </div>
    </AppShell>
  );
}
