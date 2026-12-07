import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS } from '../theme/colors';
import { AppUpdateManifest } from '../services/appUpdateService';
import { APP_VERSION } from '../config/appVersion';

type Props = {
  visible: boolean;
  manifest: AppUpdateManifest | null;
  force?: boolean;
  onUpdate: () => void;
  onLater: () => void;
  onSkip: () => void;
};

export function AppUpdateModal({
  visible,
  manifest,
  force = false,
  onUpdate,
  onLater,
  onSkip,
}: Props) {
  const insets = useSafeAreaInsets();
  if (!manifest) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!force) onLater();
      }}
    >
      <View style={styles.overlay}>
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 16) + 8 },
          ]}
        >
          <View style={styles.iconWrap}>
            <Ionicons name="cloud-download-outline" size={28} color={COLORS.black} />
          </View>

          <Text style={styles.title}>
            {manifest.title || `Nova versão ${manifest.version}`}
          </Text>
          <Text style={styles.sub}>
            Você está na {APP_VERSION}. A {manifest.version} já está disponível.
          </Text>

          {manifest.notes ? (
            <View style={styles.notesBox}>
              <Text style={styles.notesLabel}>O que há de novo</Text>
              <Text style={styles.notes}>{manifest.notes}</Text>
            </View>
          ) : null}

          <Pressable style={styles.primaryBtn} onPress={onUpdate}>
            <Text style={styles.primaryBtnText}>Atualizar agora</Text>
          </Pressable>

          {!force ? (
            <View style={styles.secondaryRow}>
              <Pressable style={styles.ghostBtn} onPress={onLater}>
                <Text style={styles.ghostBtnText}>Depois</Text>
              </Pressable>
              <Pressable style={styles.ghostBtn} onPress={onSkip}>
                <Text style={styles.ghostBtnText}>Pular esta versão</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.forceHint}>
              Esta atualização é necessária para continuar com segurança.
            </Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.cardElevated,
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 20,
    paddingTop: 20,
    gap: 10,
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    color: COLORS.white,
    fontSize: 20,
    fontWeight: '900',
  },
  sub: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  notesBox: {
    marginTop: 4,
    padding: 12,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  notesLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  notes: {
    color: COLORS.white,
    fontSize: 13,
    lineHeight: 19,
  },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: COLORS.black,
    fontWeight: '900',
    fontSize: 15,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  ghostBtn: {
    flex: 1,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingVertical: 12,
    alignItems: 'center',
  },
  ghostBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 13,
  },
  forceHint: {
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
  },
});
