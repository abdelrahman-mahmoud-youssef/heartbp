import { Contact, requestPermissionsAsync } from 'expo-contacts';

export type Picked =
  { status: 'picked'; name: string; phone: string | null } | { status: 'cancelled' | 'denied' };

export async function pickFromAddressBook(): Promise<Picked> {
  const permission = await requestPermissionsAsync();
  if (!permission.granted) return { status: 'denied' };
  const contact = await Contact.presentPicker();
  if (contact == null) return { status: 'cancelled' };
  const [name, phones] = await Promise.all([contact.getFullName(), contact.getPhones()]);
  return { status: 'picked', name, phone: phones.find((p) => p.number)?.number ?? null };
}
