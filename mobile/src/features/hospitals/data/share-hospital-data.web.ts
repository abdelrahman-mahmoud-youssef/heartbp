import { hospitalExtract } from './hospital-data';

// The licence of the extract (ODbL 4.6) asks that every user can get the data itself, free and machine-readable.
export async function shareHospitalData(): Promise<void> {
  const blob = new Blob([`${JSON.stringify(hospitalExtract, null, 2)}\n`], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'heartbp-hospitals-openstreetmap.json';
  link.click();
  URL.revokeObjectURL(url);
}
