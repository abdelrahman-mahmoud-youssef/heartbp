import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking, Platform } from 'react-native';

import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';

import { fakeFileSystem } from '../../../../test/fakes/expo-file-system';
import { fakeLocation } from '../../../../test/fakes/expo-location';
import { fakeSharing } from '../../../../test/fakes/expo-sharing';
import { fakeMap } from '../../../../test/fakes/maplibre';
import { renderApp } from '../../../../test/render-app';
import { expectAccessible } from '../../../../test/screen-checks';
import { hospitals } from '../data/hospital-data';
import { hasEmergencyDepartment, listHospitals } from '../domain/hospitals';
import { HospitalDataCredits } from './hospital-data-credits';
import { HospitalDetailsScreen } from './hospital-details-screen';
import { HospitalsScreen } from './hospitals-screen';

jest.mock('expo-router', () => {
  const { useEffect, useReducer } = jest.requireActual<typeof import('react')>('react');
  const listeners = new Set<() => void>();
  let params: Record<string, string | undefined> = {};
  return {
    router: {
      push: jest.fn(),
      back: jest.fn(),
      setParams: (change: Record<string, string | undefined>) => {
        params = { ...params, ...change };
        listeners.forEach((listener) => listener());
      },
    },
    currentParams: () => params,
    resetParams: () => {
      params = {};
    },
    useLocalSearchParams: () => {
      const [, rerender] = useReducer((n: number) => n + 1, 0);
      useEffect(() => {
        listeners.add(rerender);
        return () => void listeners.delete(rerender);
      }, []);
      return params;
    },
  };
});

const routeParams = () =>
  (
    jest.requireMock('expo-router') as { currentParams: () => Record<string, unknown> }
  ).currentParams();

const PAGE_SIZE = 20;

const tahrir = { latitude: 30.0444, longitude: 31.2357 };
const withPhone = hospitals.find((h) => h.phones != null)!;
const withoutPhone = hospitals.find((h) => h.phones == null)!;

const offline = () => Promise.reject(new TypeError('Network request failed'));
const style = {
  version: 8,
  sources: {},
  layers: [
    {
      id: 'place',
      type: 'symbol',
      source: 'openmaptiles',
      layout: { 'text-field': ['get', 'name'] },
    },
  ],
};

