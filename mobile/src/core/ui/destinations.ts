import type { Href } from 'expo-router';
import type { ComponentProps } from 'react';

import type { Icon } from './icon';

type Destination = {
  key: 'home' | 'readings' | 'medications' | 'assistant' | 'more';
  href: Href;
  icon: ComponentProps<typeof Icon>['name'];
  activeIcon: ComponentProps<typeof Icon>['name'];
};

export const destinations: readonly Destination[] = [
  { key: 'home', href: '/', icon: 'home-outline', activeIcon: 'home' },
  { key: 'readings', href: '/readings', icon: 'pulse-outline', activeIcon: 'pulse' },
  { key: 'medications', href: '/medications', icon: 'medkit-outline', activeIcon: 'medkit' },
  { key: 'assistant', href: '/assistant', icon: 'chatbubbles-outline', activeIcon: 'chatbubbles' },
  { key: 'more', href: '/more', icon: 'menu-outline', activeIcon: 'menu' },
];

const sections: Record<Destination['key'], readonly string[]> = {
  home: ['/', '/symptoms', '/breathing', '/hospitals', '/nearest-hospitals', '/hospital'],
  readings: ['/readings', '/history', '/reading', '/targets', '/report'],
  medications: ['/medications', '/medication'],
  assistant: ['/assistant'],
  more: [
    '/more',
    '/settings',
    '/reminders',
    '/reminder-settings',
    '/devices',
    '/link-device',
    '/join-account',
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
