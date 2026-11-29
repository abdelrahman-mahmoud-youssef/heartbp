import { deviceTimeZone } from './device-time-zone';

test.each([
  ['Africa/Cairo', 'Asia/Riyadh', 'Africa/Cairo'],
  [undefined, 'Asia/Riyadh', 'Asia/Riyadh'],
  ['', 'America/Argentina/Buenos_Aires', 'America/Argentina/Buenos_Aires'],
  [undefined, 'GMT+1', 'UTC'],
  [undefined, null, 'UTC'],
  ['UTC', null, 'UTC'],
])('Intl %p with the native zone %p gives %p', (intl, native, expected) => {
  expect(
    deviceTimeZone(
      () => intl,
      () => native,
    ),
  ).toBe(expected);
});
