import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';

import { useTokens } from '@/core/theme/theme-provider';

export function useLayout() {
  const { width } = useWindowDimensions();
  const { breakpoint } = useTokens();
  return { medium: width >= breakpoint.medium, wide: width >= breakpoint.wide };
}

export const SideNavContext = createContext(false);

export function useInSideNav(): boolean {
  return useContext(SideNavContext);
}
