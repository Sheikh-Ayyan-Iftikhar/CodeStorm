import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowRight,
  Copy,
  Check,
  FileText,
  Map,
  Phone,
  PlusCircle,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { IncidentStatusText, SosStatusText } from '../components/StatusLabels';
import { useAuth } from '../context/AuthContext';
import { useSosEscalation } from '../hooks/useSosEscalation';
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
  SOS_ESCALATION_SECONDS,
  type EmergencyEvent,
  type GuardianLink,
  type IncidentReport,
  type InviteCodeEntry,
  type UserDirectoryEntry,
} from '../types/mehfooz';

export function CitizenDashboardPage() {
  const { user, profile, updateUserProfile } = useAuth();
  const [links, setLinks] = useState<GuardianLink[]>([]);
  const [sosEvents, setSosEvents] = useState<EmergencyEvent[]>([]);
  const [pendingSosIds, setPendingSosIds] = useState<Set<string>>(() => new Set());
  const [myReports, setMyReports] = useState<IncidentReport[]>([]);
  const [inviteInput, setInviteInput] = useState('');
  const [relationship, setRelationship] = useState('Family Member');
  const [linkStatus, setLinkStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [linking, setLinking] = useState(false);
  const [copied, setCopied] = useState(false);

  const [editingProfile, setEditingProfile] = useState(false);
  const [editName, setEditName] = useState(profile?.displayName || '');
  const [editPhone, setEditPhone] = useState(profile?.phone || '');
  const [editArea, setEditArea] = useState(profile?.area || '');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (profile) {
      setEditName(profile.displayName || '');
      setEditPhone(profile.phone || '');
      setEditArea(profile.area || '');
    }
  }, [profile]);

  useEffect(() => {
    if (!user) return;
    const unsubLinks = onSnapshot(
      query(collection(db, 'guardian_links'), where('citizenId', '==', user.uid), limit(20)),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<GuardianLink, 'id'>) }))
          .filter((l) => l.status !== 'revoked');
        setLinks(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'guardian_links'),
    );

    const unsubSos = onSnapshot(
      query(collection(db, 'emergency_events'), where('citizenId', '==', user.uid), limit(10)),
      (snap) => {
        const pending = new Set<string>();
        const items = snap.docs.map((d) => {
          if (d.metadata.hasPendingWrites) pending.add(d.id);
          return {
            id: d.id,
            ...(d.data() as Omit<EmergencyEvent, 'id'>),
          };
        });
        items.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setPendingSosIds(pending);
        setSosEvents(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'emergency_events'),
    );

    const unsubReports = onSnapshot(
      query(collection(db, 'incident_reports'), where('reporterId', '==', user.uid), limit(10)),
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<IncidentReport, 'id'>),
        }));
        items.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setMyReports(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'incident_reports'),
    );

    return () => {
      unsubLinks();
      unsubSos();
      unsubReports();
    };
  }, [user]);

  const nowMs = useSosEscalation(sosEvents, pendingSosIds, user?.uid);
  const activeSos = sosEvents.find((e) => e.status === 'active' || e.status === 'acknowledged');
  const activeSosEscalated =
    Boolean(activeSos) &&
    activeSos!.status === 'active' &&
    Boolean(activeSos!.escalated || activeSos!.escalatedAt);
  const activeSosRemainingSec =
    activeSos &&
    activeSos.status === 'active' &&
    !activeSosEscalated &&
    !pendingSosIds.has(activeSos.id) &&
    activeSos.createdAt?.toMillis
      ? Math.max(0, SOS_ESCALATION_SECONDS - Math.floor((nowMs - activeSos.createdAt.toMillis()) / 1000))
      : null;
  const activeGuardiansCount = links.filter((l) => l.status === 'active').length;

  const handleCopyInvite = async () => {
    if (!profile?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(profile.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in some sandbox frames
    }
  };

  const handleLinkGuardian = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;
    const code = inviteInput.trim().toUpperCase();
    if (!code) return;
    setLinkStatus(null);
    if (!/^[A-Z0-9-]{6,12}$/.test(code)) {
      setLinkStatus({
        kind: 'err',
        text: 'Invite code format looks invalid. Enter the code shown on your Guardian Desk.',
      });
      return;
    }
    setLinking(true);

    try {
      const inviteSnap = await getDoc(doc(db, 'invite_codes', code));
      if (!inviteSnap.exists()) {
        setLinkStatus({
          kind: 'err',
          text: 'No Mehfooz account matched that invite code. Check the code on your Guardian account.',
        });
        return;
      }
      const inviteData = inviteSnap.data() as InviteCodeEntry;
      if (inviteData.uid === user.uid) {
        setLinkStatus({ kind: 'err', text: 'You cannot link your own account as your guardian.' });
        return;
      }

      const targetSnap = await getDoc(doc(db, 'user_directory', inviteData.uid));
      if (!targetSnap.exists()) {
        setLinkStatus({
          kind: 'err',
          text: 'Guardian profile directory entry was not found. Ask them to sign in once and try again.',
        });
        return;
      }
      const target = targetSnap.data() as UserDirectoryEntry;

      const linkId = `${user.uid}_${target.uid}`;
      const linkRef = doc(db, 'guardian_links', linkId);
      const existingLinkSnap = await getDoc(linkRef);
      if (existingLinkSnap.exists()) {
        const existingStatus = (existingLinkSnap.data() as Partial<GuardianLink>).status;
        if (existingStatus === 'revoked') {
          await deleteDoc(linkRef);
        } else {
          setLinkStatus({ kind: 'err', text: `${target.displayName} is already linked or pending.` });
          return;
        }
      }

      const batch = writeBatch(db);
      const citizenName = safeClamp(profile.displayName, FIELD_LIMITS.displayNameMax);
      const guardianName = safeClamp(target.displayName, FIELD_LIMITS.displayNameMax);

      batch.set(linkRef, {
        citizenId: user.uid,
        citizenName,
        guardianId: target.uid,
        guardianName,
        relationship: safeClamp(relationship || 'Trusted Contact', FIELD_LIMITS.relationshipMax),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        recipientId: target.uid,
        senderId: user.uid,
        senderName: citizenName,
        type: 'guardian_request',
        title: 'New Guardian Link Request',
        body: safeClamp(
          `${citizenName} asked you to be their trusted guardian (${relationship || 'Trusted Contact'}).`,
          FIELD_LIMITS.notifBodyMax,
        ),
        relatedId: linkId,
        read: false,
        createdAt: serverTimestamp(),
      });

      await batch.commit();

      setInviteInput('');
      setLinkStatus({
        kind: 'ok',
        text: `Request sent to ${target.displayName}. Ask them to accept on their Guardian Desk.`,
      });
    } catch (err) {
      setLinkStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to link guardian right now.',
      });
    } finally {
      setLinking(false);
    }
  };

  const handleRemoveLink = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'guardian_links', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `guardian_links/${id}`);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateUserProfile({ displayName: editName, phone: editPhone, area: editArea });
      setEditingProfile(false);
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <AppShell title="Citizen Dashboard" breadcrumb="Mehfooz / Home">
      {/* Demo notice */}
      <div className="mb-6 bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs sm:text-sm text-slate-600">{SOS_DEMO_NOTICE}</p>
        <Link
          to="/sos"
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#C81E1E] hover:bg-[#9B1C1C] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <ShieldAlert className="w-4 h-4 shrink-0" />
          Open Emergency SOS
        </Link>
      </div>

      {/* Live SOS Alert Banner if active */}
      {activeSos ? (
        <div
          className={`mb-6 rounded-xl p-5 flex flex-col gap-3 ${
            activeSosEscalated
              ? 'bg-red-50 border-2 border-[#C81E1E]'
              : 'bg-red-50 border border-red-200'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              {activeSosEscalated ? (
                <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[#C81E1E] mb-1">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  UNANSWERED — Escalated after {SOS_ESCALATION_SECONDS}s
                </p>
              ) : null}
              <SosStatusText status={activeSos.status} />
              <p className="text-sm text-slate-700 mt-1">
                {activeSos.locationText}
                {activeSos.acknowledgedByName
                  ? ` · Acknowledged by ${activeSos.acknowledgedByName}`
                  : activeSos.seenByName
                    ? ` · Seen by ${activeSos.seenByName}`
                    : activeSos.deliveredByName
                      ? ` · Delivered to ${activeSos.deliveredByName}`
                      : pendingSosIds.has(activeSos.id)
                        ? ' · Pending offline'
                        : ' · Sent (waiting for guardian app)'}
                {activeSosRemainingSec !== null ? ` · Escalates in ${activeSosRemainingSec}s` : ''}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Auto-escalation runs while the citizen app is open.
              </p>
            </div>
            <Link
              to="/sos"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F203D] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              Manage Alert
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {activeSosEscalated ? (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="tel:15"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#C81E1E] hover:bg-[#9B1C1C] text-white text-xs font-semibold rounded-lg"
              >
                <Phone className="w-3.5 h-3.5" />
                Call Police 15
              </a>
              <a
                href="tel:1122"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0F203D] hover:bg-[#17305A] text-white text-xs font-semibold rounded-lg"
              >
                <Phone className="w-3.5 h-3.5" />
                Call Rescue 1122
              </a>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Active Guardians</p>
          <p className="text-2xl font-bold text-[#0F203D] tabular-nums mt-1">
            {activeGuardiansCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">{links.length} total linked</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">SOS Events</p>
          <p className="text-2xl font-bold text-[#0F203D] tabular-nums mt-1">{sosEvents.length}</p>
          <p className="text-xs text-slate-500 mt-1">
            {activeSos ? '1 open now' : 'No active alert'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">My Incident Reports</p>
          <p className="text-2xl font-bold text-[#0F203D] tabular-nums mt-1">{myReports.length}</p>
          <p className="text-xs text-slate-500 mt-1">Saved in Firestore</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Your Invite Code</p>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-lg font-mono font-bold text-[#0F203D] tabular-nums">
              {profile?.inviteCode || '—'}
            </p>
            {profile?.inviteCode ? (
              <button
                onClick={handleCopyInvite}
                aria-label="Copy invite code"
                className="p-1 text-slate-500 hover:text-[#0F203D]"
              >
                {copied ? <Check className="w-4 h-4 text-[#15803D]" /> : <Copy className="w-4 h-4" />}
              </button>
            ) : null}
          </div>
          <p className="text-xs text-slate-500 mt-1">Share with a citizen or guardian</p>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
        <Link
          to="/sos"
          className="flex items-center gap-3 p-4 bg-white border border-slate-200 hover:border-[#C81E1E] rounded-xl transition-colors"
        >
          <ShieldAlert className="w-5 h-5 text-[#C81E1E] shrink-0" />
          <span className="text-sm font-semibold text-slate-900">Trigger SOS</span>
        </Link>
        <Link
          to="/report"
          className="flex items-center gap-3 p-4 bg-white border border-slate-200 hover:border-[#0F203D] rounded-xl transition-colors"
        >
          <PlusCircle className="w-5 h-5 text-[#0F203D] shrink-0" />
          <span className="text-sm font-semibold text-slate-900">Report Incident</span>
        </Link>
        <Link
          to="/map"
          className="flex items-center gap-3 p-4 bg-white border border-slate-200 hover:border-[#0F203D] rounded-xl transition-colors"
        >
          <Map className="w-5 h-5 text-[#0F203D] shrink-0" />
          <span className="text-sm font-semibold text-slate-900">Open Safety Map</span>
        </Link>
        <Link
          to="/helplines"
          className="flex items-center gap-3 p-4 bg-white border border-slate-200 hover:border-[#0F203D] rounded-xl transition-colors"
        >
          <Phone className="w-5 h-5 text-[#0F203D] shrink-0" />
          <span className="text-sm font-semibold text-slate-900">Helpline Directory</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Guardian Linking Panel */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-1">
            <Users className="w-5 h-5 text-[#0F203D]" />
            <h2 className="text-base font-bold text-[#0F203D]">Trusted Guardians</h2>
          </div>
          <p className="text-xs text-slate-600 mb-5">
            Enter a Guardian account&apos;s invite code (shown on their Guardian Desk) to link them
            for real-time SOS alerts.
          </p>

          <form onSubmit={handleLinkGuardian} className="space-y-3 mb-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
                maxLength={12}
                placeholder="e.g. MH-7K4P9Q"
                className="px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#0F203D]/20"
              />
              <input
                type="text"
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
                maxLength={60}
                placeholder="Relationship"
                className="px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0F203D]/20"
              />
            </div>
            <button
              type="submit"
              disabled={linking}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0F203D] hover:bg-[#17305A] disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              {linking ? 'Sending Request…' : 'Send Guardian Request'}
            </button>
          </form>

          {linkStatus ? (
            <p
              className={`text-xs mb-4 ${
                linkStatus.kind === 'ok' ? 'text-[#15803D]' : 'text-[#C81E1E]'
              }`}
            >
              {linkStatus.text}
            </p>
          ) : null}

          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {links.length === 0 ? (
              <p className="py-5 text-sm text-slate-500">
                No guardians linked yet. Link a second account before testing live Guardian alerts.
              </p>
            ) : (
              links.map((link) => (
                <div key={link.id} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {link.guardianName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {link.relationship} ·{' '}
                      <span
                        className={
                          link.status === 'active'
                            ? 'text-[#15803D] font-semibold'
                            : 'text-[#B45309] font-semibold'
                        }
                      >
                        {link.status === 'active' ? 'Active' : 'Pending acceptance'}
                      </span>
                    </p>
                  </div>
                  <button
                    onClick={() => handleRemoveLink(link.id)}
                    aria-label={`Remove ${link.guardianName}`}
                    className="p-2 text-slate-400 hover:text-[#C81E1E] rounded-lg transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Recent Reports + Profile */}
        <div className="lg:col-span-6 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#0F203D]" />
                <h2 className="text-base font-bold text-[#0F203D]">Recent Reports</h2>
              </div>
              <Link to="/my-reports" className="text-xs font-semibold text-[#0F203D] hover:underline">
                View all
              </Link>
            </div>
            {myReports.length === 0 ? (
              <div className="py-4">
                <p className="text-sm text-slate-500 mb-3">
                  You have not submitted any community safety reports yet.
                </p>
                <Link
                  to="/report"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F203D] hover:underline"
                >
                  Submit your first report
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {myReports.slice(0, 4).map((rep) => (
                  <div key={rep.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{rep.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {rep.category} · {rep.area} · {formatTimestamp(rep.createdAt)}
                      </p>
                    </div>
                    <IncidentStatusText status={rep.status} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[#0F203D]">Your Profile</h2>
              <button
                onClick={() => setEditingProfile((prev) => !prev)}
                className="text-xs font-semibold text-[#0F203D] hover:underline"
              >
                {editingProfile ? 'Cancel' : 'Edit'}
              </button>
            </div>
            {editingProfile ? (
              <form onSubmit={handleSaveProfile} className="space-y-3">
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Full name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  type="text"
                  maxLength={100}
                  value={editArea}
                  onChange={(e) => setEditArea(e.target.value)}
                  placeholder="Neighborhood / Area"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  type="tel"
                  maxLength={30}
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="Phone number"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-4 py-2 bg-[#0F203D] text-white text-xs font-semibold rounded-lg"
                >
                  {savingProfile ? 'Saving…' : 'Save Changes'}
                </button>
              </form>
            ) : (
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Name</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{profile?.displayName || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Role</dt>
                  <dd className="font-medium text-slate-900 mt-0.5 capitalize">
                    {profile?.role || 'citizen'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Area</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{profile?.area || 'Not set'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Email</dt>
                  <dd className="font-medium text-slate-900 mt-0.5 truncate">
                    {profile?.email || '—'}
                  </dd>
                </div>
              </dl>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
