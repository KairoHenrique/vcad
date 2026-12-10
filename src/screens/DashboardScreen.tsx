import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { COLORS, RADIUS, SPACING } from '../theme/colors';
import {
  BioimpedanceRecord,
  HealthDailyRecord,
  SexType,
  UserProfile,
} from '../types/models';
import {
  addWaterLog,
  getBioimpedanceRecords,
  getDiaryEntriesByDate,
  getHealthDailyRecord,
  getUserProfile,
  getWaterLogsByDate,
  getWorkoutDayCountsInRange,
  getWorkoutPlans,
  updateUserProfile,
} from '../database/db';
import {
  checkHealthConnectAvailability,
  HealthConnectStatusInfo,
  launchHealthConnectSettings,
  requestHealthConnectPermissions,
  syncHealthConnectDays,
} from '../services/healthConnectService';
import {
  applyImportedBackup,
  exportBackupJsonAndShare,
  pickAndParseBackupJson,
} from '../services/backupAndSoundService';
import {
  isAppSoundEnabled,
  setAppSoundEnabled,
} from '../services/soundPreferencesService';
import { MonochromeMacroDistribution } from '../components/MonochromeCharts';
import { TrainingCalendar } from '../components/TrainingCalendar';
import { APP_VERSION } from '../config/appVersion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUI } from '../context/UIContext';
import { useContentBottomPadding } from '../hooks/useContentBottomPadding';
import {
  formatDateTimeBr,
  formatIsoToBrFull,
  formatMinutesToHoursBr,
  formatNumBr,
  getTodayIso,
  parseDecimalBr,
} from '../utils/format';
import { collectExpectedWeekdays } from '../utils/planWeekdays';
import { estimateDailyEnergyGuide } from '../utils/profileTargets';

export type MainTabKey =
  | 'home'
  | 'workouts'
  | 'diet'
  | 'scale'
  | 'coach'
  | 'analytics';

