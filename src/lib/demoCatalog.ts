import type { EmergencyServiceEntry, HelplineEntry } from '../types/mehfooz';

/**
 * Clearly labelled demonstration directory entries.
 * These are placeholder records used for hackathon demonstration and do NOT
 * represent authoritative emergency numbers or verified government services.
 */
export const DEMO_HELPLINES: Omit<HelplineEntry, 'createdAt'>[] = [
  {
    id: 'demo-police-1',
    name: 'Demo Police Dispatch Desk',
    category: 'Police',
    phone: '0000-1001',
    coverage: 'Demo City Region',
    hours: '24/7 (Demo Entry)',
    description:
      'Placeholder demo record illustrating a police helpline listing. Replace with your verified regional authority number before public release.',
    isDemoEntry: true,
  },
  {
    id: 'demo-ambulance-1',
    name: 'Demo Emergency Medical Line',
    category: 'Ambulance',
    phone: '0000-1002',
    coverage: 'Demo City Region',
    hours: '24/7 (Demo Entry)',
    description:
      'Placeholder demo record illustrating an ambulance hotline. Not connected to any medical dispatch service.',
    isDemoEntry: true,
  },
  {
    id: 'demo-fire-1',
    name: 'Demo Fire & Rescue Line',
    category: 'Fire',
    phone: '0000-1003',
    coverage: 'Demo City Region',
    hours: '24/7 (Demo Entry)',
    description:
      'Placeholder demo record for fire and rescue assistance. Verify official local numbers in your area.',
    isDemoEntry: true,
  },
  {
    id: 'demo-cyber-1',
    name: 'Demo Cybercrime Support Desk',
    category: 'Cybercrime',
    phone: '0000-1004',
    coverage: 'National Demo Scope',
    hours: 'Mon–Fri, 09:00–17:00 (Demo)',
    description:
      'Placeholder demo entry for online harassment, fraud, and digital safety reporting.',
    isDemoEntry: true,
  },
  {
    id: 'demo-women-1',
    name: 'Demo Women Protection Helpline',
    category: 'Women Protection',
    phone: '0000-1005',
    coverage: 'Regional Demo Scope',
    hours: '24/7 (Demo Entry)',
    description:
      'Placeholder demo entry representing confidential women protection and legal guidance resources.',
    isDemoEntry: true,
  },
  {
    id: 'demo-child-1',
    name: 'Demo Child Protection Helpline',
    category: 'Child Protection',
    phone: '0000-1006',
    coverage: 'Regional Demo Scope',
    hours: '24/7 (Demo Entry)',
    description:
      'Placeholder demo entry representing child safety and welfare support services.',
    isDemoEntry: true,
  },
];

export const DEMO_EMERGENCY_SERVICES: Omit<EmergencyServiceEntry, 'createdAt'>[] = [
  {
    id: 'demo-svc-hospital',
    name: 'Sample General Hospital (Demo)',
    type: 'Hospital',
    address: 'Sector A, Demo Boulevard (Not a verified location)',
    phone: '0000-2001',
    lat: 31.5245,
    lng: 74.3512,
    isDemoEntry: true,
  },
  {
    id: 'demo-svc-police',
    name: 'Sample Community Police Post (Demo)',
    type: 'Police Station',
    address: 'Main Square, Demo District (Not a verified location)',
    phone: '0000-2002',
    lat: 31.5182,
    lng: 74.3645,
    isDemoEntry: true,
  },
  {
    id: 'demo-svc-fire',
    name: 'Sample Fire Response Point (Demo)',
    type: 'Fire Station',
    address: 'Civic Ring Road (Not a verified location)',
    phone: '0000-2003',
    lat: 31.5128,
    lng: 74.3498,
    isDemoEntry: true,
  },
  {
    id: 'demo-svc-safe',
    name: 'Sample Community Safe Hub (Demo)',
    type: 'Safe Space',
    address: 'Library Lane, Demo Sector (Not a verified location)',
    phone: '0000-2004',
    lat: 31.5284,
    lng: 74.3621,
    isDemoEntry: true,
  },
];
