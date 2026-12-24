import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, doc, getDocs, limit, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { AlertTriangle, Building2, Database, Phone, Search } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SafetyMapView } from '../components/SafetyMapView';
import { useAuth } from '../context/AuthContext';
import { DEMO_EMERGENCY_SERVICES, DEMO_HELPLINES } from '../lib/demoCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  HELPLINE_CATEGORIES,
  type EmergencyServiceEntry,
  type HelplineCategory,
  type HelplineEntry,
} from '../types/mehfooz';

function isPlaceholderDemoPhone(phone: string): boolean {
  return /^0000[-\s]/.test(phone.trim());
}

export function HelplinesPage() {
  const { user, isAdmin } = useAuth();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<HelplineCategory | 'All'>('All');
  const [helplines, setHelplines] = useState<HelplineEntry[]>(DEMO_HELPLINES);
  const [services, setServices] = useState<EmergencyServiceEntry[]>(DEMO_EMERGENCY_SERVICES);
  const [sourceLabel, setSourceLabel] = useState<'firestore' | 'preview'>('preview');
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState('');

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    async function loadFromFirestore() {
      try {
        const [hSnap, sSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'helplines'),
              where('isDemoEntry', 'in', [true, false]),
              limit(50),
            ),
          ),
          getDocs(
            query(
              collection(db, 'emergency_services'),
              where('isDemoEntry', 'in', [true, false]),
              limit(50),
            ),
          ),
        ]);
        if (cancelled) return;
        if (!hSnap.empty) {
          setHelplines(
            hSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HelplineEntry, 'id'>) })),
          );
          setSourceLabel('firestore');
        }
        if (!sSnap.empty) {
          setServices(
            sSnap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<EmergencyServiceEntry, 'id'>),
            })),
          );
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'helplines');
      }
    }

    void loadFromFirestore();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleSeedDirectory = async () => {
    if (!isAdmin) return;
    setSeeding(true);
    setSeedMessage('');
    try {
      const batch = writeBatch(db);
      for (const h of DEMO_HELPLINES) {
        batch.set(doc(db, 'helplines', h.id), {
          name: h.name,
          category: h.category,
          phone: h.phone,
          coverage: h.coverage,
          hours: h.hours,
          description: h.description,
          isDemoEntry: true,
          createdAt: serverTimestamp(),
        });
      }
      for (const s of DEMO_EMERGENCY_SERVICES) {
        batch.set(doc(db, 'emergency_services', s.id), {
          name: s.name,
          type: s.type,
          address: s.address,
          phone: s.phone,
          lat: s.lat,
          lng: s.lng,
          isDemoEntry: true,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setHelplines(DEMO_HELPLINES);
      setServices(DEMO_EMERGENCY_SERVICES);
      setSourceLabel('firestore');
      setSeedMessage('Demo helpline and emergency service entries saved to Firestore.');
    } catch (err) {
      setSeedMessage(err instanceof Error ? err.message : 'Unable to seed demo entries.');
    } finally {
      setSeeding(false);
    }
  };

  const filteredHelplines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return helplines.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.phone.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [helplines, category, search]);

  const content = (
    <>
      {/* Transparent Disclaimer */}
      <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-950">
          <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
          <p>
            <strong>Demo entries only:</strong> Numbers and locations below are clearly labelled
            placeholder entries for hackathon demonstration. They are not verified government
            helplines or official locations.
          </p>
        </div>
        {isAdmin ? (
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeedDirectory}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#0F203D] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Database className="w-3.5 h-3.5" />
            {seeding ? 'Seeding…' : 'Seed to Firestore'}
          </button>
        ) : null}
      </div>

      {seedMessage ? <p className="text-xs text-[#15803D] mb-4">{seedMessage}</p> : null}

      {/* Search & Category Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 mb-6 space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search helplines by name, category, or number…"
            className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0F203D]/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategory('All')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              category === 'All'
                ? 'bg-[#0F203D] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            All Categories
          </button>
          {HELPLINE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                category === cat
                  ? 'bg-[#0F203D] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Helplines Grid */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-base font-bold text-[#0F203D]">Helpline Directory</h2>
        <span className="text-xs text-slate-500">
          {sourceLabel === 'firestore' ? 'Loaded from Firestore' : 'Demo preview catalog'} ·{' '}
          <span className="tabular-nums">{filteredHelplines.length}</span> entries
        </span>
      </div>

      {filteredHelplines.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500 mb-8">
          No helplines match your search criteria.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-10">
          {filteredHelplines.map((item) => (
            <article
              key={item.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between"
            >
              <div>
                <p className="text-xs font-medium text-slate-500">
                  {item.category} · {item.isDemoEntry ? 'Demo Entry' : 'Verified'}
                </p>
                <h3 className="text-base font-bold text-[#0F203D] mt-1">{item.name}</h3>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">{item.description}</p>
                <p className="text-xs text-slate-500 mt-3">
                  {item.coverage} · {item.hours}
                </p>
              </div>
              {isPlaceholderDemoPhone(item.phone) ? (
                <div className="mt-4 inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium rounded-lg tabular-nums">
                  Demo number: {item.phone} (not dialable)
                </div>
              ) : (
                <a
                  href={`tel:${item.phone.replace(/[^+\d]/g, '')}`}
                  className="mt-4 inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-[#0F203D] hover:bg-[#17305A] text-white text-sm font-semibold rounded-lg transition-colors tabular-nums"
                >
                  <Phone className="w-4 h-4 shrink-0" />
                  Call {item.phone}
                </a>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Nearby Emergency Services (Demo) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-1">
            <Building2 className="w-5 h-5 text-[#0F203D]" />
            <h2 className="text-base font-bold text-[#0F203D]">Nearby Emergency Services (Demo)</h2>
          </div>
          <p className="text-xs text-slate-500 mb-4">
            Sample locations shown for demonstration — verify real facilities in your area.
          </p>
          <div className="divide-y divide-slate-100">
            {services.map((svc) => (
              <div key={svc.id} className="py-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{svc.name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {svc.type} · {svc.address}
                  </p>
                </div>
                {isPlaceholderDemoPhone(svc.phone) ? (
                  <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                    Demo: {svc.phone}
                  </span>
                ) : (
                  <a
                    href={`tel:${svc.phone.replace(/[^+\d]/g, '')}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F203D] hover:underline whitespace-nowrap shrink-0 tabular-nums"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    {svc.phone}
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6">
          <SafetyMapView services={services} heightClassName="h-[340px]" />
        </div>
      </section>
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
          <h1 className="text-2xl font-bold text-[#0F203D] mb-5">Helpline Directory</h1>
          {content}
        </main>
      </div>
    );
  }

  return (
    <AppShell title="Helpline Directory" breadcrumb="Mehfooz / Helplines">
      {content}
    </AppShell>
  );
}
