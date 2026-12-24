import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'citizen' | 'guardian';

export type IncidentCategory =
  | 'Snatching / Robbery'
  | 'Harassment'
  | 'Road Accident'
  | 'Dangerous Road'
  | 'Poor Lighting'
  | 'Suspicious Activity'
  | 'Other';

export const INCIDENT_CATEGORIES: IncidentCategory[] = [
  'Snatching / Robbery',
  'Harassment',
  'Road Accident',
  'Dangerous Road',
  'Poor Lighting',
  'Suspicious Activity',
  'Other',
];

export type IncidentStatus = 'New' | 'Under Review' | 'Resolved' | 'Disputed';

export const INCIDENT_STATUSES: IncidentStatus[] = [
  'New',
  'Under Review',
  'Resolved',
  'Disputed',
];

export type IncidentSeverity = 'low' | 'medium' | 'high';

export type HelplineCategory =
  | 'Police'
  | 'Ambulance'
  | 'Fire'
  | 'Cybercrime'
  | 'Women Protection'
  | 'Child Protection';

export const HELPLINE_CATEGORIES: HelplineCategory[] = [
  'Police',
  'Ambulance',
  'Fire',
  'Cybercrime',
  'Women Protection',
  'Child Protection',
];

export type EmergencyServiceType =
  | 'Hospital'
  | 'Police Station'
  | 'Fire Station'
  | 'Safe Space';

export type SosStatus = 'active' | 'acknowledged' | 'resolved' | 'cancelled';

export type NotificationType =
  | 'sos_alert'
  | 'sos_acknowledged'
  | 'guardian_request'
  | 'guardian_accepted'
  | 'incident_update';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  area?: string;
  role: UserRole;
  inviteCode: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserDirectoryEntry {
  uid: string;
  displayName: string;
  role: UserRole;
  inviteCode: string;
  updatedAt?: Timestamp;
}

export interface InviteCodeEntry {
  code: string;
  uid: string;
  displayName: string;
  role: UserRole;
  createdAt?: Timestamp;
}

export const MAX_SOS_GUARDIANS = 5;
export const SOS_ESCALATION_SECONDS = 60;

export interface GuardianLink {
  id: string;
  citizenId: string;
  citizenName: string;
  guardianId: string;
  guardianName: string;
  relationship: string;
  status: 'pending' | 'active' | 'revoked';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type LocationSource = 'gps' | 'manual' | 'unavailable';

export interface EmergencyEvent {
  id: string;
  citizenId: string;
  citizenName: string;
  guardianIds: string[];
  status: SosStatus;
  lat: number | null;
  lng: number | null;
  locationSource: LocationSource;
  locationText: string;
  note: string;
  deliveredAt?: Timestamp;
  deliveredById?: string;
  deliveredByName?: string;
  seenAt?: Timestamp;
  seenById?: string;
  seenByName?: string;
  escalated?: boolean;
  escalatedAt?: Timestamp;
  acknowledgedById?: string;
  acknowledgedByName?: string;
  acknowledgedAt?: Timestamp;
  resolvedAt?: Timestamp;
  isDemo: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface IncidentReport {
  id: string;
  reporterId: string;
  reporterName: string;
  category: IncidentCategory;
  title: string;
  description: string;
  area: string;
  locationText: string;
  lat: number | null;
  lng: number | null;
  locationSource?: LocationSource;
  severity: IncidentSeverity;
  status: IncidentStatus;
  officialNote: string;
  reviewedById?: string;
  reviewedByName?: string;
  isDemoData: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  senderId: string;
  senderName: string;
  type: NotificationType;
  title: string;
  body: string;
  relatedId: string;
  read: boolean;
  createdAt?: Timestamp;
}

export interface HelplineEntry {
  id: string;
  name: string;
  category: HelplineCategory;
  phone: string;
  coverage: string;
  hours: string;
  description: string;
  isDemoEntry: boolean;
  createdAt?: Timestamp;
}

export interface EmergencyServiceEntry {
  id: string;
  name: string;
  type: EmergencyServiceType;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  isDemoEntry: boolean;
  createdAt?: Timestamp;
}

export const FIELD_LIMITS = {
  displayNameMax: 80,
  emailMax: 160,
  phoneMax: 30,
  areaMax: 100,
  titleMax: 120,
  descriptionMax: 1000,
  locationTextMax: 200,
  sosLocationTextMax: 240,
  sosNoteMax: 400,
  officialNoteMax: 500,
  relationshipMax: 60,
  notifTitleMax: 120,
  notifBodyMax: 320,
} as const;

export const DEFAULT_MAP_CENTER: [number, number] = [31.5204, 74.3587]; // Lahore city center (neutral demo default)

export const COMMUNITY_DISCLAIMER =
  'Based on community-submitted reports. Not verified crime statistics and not a guarantee of safety.';

export const SOS_DEMO_NOTICE =
  'This is an in-app demonstration, not a connection to police, ambulance, or emergency dispatch.';
