import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Info,
  ShieldAlert,
} from 'lucide-react';
import type { IncidentSeverity, IncidentStatus, SosStatus } from '../types/mehfooz';

export function IncidentStatusText({ status }: { status: IncidentStatus }) {
  const config: Record<IncidentStatus, { color: string; icon: typeof Info; label: string }> = {
    New: { color: 'text-[#B45309]', icon: Clock, label: 'New' },
    'Under Review': { color: 'text-[#1D4ED8]', icon: Eye, label: 'Under Review' },
    Resolved: { color: 'text-[#15803D]', icon: CheckCircle2, label: 'Resolved' },
    Disputed: { color: 'text-[#C81E1E]', icon: AlertTriangle, label: 'Disputed' },
  };
  const { color, icon: Icon, label } = config[status] || config.New;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      {label}
    </span>
  );
}

export function SeverityText({ severity }: { severity: IncidentSeverity }) {
  if (severity === 'high') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#C81E1E] whitespace-nowrap">
        <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
        High severity
      </span>
    );
  }
  if (severity === 'medium') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B45309] whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Medium severity
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 whitespace-nowrap">
      <Info className="w-3.5 h-3.5 shrink-0" />
      Low severity
    </span>
  );
}

export function SosStatusText({ status }: { status: SosStatus }) {
  const map: Record<SosStatus, { color: string; icon: typeof ShieldAlert; label: string }> = {
    active: { color: 'text-[#C81E1E]', icon: ShieldAlert, label: 'Active SOS Alert' },
    acknowledged: { color: 'text-[#B45309]', icon: Eye, label: 'Acknowledged by Guardian' },
    resolved: { color: 'text-[#15803D]', icon: CheckCircle2, label: 'Resolved' },
    cancelled: { color: 'text-slate-600', icon: Info, label: 'Cancelled' },
  };
  const { color, icon: Icon, label } = map[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap ${color}`}>
      <Icon className="w-4 h-4 shrink-0" />
      {label}
    </span>
  );
}
