import * as SMS from 'expo-sms';

export type SmsOutcome = 'sent' | 'cancelled' | 'unknown' | 'unavailable';

// Android never reports whether the message went out, so only iOS ever returns 'sent'.
export async function composeSms(addresses: string[], message: string): Promise<SmsOutcome> {
  if (!(await SMS.isAvailableAsync())) return 'unavailable';
  const { result } = await SMS.sendSMSAsync(addresses, message);
  return result;
}
