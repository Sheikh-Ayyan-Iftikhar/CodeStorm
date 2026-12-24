import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  FileText,
  Home,
  LogOut,
  Map,
  Menu,
  Phone,
  PlusCircle,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
  badge?: number;
}

export function AppShell({
  title,
  breadcrumb,
  children,
}: {
  title: string;
  breadcrumb?: string;
  children: ReactNode;
}) {
  const { profile, user, isOfficial, unreadCount, logout, notifications, markNotificationRead } =
    useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const navItems: NavItem[] = [
    { to: '/dashboard', label: 'Citizen Home', icon: Home },
    { to: '/sos', label: 'Emergency SOS', icon: ShieldAlert },
    { to: '/guardian', label: 'Guardian Desk', icon: Users, badge: unreadCount || undefined },
    { to: '/map', label: 'Safety Map', icon: Map },
    { to: '/report', label: 'Report Incident', icon: PlusCircle },
    { to: '/my-reports', label: 'My Reports', icon: FileText },
    { to: '/helplines', label: 'Helplines', icon: Phone },
    { to: '/official', label: 'Official Desk', icon: ShieldCheck },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[252px] lg:shrink-0 lg:flex-col bg-[#0F203D] text-white sticky top-0 h-screen">
        <div className="px-6 py-5 border-b border-white/10">
          <Link to="/" className="flex items-center gap-2.5 text-white whitespace-nowrap shrink-0">
            <Shield className="w-6 h-6 text-white shrink-0" />
            <span className="font-display text-lg font-bold tracking-tight">Mehfooz</span>
          </Link>
          <p className="text-xs text-slate-300 mt-1">One Platform. Safer Communities.</p>
        </div>

        <div className="px-4 pt-4 pb-2">
          <Link
            to="/sos"
            className="flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-[#C81E1E] hover:bg-[#9B1C1C] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            Emergency SOS
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white/14 text-white'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge ? (
                  <span className="text-xs font-mono font-semibold text-white bg-[#C81E1E] px-1.5 py-0.5 rounded tabular-nums">
                    {item.badge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
        </nav>

        <div className="px-4 py-4 border-t border-white/10">
          <div className="mb-3 px-1">
            <p className="text-sm font-semibold text-white truncate">
              {profile?.displayName || user?.displayName || 'Account'}
            </p>
            <p className="text-xs text-slate-300 truncate flex items-center gap-1 mt-0.5">
              {isOfficial ? (
                <>
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  Verified Official
                </>
              ) : (
                <span className="capitalize">{profile?.role || 'citizen'} account</span>
              )}
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 w-full px-3 py-2 text-xs font-medium text-slate-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#091326]/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[272px] max-w-[85vw] bg-[#0F203D] text-white flex flex-col h-full">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <Link
                to="/"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 text-white font-display text-lg font-bold"
              >
                <Shield className="w-5 h-5" />
                Mehfooz
              </Link>
              <button
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="p-2 text-slate-200 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = location.pathname === item.to;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center justify-between gap-3 px-3 py-3 rounded-lg text-sm font-medium ${
                      active ? 'bg-white/14 text-white' : 'text-slate-200 hover:bg-white/8'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4 shrink-0" />
                      {item.label}
                    </span>
                    {item.badge ? (
                      <span className="text-xs font-mono font-semibold text-white bg-[#C81E1E] px-1.5 py-0.5 rounded tabular-nums">
                        {item.badge}
                      </span>
                    ) : null}
                  </NavLink>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 w-full px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/10 rounded-lg"
              >
                <LogOut className="w-4 h-4" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 text-slate-700 hover:bg-slate-100 rounded-lg shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              {breadcrumb ? (
                <p className="text-xs text-slate-500 truncate">{breadcrumb}</p>
              ) : null}
              <h1 className="text-base sm:text-lg font-bold text-[#0F203D] truncate leading-tight">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="relative">
              <button
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="Open notifications"
                className="relative inline-flex items-center justify-center w-10 h-10 text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 ? (
                  <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 bg-[#C81E1E] text-white text-[11px] font-mono font-bold rounded-full flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                ) : null}
              </button>

              {notifOpen ? (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-40">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
                    <h2 className="text-sm font-semibold text-slate-900">Alerts & Updates</h2>
                    <button
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-900"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-sm text-slate-500">No alerts yet.</p>
                    ) : (
                      notifications.slice(0, 8).map((item) => (
                        <button
                          key={item.id}
                          onClick={async () => {
                            if (!item.read) await markNotificationRead(item.id);
                            setNotifOpen(false);
                            if (item.type === 'sos_alert' || item.type === 'guardian_request') {
                              navigate('/guardian');
                            } else if (item.type === 'sos_acknowledged') {
                              navigate('/sos');
                            } else if (item.type === 'incident_update') {
                              navigate('/my-reports');
                            }
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                            item.read ? 'bg-white' : 'bg-[#F0F4FA]'
                          }`}
                        >
                          <p className="text-xs font-semibold text-[#0F203D]">{item.title}</p>
                          <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{item.body}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            <Link
              to="/sos"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#C81E1E] hover:bg-[#9B1C1C] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              Trigger SOS
            </Link>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Compact Bottom Navigation (<= 64px height, <10% mobile viewport) */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5 h-16"
      >
        {[
          { to: '/dashboard', label: 'Home', icon: Home },
          { to: '/map', label: 'Map', icon: Map },
          { to: '/sos', label: 'SOS', icon: ShieldAlert, urgent: true },
          { to: '/guardian', label: 'Guardian', icon: Users },
          { to: '/report', label: 'Report', icon: PlusCircle },
        ].map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.to;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                item.urgent
                  ? 'text-[#C81E1E] font-semibold'
                  : active
                    ? 'text-[#0F203D]'
                    : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
