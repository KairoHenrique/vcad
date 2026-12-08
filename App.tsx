import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Image,
  Keyboard,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import {
  initialWindowMetrics,
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from './src/theme/colors';
import { getDb, isProfileConfigured } from './src/database/db';
import { UIProvider, useUI } from './src/context/UIContext';
import { triggerRestTimerAlarm } from './src/services/backupAndSoundService';
import {
  AppUpdateManifest,
  checkForAppUpdate,
  postponeUpdate,
  skipUpdateVersion,
} from './src/services/appUpdateService';
import { APP_VERSION } from './src/config/appVersion';
import { AppUpdateModal } from './src/components/AppUpdateModal';
import { FloatingRestTimer } from './src/components/FloatingRestTimer';
import {
  DashboardScreen,
  MainTabKey,
} from './src/screens/DashboardScreen';
import { WorkoutsScreen } from './src/screens/WorkoutsScreen';
import { DietScreen } from './src/screens/DietScreen';
import { ScaleBleScreen } from './src/screens/ScaleBleScreen';
import { CoachAiScreen } from './src/screens/CoachAiScreen';
import { AnalyticsScreen } from './src/screens/AnalyticsScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import {
  loadLastSessionTab,
  touchLastSessionTab,
} from './src/services/sessionRestoreService';

const NAV_ITEMS: {
  key: MainTabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    key: 'home',
    label: 'Início',
    icon: 'grid-outline',
    iconActive: 'grid',
  },
  {
    key: 'workouts',
    label: 'Treino',
    icon: 'barbell-outline',
    iconActive: 'barbell',
  },
  {
    key: 'diet',
    label: 'Dieta',
    icon: 'restaurant-outline',
    iconActive: 'restaurant',
  },
  {
    key: 'scale',
    label: 'Peso',
    icon: 'speedometer-outline',
    iconActive: 'speedometer',
  },
  {
    key: 'coach',
    label: 'Coach',
    icon: 'fitness-outline',
    iconActive: 'fitness',
  },
  {
    key: 'analytics',
    label: 'Dados',
    icon: 'stats-chart-outline',
    iconActive: 'stats-chart',
  },
];

