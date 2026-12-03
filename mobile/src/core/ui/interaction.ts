import type { PressableStateCallbackType } from 'react-native';

export type Interaction = PressableStateCallbackType & { hovered?: boolean; focused?: boolean };
