import { Stack } from 'expo-router';

import { useStackScreenOptions } from '@/core/ui/stack-options';

export default function AuthLayout() {
  const screenOptions = useStackScreenOptions();
  return <Stack screenOptions={screenOptions} />;
}