export const DashboardScreen: React.FC<{
  refreshToken: number;
  onNavigateTab: (tab: MainTabKey) => void;
  onGlobalRefresh: () => void;
  profileModalVisible: boolean;
  onCloseProfileModal: () => void;
  onOpenProfileModal: () => void;
  onCheckForUpdate?: () => void;
  checkingUpdate?: boolean;
}> = ({
  refreshToken,
  onNavigateTab,
  onGlobalRefresh,
  profileModalVisible,
  onCloseProfileModal,
  onOpenProfileModal,
  onCheckForUpdate,
  checkingUpdate = false,
}) => {
  const { showToast, confirmAction } = useUI();
  const insets = useSafeAreaInsets();
  const contentBottomPad = useContentBottomPadding();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [latestBio, setLatestBio] = useState<BioimpedanceRecord | null>(null);
  const [todayHealth, setTodayHealth] = useState<HealthDailyRecord | null>(null);
  const [hcStatus, setHcStatus] = useState<HealthConnectStatusInfo | null>(null);
  const [syncingHc, setSyncingHc] = useState(false);
  const [hcModalOpen, setHcModalOpen] = useState(false);

  const [kcalConsumed, setKcalConsumed] = useState(0);
  const [protG, setProtG] = useState(0);
  const [carbG, setCarbG] = useState(0);
  const [fatG, setFatG] = useState(0);
  const [waterMl, setWaterMl] = useState(0);

  const now = new Date();
  const [calendarYear, setCalendarYear] = useState(now.getFullYear());
  const [calendarMonth, setCalendarMonth] = useState(now.getMonth());
  const [workoutCounts, setWorkoutCounts] = useState<Record<string, number>>(
    {}
  );
  const [expectedWeekdays, setExpectedWeekdays] = useState<number[]>([]);

  // Campos Edição de Perfil
  const [pNome, setPNome] = useState('');
  const [pSexo, setPSexo] = useState<SexType>('M');
  const [pIdade, setPIdade] = useState('');
  const [pAltura, setPAltura] = useState('');
  const [pMetaPeso, setPMetaPeso] = useState('');
  const [pMetaBf, setPMetaBf] = useState('');
  const [pMetaPassos, setPMetaPassos] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);

  useEffect(() => {
    void isAppSoundEnabled().then(setSoundEnabled);
  }, []);

  const handleToggleSound = (next: boolean) => {
    setSoundEnabled(next);
    void setAppSoundEnabled(next);
  };

  const loadDashboardData = useCallback(async () => {
    const todayIso = getTodayIso();
    const [prof, bioList, diaryList, waterList, hcToday] = await Promise.all([
      getUserProfile(),
      getBioimpedanceRecords(5),
      getDiaryEntriesByDate(todayIso),
      getWaterLogsByDate(todayIso),
      getHealthDailyRecord(todayIso),
    ]);

    setProfile(prof);
    const topBio = bioList[0] || null;
    setLatestBio(topBio);
    setTodayHealth(hcToday);

    const totals = diaryList.reduce(
      (acc, d) => {
        acc.kcal += d.kcal;
        acc.p += d.proteina;
        acc.c += d.carbo;
        acc.g += d.gordura;
        return acc;
      },
      { kcal: 0, p: 0, c: 0, g: 0 }
    );
    setKcalConsumed(Math.round(totals.kcal));
    setProtG(totals.p);
    setCarbG(totals.c);
    setFatG(totals.g);

    setWaterMl(waterList.reduce((s, w) => s + w.ml, 0));

    // Preenche form de perfil
    setPNome(prof.nome);
    setPSexo(prof.sexo);
    setPIdade(String(prof.idade));
    setPAltura(String(prof.alturaCm));
    setPMetaPeso(String(prof.metaPesoKg));
    setPMetaBf(String(prof.metaGorduraPct));
    setPMetaPassos(String(prof.metaPassos));

    const status = await checkHealthConnectAvailability();
    setHcStatus(status);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDashboardData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDashboardData, refreshToken]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const startIso = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-01`;
      const lastDay = new Date(calendarYear, calendarMonth + 1, 0).getDate();
      const endIso = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      const [counts, plans] = await Promise.all([
        getWorkoutDayCountsInRange(startIso, endIso),
        getWorkoutPlans(),
      ]);
      if (!mounted) return;
      setWorkoutCounts(counts);
      setExpectedWeekdays(collectExpectedWeekdays(plans));
    })();
    return () => {
      mounted = false;
    };
  }, [calendarYear, calendarMonth, refreshToken]);

  // Sincronização automática do Health Connect ao abrir o app
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const prof = await getUserProfile();
        const status = await checkHealthConnectAvailability();
        if (mounted) setHcStatus(status);
        if (status.isAvailable && status.grantedCount > 0) {
          setSyncingHc(true);
          await syncHealthConnectDays(7, prof);
          if (mounted) {
            await loadDashboardData();
          }
        }
      } catch {
      } finally {
        if (mounted) setSyncingHc(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadDashboardData]);

  const handleManualSyncNow = async () => {
    setSyncingHc(true);
    try {
      const prof = profile || (await getUserProfile());
      let status = await checkHealthConnectAvailability();
      if (!status.isAvailable) {
        setHcStatus(status);
        setHcModalOpen(true);
        return;
      }
      if (status.grantedCount === 0) {
        status = await requestHealthConnectPermissions();
        setHcStatus(status);
      }
      if (status.grantedCount === 0) {
        showToast(
          'Permissões não concedidas no Health Connect',
          'Autorize o Vcad na tela de permissões do Health Connect.',
          'info'
        );
        setHcModalOpen(true);
        return;
      }

      const res = await syncHealthConnectDays(7, prof);
      await loadDashboardData();
      onGlobalRefresh();
      showToast(
        'Samsung Health sincronizado!',
        res.todayRecord
          ? `${res.todayRecord.passos} passos • ${res.todayRecord.caloriasAtivasKcal} kcal ativas`
          : `${res.syncedDays} dias atualizados`,
        'success'
      );
    } catch (e: any) {
      showToast(
        'Aviso Health Connect',
        e?.message || 'Abra o guia de conexão Samsung Health.',
        'error'
      );
      setHcModalOpen(true);
    } finally {
      setSyncingHc(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!profile) return;
    const updated: UserProfile = {
      ...profile,
      nome: pNome.trim() || profile.nome,
      sexo: pSexo,
      idade: Math.max(12, Math.min(100, Math.round(parseDecimalBr(pIdade, profile.idade)))),
      alturaCm: Math.max(120, Math.min(230, parseDecimalBr(pAltura, profile.alturaCm))),
      metaPesoKg: Math.max(30, Math.min(250, parseDecimalBr(pMetaPeso, profile.metaPesoKg))),
      metaGorduraPct: Math.max(4, Math.min(50, parseDecimalBr(pMetaBf, profile.metaGorduraPct))),
      metaPassos: Math.max(1000, Math.round(parseDecimalBr(pMetaPassos, profile.metaPassos))),
    };
    await updateUserProfile(updated);
    onCloseProfileModal();
    await loadDashboardData();
    onGlobalRefresh();
    showToast('Perfil atualizado!', undefined, 'success');
  };

  const handleExportBackup = async () => {
    try {
      const fileName = await exportBackupJsonAndShare();
      showToast('Backup gerado!', fileName, 'success');
    } catch (e: any) {
      showToast('Erro ao exportar backup', e?.message, 'error');
    }
  };

  const handleImportBackup = async () => {
    try {
      const parsed = await pickAndParseBackupJson();
      if (!parsed) return;
      confirmAction({
        title: 'Restaurar backup?',
        message: `Importar backup exportado em ${formatDateTimeBr(
          parsed.exportedAt
        )}? Seus treinos, receitas, dieta e bioimpedância serão atualizados.`,
        confirmLabel: 'Importar Agora',
        onConfirm: async () => {
          await applyImportedBackup(parsed);
          onCloseProfileModal();
          await loadDashboardData();
          onGlobalRefresh();
          showToast('Backup restaurado com sucesso!', undefined, 'success');
        },
      });
    } catch (e: any) {
      showToast('Falha ao importar JSON', e?.message, 'error');
    }
  };

  const activeKcal = Math.round(todayHealth?.caloriasAtivasKcal || 0);
  const totalBurnedKcal =
    todayHealth && todayHealth.caloriasTotaisKcal > 0
      ? Math.round(todayHealth.caloriasTotaisKcal)
      : activeKcal;
  const energyBalance = kcalConsumed - totalBurnedKcal;
  const dayIsEmpty = kcalConsumed === 0 && totalBurnedKcal === 0;
  const passosHoje = todayHealth?.passos || 0;
  const energyGuide = useMemo(
    () => (profile ? estimateDailyEnergyGuide(profile) : null),
    [profile]
  );

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: contentBottomPad },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Saudação & Data */}
        <View style={styles.welcomeRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.dateCaption}>
              {formatIsoToBrFull(getTodayIso())}
            </Text>
            <Text style={styles.welcomeTitle}>
              {profile?.nome || 'Hoje'}
            </Text>
          </View>
          <Pressable style={styles.profilePillBtn} onPress={onOpenProfileModal}>
            <Ionicons name="person-outline" size={15} color={COLORS.white} />
            <Text style={styles.profilePillText}>Perfil</Text>
          </Pressable>
        </View>

        {/* CARD PRINCIPAL: BALANÇO ENERGÉTICO (INGERIDAS VS GASTO TOTAL) */}
        <View style={styles.heroEnergyCard}>
          {!dayIsEmpty ? (
            <Text style={styles.balancePlain}>
              {energyBalance <= 0
                ? `${Math.abs(energyBalance)} kcal abaixo`
                : `${energyBalance} kcal acima`}
            </Text>
          ) : null}

          <View style={styles.energyColumns}>
            <View style={styles.energyCol}>
              <Text style={styles.energyLabel}>Comido</Text>
              <Text style={styles.energyValue}>{kcalConsumed}</Text>
              <Text style={styles.energySub}>
                limite {profile?.metaKcal || 0}
              </Text>
            </View>

            <View style={styles.verticalSep} />

            <View style={styles.energyCol}>
              <Text style={styles.energyLabel}>Gasto</Text>
              <Text style={styles.energyValue}>{totalBurnedKcal}</Text>
              <Text style={styles.energySub}>
                {activeKcal > 0 ? `${activeKcal} ativas` : 'kcal'}
              </Text>
            </View>
          </View>

          {profile ? (
            <Text style={styles.energyGuideLine}>
              {energyGuide
                ? `${energyGuide.summaryLine} · manutenção ~${energyGuide.tdeeKcal} kcal`
                : `Limite do dia: ${profile.metaKcal} kcal`}
            </Text>
          ) : null}

          {profile && (
            <View style={{ marginTop: 14 }}>
              <MonochromeMacroDistribution
                proteinaG={protG}
                carboG={carbG}
                gorduraG={fatG}
                metaProteinaG={profile.metaProteinaG}
                metaCarboG={profile.metaCarboG}
                metaGorduraG={profile.metaGorduraG}
              />
            </View>
          )}
        </View>

        {/* CARD INTEGRAÇÃO SAMSUNG HEALTH VIA HEALTH CONNECT */}
        <View style={styles.card}>
          <View style={styles.hcHeaderRow}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="fitness" size={16} color={COLORS.white} />
                <Text style={styles.cardTitle}>Saúde</Text>
              </View>
              <Text style={styles.cardSubtitle}>
                {hcStatus?.statusLabel || 'Verificando status...'}
              </Text>
            </View>

            <Pressable
              style={styles.helpIconBtn}
              onPress={() => setHcModalOpen(true)}
            >
              <Ionicons
                name="help-circle-outline"
                size={20}
                color={COLORS.white}
              />
            </Pressable>
          </View>

          <View style={styles.hcGrid}>
            <View style={styles.hcTile}>
              <Ionicons name="footsteps-outline" size={16} color={COLORS.white} />
              <Text style={styles.hcTileVal}>{passosHoje.toLocaleString('pt-BR')}</Text>
              <Text style={styles.hcTileLabel}>
                Passos / {profile?.metaPassos || 0}
              </Text>
            </View>

            <View style={styles.hcTile}>
              <Ionicons name="flame-outline" size={16} color={COLORS.white} />
              <Text style={styles.hcTileVal}>{activeKcal} kcal</Text>
              <Text style={styles.hcTileLabel}>Calorias Ativas</Text>
            </View>

            <View style={styles.hcTile}>
              <Ionicons name="fitness-outline" size={16} color={COLORS.white} />
              <Text style={styles.hcTileVal}>
                {formatMinutesToHoursBr(todayHealth?.sonoMinutos || 0)}
              </Text>
              <Text style={styles.hcTileLabel}>Sono</Text>
            </View>

            <View style={styles.hcTile}>
              <Ionicons name="heart-outline" size={16} color={COLORS.white} />
              <Text style={styles.hcTileVal}>
                {todayHealth?.fcMediaBpm ? `${todayHealth.fcMediaBpm} bpm` : '—'}
              </Text>
              <Text style={styles.hcTileLabel}>Freq. Cardíaca</Text>
            </View>
          </View>

          {todayHealth && todayHealth.sessoesExercicio.length > 0 && (
            <View style={styles.hcSessionsBox}>
              <Text style={styles.microUpper}>
                EXERCÍCIOS LIDOS DO HEALTH CONNECT HOJE
              </Text>
              {todayHealth.sessoesExercicio.map((ex, i) => (
                <Text key={i} style={styles.hcSessionItem}>
                  • {ex.titulo} ({ex.duracaoMin} min)
                </Text>
              ))}
            </View>
          )}

          <View style={styles.hcButtonsRow}>
            <Pressable
              style={styles.syncNowBtn}
              onPress={handleManualSyncNow}
              disabled={syncingHc}
            >
              {syncingHc ? (
                <ActivityIndicator size="small" color={COLORS.black} />
              ) : (
                <Ionicons name="sync" size={16} color={COLORS.black} />
              )}
              <Text style={styles.syncNowBtnText}>
                {syncingHc ? 'Sincronizando...' : 'Sincronizar Agora'}
              </Text>
            </Pressable>

            <Pressable
              style={styles.guideBtn}
              onPress={() => setHcModalOpen(true)}
            >
              <Text style={styles.guideBtnText}>Como Ativar</Text>
            </Pressable>
          </View>
        </View>

        {/* HIDRATAÇÃO RÁPIDA + PESO ATUAL */}
        <View style={styles.dualCardsRow}>
          <View style={[styles.card, { flex: 1.25 }]}>
            <Text style={styles.microUpper}>Água</Text>
            <Text style={styles.midCardBig}>
              {waterMl}{' '}
              <Text style={styles.midCardSub}>
                / {profile?.metaAguaMl || 0} ml
              </Text>
            </Text>
            <View style={styles.miniWaterBtns}>
              {(profile?.atalhosAguaMl || [250, 500, 710]).slice(0, 3).map((ml) => (
                <Pressable
                  key={ml}
                  style={styles.miniWaterChip}
                  onPress={async () => {
                    await addWaterLog(getTodayIso(), ml);
                    await loadDashboardData();
                    onGlobalRefresh();
                    showToast(`+${ml} ml de água!`);
                  }}
                >
                  <Text style={styles.miniWaterChipText}>+{ml}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <Pressable
            style={[styles.card, { flex: 1 }]}
            onPress={() => onNavigateTab('scale')}
          >
            <Text style={styles.microUpper}>Peso</Text>
            <Text style={styles.midCardBig}>
              {latestBio ? `${formatNumBr(latestBio.pesoKg, 1)} kg` : 'Pesar'}
            </Text>
            <Text style={styles.cardSubtitle}>
              {latestBio
                ? `${formatNumBr(latestBio.gorduraPct, 1)}% Gordura`
                : 'Sem pesagem'}
            </Text>
          </Pressable>
        </View>

        {/* ATALHOS RÁPIDOS */}
        <View style={styles.quickNavRow}>
          <Pressable
            style={styles.quickNavCard}
            onPress={() => onNavigateTab('workouts')}
          >
            <Ionicons name="barbell" size={20} color={COLORS.black} />
            <Text style={styles.quickNavTextDark}>Iniciar Treino</Text>
          </Pressable>

          <Pressable
            style={styles.quickNavCardOutline}
            onPress={() => onNavigateTab('diet')}
          >
            <Ionicons name="restaurant-outline" size={19} color={COLORS.white} />
            <Text style={styles.quickNavTextLight}>Lançar Dieta</Text>
          </Pressable>

          <Pressable
            style={styles.quickNavCardOutline}
            onPress={() => onNavigateTab('coach')}
          >
            <Ionicons name="fitness-outline" size={18} color={COLORS.white} />
            <Text style={styles.quickNavTextLight}>Coach</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={[styles.cardTitle, { marginBottom: 12 }]}>Treinos</Text>
          <TrainingCalendar
            year={calendarYear}
            month={calendarMonth}
            workoutCounts={workoutCounts}
            expectedWeekdays={expectedWeekdays}
            onChangeMonth={(year, month) => {
              setCalendarYear(year);
              setCalendarMonth(month);
            }}
          />
        </View>
      </ScrollView>

      {/* ==================== MODAL: STATUS & GUIA SAMSUNG HEALTH / HEALTH CONNECT ==================== */}
      <Modal
        visible={hcModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setHcModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 16) + 16 },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Samsung Health & Health Connect
              </Text>
              <Pressable onPress={() => setHcModalOpen(false)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.hcStatusCard}>
                <Text style={styles.microUpper}>STATUS DO SDK NO APARELHO</Text>
                <Text style={styles.hcStatusTitle}>
                  {hcStatus?.statusLabel || 'Não verificado'}
                </Text>
                <Text style={styles.cardSubtitle}>
                  Permissões ativas: {hcStatus?.grantedCount || 0} de{' '}
                  {hcStatus?.totalRequired || 7} métricas (Passos, Calorias Ativas,
                  Calorias Totais, Exercícios, Freq. Cardíaca, Sono e Peso).
                </Text>
              </View>

              <Text style={[styles.sectionTitle, { marginTop: 14 }]}>
                Como ativar no Samsung Health (Passo a Passo):
              </Text>

              <View style={styles.stepsList}>
                <Text style={styles.stepItem}>
                  1. Abra o aplicativo <Text style={styles.boldWhite}>Samsung Health</Text>{' '}
                  no seu Android.
                </Text>
                <Text style={styles.stepItem}>
                  2. Toque no menu <Text style={styles.boldWhite}>⋮ (três pontos)</Text> no
                  canto superior direito e abra{' '}
                  <Text style={styles.boldWhite}>Configurações</Text>.
                </Text>
                <Text style={styles.stepItem}>
                  3. Role até <Text style={styles.boldWhite}>Serviços Conectados</Text> e
                  toque em <Text style={styles.boldWhite}>Health Connect</Text>.
                </Text>
                <Text style={styles.stepItem}>
                  4. Ative a sincronização permitindo que o Samsung Health grave Passos,
                  Exercícios, Sono, Frequência Cardíaca e Peso.
                </Text>
                <Text style={styles.stepItem}>
                  5. Em seguida, toque no botão abaixo para autorizar a leitura pelo{' '}
                  <Text style={styles.boldWhite}>Vcad</Text>.
                </Text>
              </View>

              <Pressable
                style={[styles.syncNowBtn, { marginTop: 14 }]}
                onPress={async () => {
                  try {
                    const st = await requestHealthConnectPermissions();
                    setHcStatus(st);
                    if (st.grantedCount > 0) {
                      setHcModalOpen(false);
                      await handleManualSyncNow();
                    }
                  } catch (e: any) {
                    showToast(
                      'Não foi possível abrir o diálogo',
                      e?.message || 'Verifique se o Health Connect está instalado.',
                      'error'
                    );
                  }
                }}
              >
                <Ionicons name="shield-checkmark" size={17} color={COLORS.black} />
                <Text style={styles.syncNowBtnText}>
                  Solicitar Permissões no Health Connect
                </Text>
              </Pressable>

              <Pressable
                style={[styles.guideBtn, { marginTop: 8, paddingVertical: 12 }]}
                onPress={launchHealthConnectSettings}
              >
                <Text style={styles.guideBtnText}>
                  Abrir Painel do Health Connect no Android
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ==================== MODAL: PERFIL FÍSICO & BACKUP JSON ==================== */}
      <Modal
        visible={profileModalVisible}
        transparent
        animationType="slide"
        onRequestClose={onCloseProfileModal}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View
            style={[
              styles.modalSheet,
              {
                maxHeight: '92%',
                paddingBottom: Math.max(insets.bottom, 16) + 16,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Perfil & Backup</Text>
              <Pressable onPress={onCloseProfileModal}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.microUpper}>SEUS DADOS</Text>

              <Text style={[styles.inputLabel, { marginTop: 8 }]}>Nome</Text>
              <TextInput
                style={styles.textInput}
                value={pNome}
                onChangeText={setPNome}
              />

              <Text style={styles.inputLabel}>Sexo Biológico</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                {(['M', 'F'] as SexType[]).map((sx) => (
                  <Pressable
                    key={sx}
                    style={[
                      styles.sexBtn,
                      pSexo === sx && styles.sexBtnActive,
                    ]}
                    onPress={() => setPSexo(sx)}
                  >
                    <Text
                      style={[
                        styles.sexBtnText,
                        pSexo === sx && { color: COLORS.black, fontWeight: '900' },
                      ]}
                    >
                      {sx === 'M' ? 'Masculino' : 'Feminino'}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Idade (anos)</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="number-pad"
                    value={pIdade}
                    onChangeText={setPIdade}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Altura (cm)</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                    value={pAltura}
                    onChangeText={setPAltura}
                  />
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Meta de Peso (kg)</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                    value={pMetaPeso}
                    onChangeText={setPMetaPeso}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Meta % Gordura</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                    value={pMetaBf}
                    onChangeText={setPMetaBf}
                  />
                </View>
              </View>

              <Text style={styles.inputLabel}>Meta Diária de Passos</Text>
              <TextInput
                style={styles.textInput}
                keyboardType="number-pad"
                value={pMetaPassos}
                onChangeText={setPMetaPassos}
              />

              <Pressable style={styles.syncNowBtn} onPress={handleSaveProfile}>
                <Text style={styles.syncNowBtnText}>Salvar Perfil</Text>
              </Pressable>

              <View style={styles.updateSection}>
                <Text style={styles.microUpper}>SOM & ALERTAS</Text>
                <View style={styles.settingToggleRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.settingToggleTitle}>
                      Som do cronômetro
                    </Text>
                    <Text style={styles.cardSubtitle}>
                      Toca bipe ao terminar o descanso (a vibração continua ativa).
                    </Text>
                  </View>
                  <Switch
                    value={soundEnabled}
                    onValueChange={handleToggleSound}
                    trackColor={{
                      false: COLORS.borderStrong,
                      true: COLORS.success,
                    }}
                    thumbColor={COLORS.white}
                  />
                </View>
              </View>

              <View style={styles.updateSection}>
                <Text style={styles.microUpper}>APP</Text>
                <Text style={[styles.cardSubtitle, { marginBottom: 10 }]}>
                  Versão instalada: {APP_VERSION}. Busca o manifesto público no
                  GitHub e avisa se houver APK novo.
                </Text>
                <Pressable
                  style={[
                    styles.updateCheckBtn,
                    checkingUpdate && styles.updateCheckBtnDisabled,
                  ]}
                  onPress={onCheckForUpdate}
                  disabled={checkingUpdate || !onCheckForUpdate}
                >
                  <Ionicons
                    name={
                      checkingUpdate
                        ? 'hourglass-outline'
                        : 'cloud-download-outline'
                    }
                    size={16}
                    color={COLORS.black}
                  />
                  <Text style={styles.updateCheckBtnText}>
                    {checkingUpdate
                      ? 'Buscando…'
                      : 'Buscar atualização'}
                  </Text>
                </Pressable>
              </View>

              {/* Seção Backup 100% Offline JSON */}
              <View style={styles.backupSection}>
                <Text style={styles.microUpper}>
                  BACKUP LOCAL & PORTABILIDADE (.JSON)
                </Text>
                <Text style={[styles.cardSubtitle, { marginBottom: 10 }]}>
                  Seus dados ficam só neste celular. Exporte um backup para guardar ou passar para outro aparelho.
                </Text>

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    style={[styles.guideBtn, { flex: 1, paddingVertical: 11 }]}
                    onPress={handleExportBackup}
                  >
                    <Text style={styles.guideBtnText}>Exportar backup</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.guideBtn, { flex: 1, paddingVertical: 11 }]}
                    onPress={handleImportBackup}
                  >
                    <Text style={styles.guideBtnText}>Importar backup</Text>
                  </Pressable>
                </View>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bgPrimary,
  },
  scrollContent: {
    padding: SPACING.lg,
    paddingBottom: 130,
    gap: 14,
  },
  welcomeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dateCaption: {
    color: COLORS.textMuted,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1,
  },
  welcomeTitle: {
    color: COLORS.white,
    fontSize: 22,
    fontWeight: '900',
    marginTop: 2,
  },
  profilePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    gap: 5,
  },
  profilePillText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  heroEnergyCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    padding: 16,
  },
  energyTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  microUpper: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  balanceBadge: {
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.white,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  balanceBadgeInverted: {
    backgroundColor: COLORS.white,
  },
  balanceBadgeText: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: '900',
  },
  energyColumns: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  energyCol: {
    flex: 1,
    alignItems: 'center',
  },
  verticalSep: {
    width: 1,
    height: 44,
    backgroundColor: COLORS.borderStrong,
  },
  balancePlain: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 10,
  },
  energyLabel: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  energyValue: {
    color: COLORS.white,
    fontSize: 26,
    fontWeight: '900',
    marginVertical: 2,
    fontVariant: ['tabular-nums'],
  },
  energySub: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  energyGuideLine: {
    marginTop: 12,
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  cardTitle: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '800',
  },
  cardSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  hcHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  helpIconBtn: {
    padding: 2,
  },
  hcGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  hcTile: {
    width: '47%',
    flexGrow: 1,
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    gap: 3,
  },
  hcTileVal: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '900',
    marginTop: 2,
  },
  hcTileLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  hcSessionsBox: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    marginTop: 10,
    gap: 4,
  },
  hcSessionItem: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '600',
  },
  hcButtonsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  syncNowBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.white,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  syncNowBtnText: {
    color: COLORS.black,
    fontSize: 13,
    fontWeight: '900',
  },
  guideBtn: {
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideBtnText: {
    color: COLORS.white,
    fontSize: 12.5,
    fontWeight: '700',
  },
  dualCardsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  midCardBig: {
    color: COLORS.white,
    fontSize: 19,
    fontWeight: '900',
    marginTop: 4,
  },
  midCardSub: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  miniWaterBtns: {
    flexDirection: 'row',
    gap: 5,
    marginTop: 8,
  },
  miniWaterChip: {
    flex: 1,
    backgroundColor: COLORS.white,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  miniWaterChipText: {
    color: COLORS.black,
    fontSize: 11,
    fontWeight: '900',
  },
  quickNavRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickNavCard: {
    flex: 1.15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.white,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  quickNavCardOutline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  quickNavTextDark: {
    color: COLORS.black,
    fontSize: 12.5,
    fontWeight: '900',
  },
  quickNavTextLight: {
    color: COLORS.white,
    fontSize: 12.5,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    borderTopWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: SPACING.xl,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    color: COLORS.white,
    fontSize: 18,
    fontWeight: '900',
  },
  hcStatusCard: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: 12,
  },
  hcStatusTitle: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '800',
    marginVertical: 4,
  },
  sectionTitle: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 8,
  },
  stepsList: {
    gap: 8,
  },
  stepItem: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  boldWhite: {
    color: COLORS.white,
    fontWeight: '800',
  },
  inputLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 5,
  },
  textInput: {
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    color: COLORS.white,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    marginBottom: 11,
  },
  sexBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
  },
  sexBtnActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  sexBtnText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  updateSection: {
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  settingToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 6,
  },
  settingToggleTitle: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  updateCheckBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
  },
  updateCheckBtnDisabled: {
    opacity: 0.55,
  },
  updateCheckBtnText: {
    color: COLORS.black,
    fontSize: 14,
    fontWeight: '800',
  },
  backupSection: {
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    marginBottom: 14,
  },
});
