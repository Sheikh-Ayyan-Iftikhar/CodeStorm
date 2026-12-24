import { Link } from 'react-router-dom';
import {
  ArrowRight,
  MapPin,
  Phone,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { COMMUNITY_DISCLAIMER, SOS_DEMO_NOTICE } from '../types/mehfooz';

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 clean single-line zones */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="text-xl font-display font-bold tracking-tight text-[#0F203D] whitespace-nowrap shrink-0"
          >
            Mehfooz
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#workflow" className="hover:text-[#0F203D] transition-colors whitespace-nowrap shrink-0">
              How it works
            </a>
            <Link to="/map" className="hover:text-[#0F203D] transition-colors whitespace-nowrap shrink-0">
              Safety Map
            </Link>
            <Link to="/helplines" className="hover:text-[#0F203D] transition-colors whitespace-nowrap shrink-0">
              Helplines
            </Link>
            <Link to="/official" className="hover:text-[#0F203D] transition-colors whitespace-nowrap shrink-0">
              Official Desk
            </Link>
          </nav>

          <div className="shrink-0">
            <Link
              to={user ? '/dashboard' : '/login'}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F203D] hover:bg-[#17305A] text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Dashboard' : 'Sign in'}
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Split */}
      <section className="max-w-[1200px] mx-auto px-6 pt-12 pb-16 lg:pt-20 lg:pb-20 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-semibold text-[#C81E1E] mb-4">
              One Platform. Safer Communities.
            </p>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#0F203D] leading-[1.08] mb-5">
              Fast guardian alerts and community safety reporting in one place.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mb-8">
              Mehfooz connects citizens, trusted guardians, and authorized civic reviewers through
              real-time in-app SOS alerts, interactive OpenStreetMap incident mapping, and structured
              status tracking.
            </p>

            <div className="flex flex-wrap items-center gap-4 mb-6">
              <Link
                to={user ? '/sos' : '/login'}
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#C81E1E] hover:bg-[#9B1C1C] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                <ShieldAlert className="w-4 h-4 shrink-0" />
                {user ? 'Open SOS Demo' : 'Get Started'}
              </Link>
              <Link
                to="/helplines"
                className="inline-flex items-center gap-2 px-6 py-3 border border-slate-300 hover:border-[#0F203D] text-[#0F203D] text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                <Phone className="w-4 h-4 shrink-0" />
                Browse Helplines
              </Link>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed max-w-lg">
              Hackathon demonstration notice: {SOS_DEMO_NOTICE}
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-[300px] sm:h-[380px] lg:h-full min-h-[340px] rounded-xl overflow-hidden bg-[#0F203D] border border-slate-200">
              <img
                src="/src/assets/images/mehfooz_hero_city_1798142150368.jpg"
                alt="Well-lit residential city avenue at dusk representing calm community safety"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#091326]/75 via-[#091326]/20 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-6 text-white">
                <p className="text-xs font-medium text-slate-200">Real-time Firestore backed platform</p>
                <p className="text-lg font-semibold mt-1">
                  Citizen SOS · Guardian Acknowledgement · Incident Review
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Clean 4-column overview strip below split */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mt-14 pt-10 border-t border-slate-200">
          <div>
            <ShieldAlert className="w-5 h-5 text-[#C81E1E] mb-3" />
            <h2 className="text-base font-semibold text-[#0F203D]">Instant SOS Demo</h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              Confirmation gate, GPS or manual location, and real-time event logging.
            </p>
          </div>
          <div>
            <Users className="w-5 h-5 text-[#0F203D] mb-3" />
            <h2 className="text-base font-semibold text-[#0F203D]">Guardian Network</h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              Link a second account via invite code to receive and acknowledge live alerts.
            </p>
          </div>
          <div>
            <MapPin className="w-5 h-5 text-[#0F203D] mb-3" />
            <h2 className="text-base font-semibold text-[#0F203D]">Interactive Safety Map</h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              Categorized community incident markers with live map and list filtering.
            </p>
          </div>
          <div>
            <ShieldCheck className="w-5 h-5 text-[#15803D] mb-3" />
            <h2 className="text-base font-semibold text-[#0F203D]">Official Review Desk</h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              Authorized reviewers update report statuses and communicate outcomes clearly.
            </p>
          </div>
        </div>
      </section>

      {/* Workflow Section */}
      <section id="workflow" className="bg-[#F5F7FA] border-y border-slate-200 py-16">
        <div className="max-w-[1200px] mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-5 rounded-xl overflow-hidden bg-[#0F203D] border border-slate-200 min-h-[280px]">
              <img
                src="/src/assets/images/mehfooz_community_streets_1798142150945.jpg"
                alt="Elevated view of illuminated urban streets and pedestrian plaza at dusk"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center">
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0F203D] mb-6">
                End-to-end safety workflow built for two-account demos
              </h2>
              <div className="space-y-5 divide-y divide-slate-200">
                <div className="pt-0">
                  <h3 className="text-base font-semibold text-[#0F203D]">
                    01. Connect a Citizen and a Guardian
                  </h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Sign in with two accounts or browser sessions and pair them using the generated
                    invite code so no email addresses or private phone numbers are exposed.
                  </p>
                </div>
                <div className="pt-5">
                  <h3 className="text-base font-semibold text-[#0F203D]">
                    02. Trigger SOS and acknowledge in real time
                  </h3>
                  <p className="text-sm text-slate-600 mt-1">
                    The Citizen confirms an SOS event with GPS or manual coordinates. Linked
                    Guardians receive an immediate Firestore notification and acknowledge the alert.
                  </p>
                </div>
                <div className="pt-5">
                  <h3 className="text-base font-semibold text-[#0F203D]">
                    03. Map incidents and track official review
                  </h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Submitted reports appear on the interactive OpenStreetMap view and inside the
                    Official Desk, where authorized reviewers transition status from New to Under
                    Review, Resolved, or Disputed.
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-500 mt-6">{COMMUNITY_DISCLAIMER}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0F203D] text-slate-300 py-10 mt-auto">
        <div className="max-w-[1200px] mx-auto px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 text-white font-display font-bold text-lg">
              <Shield className="w-5 h-5" />
              Mehfooz
            </div>
            <p className="text-xs text-slate-300 mt-1">
              One Platform. Safer Communities. Hackathon demonstration build.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <Link to="/login" className="hover:text-white transition-colors">
              Sign in
            </Link>
            <Link to="/helplines" className="hover:text-white transition-colors">
              Helpline Directory
            </Link>
            <Link to="/map" className="hover:text-white transition-colors">
              Safety Map
            </Link>
            <Link to="/official" className="hover:text-white transition-colors">
              Official Desk
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
