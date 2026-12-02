import { writeFile } from 'node:fs/promises';

const ENDPOINT = 'https://overpass-api.de/api/interpreter';
const USER_AGENT = 'HeartBP-hospitals-extract/1 (offline hospital list for a patient app)';
const OUTPUT = new URL('../assets/data/hospitals.json', import.meta.url);
const FORMAT_VERSION = 1;

const GOVERNORATES = [
  { key: 'cairo', iso: 'EG-C' },
  { key: 'giza', iso: 'EG-GZ' },
];

const ADDRESS_PARTS = ['housenumber', 'street', 'suburb', 'district', 'city', 'postcode'];

function query(iso) {
  return `[out:json][timeout:180];
area["ISO3166-2"="${iso}"]["boundary"="administrative"]->.governorate;
nwr["amenity"="hospital"](area.governorate);
out tags center;`;
}

async function fetchHospitals(iso) {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'User-Agent': USER_AGENT,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ data: query(iso) }),
  });
  if (!response.ok) throw new Error(`Overpass answered ${response.status} for ${iso}`);
  const body = await response.json();
  if (body.remark != null) throw new Error(`Overpass remark for ${iso}: ${body.remark}`);
  return body.elements;
}

function present(value) {
  const trimmed = value?.trim();
  return trimmed == null || trimmed === '' ? undefined : trimmed;
}

function phones(tags) {
  const raw = present(tags.phone) ?? present(tags['contact:phone']);
  return raw
    ?.split(';')
    .map((p) => p.trim())
    .filter((p) => p !== '');
}

function address(tags) {
  const parts = Object.fromEntries(
    ADDRESS_PARTS.flatMap((part) => {
      const value = present(tags[`addr:${part}`]);
      return value == null ? [] : [[part, value]];
    }),
  );
  return Object.keys(parts).length === 0 ? undefined : parts;
}

function toHospital(element, governorate) {
  const tags = element.tags ?? {};
  const point = element.type === 'node' ? element : element.center;
  return {
    id: `${element.type}/${element.id}`,
    name: present(tags.name),
    nameAr: present(tags['name:ar']),
    nameEn: present(tags['name:en']),
    latitude: point.lat,
    longitude: point.lon,
    governorate,
    emergency: present(tags.emergency),
    phones: phones(tags),
    address: address(tags),
    operatorType: present(tags['operator:type']),
  };
}

async function main() {
  const byId = new Map();
  let unnamed = 0;
  let inBoth = 0;
  for (const { key, iso } of GOVERNORATES) {
    for (const element of await fetchHospitals(iso)) {
      const hospital = toHospital(element, key);
      if (hospital.name == null && hospital.nameAr == null && hospital.nameEn == null) unnamed += 1;
      else if (byId.has(hospital.id)) inBoth += 1;
      else byId.set(hospital.id, hospital);
    }
  }
  const hospitals = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  const extract = {
    formatVersion: FORMAT_VERSION,
    generatedAt: new Date().toISOString(),
    source: 'OpenStreetMap, via the Overpass API',
    licence: 'Open Database License (ODbL) 1.0, https://opendatacommons.org/licenses/odbl/1-0/',
    attribution: '© OpenStreetMap contributors, https://www.openstreetmap.org/copyright',
    hospitals,
  };
  await writeFile(OUTPUT, `${JSON.stringify(extract, null, 2)}\n`);

  const count = (pick) => hospitals.filter(pick).length;
  console.log(
    JSON.stringify(
      {
        total: hospitals.length,
        cairo: count((h) => h.governorate === 'cairo'),
        giza: count((h) => h.governorate === 'giza'),
        arabicName: count((h) => h.nameAr != null),
        englishName: count((h) => h.nameEn != null),
        anyName: count((h) => h.name != null),
        phone: count((h) => h.phones != null),
        emergencyYes: count((h) => h.emergency === 'yes'),
        skippedUnnamed: unnamed,
        inBothGovernorates: inBoth,
      },
      null,
      2,
    ),
  );
}

await main();