const VcadMainShell: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { restTimerRunning, toggleRestTimerPause, showToast } = useUI();
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const [gate, setGate] = useState<'boot' | 'onboarding' | 'ready'>('boot');
  const [bootError, setBootError] = useState('');
  const [bootAttempt, setBootAttempt] = useState(0);
  const [activeTab, setActiveTab] = useState<MainTabKey>('home');
  const [refreshToken, setRefreshToken] = useState(0);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [updateManifest, setUpdateManifest] = useState<AppUpdateManifest | null>(
    null
  );
  const [updateForce, setUpdateForce] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () =>
      setKeyboardVisible(true)
    );
    const hideSub = Keyboard.addListener(hideEvent, () =>
      setKeyboardVisible(false)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await getDb();
        const configured = await isProfileConfigured();
        if (!active) return;
        setBootError('');
        setGate(configured ? 'ready' : 'onboarding');
      } catch {
        if (active) {
          setBootError('Não foi possível abrir o banco local.');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [bootAttempt]);

  useEffect(() => {
    if (gate !== 'ready') return;
    let active = true;
    const timer = setTimeout(() => {
      void (async () => {
        const result = await checkForAppUpdate();
        if (!active || result.status !== 'available') return;
        setUpdateManifest(result.manifest);
        setUpdateForce(result.force);
        setUpdateModalOpen(true);
      })();
    }, 1200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [gate]);

  useEffect(() => {
    if (gate !== 'ready') return;
    let active = true;
    void (async () => {
      const restored = await loadLastSessionTab();
      if (!active || !restored) return;
      setActiveTab(restored);
    })();
    return () => {
      active = false;
    };
  }, [gate]);

  useEffect(() => {
    if (gate !== 'ready') return;
    void touchLastSessionTab(activeTab);
  }, [activeTab, gate]);

  useEffect(() => {
    if (gate !== 'ready') return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        void touchLastSessionTab(activeTab);
      }
    });
    return () => sub.remove();
  }, [activeTab, gate]);

  const bumpRefresh = useCallback(() => {
    setRefreshToken((n) => n + 1);
  }, []);

  const handleUpdateNow = useCallback(async () => {
    if (!updateManifest?.apkUrl) return;
    try {
      await Linking.openURL(updateManifest.apkUrl);
    } catch {
      // silencioso — a pessoa pode tentar de novo
    }
  }, [updateManifest]);

  const handleUpdateLater = useCallback(async () => {
    await postponeUpdate(24);
    setUpdateModalOpen(false);
  }, []);

  const handleSkipUpdate = useCallback(async () => {
    if (updateManifest?.version) {
      await skipUpdateVersion(updateManifest.version);
    }
    setUpdateModalOpen(false);
  }, [updateManifest]);

  const handleManualUpdateCheck = useCallback(async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    setProfileModalVisible(false);
    try {
      const result = await checkForAppUpdate({ ignoreReminders: true });
      if (result.status === 'available') {
        setUpdateManifest(result.manifest);
        setUpdateForce(result.force);
        setUpdateModalOpen(true);
        return;
      }
      if (result.status === 'up_to_date') {
        showToast(
          'Você já está atualizado',
          `Versão instalada: ${APP_VERSION}`,
          'success'
        );
        return;
      }
      showToast(
        'Não foi possível checar',
        result.message || 'Tente de novo com internet.',
        'error'
      );
    } finally {
      setCheckingUpdate(false);
    }
  }, [checkingUpdate, showToast]);

  if (gate === 'onboarding') {
    return <OnboardingScreen onFinished={() => setGate('ready')} />;
  }

  if (gate !== 'ready') {
    return (
      <View
        style={[
          styles.bootContainer,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        {bootError ? (
          <>
            <Image
              source={require('./assets/logo.png')}
              style={styles.bootLogo}
              accessibilityLabel="Vcad"
            />
            <Text style={styles.bootBrand}>VCAD</Text>
            <Text style={styles.bootSub}>{bootError}</Text>
            <Pressable
              style={styles.retryBtn}
              onPress={() => setBootAttempt((attempt) => attempt + 1)}
            >
              <Text style={styles.retryBtnText}>Tentar de novo</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Image
              source={require('./assets/logo.png')}
              style={styles.bootLogo}
              accessibilityLabel="Vcad"
            />
            <ActivityIndicator size="large" color={COLORS.white} />
            <Text style={styles.bootBrand}>VCAD</Text>
            <Text style={styles.bootSub}>Carregando banco local...</Text>
          </>
        )}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeRoot} edges={['top', 'left', 'right']}>
      {/* Top Header Monocromático */}
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          <Image
            source={require('./assets/logo.png')}
            style={styles.logoMark}
            accessibilityLabel="Vcad"
          />
          <View>
            <Text style={styles.brandName}>VCAD</Text>
          </View>
        </View>

        <View style={styles.topRightActions}>
          {restTimerRunning ? (
            <Pressable
              style={[styles.headerIconBtn, styles.headerIconBtnActive]}
              onPress={toggleRestTimerPause}
              accessibilityLabel="Pausar descanso"
            >
              <Ionicons name="timer" size={18} color={COLORS.black} />
            </Pressable>
          ) : null}

          <Pressable
            style={styles.headerIconBtn}
            onPress={() => {
              setActiveTab('home');
              setProfileModalVisible(true);
            }}
          >
            <Ionicons name="settings-outline" size={18} color={COLORS.white} />
          </Pressable>
        </View>
      </View>

      {/* Conteúdo da Aba Ativa (mantém WorkoutsScreen montado caso haja Treino Ao Vivo) */}
      <View style={styles.screenArea}>
        <View
          style={[
            styles.tabPane,
            activeTab !== 'home' && styles.hiddenPane,
          ]}
        >
          <DashboardScreen
            refreshToken={refreshToken}
            onNavigateTab={setActiveTab}
            onGlobalRefresh={bumpRefresh}
            profileModalVisible={profileModalVisible}
            onCloseProfileModal={() => setProfileModalVisible(false)}
            onOpenProfileModal={() => setProfileModalVisible(true)}
            onCheckForUpdate={handleManualUpdateCheck}
            checkingUpdate={checkingUpdate}
          />
        </View>

        <View
          style={[
            styles.tabPane,
            activeTab !== 'workouts' && styles.hiddenPane,
          ]}
        >
          <WorkoutsScreen
            onDataChanged={bumpRefresh}
            refreshToken={refreshToken}
          />
        </View>

        {activeTab === 'diet' && <DietScreen onDataChanged={bumpRefresh} />}

        {activeTab === 'scale' && (
          <ScaleBleScreen onDataChanged={bumpRefresh} />
        )}

        {activeTab === 'coach' && (
          <CoachAiScreen
            onWorkoutPlanSaved={bumpRefresh}
            onMealSaved={bumpRefresh}
            onSessionSaved={bumpRefresh}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsScreen
            refreshToken={refreshToken}
            onGlobalRefresh={bumpRefresh}
          />
        )}
      </View>

      {/* Timer de descanso — acima da navbar; com teclado aberto respeita a barra do sistema */}
      <FloatingRestTimer />

      {/* Sem navbar do app: ainda precisa afastar da barra de navegação do celular */}
      {keyboardVisible ? (
        <View style={{ height: Math.max(insets.bottom, 8) }} />
      ) : null}

      {/* Navbar — esconde com teclado para não cobrir o que a pessoa digita */}
      {!keyboardVisible ? (
        <View
          style={[
            styles.bottomBarSafe,
            { paddingBottom: Math.max(insets.bottom, 12) },
          ]}
        >
          <View style={styles.bottomBar}>
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.key;
              return (
                <Pressable
                  key={item.key}
                  style={styles.navItem}
                  onPress={() => setActiveTab(item.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  accessibilityLabel={item.label}
                >
                  <View
                    style={[
                      styles.navIconOrb,
                      isActive && styles.navIconOrbActive,
                    ]}
                  >
                    <Ionicons
                      name={isActive ? item.iconActive : item.icon}
                      size={20}
                      color={isActive ? COLORS.black : COLORS.textSecondary}
                    />
                  </View>
                  <Text
                    style={[
                      styles.navLabel,
                      isActive ? styles.navLabelActive : styles.navLabelIdle,
                    ]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <AppUpdateModal
        visible={updateModalOpen}
        manifest={updateManifest}
        force={updateForce}
        onUpdate={() => void handleUpdateNow()}
        onLater={() => void handleUpdateLater()}
        onSkip={() => void handleSkipUpdate()}
      />
    </SafeAreaView>
  );
};

export default function App() {
  const handleTimerFinished = useCallback(() => {
    triggerRestTimerAlarm();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider statusBarTranslucent={false} navigationBarTranslucent={false}>
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <StatusBar style="light" />
          <UIProvider onTimerZero={handleTimerFinished}>
            <VcadMainShell />
          </UIProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
    backgroundColor: COLORS.bgPrimary,
  },
  bootContainer: {
    flex: 1,
    backgroundColor: COLORS.bgPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  bootLogo: {
    width: 168,
    height: 114,
    resizeMode: 'contain',
  },
  bootBrand: {
    color: COLORS.white,
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 3,
  },
  bootSub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    paddingHorizontal: 28,
  },
  retryBtn: {
    marginTop: 8,
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.md,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  retryBtnText: {
    color: COLORS.black,
    fontWeight: '800',
    fontSize: 14,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 10,
    backgroundColor: COLORS.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoMark: {
    width: 46,
    height: 32,
    resizeMode: 'contain',
  },
  brandName: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 2,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconBtnActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  screenArea: {
    flex: 1,
  },
  tabPane: {
    flex: 1,
  },
  hiddenPane: {
    display: 'none',
  },
  bottomBarSafe: {
    backgroundColor: COLORS.bgPrimary,
    paddingHorizontal: 10,
    paddingTop: 4,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 6,
    backgroundColor: COLORS.cardElevated,
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  navItem: {
    flex: 1,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 0,
  },
  navIconOrb: {
    width: 32,
    height: 32,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
  },
  navIconOrbActive: {
    backgroundColor: COLORS.white,
    borderRadius: 999,
  },
  navLabel: {
    fontSize: 9,
    fontWeight: '700',
    maxWidth: '100%',
  },
  navLabelActive: {
    color: COLORS.white,
  },
  navLabelIdle: {
    color: COLORS.textMuted,
  },
});
