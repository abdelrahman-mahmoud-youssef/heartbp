import { westernDigits } from '@/core/i18n/format';
import type { Language } from '@/core/i18n/language';

export type Hospital = {
  id: string;
  name?: string;
  nameAr?: string;
  nameEn?: string;
  latitude: number;
  longitude: number;
  governorate: 'cairo' | 'giza';
  emergency?: string;
  phones?: string[];
  address?: Partial<
    Record<'housenumber' | 'street' | 'suburb' | 'district' | 'city' | 'postcode', string>
  >;
  operatorType?: string;
};

export type Point = { latitude: number; longitude: number };

export const EGYPT_AMBULANCE = '123';

export type HospitalSort = 'distance' | 'name';

export type ListedHospital = { hospital: Hospital; name: string; distanceKm: number | null };

// Every hospital in the extract has at least one of the three names.
export function hospitalName(hospital: Hospital, language: Language): string {
  const [own, other] =
    language === 'ar' ? [hospital.nameAr, hospital.nameEn] : [hospital.nameEn, hospital.nameAr];
  return westernDigits((own ?? other ?? hospital.name) as string);
}

// Only an explicit emergency=yes counts: a missing tag says nothing about the hospital.
export function hasEmergencyDepartment(hospital: Hospital): boolean {
  return hospital.emergency === 'yes';
}

const EARTH_RADIUS_KM = 6371.0088;

export function distanceKm(from: Point, to: Point): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(to.latitude - from.latitude);
  const dLon = rad(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(from.latitude)) * Math.cos(rad(to.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

// Patients type hamza, taa marbuta and alef maqsura forms interchangeably, and rarely add diacritics.
export function searchKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[ً-ٰٟـ̀-ͯ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function matches(hospital: Hospital, query: string): boolean {
  return [hospital.name, hospital.nameAr, hospital.nameEn].some(
    (name) => name != null && searchKey(name).includes(query),
  );
}

export function listHospitals(
  hospitals: readonly Hospital[],
  options: {
    language: Language;
    query: string;
    emergencyOnly: boolean;
    origin: Point | null;
    sort?: HospitalSort;
  },
): ListedHospital[] {
  const byName = options.sort === 'name';
  const query = searchKey(options.query);
  const collator = new Intl.Collator(options.language);
  return hospitals
    .filter((h) => !options.emergencyOnly || hasEmergencyDepartment(h))
    .filter((h) => query === '' || matches(h, query))
    .map((hospital) => ({
      hospital,
      name: hospitalName(hospital, options.language),
      distanceKm: options.origin == null ? null : distanceKm(options.origin, hospital),
    }))
    .sort((a, b) =>
      !byName && a.distanceKm != null && b.distanceKm != null
        ? a.distanceKm - b.distanceKm
        : collator.compare(a.name, b.name),
    );
}

export function roundedKm(km: number): number {
  return km < 10 ? Math.round(km * 10) / 10 : Math.round(km);
}

export function boundsOf(points: readonly Point[]): [number, number, number, number] {
  const lons = points.map((p) => p.longitude);
  const lats = points.map((p) => p.latitude);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

export function directionsUrl(to: Point, os: 'ios' | 'android'): string {
  const at = `${to.latitude},${to.longitude}`;
  return os === 'ios'
    ? `https://maps.apple.com/?daddr=${at}&dirflg=d`
    : `https://www.google.com/maps/dir/?api=1&destination=${at}`;
}
