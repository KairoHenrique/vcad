import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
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

const SPRING = { duration: 320, dampingRatio: 0.86 } as const;

export type DraggableOrderItem = {
  key: string;
  label: string;
};

type RenderArgs = {
  itemKey: string;
  label: string;
  dragging: boolean;
};

type Props = {
  items: DraggableOrderItem[];
  itemHeight: number;
  /** true = arrasta na hora (sem long-press) */
  reorderEnabled: boolean;
  onOrderChange: (nextKeys: string[]) => void;
  onDraggingChange?: (dragging: boolean) => void;
  renderItem: (args: RenderArgs) => React.ReactNode;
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

/** Empurra os outros itens (estilo home screen). */
function shiftPositions(
  positions: Record<string, number>,
  itemKey: string,
  to: number
): Record<string, number> {
  const from = positions[itemKey];
  if (from == null || from === to) return positions;

  const next: Record<string, number> = { ...positions };
  if (to > from) {
    for (const key of Object.keys(next)) {
      const slot = next[key];
      if (key === itemKey) continue;
      if (slot > from && slot <= to) next[key] = slot - 1;
    }
  } else {
    for (const key of Object.keys(next)) {
      const slot = next[key];
      if (key === itemKey) continue;
      if (slot >= to && slot < from) next[key] = slot + 1;
    }
  }
  next[itemKey] = to;
  return next;
}

function DraggableRow({
  itemKey,
  label,
  count,
  itemHeight,
  positions,
  reorderEnabled,
  onCommit,
  onDraggingChange,
  renderItem,
}: {
  itemKey: string;
  label: string;
  count: number;
  itemHeight: number;
  positions: SharedValue<Record<string, number>>;
  reorderEnabled: boolean;
  onCommit: (nextKeys: string[]) => void;
  onDraggingChange?: (dragging: boolean) => void;
  renderItem: (args: RenderArgs) => React.ReactNode;
}) {
  const lifted = useSharedValue(0);
  const scale = useSharedValue(1);
  const top = useSharedValue((positions.value[itemKey] ?? 0) * itemHeight);
  const startTop = useSharedValue(0);
  const dragUi = useSharedValue(0);
  const [dragging, setDraggingLocal] = useState(false);

  useAnimatedReaction(
    () => positions.value[itemKey],
    (slot, prev) => {
      if (slot == null) return;
      if (slot !== prev && lifted.value === 0) {
        top.value = withSpring(slot * itemHeight, SPRING);
      }
    }
  );

  useAnimatedReaction(
    () => dragUi.value,
    (v, prev) => {
      if (v !== prev) runOnJS(setDraggingLocal)(v === 1);
    }
  );

  const bumpHaptic = useCallback(() => {
    void Haptics.selectionAsync();
  }, []);

  const startHaptic = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, []);

  const setDragging = useCallback(
    (active: boolean) => {
      onDraggingChange?.(active);
    },
    [onDraggingChange]
  );

  const pan = useMemo(() => {
    const g = Gesture.Pan()
      .enabled(reorderEnabled)
      .maxPointers(1)
      .activeOffsetY([-6, 6])
      .failOffsetX([-24, 24])
      .onStart(() => {
        'worklet';
        lifted.value = 1;
        dragUi.value = 1;
        scale.value = withSpring(1.03, SPRING);
        startTop.value = top.value;
        runOnJS(startHaptic)();
        runOnJS(setDragging)(true);
      })
      .onUpdate((e) => {
        'worklet';
        const maxTop = Math.max(0, (count - 1) * itemHeight);
        const nextTop = Math.min(
          Math.max(startTop.value + e.translationY, -itemHeight * 0.12),
          maxTop + itemHeight * 0.12
        );
        top.value = nextTop;

        const from = positions.value[itemKey] ?? 0;
        const to = Math.min(
          Math.max(Math.round(nextTop / itemHeight), 0),
          count - 1
        );
        if (to === from) return;

        positions.value = shiftPositions(positions.value, itemKey, to);
        runOnJS(bumpHaptic)();
      })
      .onFinalize(() => {
        'worklet';
        lifted.value = 0;
        dragUi.value = 0;
        scale.value = withSpring(1, SPRING);
        const slot = positions.value[itemKey] ?? 0;
        top.value = withSpring(slot * itemHeight, SPRING);
        runOnJS(setDragging)(false);
        runOnJS(onCommit)(orderFromPositions(positions.value));
      });
    return g;
  }, [
    bumpHaptic,
    count,
    itemHeight,
    itemKey,
    onCommit,
    positions,
    reorderEnabled,
    setDragging,
    startHaptic,
  ]);

  const style = useAnimatedStyle(() => ({
    top: top.value,
    zIndex: lifted.value === 1 ? 30 : 1,
    elevation: lifted.value === 1 ? 10 : 0,
    opacity: lifted.value === 1 ? 0.96 : 1,
    transform: [{ scale: scale.value }],
    shadowColor: '#000',
    shadowOpacity: lifted.value === 1 ? 0.45 : 0,
    shadowRadius: lifted.value === 1 ? 12 : 0,
    shadowOffset: { width: 0, height: 6 },
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.row, { height: itemHeight - 10 }, style]}>
        {renderItem({ itemKey, label, dragging })}
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * Lista de reordenação. Com `reorderEnabled`, arrasta na hora (sem segurar).
 */
export function DraggableOrderList({
  items,
  itemHeight,
  reorderEnabled,
  onOrderChange,
  onDraggingChange,
  renderItem,
}: Props) {
  const keys = useMemo(() => items.map((i) => i.key), [items]);
  const labelByKey = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of items) map[item.key] = item.label;
    return map;
  }, [items]);

  const positions = useSharedValue(buildPositions(keys));

  useEffect(() => {
    positions.value = buildPositions(keys);
  }, [keys, positions]);

  const handleCommit = useCallback(
    (nextKeys: string[]) => {
      onOrderChange(nextKeys);
    },
    [onOrderChange]
  );

  return (
    <View style={{ height: Math.max(keys.length, 1) * itemHeight }}>
      {keys.map((key) => (
        <DraggableRow
          key={key}
          itemKey={key}
          label={labelByKey[key] || key}
          count={keys.length}
          itemHeight={itemHeight}
          positions={positions}
          reorderEnabled={reorderEnabled}
          onCommit={handleCommit}
          onDraggingChange={onDraggingChange}
          renderItem={renderItem}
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
  },
});
