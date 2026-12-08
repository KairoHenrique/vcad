import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  AppState,
  AppStateStatus,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../theme/colors';
import {
  clearRestTimerNotifications,
  showRestTimerInNotification,
} from '../services/restTimerNotificationService';

export type ToastKind = 'success' | 'info' | 'error';

interface ToastState {
  id: number;
  title: string;
  subtitle?: string;
  kind: ToastKind;
}

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

interface UIContextValue {
  showToast: (title: string, subtitle?: string, kind?: ToastKind) => void;
  confirmAction: (options: ConfirmOptions) => void;
  restTimerSeconds: number;
  restTimerRunning: boolean;
  restTimerPaused: boolean;
  restTimerInitial: number;
  restTimerLabel: string;
  startRestTimer: (seconds: number, label?: string) => void;
  adjustRestTimer: (deltaSec: number) => void;
  toggleRestTimerPause: () => void;
  stopRestTimer: () => void;
}

const UIContext = createContext<UIContextValue | null>(null);

export function useUI(): UIContextValue {
  const ctx = useContext(UIContext);
  if (!ctx) {
    throw new Error('useUI deve ser usado dentro de UIProvider');
  }
  return ctx;
}

export const UIProvider: React.FC<{
  children: React.ReactNode;
  onTimerZero?: () => void;
}> = ({ children, onTimerZero }) => {
  const [toast, setToast] = useState<ToastState | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmOptions | null>(null);
  const toastTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [restTimerSeconds, setRestTimerSeconds] = useState(0);
  const [restTimerInitial, setRestTimerInitial] = useState(90);
  const [restTimerRunning, setRestTimerRunning] = useState(false);
  const [restTimerPaused, setRestTimerPaused] = useState(false);
  const [restTimerLabel, setRestTimerLabel] = useState('Descanso');
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const endTimestampRef = useRef<number>(0);
  const restTimerSecondsRef = useRef(0);
  const restTimerRunningRef = useRef(false);
  const restTimerPausedRef = useRef(false);
  const restTimerLabelRef = useRef('Descanso');

  useEffect(() => {
    restTimerRunningRef.current = restTimerRunning;
  }, [restTimerRunning]);
  useEffect(() => {
    restTimerPausedRef.current = restTimerPaused;
  }, [restTimerPaused]);
  useEffect(() => {
    restTimerLabelRef.current = restTimerLabel;
  }, [restTimerLabel]);

  const showToast = useCallback(
    (title: string, subtitle?: string, kind: ToastKind = 'info') => {
      if (toastTimeout.current) {
        clearTimeout(toastTimeout.current);
      }
      setToast({ id: Date.now(), title, subtitle, kind });
      toastTimeout.current = setTimeout(() => {
        setToast(null);
      }, 3200);
    },
    []
  );

  const confirmAction = useCallback((options: ConfirmOptions) => {
    setConfirmModal(options);
  }, []);

  const clearTimerLoop = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const publishSeconds = useCallback((seconds: number) => {
    restTimerSecondsRef.current = seconds;
    setRestTimerSeconds(seconds);
  }, []);

  const stopRestTimer = useCallback(() => {
    clearTimerLoop();
    setRestTimerRunning(false);
    setRestTimerPaused(false);
    setRestTimerLabel('Descanso');
    publishSeconds(0);
    void clearRestTimerNotifications();
  }, [clearTimerLoop, publishSeconds]);

  const runTimerLoop = useCallback(() => {
    clearTimerLoop();
    intervalRef.current = setInterval(() => {
      const remainingSec = Math.ceil((endTimestampRef.current - Date.now()) / 1000);
      if (remainingSec <= 0) {
        clearTimerLoop();
        publishSeconds(0);
        setRestTimerRunning(false);
        setRestTimerPaused(false);
        void clearRestTimerNotifications();
        onTimerZero?.();
        return;
      }
      publishSeconds(remainingSec);
    }, 250);
  }, [clearTimerLoop, onTimerZero, publishSeconds]);

  const syncRestTimerNotification = useCallback(async () => {
    if (!restTimerRunningRef.current) {
      await clearRestTimerNotifications();
      return;
    }
    await showRestTimerInNotification({
      label: restTimerLabelRef.current,
      secondsLeft: restTimerSecondsRef.current,
      endsAtMs: restTimerPausedRef.current ? null : endTimestampRef.current,
      paused: restTimerPausedRef.current,
    });
  }, []);

  useEffect(() => {
    const onAppState = (next: AppStateStatus) => {
      if (next === 'background' || next === 'inactive') {
        if (restTimerRunningRef.current) {
          void syncRestTimerNotification();
        }
        return;
      }
      if (next === 'active') {
        // Ao voltar: alinha o contador pelo timestamp e some a sticky
        if (restTimerRunningRef.current && !restTimerPausedRef.current) {
          const remainingSec = Math.ceil(
            (endTimestampRef.current - Date.now()) / 1000
          );
          if (remainingSec <= 0) {
            clearTimerLoop();
            publishSeconds(0);
            setRestTimerRunning(false);
            setRestTimerPaused(false);
            onTimerZero?.();
          } else {
            publishSeconds(remainingSec);
            runTimerLoop();
          }
        }
        void clearRestTimerNotifications();
      }
    };
    const sub = AppState.addEventListener('change', onAppState);
    return () => sub.remove();
  }, [
    clearTimerLoop,
    onTimerZero,
    publishSeconds,
    runTimerLoop,
    syncRestTimerNotification,
  ]);

  const startRestTimer = useCallback(
    (seconds: number, label?: string) => {
      const cleanSec = Math.max(5, Math.round(seconds));
      setRestTimerInitial(cleanSec);
      setRestTimerLabel((label || 'Descanso').trim() || 'Descanso');
      setRestTimerPaused(false);
      setRestTimerRunning(true);
      publishSeconds(cleanSec);
      endTimestampRef.current = Date.now() + cleanSec * 1000;
      runTimerLoop();
    },
    [publishSeconds, runTimerLoop]
  );

  const toggleRestTimerPause = useCallback(() => {
    if (!restTimerRunning) return;
    if (restTimerPaused) {
      endTimestampRef.current = Date.now() + restTimerSecondsRef.current * 1000;
      setRestTimerPaused(false);
      runTimerLoop();
      return;
    }
    clearTimerLoop();
    setRestTimerPaused(true);
  }, [clearTimerLoop, restTimerPaused, restTimerRunning, runTimerLoop]);

  const adjustRestTimer = useCallback(
    (deltaSec: number) => {
      if (!restTimerRunning) return;
      if (restTimerPaused) {
        const next = Math.max(5, restTimerSecondsRef.current + deltaSec);
        publishSeconds(next);
        return;
      }
      const nextEnd = endTimestampRef.current + deltaSec * 1000;
      const nextRemaining = Math.ceil((nextEnd - Date.now()) / 1000);
      if (nextRemaining <= 0) {
        stopRestTimer();
        return;
      }
      endTimestampRef.current = nextEnd;
      publishSeconds(nextRemaining);
    },
    [publishSeconds, restTimerPaused, restTimerRunning, stopRestTimer]
  );

  return (
    <UIContext.Provider
      value={{
        showToast,
        confirmAction,
        restTimerSeconds,
        restTimerRunning,
        restTimerPaused,
        restTimerInitial,
        restTimerLabel,
        startRestTimer,
        adjustRestTimer,
        toggleRestTimerPause,
        stopRestTimer,
      }}
    >
      {children}

      {/* Toast Monocromático P&B */}
      {toast && (
        <View style={styles.toastWrapper} pointerEvents="box-none">
          <Pressable
            onPress={() => setToast(null)}
            style={[
              styles.toastBox,
              toast.kind === 'success' && styles.toastBoxInverted,
            ]}
          >
            <Ionicons
              name={
                toast.kind === 'error'
                  ? 'alert-circle'
                  : toast.kind === 'success'
                  ? 'checkmark-circle'
                  : 'information-circle'
              }
              size={20}
              color={toast.kind === 'success' ? COLORS.black : COLORS.white}
            />
            <View style={styles.toastTextCol}>
              <Text
                style={[
                  styles.toastTitle,
                  toast.kind === 'success' && styles.toastTitleInverted,
                ]}
              >
                {toast.title}
              </Text>
              {!!toast.subtitle && (
                <Text
                  style={[
                    styles.toastSubtitle,
                    toast.kind === 'success' && styles.toastSubtitleInverted,
                  ]}
                >
                  {toast.subtitle}
                </Text>
              )}
            </View>
          </Pressable>
        </View>
      )}

      {/* Modal de Confirmação Monocromático (substitui confirm/alert nativos) */}
      <Modal
        visible={Boolean(confirmModal)}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.confirmCard}>
            <Text style={styles.confirmTitle}>{confirmModal?.title}</Text>
            <Text style={styles.confirmMessage}>{confirmModal?.message}</Text>
            <View style={styles.confirmButtonsRow}>
              <Pressable
                style={styles.cancelBtn}
                onPress={() => setConfirmModal(null)}
              >
                <Text style={styles.cancelBtnText}>
                  {confirmModal?.cancelLabel || 'Cancelar'}
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.confirmBtn,
                  confirmModal?.destructive && styles.confirmBtnDanger,
                ]}
                onPress={async () => {
                  const action = confirmModal?.onConfirm;
                  setConfirmModal(null);
                  if (action) {
                    await action();
                  }
                }}
              >
                <Text
                  style={[
                    styles.confirmBtnText,
                    confirmModal?.destructive && styles.confirmBtnTextDanger,
                  ]}
                >
                  {confirmModal?.confirmLabel || 'Confirmar'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </UIContext.Provider>
  );
};

const styles = StyleSheet.create({
  toastWrapper: {
    position: 'absolute',
    top: 52,
    left: SPACING.lg,
    right: SPACING.lg,
    zIndex: 9999,
    alignItems: 'center',
  },
  toastBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardElevated,
    borderColor: COLORS.white,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 10,
  },
  toastBoxInverted: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  toastTextCol: {
    flex: 1,
  },
  toastTitle: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '700',
  },
  toastTitleInverted: {
    color: COLORS.black,
  },
  toastSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  toastSubtitleInverted: {
    color: '#27272A',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  confirmCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: SPACING.xl,
  },
  confirmTitle: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 8,
  },
  confirmMessage: {
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 20,
  },
  confirmButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.bgSecondary,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: COLORS.white,
    fontWeight: '600',
    fontSize: 14,
  },
  confirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.white,
    alignItems: 'center',
  },
  confirmBtnDanger: {
    backgroundColor: COLORS.danger,
  },
  confirmBtnText: {
    color: COLORS.black,
    fontWeight: '800',
    fontSize: 14,
  },
  confirmBtnTextDanger: {
    color: COLORS.white,
  },
});
