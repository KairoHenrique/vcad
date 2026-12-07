import React from 'react';
import { Pressable, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type PressableScaleProps = {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  haptic?: 'selection' | 'light' | 'none';
  scaleTo?: number;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'link';
};

export const PressableScale: React.FC<PressableScaleProps> = ({
  children,
  onPress,
  disabled,
  style,
  haptic = 'selection',
  scaleTo = 0.97,
  accessibilityLabel,
  accessibilityRole = 'button',
}) => {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  const fireHaptic = () => {
    if (haptic === 'none') return;
    if (haptic === 'light') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      return;
    }
    void Haptics.selectionAsync();
  };

  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPressIn={() => {
        scale.set(
          withTiming(scaleTo, { duration: 110, easing: EASE_OUT })
        );
      }}
      onPressOut={() => {
        scale.set(withTiming(1, { duration: 140, easing: EASE_OUT }));
      }}
      onPress={() => {
        if (disabled) return;
        fireHaptic();
        onPress?.();
      }}
      style={[animatedStyle, style]}
    >
      {children}
    </AnimatedPressable>
  );
};
