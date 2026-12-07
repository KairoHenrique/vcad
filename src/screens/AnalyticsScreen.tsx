import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../theme/colors';
import {
  BioimpedanceRecord,
  Exercise,
  UserProfile,
} from '../types/models';
import {
  getBioimpedanceRecords,
  getDiaryEntriesByDate,
  getEnergyAndConsistencyRange,
  getExerciseProgressionSeries,
  getExercisesWithLoggedSets,
  getUserProfile,
} from '../database/db';
import {
  DualBarPoint,
  LinePoint,
  MonochromeDualBarChart,
  MonochromeLineChart,
  MonochromeMacroDistribution,
} from '../components/MonochromeCharts';
import {
  applyImportedBackup,
  exportBackupJsonAndShare,
  pickAndParseBackupJson,
} from '../services/backupAndSoundService';
import { useUI } from '../context/UIContext';
import { useContentBottomPadding } from '../hooks/useContentBottomPadding';
import {
  formatDateTimeBr,
  formatIsoToBrShort,
  getTodayIso,
  shiftIsoDate,
} from '../utils/format';

export const AnalyticsScreen: React.FC<{
  refreshToken: number;
  onGlobalRefresh: () => void;
}> = ({ refreshToken, onGlobalRefresh }) => {
  const { showToast, confirmAction } = useUI();
  const contentBottomPad = useContentBottomPadding();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [bioHistory, setBioHistory] = useState<BioimpedanceRecord[]>([]);
  const [showBfOverlay, setShowBfOverlay] = useState(true);

  const [caloriePeriod, setCaloriePeriod] = useState<7 | 30>(7);
  const [calorieBars, setCalorieBars] = useState<DualBarPoint[]>([]);

  const [loggedExercises, setLoggedExercises] = useState<
    {
      exercise: Exercise;
      lastDataIso: string;
      sessionsCount: number;
      bestPesoKg: number;
    }[]
  >([]);
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null);
  const [exMetricMode, setExMetricMode] = useState<'maxPeso' | 'volume'>('maxPeso');
  const [exSeries, setExSeries] = useState<LinePoint[]>([]);
  const [exPickerOpen, setExPickerOpen] = useState(false);

  const [todayMacros, setTodayMacros] = useState({
    prot: 0,
    carb: 0,
    fat: 0,
  });

  const loadAnalytics = useCallback(async () => {
    const todayIso = getTodayIso();
    const [prof, bioList, loggedEx, todayDiary] = await Promise.all([
      getUserProfile(),
      getBioimpedanceRecords(60),
      getExercisesWithLoggedSets(),
      getDiaryEntriesByDate(todayIso),
    ]);

    setProfile(prof);
    setBioHistory([...bioList].reverse()); // Ordem cronológica p/ gráfico
    setLoggedExercises(loggedEx);

    const stillValid = selectedExercise
      ? loggedEx.some((row) => row.exercise.id === selectedExercise.id)
      : false;
    const activeEx = stillValid
      ? selectedExercise
      : loggedEx[0]?.exercise || null;
    if (activeEx?.id !== selectedExercise?.id) {
      setSelectedExercise(activeEx);
    }

    const mTotals = todayDiary.reduce(
      (acc, d) => {
        acc.prot += d.proteina;
        acc.carb += d.carbo;
        acc.fat += d.gordura;
        return acc;
      },
      { prot: 0, carb: 0, fat: 0 }
    );
    setTodayMacros(mTotals);

    const startIso = shiftIsoDate(todayIso, -(caloriePeriod - 1));
    const energyRange = await getEnergyAndConsistencyRange(startIso, todayIso);
    setCalorieBars(
      energyRange.map((r) => ({
        label: formatIsoToBrShort(r.dataIso),
        primary: r.kcalIngeridas,
        secondary: r.gastoTotalKcal,
      }))
    );
  }, [caloriePeriod, selectedExercise]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAnalytics();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAnalytics, refreshToken]);

  useEffect(() => {
    if (!selectedExercise) return;
    (async () => {
      const prog = await getExerciseProgressionSeries(selectedExercise.id);
      setExSeries(
        prog.map((p) => ({
          // Sempre mostra o dia do treino/PR na evolução
          label: formatIsoToBrShort(p.dataIso),
          value: exMetricMode === 'maxPeso' ? p.maxPesoKg : p.volumeKg,
        }))
      );
    })();
  }, [selectedExercise, exMetricMode, refreshToken]);

  const weightChartPoints = useMemo<LinePoint[]>(
    () =>
      bioHistory.map((b) => ({
        label: formatIsoToBrShort(b.dataIso),
        value: b.pesoKg,
        secondaryValue: b.gorduraPct,
      })),
    [bioHistory]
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
        {/* 1. GRÁFICO DE LINHA: EVOLUÇÃO DO PESO (KG) VS META + % GORDURA */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.microUpper}>GRÁFICO 1 • BIOIMPEDÂNCIA</Text>
              <Text style={styles.cardTitle}>
                Evolução do Peso vs. Meta + % Gordura
              </Text>
            </View>
            <Pressable
              style={[
                styles.toggleChip,
                showBfOverlay && styles.toggleChipActive,
              ]}
              onPress={() => setShowBfOverlay((v) => !v)}
            >
              <Text
                style={[
                  styles.toggleChipText,
                  showBfOverlay && styles.toggleChipTextActive,
                ]}
              >
                + % BF
              </Text>
            </Pressable>
          </View>

          <MonochromeLineChart
            data={weightChartPoints}
            goalValue={profile?.metaPesoKg}
            goalLabel="Meta"
            unit="kg"
            secondaryUnit="%"
            showSecondary={showBfOverlay}
            emptyText="Registre pesagens na aba Balança para visualizar a evolução de peso e % de gordura."
          />
        </View>

        {/* 2. GRÁFICO DE BARRAS: CALORIAS INGERIDAS VS GASTO TOTAL (7 E 30 DIAS) */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.microUpper}>GRÁFICO 2 • BALANÇO CALÓRICO</Text>
              <Text style={styles.cardTitle}>
                Ingeridas vs. Gasto Total ({caloriePeriod} dias)
              </Text>
            </View>
            <View style={styles.segmentedBox}>
              {([7, 30] as const).map((days) => (
                <Pressable
                  key={days}
                  style={[
                    styles.segBtn,
                    caloriePeriod === days && styles.segBtnActive,
                  ]}
                  onPress={() => setCaloriePeriod(days)}
                >
                  <Text
                    style={[
                      styles.segBtnText,
                      caloriePeriod === days && styles.segBtnTextActive,
                    ]}
                  >
                    {days}D
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <MonochromeDualBarChart
            data={calorieBars}
            primaryLabel="Ingeridas"
            secondaryLabel="Gasto Total"
          />
        </View>

        {/* 3. GRÁFICO DE EVOLUÇÃO DE CARGA / VOLUME POR EXERCÍCIO */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.microUpper}>GRÁFICO 3 • PROGRESSÃO DE FORÇA</Text>
              <Text style={styles.cardTitle}>Evolução por Exercício</Text>
            </View>
            <View style={styles.segmentedBox}>
              <Pressable
                style={[
                  styles.segBtn,
                  exMetricMode === 'maxPeso' && styles.segBtnActive,
                ]}
                onPress={() => setExMetricMode('maxPeso')}
              >
                <Text
                  style={[
                    styles.segBtnText,
                    exMetricMode === 'maxPeso' && styles.segBtnTextActive,
                  ]}
                >
                  Carga Máx
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.segBtn,
                  exMetricMode === 'volume' && styles.segBtnActive,
                ]}
                onPress={() => setExMetricMode('volume')}
              >
                <Text
                  style={[
                    styles.segBtnText,
                    exMetricMode === 'volume' && styles.segBtnTextActive,
                  ]}
                >
                  Volume
                </Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            style={styles.exerciseSelectBox}
            onPress={() => setExPickerOpen(true)}
            disabled={loggedExercises.length === 0}
          >
            <Text style={styles.exerciseSelectText} numberOfLines={1}>
              {selectedExercise?.nome ||
                (loggedExercises.length === 0
                  ? 'Nenhum exercício realizado ainda'
                  : 'Selecionar exercício')}
            </Text>
            <Ionicons name="chevron-down" size={16} color={COLORS.white} />
          </Pressable>

          <MonochromeLineChart
            data={exSeries}
            unit="kg"
            emptyText="Só entram exercícios que você já treinou. Finalize um treino Ao Vivo para ver a evolução por dia."
          />
        </View>

        {/* 4. DISTRIBUIÇÃO DIÁRIA DE MACRONUTRIENTES */}
        {profile && (
          <View style={styles.card}>
            <Text style={styles.microUpper}>GRÁFICO 4 • NUTRIÇÃO DO DIA</Text>
            <Text style={[styles.cardTitle, { marginBottom: 12 }]}>
              Distribuição Diária de Macronutrientes
            </Text>
            <MonochromeMacroDistribution
              proteinaG={todayMacros.prot}
              carboG={todayMacros.carb}
              gorduraG={todayMacros.fat}
              metaProteinaG={profile.metaProteinaG}
              metaCarboG={profile.metaCarboG}
              metaGorduraG={profile.metaGorduraG}
            />
          </View>
        )}

        {/* EXPORTAR / IMPORTAR BACKUP EM JSON */}
        <View style={styles.card}>
          <Text style={styles.microUpper}>PORTABILIDADE DE DADOS OFFLINE</Text>
          <Text style={styles.cardTitle}>Backup Completo em JSON</Text>
          <Text style={styles.cardSubtitle}>
            Exporte ou importe todo o histórico de treinos, séries, receitas, dieta e bioimpedância localmente.
          </Text>

          <View style={styles.backupBtnsRow}>
            <Pressable
              style={styles.whiteBtn}
              onPress={async () => {
                try {
                  const name = await exportBackupJsonAndShare();
                  showToast('Backup exportado!', name, 'success');
                } catch (e: any) {
                  showToast('Falha ao exportar', e?.message, 'error');
                }
              }}
            >
              <Ionicons name="share-outline" size={16} color={COLORS.black} />
              <Text style={styles.whiteBtnText}>Exportar backup</Text>
            </Pressable>

            <Pressable
              style={styles.outlineBtn}
              onPress={async () => {
                try {
                  const payload = await pickAndParseBackupJson();
                  if (!payload) return;
                  confirmAction({
                    title: 'Importar backup?',
                    message: `Restaurar dados de ${formatDateTimeBr(
                      payload.exportedAt
                    )}?`,
                    confirmLabel: 'Restaurar',
                    onConfirm: async () => {
                      await applyImportedBackup(payload);
                      await loadAnalytics();
                      onGlobalRefresh();
                      showToast('Backup importado!', undefined, 'success');
                    },
                  });
                } catch (e: any) {
                  showToast('Arquivo inválido', e?.message, 'error');
                }
              }}
            >
              <Ionicons name="download-outline" size={16} color={COLORS.white} />
              <Text style={styles.outlineBtnText}>Importar backup</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>

      {/* MODAL SELETOR DE EXERCÍCIO */}
      <Modal
        visible={exPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setExPickerOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Escolher Exercício</Text>
              <Pressable onPress={() => setExPickerOpen(false)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {loggedExercises.length === 0 ? (
                <Text style={styles.pickerCat}>
                  Ainda não há exercícios com séries registradas.
                </Text>
              ) : (
                loggedExercises.map((row) => (
                  <Pressable
                    key={row.exercise.id}
                    style={styles.pickerRow}
                    onPress={() => {
                      setSelectedExercise(row.exercise);
                      setExPickerOpen(false);
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pickerName}>{row.exercise.nome}</Text>
                      <Text style={styles.pickerCat}>
                        Último: {formatIsoToBrShort(row.lastDataIso)} ·{' '}
                        {row.sessionsCount} treino
                        {row.sessionsCount === 1 ? '' : 's'} · máx{' '}
                        {row.bestPesoKg.toFixed(1)} kg
                      </Text>
                    </View>
                    {selectedExercise?.id === row.exercise.id && (
                      <Ionicons
                        name="checkmark-circle"
                        size={20}
                        color={COLORS.white}
                      />
                    )}
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </View>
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
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
    gap: 8,
  },
  microUpper: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  cardTitle: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  cardSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 4,
    lineHeight: 17,
  },
  toggleChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.bgSecondary,
  },
  toggleChipActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  toggleChipText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  toggleChipTextActive: {
    color: COLORS.black,
    fontWeight: '900',
  },
  segmentedBox: {
    flexDirection: 'row',
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  segBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  segBtnActive: {
    backgroundColor: COLORS.white,
  },
  segBtnText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  segBtnTextActive: {
    color: COLORS.black,
    fontWeight: '900',
  },
  exerciseSelectBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  exerciseSelectText: {
    flex: 1,
    color: COLORS.white,
    fontSize: 13.5,
    fontWeight: '700',
  },
  backupBtnsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  whiteBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.white,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  whiteBtnText: {
    color: COLORS.black,
    fontSize: 13,
    fontWeight: '900',
  },
  outlineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.white,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  outlineBtnText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '800',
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
    maxHeight: '80%',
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
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  pickerName: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
  pickerCat: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
});
