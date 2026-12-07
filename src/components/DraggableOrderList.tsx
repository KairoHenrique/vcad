import React, { useCallback, useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  SharedValue,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { COLORS, RADIUS } from '../theme/colors';

const ROW_H = 64;
const SPRING = { duration: 400, dampingRatio: 0.82 } as const;

export type DraggableOrderItem = {
  key: string;
  label: string;
};

type Props = {
  items: DraggableOrderItem[];
  onOrderChange: (nextKeys: string[]) => void;
  onDraggingChange?: (dragging: boolean) => void;
};

function buildPositions(keys: string[]): Record<string, number> {
  const next: Record<string, number> = {};
  keys.forEach((key, index) => {
    next[key] = index;
  });
  return next;
}

function orderFromPositions(positions: Record<string, number>): string[] {
  return Object.keys(positions).sort(
    (a, b) => (positions[a] ?? 0) - (positions[b] ?? 0)
  );
}

function DraggableRow({
  itemKey,
  label,
  count,
  positions,
  onCommit,
  onDraggingChange,
}: {
  itemKey: string;
  label: string;
  count: number;
  positions: SharedValue<Record<string, number>>;
  onCommit: (nextKeys: string[]) => void;
  onDraggingChange?: (dragging: boolean) => void;
}) {
  const lifted = useSharedValue(0);
  const scale = useSharedValue(1);
  const top = useSharedValue((positions.get()[itemKey] ?? 0) * ROW_H);
  const startTop = useSharedValue(0);

  useAnimatedReaction(
    () => positions.get()[itemKey],
    (slot, prev) => {
      if (slot == null) return;
      if (slot !== prev && lifted.get() === 0) {
        top.set(withSpring(slot * ROW_H, SPRING));
      }
    }
  );

  const bumpHaptic = useCallback(() => {
    void Haptics.selectionAsync();
  }, []);

  const startHaptic = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const setDragging = useCallback(
    (active: boolean) => {
      onDraggingChange?.(active);
    },
    [onDraggingChange]
  );

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(280)
        .maxPointers(1)
        .onStart(() => {
          'worklet';
          lifted.set(1);
          scale.set(withSpring(1.04, SPRING));
          startTop.set(top.get());
          runOnJS(startHaptic)();
          runOnJS(setDragging)(true);
        })
        .onUpdate((e) => {
          'worklet';
          const nextTop = startTop.get() + e.translationY;
          top.set(nextTop);

          const from = positions.get()[itemKey] ?? 0;
          const to = Math.min(
            Math.max(Math.round(nextTop / ROW_H), 0),
            count - 1
          );
          if (to === from) return;

          const next = { ...positions.get() };
          for (const key of Object.keys(next)) {
            if (next[key] === to) next[key] = from;
          }
          next[itemKey] = to;
          positions.set(next);
          runOnJS(bumpHaptic)();
        })
        .onFinalize(() => {
          'worklet';
          lifted.set(0);
          scale.set(withSpring(1, SPRING));
          const slot = positions.get()[itemKey] ?? 0;
          top.set(withSpring(slot * ROW_H, SPRING));
          runOnJS(setDragging)(false);
          runOnJS(onCommit)(orderFromPositions(positions.get()));
        }),
    [
      bumpHaptic,
      count,
      itemKey,
      onCommit,
      positions,
      setDragging,
      startHaptic,
      top,
      lifted,
      scale,
      startTop,
    ]
  );

  const style = useAnimatedStyle(() => ({
    top: top.get(),
    zIndex: lifted.get() === 1 ? 20 : 1,
    elevation: lifted.get() === 1 ? 8 : 0,
    opacity: lifted.get() === 1 ? 0.97 : 1,
    transform: [{ scale: scale.get() }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.row, style]}>
        <View style={styles.handle}>
          <Ionicons name="menu" size={18} color={COLORS.textMuted} />
        </View>
        <View style={styles.textCol}>
          <Text style={styles.label} numberOfLines={2}>
            {label}
          </Text>
          <Text style={styles.hint}>Segure e arraste</Text>
        </View>
        <Ionicons name="swap-vertical" size={18} color={COLORS.textMuted} />
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * Lista de reordenação estilo ícones do celular:
 * segura → levanta → arrasta → solta na nova posição.
 */
export function DraggableOrderList({
  items,
  onOrderChange,
  onDraggingChange,
}: Props) {
  const keys = useMemo(() => items.map((i) => i.key), [items]);
  const labelByKey = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of items) map[item.key] = item.label;
    return map;
  }, [items]);

  const positions = useSharedValue(buildPositions(keys));

  useEffect(() => {
    positions.set(buildPositions(keys));
  }, [keys, positions]);

  const handleCommit = useCallback(
    (nextKeys: string[]) => {
      onOrderChange(nextKeys);
    },
    [onOrderChange]
  );

  return (
    <View style={{ height: Math.max(keys.length, 1) * ROW_H }}>
      {keys.map((key) => (
        <DraggableRow
          key={key}
          itemKey={key}
          label={labelByKey[key] || key}
          count={keys.length}
          positions={positions}
          onCommit={handleCommit}
          onDraggingChange={onDraggingChange}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: ROW_H - 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  handle: {
    width: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
  hint: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
});
