import { defaultRegion, regionName } from './region';

test('the region defaults to the device region, or Egypt when the device has none', () => {
  expect(defaultRegion('sa')).toBe('SA');
  expect(defaultRegion('DE')).toBe('DE');
  expect(defaultRegion(null)).toBe('EG');
  expect(defaultRegion('419')).toBe('EG');
});

test('a region is named in the app language', () => {
  expect(regionName('EG', 'en')).toBe('Egypt');
  expect(regionName('EG', 'ar')).toBe('مصر');
});