function rows() {
  return screen.getAllByTestId(/^hospital-(node|way|relation)\//);
}

beforeEach(() => {
  jest.clearAllMocks();
  (jest.requireMock('expo-router') as { resetParams: () => void }).resetParams();
  fakeLocation.reset();
  fakeMap.reset();
  fakeSharing.reset();
  fakeFileSystem.reset();
  global.fetch = jest.fn(offline);
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

afterEach(() => jest.restoreAllMocks());

describe.each(['ar', 'en'] as const)('in %s', (language) => {
  const expected = (origin: typeof tahrir | null, change = {}) =>
    listHospitals(hospitals, { language, query: '', emergencyOnly: false, origin, ...change });

  test('offline, the whole list works sorted by name, and the map says it needs the internet', async () => {
    await renderApp(<HospitalsScreen />, { language });

    await waitFor(() =>
      expect(screen.getByTestId('map-status')).toHaveTextContent(
        text(language, 'hospitals.mapUnavailable'),
      ),
    );
    expectAccessible('hospitals-screen');
    expect(screen.queryByTestId('hospital-map')).toBeNull();
    expect(screen.getByTestId('sort-status')).toHaveTextContent(
      text(language, 'hospitals.sortedByName'),
    );
    expect(rows()).toHaveLength(PAGE_SIZE);
    expect(rows()[0]).toHaveTextContent(expected(null)[0].name, { exact: false });
    expect(
      screen.getByText(
        text(language, 'clinical.hospitals.callNotice').replace('{{number}}', '⁦123⁩'),
      ),
    ).toBeOnTheScreen();
  });

  test('the list comes in pages of 20, and the page is kept in the route', async () => {
    await renderApp(<HospitalsScreen />, { language });

    await fireEvent.press(screen.getByTestId('hospital-pages-next'));

    expect(routeParams()).toMatchObject({ page: '2' });
    expect(rows()[0]).toHaveTextContent(expected(null)[PAGE_SIZE].name, { exact: false });
    expect(screen.getByTestId('hospital-pages-previous').props.accessibilityState).toMatchObject({
      disabled: false,
    });
  });

  test('the list is by name until the patient sorts by distance, then the nearest comes first', async () => {
    fakeLocation.permission = { granted: true, status: 'granted', canAskAgain: true };
    fakeLocation.lastKnown = { coords: tahrir, timestamp: 0 };

    await renderApp(<HospitalsScreen />, { language });
    expect(screen.getByTestId('sort-status')).toHaveTextContent(
      text(language, 'hospitals.sortedByName'),
    );
    await fireEvent.press(screen.getByTestId('sort-by-distance'));
    expect(routeParams()).toMatchObject({ sort: 'distance' });

    await waitFor(() =>
      expect(screen.getByTestId('sort-status')).toHaveTextContent(
        text(language, 'hospitals.sortedByDistance'),
      ),
    );
    const nearest = expected(tahrir)[0];
    expect(rows()[0]).toHaveTextContent(nearest.name, { exact: false });
    expect(rows()[0].props.accessibilityLabel).toContain(nearest.name);
    expect(fakeLocation.requests).toBe(0);
  });

  test('location is asked for only when the patient chooses to sort by distance', async () => {
    fakeLocation.lastKnown = { coords: tahrir, timestamp: 0 };

    await renderApp(<HospitalsScreen />, { language });
    await waitFor(() =>
      expect(screen.getByTestId('sort-status')).toHaveTextContent(
        text(language, 'hospitals.sortedByName'),
      ),
    );
    expect(fakeLocation.requests).toBe(0);
    await fireEvent.press(screen.getByTestId('sort-by-distance'));

    await waitFor(() =>
      expect(rows()[0]).toHaveTextContent(expected(tahrir)[0].name, { exact: false }),
    );
    expect(fakeLocation.requests).toBe(1);
  });

  test('search finds hospitals by Arabic or English name', async () => {
    await renderApp(<HospitalsScreen />, { language });
    const search = screen.getByLabelText(text(language, 'hospitals.search'));

    for (const query of ['مستشفى', 'hospital']) {
      await fireEvent.changeText(search, query);
      const matches = expected(null, { query });
      expect(matches.length).toBeGreaterThan(0);
      expect(rows()).toHaveLength(Math.min(matches.length, PAGE_SIZE));
    }
    await fireEvent.changeText(search, 'zzzz');
    expect(screen.getByText(text(language, 'hospitals.noMatch'))).toBeOnTheScreen();
  });

  test('the emergency filter keeps only hospitals tagged with an emergency department', async () => {
    await renderApp(<HospitalsScreen />, { language });
    const toggle = screen.getByTestId('emergency-only');
    expect(toggle.props.accessibilityLabel).toBe(
      text(language, 'clinical.hospitals.emergencyOnly'),
    );

    await fireEvent.press(toggle);

    const tagged = hospitals.filter(hasEmergencyDepartment);
    expect(toggle.props.accessibilityState).toEqual({ checked: true });
    expect(rows()).toHaveLength(Math.min(tagged.length, PAGE_SIZE));
    for (const row of rows()) {
      expect(
        within(row).getByText(text(language, 'clinical.hospitals.emergencyListed')),
      ).toBeOnTheScreen();
    }
  });

  test('online, the map shows the listed hospitals in the app language and a pin opens one', async () => {
    global.fetch = jest.fn(async () => new Response(JSON.stringify(style), { status: 200 }));

    await renderApp(<HospitalsScreen />, { language });

    expect(
      await screen.findByTestId('hospital-map', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(screen.getByText(text(language, 'hospitals.mapAttribution'))).toBeOnTheScreen();
    expect(JSON.stringify(fakeMap.styles.at(-1))).toContain(`"name:${language}"`);
    const source = fakeMap.sources.at(-1)!;
    expect((source.data as GeoJSON.FeatureCollection).features).toHaveLength(hospitals.length);
    source.onPress?.({ nativeEvent: { features: [{ properties: { id: withPhone.id } }] } });
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/hospital/[id]',
      params: { id: withPhone.id },
    });
  });

  test('the data credits share the data file and open the licence page', async () => {
    await renderApp(<HospitalDataCredits />, { language });

    await fireEvent.press(
      screen.getByRole('button', { name: text(language, 'hospitals.shareData') }),
    );
    await waitFor(() => expect(fakeSharing.shared).toHaveLength(1));
    const [shared] = fakeSharing.shared;
    expect(shared.existed).toBe(true);
    expect(shared.options).toMatchObject({ mimeType: 'application/json' });
    expect(JSON.parse(fakeFileSystem.contents.get(shared.url)!)).toMatchObject({
      licence: expect.stringContaining('Open Database License'),
      hospitals: expect.arrayContaining([expect.objectContaining({ id: withPhone.id })]),
    });

    await fireEvent.press(
      screen.getByRole('button', { name: text(language, 'hospitals.openCopyright') }),
    );
    expect(Linking.openURL).toHaveBeenCalledWith('https://www.openstreetmap.org/copyright');
  });

  test('a hospital with a number can be called, and directions open the maps app', async () => {
    router.setParams({ id: withPhone.id });

    await renderApp(<HospitalDetailsScreen />, { language });

    expectAccessible('hospital-details-screen');
    await fireEvent.press(screen.getByTestId('hospital-call'));
    expect(Linking.openURL).toHaveBeenCalledWith(`tel:${withPhone.phones![0]}`);
    await fireEvent.press(screen.getByTestId('hospital-directions'));
    expect(Linking.openURL).toHaveBeenLastCalledWith(
      Platform.OS === 'ios'
        ? `https://maps.apple.com/?daddr=${withPhone.latitude},${withPhone.longitude}&dirflg=d`
        : `https://www.google.com/maps/dir/?api=1&destination=${withPhone.latitude},${withPhone.longitude}`,
    );
  });

  test('a hospital with no known number shows no call button', async () => {
    router.setParams({ id: withoutPhone.id });

    await renderApp(<HospitalDetailsScreen />, { language });

    expectAccessible('hospital-details-screen');
    expect(screen.queryByTestId('hospital-call')).toBeNull();
    expect(screen.getByText(text(language, 'hospitals.noPhone'))).toBeOnTheScreen();
    expect(screen.getByTestId('hospital-directions')).toBeOnTheScreen();
  });
});

function text(language: Language, key: string): string {
  const file: unknown = language === 'ar' ? ar : en;
  return key.split('.').reduce<any>((node, part) => node[part], file);
}
