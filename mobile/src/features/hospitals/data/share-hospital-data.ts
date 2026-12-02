import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

import { hospitalExtract } from './hospital-data';

// The licence of the extract (ODbL 4.6) asks that every user can get the data itself, free and machine-readable.
export async function shareHospitalData(dialogTitle: string): Promise<void> {
  const file = new File(Paths.cache, 'heartbp-hospitals-openstreetmap.json');
  file.create({ overwrite: true });
  file.write(`${JSON.stringify(hospitalExtract, null, 2)}\n`);
  await shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle });
}
