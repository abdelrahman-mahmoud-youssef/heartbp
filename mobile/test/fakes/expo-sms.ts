export const fakeSms = {
  available: true,
  result: 'sent' as 'sent' | 'cancelled' | 'unknown',
  sent: [] as { addresses: string[]; message: string }[],
  reset() {
    this.available = true;
    this.result = 'sent';
    this.sent = [];
  },
};

export async function isAvailableAsync() {
  return fakeSms.available;
}

export async function sendSMSAsync(addresses: string | string[], message: string) {
  fakeSms.sent.push({ addresses: [addresses].flat(), message });
  return { result: fakeSms.result };
}
