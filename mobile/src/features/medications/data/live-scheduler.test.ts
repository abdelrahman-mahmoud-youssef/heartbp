import { liveScheduler } from './live-scheduler';

const scheduler = () => ({ sync: jest.fn() });

test('the attached scheduler is the live one until it is detached', () => {
  const app = scheduler();
  const detach = liveScheduler.attach(app);
  expect(liveScheduler.current()).toBe(app);

  detach();
  expect(liveScheduler.current()).toBeNull();
});

test('detaching a replaced scheduler leaves its replacement live', () => {
  const old = scheduler();
  const replacement = scheduler();
  const detachOld = liveScheduler.attach(old);
  const detachReplacement = liveScheduler.attach(replacement);

  detachOld();
  expect(liveScheduler.current()).toBe(replacement);
  detachReplacement();
});
