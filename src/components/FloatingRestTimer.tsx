import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS } from '../theme/colors';
import { useUI } from '../context/UIContext';
import { formatSecondsToClock } from '../utils/format';

export const FloatingRestTimer: React.FC = () => {
  const {
    restTimerSeconds,
    restTimerRunning,
    restTimerPaused,
    restTimerInitial,
    restTimerLabel,
    adjustRestTimer,
    toggleRestTimerPause,
    stopRestTimer,
  } = useUI();

  const progress = useMemo(() => {
    if (restTimerInitial <= 0) return 0;
    return Math.max(0, Math.min(1, restTimerSeconds / restTimerInitial));
  }, [restTimerInitial, restTimerSeconds]);

  if (!restTimerRunning) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
      </View>

      <View style={styles.bar}>
        <View style={styles.leftCol}>
          <Text style={styles.label} numberOfLines={1}>
            {restTimerPaused ? 'Pausado' : 'Descanso'}
            {restTimerLabel ? ` · ${restTimerLabel}` : ''}
          </Text>
          <Text style={[styles.clock, restTimerPaused && styles.clockPaused]}>
            {formatSecondsToClock(restTimerSeconds)}
          </Text>
        </View>

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Menos 15 segundos"
            style={styles.iconBtn}
            onPress={() => adjustRestTimer(-15)}
          >
            <Text style={styles.deltaLabel}>−15</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              restTimerPaused ? 'Continuar descanso' : 'Pausar descanso'
            }
            style={[styles.iconBtn, styles.playBtn]}
            onPress={toggleRestTimerPause}
          >
            <Ionicons
              name={restTimerPaused ? 'play' : 'pause'}
              size={18}
              color={COLORS.black}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mais 15 segundos"
            style={styles.iconBtn}
            onPress={() => adjustRestTimer(15)}
          >
            <Text style={styles.deltaLabel}>+15</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Encerrar descanso"
            style={styles.skipBtn}
            onPress={stopRestTimer}
          >
            <Text style={styles.skipLabel}>Pular</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: '#0A0A0A',
    borderTopWidth: 1,
    borderTopColor: COLORS.borderStrong,
  },
  progressTrack: {
    height: 3,
    backgroundColor: COLORS.border,
  },
  progressFill: {
    height: 3,
    backgroundColor: COLORS.white,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  leftCol: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
  },
  clock: {
    color: COLORS.white,
    fontSize: 30,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.8,
  },
  clockPaused: {
    color: COLORS.textSecondary,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    minWidth: 42,
    height: 38,
    paddingHorizontal: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.card,
  },
  playBtn: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
    minWidth: 42,
  },
  deltaLabel: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '800',
  },
  skipBtn: {
    height: 38,
    paddingHorizontal: 12,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipLabel: {
    color: COLORS.black,
    fontSize: 13,
    fontWeight: '800',
  },
});
