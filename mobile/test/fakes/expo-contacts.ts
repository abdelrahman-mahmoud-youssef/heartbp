type Picked = { name: string; phones: string[] } | null;

export const fakeContacts = {
  granted: true,
  picked: null as Picked,
  reset() {
    this.granted = true;
    this.picked = null;
  },
};

export async function requestPermissionsAsync() {
  return { granted: fakeContacts.granted, status: fakeContacts.granted ? 'granted' : 'denied' };
}

export class Contact {
  constructor(private readonly picked: NonNullable<Picked>) {}

  static async presentPicker(): Promise<Contact | null> {
    return fakeContacts.picked == null ? null : new Contact(fakeContacts.picked);
  }

  async getFullName() {
    return this.picked.name;
  }

  async getPhones() {
    return this.picked.phones.map((number) => ({ number }));
  }
}
