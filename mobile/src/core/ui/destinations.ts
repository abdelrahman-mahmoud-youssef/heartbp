import type { Href } from 'expo-router';
import type { ComponentProps } from 'react';

import type { Icon } from './icon';

type Destination = {
  key: 'today' | 'readings' | 'medications' | 'history' | 'hospitals' | 'settings';
  href: Href;
  icon: ComponentProps<typeof Icon>['name'];
};

export const destinations: readonly Destination[] = [
  { key: 'today', href: '/', icon: 'today-outline' },
  { key: 'readings', href: '/readings', icon: 'pulse-outline' },
  { key: 'medications', href: '/medications', icon: 'medkit-outline' },
  { key: 'history', href: '/history', icon: 'time-outline' },
  { key: 'hospitals', href: '/hospitals', icon: 'medical-outline' },
  { key: 'settings', href: '/settings', icon: 'settings-outline' },
];

const sections: Record<Destination['key'], readonly string[]> = {
  today: ['/', '/symptoms', '/breathing'],
  readings: ['/readings', '/reading', '/targets'],
  medications: ['/medications', '/medication', '/reminders'],
  history: ['/history', '/report'],
  hospitals: ['/hospitals'],
  settings: [
    '/settings',
    '/devices',
    '/link-device',
    '/emergency-contacts',
    '/emergency-number',
    '/about',
    '/privacy',
  ],
};

export function isActive(key: Destination['key'], pathname: string): boolean {
  return sections[key].some((path) =>
    path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`),
  );
}
