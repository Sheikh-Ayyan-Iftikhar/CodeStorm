import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { PlusCircle, Trash2 } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { IncidentStatusText, SeverityText } from '../components/StatusLabels';
import { useAuth } from '../context/AuthContext';
import { db, formatTimestamp, handleFirestoreError, OperationType } from '../lib/firebase';
import type { IncidentReport } from '../types/mehfooz';

export function MyReportsPage() {
  const { user } = useAuth();
  const [reports, setReports] = useState<IncidentReport[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'incident_reports'),
      where('reporterId', '==', user.uid),
      limit(50),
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
  }, [user]);

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'incident_reports', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `incident_reports/${id}`);
    }
  };

  return (
    <AppShell title="My Reports" breadcrumb="Mehfooz / My Reports">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <p className="text-sm text-slate-600">
          Track status updates from authorized reviewers in real time.
        </p>
        <Link
          to="/report"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#0F203D] hover:bg-[#17305A] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          New Incident Report
        </Link>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Loading your reports…
        </div>
      ) : reports.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <h2 className="text-base font-bold text-[#0F203D] mb-1">No reports submitted yet</h2>
          <p className="text-sm text-slate-500 mb-5">
            Report a snatching, harassment, road safety, or lighting issue to see it mapped and tracked here.
          </p>
          <Link
            to="/report"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#0F203D] text-white text-xs font-semibold rounded-lg"
          >
            <PlusCircle className="w-4 h-4" />
            Report First Incident
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((rep) => (
            <article key={rep.id} className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
                <div>
                  <h2 className="text-base font-bold text-[#0F203D]">{rep.title}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {rep.category} · {rep.area} · {rep.locationText} ·{' '}
                    <span className="tabular-nums">{formatTimestamp(rep.createdAt)}</span>
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <IncidentStatusText status={rep.status} />
                  {rep.status === 'New' ? (
                    <button
                      onClick={() => handleDelete(rep.id)}
                      aria-label={`Delete ${rep.title}`}
                      className="p-1.5 text-slate-400 hover:text-[#C81E1E] rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  ) : null}
                </div>
              </div>

              <p className="text-sm text-slate-700 leading-relaxed mb-3">{rep.description}</p>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <SeverityText severity={rep.severity} />
                <span className="font-mono tabular-nums">
                  {rep.lat != null && rep.lng != null
                    ? `${rep.lat.toFixed(4)}, ${rep.lng.toFixed(4)}`
                    : 'Coordinates unavailable'}
                </span>
              </div>

              {rep.officialNote ? (
                <div className="mt-4 bg-[#F5F7FA] border border-slate-200 rounded-lg p-3.5">
                  <p className="text-xs font-semibold text-[#0F203D]">
                    Official Review Note
                    {rep.reviewedByName ? ` · ${rep.reviewedByName}` : ''}
                  </p>
                  <p className="text-sm text-slate-700 mt-1">{rep.officialNote}</p>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </AppShell>
  );
}
