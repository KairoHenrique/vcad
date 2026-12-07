import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS } from '../theme/colors';

type Props = {
  visible: boolean;
  onClose: () => void;
  onScanned: (barcode: string) => void;
  busy?: boolean;
};

export function BarcodeScannerModal({
  visible,
  onClose,
  onScanned,
  busy = false,
}: Props) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const lockedRef = useRef(false);

  const handleBarcode = useCallback(
    (payload: { data?: string }) => {
      if (busy || lockedRef.current) return;
      const code = String(payload?.data || '').trim();
      if (!code) return;
      lockedRef.current = true;
      onScanned(code);
      setTimeout(() => {
        lockedRef.current = false;
      }, 1800);
    },
    [busy, onScanned]
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="fullScreen"
    >
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Escanear código</Text>
            <Text style={styles.sub}>EAN-13 / EAN-8 / UPC</Text>
          </View>
          <Pressable
            style={styles.iconBtn}
            onPress={() => setTorch((v) => !v)}
            hitSlop={10}
          >
            <Ionicons
              name={torch ? 'flash' : 'flash-off'}
              size={22}
              color={COLORS.white}
            />
          </Pressable>
          <Pressable style={styles.iconBtn} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={24} color={COLORS.white} />
          </Pressable>
        </View>

        {!permission ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={COLORS.white} />
          </View>
        ) : !permission.granted ? (
          <View style={styles.centerBox}>
            <Text style={styles.permTitle}>Permissão de câmera</Text>
            <Text style={styles.permSub}>
              Libere a câmera para ler o código de barras no APK.
            </Text>
            <Pressable style={styles.primaryBtn} onPress={requestPermission}>
              <Text style={styles.primaryBtnText}>Permitir câmera</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{
                barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'],
              }}
              onBarcodeScanned={busy ? undefined : handleBarcode}
            />
            <View style={styles.overlay}>
              <View style={styles.reticle} />
              <Text style={styles.hint}>
                Encaixe o código dentro da mira
              </Text>
            </View>
            {busy ? (
              <View style={styles.busyOverlay}>
                <ActivityIndicator color={COLORS.white} size="large" />
                <Text style={styles.busyText}>Consultando Open Food Facts…</Text>
              </View>
            ) : null}
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.black,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: {
    color: COLORS.white,
    fontSize: 18,
    fontWeight: '800',
  },
  sub: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.cardElevated,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  permTitle: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: '800',
  },
  permSub: {
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.md,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  primaryBtnText: {
    color: COLORS.black,
    fontWeight: '800',
  },
  cameraWrap: {
    flex: 1,
    margin: 16,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    backgroundColor: '#111',
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticle: {
    width: 240,
    height: 140,
    borderWidth: 2,
    borderColor: COLORS.white,
    borderRadius: 12,
    backgroundColor: 'transparent',
  },
  hint: {
    marginTop: 16,
    color: COLORS.white,
    fontWeight: '700',
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  busyOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  busyText: {
    color: COLORS.white,
    fontWeight: '700',
  },
});
