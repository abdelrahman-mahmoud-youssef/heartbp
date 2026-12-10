import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { View } from 'react-native';

// The one icon outside Ionicons (decided 2026-12-10 by the product owner): Ionicons has no robot.
export function RobotIcon({ color, size }: { color: string; size: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="icon-robot"
    >
      <MaterialCommunityIcons name="robot-happy" size={size} color={color} />
    </View>
  );
}
