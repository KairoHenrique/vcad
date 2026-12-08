import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import Animated, {
  SharedValue,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

const SPRING = { damping: 20, stiffness: 220 } as const;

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

function indexOfKey(order: string[], key: string): number {
  'worklet';
  for (let i = 0; i < order.length; i++) {
    if (order[i] === key) return i;
  }
  return -1;
}

function moveKey(order: string[], key: string, to: number): string[] {
  'worklet';
  const from = indexOfKey(order, key);
  if (from < 0 || from === to) return order;
  const next = order.slice();
  next.splice(from, 1);
  const clamped = Math.max(0, Math.min(next.length, to));
  next.splice(clamped, 0, key);
  return next;
}

function DraggableRow({
  itemKey,
  label,
  count,
  itemHeight,
  order,
  reorderEnabled,
  onCommit,
  onDraggingChange,
  renderItem,
}: {
  itemKey: string;
  label: string;
  count: number;
  itemHeight: number;
  order: SharedValue<string[]>;
  reorderEnabled: boolean;
  onCommit: (nextKeys: string[]) => void;
  onDraggingChange?: (dragging: boolean) => void;
  renderItem: (args: RenderArgs) => React.ReactNode;
}) {
  const lifted = useSharedValue(0);
  const scale = useSharedValue(1);
  const initialIndex = indexOfKey(order.value, itemKey);
  const top = useSharedValue(Math.max(0, initialIndex) * itemHeight);
  const startTop = useSharedValue(0);
  const [dragging, setDraggingLocal] = useState(false);

  useAnimatedReaction(
    () => indexOfKey(order.value, itemKey),
    (slot, prev) => {
      if (slot < 0) return;
      if (slot !== prev && lifted.value === 0) {
        top.value = withSpring(slot * itemHeight, SPRING);
      }
    }
  );

  const bumpHaptic = useCallback(() => {
    void Haptics.selectionAsync().catch(() => undefined);
  }, []);

  const startHaptic = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
      () => undefined
    );
  }, []);

  const setDragging = useCallback(
    (active: boolean) => {
      setDraggingLocal(active);
      onDraggingChange?.(active);
    },
    [onDraggingChange]
  );

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(reorderEnabled)
        .maxPointers(1)
        .activeOffsetY([-8, 8])
        .failOffsetX([-28, 28])
        .onStart(() => {
          'worklet';
          lifted.value = 1;
          scale.value = withSpring(1.03, SPRING);
          startTop.value = top.value;
          runOnJS(startHaptic)();
          runOnJS(setDragging)(true);
        })
        .onUpdate((e) => {
          'worklet';
          const maxTop = Math.max(0, (count - 1) * itemHeight);
          const nextTop = Math.min(
            Math.max(startTop.value + e.translationY, 0),
            maxTop
          );
          top.value = nextTop;

          const from = indexOfKey(order.value, itemKey);
          const to = Math.min(
            Math.max(Math.round(nextTop / itemHeight), 0),
            count - 1
          );
          if (from < 0 || to === from) return;

          order.value = moveKey(order.value, itemKey, to);
          runOnJS(bumpHaptic)();
        })
        .onFinalize(() => {
          'worklet';
          lifted.value = 0;
          scale.value = withSpring(1, SPRING);
          const slot = indexOfKey(order.value, itemKey);
          top.value = withSpring(Math.max(0, slot) * itemHeight, SPRING);
          const snapshot = order.value.slice();
          runOnJS(setDragging)(false);
          runOnJS(onCommit)(snapshot);
        }),
    [
      bumpHaptic,
      count,
      itemHeight,
      itemKey,
      onCommit,
      order,
      reorderEnabled,
      setDragging,
      startHaptic,
    ]
  );

  const style = useAnimatedStyle(() => ({
    top: top.value,
    zIndex: lifted.value === 1 ? 40 : 1,
    elevation: lifted.value === 1 ? 12 : 0,
    opacity: lifted.value === 1 ? 0.98 : 1,
    transform: [{ scale: scale.value }],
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

  const order = useSharedValue<string[]>([...keys]);
  /** Só reinicia se entrar/sair itens — não quando o pai só ecoa a nova ordem. */
  const membershipSig = useMemo(() => [...keys].sort().join('|'), [keys]);

  useEffect(() => {
    const current = order.value;
    const sameMembership =
      current.length === keys.length &&
      [...current].sort().join('|') === membershipSig;
    if (!sameMembership) {
      order.value = [...keys];
    }
  }, [membershipSig, keys, order]);

  const handleCommit = useCallback(
    (nextKeys: string[]) => {
      onOrderChange(nextKeys);
    },
    [onOrderChange]
  );

  return (
    <GestureHandlerRootView
      style={{ height: Math.max(keys.length, 1) * itemHeight }}
    >
      {keys.map((key) => (
        <DraggableRow
          key={key}
          itemKey={key}
          label={labelByKey[key] || key}
          count={keys.length}
          itemHeight={itemHeight}
          order={order}
          reorderEnabled={reorderEnabled}
          onCommit={handleCommit}
          onDraggingChange={onDraggingChange}
          renderItem={renderItem}
        />
      ))}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
});
