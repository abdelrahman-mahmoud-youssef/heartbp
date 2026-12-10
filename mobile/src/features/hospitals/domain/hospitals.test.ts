import type { StyleSpecification } from '@maplibre/maplibre-react-native';

import {
  boundsOf,
  directionsUrl,
  distanceKm,
  hasEmergencyDepartment,
  hospitalName,
  listHospitals,
  roundedKm,
  searchKey,
  type Hospital,
} from './hospitals';
import { light } from '@/core/theme/tokens';

import { localizedStyle } from './map-style';

function hospital(id: string, change: Partial<Hospital> = {}): Hospital {
  return { id, latitude: 30.05, longitude: 31.24, governorate: 'cairo', ...change };
}

const tahrir = { latitude: 30.0444, longitude: 31.2357 };

const kasrAlAiny = hospital('way/1', {
  name: 'مستشفى قصر العيني',
  nameAr: 'مستشفى قصر العيني',
  nameEn: 'Kasr Al Ainy Hospital',
  latitude: 30.0311,
  longitude: 31.2283,
  emergency: 'yes',
});
const dokki = hospital('node/2', {
  name: 'Dar El Oyun Hospitals',
  latitude: 30.0386,
  longitude: 31.205,
  governorate: 'giza',
});
const heliopolis = hospital('node/3', {
  nameAr: 'مستشفى هليوبوليس',
  latitude: 30.0906,
  longitude: 31.3225,
  emergency: 'no',
});
const all = [heliopolis, dokki, kasrAlAiny];

const list = (change: Partial<Parameters<typeof listHospitals>[1]> = {}) =>
  listHospitals(all, { language: 'en', query: '', emergencyOnly: false, origin: null, ...change });

test('the name follows the app language, then the other language, then the default name', () => {
  expect(hospitalName(kasrAlAiny, 'ar')).toBe('مستشفى قصر العيني');
  expect(hospitalName(kasrAlAiny, 'en')).toBe('Kasr Al Ainy Hospital');
  expect(hospitalName(heliopolis, 'en')).toBe('مستشفى هليوبوليس');
  expect(hospitalName(hospital('node/9', { nameEn: 'Only English' }), 'ar')).toBe('Only English');
  expect(hospitalName(dokki, 'ar')).toBe('Dar El Oyun Hospitals');
});

test('names from the map data show Western digits', () => {
  expect(hospitalName(hospital('node/8', { nameAr: 'مستشفى ١٥ مايو' }), 'ar')).toBe(
    'مستشفى 15 مايو',
  );
});

test('distance is the great-circle distance in kilometres', () => {
  expect(distanceKm(tahrir, tahrir)).toBe(0);
  expect(distanceKm(tahrir, kasrAlAiny)).toBeCloseTo(1.64, 2);
  expect(distanceKm(tahrir, { latitude: 31.2001, longitude: 29.9187 })).toBeCloseTo(180, 0);
  expect(roundedKm(1.5949)).toBe(1.6);
  expect(roundedKm(12.4)).toBe(12);
});

test('with a location the list is nearest first; without one it is by name', () => {
  expect(list({ origin: tahrir }).map((l) => l.hospital.id)).toEqual(['way/1', 'node/2', 'node/3']);
  expect(list({ origin: tahrir })[0].distanceKm).toBeCloseTo(1.64, 2);
  expect(list().map((l) => l.name)).toEqual([
    'Dar El Oyun Hospitals',
    'Kasr Al Ainy Hospital',
    'مستشفى هليوبوليس',
  ]);
  expect(list().every((l) => l.distanceKm == null)).toBe(true);
});

test('only an explicit emergency=yes counts as an emergency department', () => {
  expect([kasrAlAiny, dokki, heliopolis].map(hasEmergencyDepartment)).toEqual([true, false, false]);
  expect(list({ emergencyOnly: true }).map((l) => l.hospital.id)).toEqual(['way/1']);
});

test('search matches Arabic and English names, ignoring case, hamza forms and diacritics', () => {
  const ids = (query: string, language: 'ar' | 'en' = 'en') =>
    list({ query, language }).map((l) => l.hospital.id);

  expect(ids('kasr')).toEqual(['way/1']);
  expect(ids('  KASR al ')).toEqual(['way/1']);
  expect(ids('قصر')).toEqual(['way/1']);
  expect(ids('العينى', 'ar')).toEqual(['way/1']);
  expect(ids('هِلْيوبوليس', 'ar')).toEqual(['node/3']);
  expect(ids('oyun')).toEqual(['node/2']);
  expect(ids('مستشفي')).toEqual(['way/1', 'node/3']);
  expect(ids('nothing like it')).toEqual([]);
  expect(searchKey('أإآة ى')).toBe('اااه ي');
});

test('directions open the platform maps app at the hospital', () => {
  expect(directionsUrl(kasrAlAiny, 'ios')).toBe(
    'https://maps.apple.com/?daddr=30.0311,31.2283&dirflg=d',
  );
  expect(directionsUrl(kasrAlAiny, 'android')).toBe(
    'https://www.google.com/maps/dir/?api=1&destination=30.0311,31.2283',
  );
});

test('the bounds cover every hospital', () => {
  expect(boundsOf(all)).toEqual([31.205, 30.0311, 31.3225, 30.0906]);
});

test('map place names follow the app language and land takes the app paper colour', () => {
  const style = {
    version: 8,
    sources: {},
    layers: [
      { id: 'bg', type: 'background' },
      {
        id: 'place',
        type: 'symbol',
        source: 'openmaptiles',
        layout: { 'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']] },
      },
      {
        id: 'shield',
        type: 'symbol',
        source: 'openmaptiles',
        layout: { 'text-field': ['to-string', ['get', 'ref']] },
      },
    ],
  } as StyleSpecification;

  const ar = localizedStyle(style, 'ar').layers;
  expect(ar[0]).toEqual({ ...style.layers[0], paint: { 'background-color': light.color.paper } });
  expect(ar[1]).toMatchObject({
    layout: { 'text-field': ['coalesce', ['get', 'name:ar'], ['get', 'name']] },
  });
  expect(ar[2]).toBe(style.layers[2]);
  expect(localizedStyle(style, 'en').layers[1]).toMatchObject({
    layout: {
      'text-field': [
        'coalesce',
        ['get', 'name:en'],
        ['get', 'name_en'],
        ['get', 'name:latin'],
        ['get', 'name'],
      ],
    },
  });
});
