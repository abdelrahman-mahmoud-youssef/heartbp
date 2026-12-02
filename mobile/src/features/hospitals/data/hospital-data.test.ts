import { hospitalExtract, hospitals } from './hospital-data';

test('the bundled extract carries its source and licence notice', () => {
  expect(hospitalExtract.formatVersion).toBe(1);
  expect(hospitalExtract.licence).toContain('Open Database License');
  expect(hospitalExtract.attribution).toContain('OpenStreetMap contributors');
  expect(Number.isNaN(Date.parse(hospitalExtract.generatedAt))).toBe(false);
});

test('every hospital has an OSM id, a name and a point in Cairo or Giza', () => {
  expect(hospitals.length).toBeGreaterThan(0);
  expect(new Set(hospitals.map((h) => h.id)).size).toBe(hospitals.length);
  for (const h of hospitals) {
    expect(h.id).toMatch(/^(node|way|relation)\/\d+$/);
    expect(h.name ?? h.nameAr ?? h.nameEn).toEqual(expect.any(String));
    expect(['cairo', 'giza']).toContain(h.governorate);
    expect(h.latitude).toBeGreaterThan(28.5);
    expect(h.latitude).toBeLessThan(30.6);
    expect(h.longitude).toBeGreaterThan(28.5);
    expect(h.longitude).toBeLessThan(32.5);
    for (const phone of h.phones ?? []) expect(phone.trim()).not.toBe('');
  }
});
