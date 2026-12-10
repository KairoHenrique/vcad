import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING } from '../theme/colors';
import {
  ActiveWorkoutDraft,
  Exercise,
  ExerciseCategory,
  LiveWorkoutExerciseState,
  MuscleId,
  WorkoutPlan,
  WorkoutSession,
} from '../types/models';
import {
  EXERCISE_CATEGORIES,
  MUSCLE_DEFINITIONS,
  MUSCLE_LABELS,
} from '../data/muscles';
import {
  clearAllWorkoutSessions,
  deleteCustomExercise,
  deleteWorkoutPlan,
  deleteWorkoutSession,
  getAllExercises,
  getExerciseHistoricalContext,
  getWorkoutPlans,
  getWorkoutSessions,
  saveCompletedWorkoutSession,
  saveExercise,
  saveWorkoutPlan,
} from '../database/db';
import { AnatomicalBodySvg } from '../components/AnatomicalBodySvg';
import {
  applyImportedSinglePlan,
  exportSinglePlanJsonAndShare,
  pickSinglePlanJsonForPreview,
} from '../services/backupAndSoundService';
import { useUI } from '../context/UIContext';
import { useContentBottomPadding } from '../hooks/useContentBottomPadding';
import { textMatchesQuery } from '../utils/searchText';
import {
  formatPlanWeekdays,
  parsePlanWeekdays,
  PLAN_WEEKDAY_OPTIONS,
  togglePlanWeekday,
} from '../utils/planWeekdays';
import {
  dateToIsoLocal,
  estimateEpley1Rm,
  formatDateTimeBr,
  formatNumBr,
  formatSecondsToClock,
  generateId,
  parseDecimalBr,
} from '../utils/format';

const ACTIVE_WORKOUT_STORAGE_KEY = '@vcad/active_workout_draft_v1';

type SubTab = 'plans' | 'live' | 'exercises' | 'history';

export const WorkoutsScreen: React.FC<{
  onDataChanged?: () => void;
  refreshToken?: number;
}> = ({ onDataChanged, refreshToken = 0 }) => {
  const { showToast, confirmAction, startRestTimer, stopRestTimer } = useUI();
  const insets = useSafeAreaInsets();
  const contentBottomPad = useContentBottomPadding();

  const [subTab, setSubTab] = useState<SubTab>('plans');
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [plans, setPlans] = useState<WorkoutPlan[]>([]);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);

  // Treino Ao Vivo
  const [liveDraft, setLiveDraft] = useState<ActiveWorkoutDraft | null>(null);
  const [liveFocusIdx, setLiveFocusIdx] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [expandedAnatomyIds, setExpandedAnatomyIds] = useState<Record<string, boolean>>({});
  const [addLiveExModal, setAddLiveExModal] = useState(false);
  const [liveExerciseListOpen, setLiveExerciseListOpen] = useState(false);

  // Filtro Banco de Exercícios & Detalhe Anatômico
  const [selectedCategory, setSelectedCategory] = useState<ExerciseCategory | 'Todos'>('Todos');
  const [searchEx, setSearchEx] = useState('');
  const [inspectedExercise, setInspectedExercise] = useState<Exercise | null>(null);
  const [inspectedStats, setInspectedStats] = useState<{
    maxWeight: number;
    best1Rm: number;
  } | null>(null);

  // Modal Criar Exercício Personalizado
  const [createExModal, setCreateExModal] = useState(false);
  const [newExName, setNewExName] = useState('');
  const [newExCat, setNewExCat] = useState<ExerciseCategory>('Peito');
  const [newExEquip, setNewExEquip] = useState('Halteres');
  const [newExInstructions, setNewExInstructions] = useState('');
  const [newExPrimary, setNewExPrimary] = useState<MuscleId[]>(['chest']);
  const [newExSecondary, setNewExSecondary] = useState<MuscleId[]>([]);

  // Modal Criar / Editar Ficha de Treino
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | undefined>(undefined);
  const [planName, setPlanName] = useState('');
  const [planDesc, setPlanDesc] = useState('');
  const [planDays, setPlanDays] = useState<number[]>([]);
  const [planItemsDraft, setPlanItemsDraft] = useState<
    {
      localKey: string;
      exerciseId: string;
      seriesInput: string;
      repsInput: string;
      restInput: string;
    }[]
  >([]);
  const [pickExerciseForPlanModal, setPickExerciseForPlanModal] = useState(false);

  // Modal Editar sessão do histórico
  const [historyEditOpen, setHistoryEditOpen] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingSessionPlanId, setEditingSessionPlanId] = useState<string | null>(
    null
  );
  const [histNome, setHistNome] = useState('');
  const [histDataIso, setHistDataIso] = useState('');
  const [histDuracaoMin, setHistDuracaoMin] = useState('');
  const [histNotas, setHistNotas] = useState('');
  const [histIniciadoEm, setHistIniciadoEm] = useState('');
  const [histFinalizadoEm, setHistFinalizadoEm] = useState('');
  const [histSetsDraft, setHistSetsDraft] = useState<
    {
      localKey: string;
      exerciseId: string;
      numeroSerie: number;
      seriesEsperadasSnapshot: number;
      repsEsperadasSnapshot: string;
      pesoInput: string;
      repsInput: string;
      isPr: boolean;
      criadoEm: string;
    }[]
  >([]);

  const loadAll = useCallback(async () => {
    const [exList, planList, sessList] = await Promise.all([
      getAllExercises(),
      getWorkoutPlans(),
      getWorkoutSessions(40),
    ]);
    setExercises(exList);
    setPlans(planList);
    setSessions(sessList);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAll, refreshToken]);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(ACTIVE_WORKOUT_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as ActiveWorkoutDraft;
          if (parsed && parsed.sessionId) {
            setLiveDraft(parsed);
            setLiveFocusIdx(0);
            setSubTab('live');
          }
        }
      } catch {}
    })();
  }, []);

  // Persistir rascunho do treino ao vivo automaticamente
  useEffect(() => {
    if (liveDraft) {
      AsyncStorage.setItem(ACTIVE_WORKOUT_STORAGE_KEY, JSON.stringify(liveDraft)).catch(
        () => {}
      );
    } else {
      AsyncStorage.removeItem(ACTIVE_WORKOUT_STORAGE_KEY).catch(() => {});
    }
  }, [liveDraft]);

  useEffect(() => {
    if (!liveDraft) return;
    const maxIdx = Math.max(0, liveDraft.exercises.length - 1);
    setLiveFocusIdx((i) => Math.min(Math.max(0, i), maxIdx));
  }, [liveDraft?.exercises.length]);

  // Cronômetro de duração do treino ao vivo
  useEffect(() => {
    if (!liveDraft) {
      return;
    }
    const updateClock = () => {
      setElapsedSec(
        Math.max(0, Math.floor((Date.now() - liveDraft.iniciadoEmMs) / 1000))
      );
    };
    const initTimer = setTimeout(updateClock, 0);
    const id = setInterval(updateClock, 1000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(id);
    };
  }, [liveDraft]);

  const exerciseMap = useMemo(
    () => new Map(exercises.map((e) => [e.id, e])),
    [exercises]
  );

  const filteredExercises = useMemo(() => {
    const q = searchEx.trim();
    return exercises.filter((ex) => {
      const catOk =
        selectedCategory === 'Todos' || ex.categoria === selectedCategory;
      if (!catOk) return false;
      if (!q) return true;
      return (
        textMatchesQuery(ex.nome, q) ||
        textMatchesQuery(ex.equipamento, q) ||
        textMatchesQuery(ex.categoria, q)
      );
    });
  }, [exercises, selectedCategory, searchEx]);

  // ======================= INICIAR TREINO AO VIVO =======================
  const startLiveWorkoutFromPlan = async (plan: WorkoutPlan | null) => {
    if (liveDraft) {
      showToast(
        'Já existe um treino em andamento',
        'Finalize ou descarte o treino atual na aba Ao Vivo.',
        'info'
      );
      setSubTab('live');
      return;
    }

    const liveExercises: LiveWorkoutExerciseState[] = [];

    if (plan) {
      for (const item of plan.items) {
        const ex = item.exercise || exerciseMap.get(item.exerciseId);
        if (!ex) continue;
        const hist = await getExerciseHistoricalContext(ex.id);
        const expectedCount = Math.max(1, item.seriesEsperadas);
        const sets = Array.from({ length: expectedCount }).map((_, i) => {
          const prev = hist.previousSets.find((p) => p.numeroSerie === i + 1);
          return {
            localId: generateId('set'),
            numeroSerie: i + 1,
            pesoInput: prev ? String(prev.pesoKg) : '',
            repsInput: prev ? String(prev.repsFeitas) : '',
            concluida: false,
            isPr: false,
          };
        });

        liveExercises.push({
          exercise: ex,
          seriesEsperadas: expectedCount,
          repsEsperadas: item.repsEsperadas,
          descansoSeg: item.descansoSeg,
          observacoes: item.observacoes,
          previousSets: hist.previousSets,
          historicalMaxWeight: hist.historicalMaxWeight,
          historicalBest1Rm: hist.historicalBest1Rm,
          sets,
        });
      }
    }

    const draft: ActiveWorkoutDraft = {
      sessionId: generateId('sess'),
      planId: plan ? plan.id : null,
      nomeTreino: plan ? plan.nome : 'Treino Livre Avulso',
      iniciadoEmMs: Date.now(),
      notas: '',
      exercises: liveExercises,
    };

    setLiveDraft(draft);
    setLiveFocusIdx(0);
    setSubTab('live');
    showToast(
      'Treino Ao Vivo iniciado',
      plan ? plan.nome : 'Adicione exercícios para registrar suas séries.',
      'success'
    );
  };

  const addExerciseToLiveWorkout = async (ex: Exercise) => {
    if (!liveDraft) return;
    const hist = await getExerciseHistoricalContext(ex.id);
    const defaultExpected = 3;
    const sets = Array.from({ length: defaultExpected }).map((_, i) => {
      const prev = hist.previousSets.find((p) => p.numeroSerie === i + 1);
      return {
        localId: generateId('set'),
        numeroSerie: i + 1,
        pesoInput: prev ? String(prev.pesoKg) : '',
        repsInput: prev ? String(prev.repsFeitas) : '',
        concluida: false,
        isPr: false,
      };
    });

    const nextEx: LiveWorkoutExerciseState = {
      exercise: ex,
      seriesEsperadas: defaultExpected,
      repsEsperadas: '10-12',
      descansoSeg: 90,
      observacoes: '',
      previousSets: hist.previousSets,
      historicalMaxWeight: hist.historicalMaxWeight,
      historicalBest1Rm: hist.historicalBest1Rm,
      sets,
    };

    const nextList = [...liveDraft.exercises, nextEx];
    setLiveDraft({
      ...liveDraft,
      exercises: nextList,
    });
    setLiveFocusIdx(nextList.length - 1);
    setAddLiveExModal(false);
    showToast(`${ex.nome} adicionado ao treino`, undefined, 'success');
  };

  const recomputeExercisePrs = (exState: LiveWorkoutExerciseState): LiveWorkoutExerciseState => {
    let bestWeightSoFar = exState.historicalMaxWeight;
    let best1RmSoFar = exState.historicalBest1Rm;

    const updatedSets = exState.sets.map((s) => {
      if (!s.concluida) {
        return { ...s, isPr: false };
      }
      const w = parseDecimalBr(s.pesoInput, 0);
      const r = Math.round(parseDecimalBr(s.repsInput, 0));
      const est1Rm = estimateEpley1Rm(w, r);
      const beatsRecord =
        w > 0 &&
        r >= 1 &&
        (w > bestWeightSoFar || est1Rm > best1RmSoFar + 0.25);

      if (w > bestWeightSoFar && r >= 1) bestWeightSoFar = w;
      if (est1Rm > best1RmSoFar) best1RmSoFar = est1Rm;

      return { ...s, isPr: beatsRecord };
    });

    return { ...exState, sets: updatedSets };
  };

  const updateLiveSetField = (
    exIdx: number,
    setIdx: number,
    field: 'pesoInput' | 'repsInput',
    value: string
  ) => {
    if (!liveDraft) return;
    const nextExercises = [...liveDraft.exercises];
    const exItem = { ...nextExercises[exIdx] };
    const nextSets = [...exItem.sets];
    nextSets[setIdx] = { ...nextSets[setIdx], [field]: value };
    exItem.sets = nextSets;
    nextExercises[exIdx] = recomputeExercisePrs(exItem);
    setLiveDraft({ ...liveDraft, exercises: nextExercises });
  };

  const toggleLiveSetDone = (exIdx: number, setIdx: number) => {
    if (!liveDraft) return;
    const nextExercises = [...liveDraft.exercises];
    const exItem = { ...nextExercises[exIdx] };
    const nextSets = [...exItem.sets];
    const target = { ...nextSets[setIdx] };

    if (!target.concluida) {
      // Se os campos estiverem vazios mas existir série anterior, autopreenche
      const prev = exItem.previousSets.find(
        (p) => p.numeroSerie === target.numeroSerie
      );
      if (!target.pesoInput && prev) target.pesoInput = String(prev.pesoKg);
      if (!target.repsInput && prev) target.repsInput = String(prev.repsFeitas);
      if (!target.repsInput) {
        const firstNum = Number.parseInt(exItem.repsEsperadas, 10);
        target.repsInput = Number.isFinite(firstNum) ? String(firstNum) : '10';
      }
      if (!target.pesoInput) {
        target.pesoInput = '0';
      }
      target.concluida = true;
      startRestTimer(exItem.descansoSeg || 90, exItem.exercise.nome);
    } else {
      target.concluida = false;
      stopRestTimer();
    }

    nextSets[setIdx] = target;
    exItem.sets = nextSets;
    const recomputed = recomputeExercisePrs(exItem);
    nextExercises[exIdx] = recomputed;
    setLiveDraft({ ...liveDraft, exercises: nextExercises });

    if (recomputed.sets[setIdx].isPr) {
      showToast(
        `NOVO RECORDE PESSOAL (PR)!`,
        `${exItem.exercise.nome}: ${recomputed.sets[setIdx].pesoInput} kg × ${recomputed.sets[setIdx].repsInput} reps`,
        'success'
      );
    }

    // Avança sozinho ao concluir as séries planejadas; ainda dá para voltar pelas setas/bolinhas.
    if (
      recomputed.sets[setIdx].concluida &&
      recomputed.sets.filter((s) => s.concluida).length >=
        recomputed.seriesEsperadas &&
      exIdx < nextExercises.length - 1
    ) {
      setLiveFocusIdx(exIdx + 1);
    }
  };

  const addExtraSetToLiveExercise = (exIdx: number) => {
    if (!liveDraft) return;
    const nextExercises = [...liveDraft.exercises];
    const exItem = { ...nextExercises[exIdx] };
    const lastSet = exItem.sets[exItem.sets.length - 1];
    const nextNum = exItem.sets.length + 1;
    const prev = exItem.previousSets.find((p) => p.numeroSerie === nextNum);

    exItem.sets = [
      ...exItem.sets,
      {
        localId: generateId('set'),
        numeroSerie: nextNum,
        pesoInput: lastSet?.pesoInput || (prev ? String(prev.pesoKg) : ''),
        repsInput: lastSet?.repsInput || (prev ? String(prev.repsFeitas) : ''),
        concluida: false,
        isPr: false,
      },
    ];
    nextExercises[exIdx] = exItem;
    setLiveDraft({ ...liveDraft, exercises: nextExercises });
  };

  const removeLiveSetAt = (exIdx: number, setIdx: number) => {
    if (!liveDraft) return;
    const nextExercises = [...liveDraft.exercises];
    const exItem = { ...nextExercises[exIdx] };
    if (exItem.sets.length <= 1) {
      showToast('Precisa ficar pelo menos 1 série', undefined, 'info');
      return;
    }
    const nextSets = exItem.sets
      .filter((_, i) => i !== setIdx)
      .map((s, i) => ({ ...s, numeroSerie: i + 1 }));
    exItem.sets = nextSets;
    nextExercises[exIdx] = recomputeExercisePrs(exItem);
    setLiveDraft({ ...liveDraft, exercises: nextExercises });
  };

  const finishLiveWorkout = () => {
    if (!liveDraft) return;
    const completedSetsFlat = liveDraft.exercises.flatMap((exItem) =>
      exItem.sets
        .filter((s) => s.concluida)
        .map((s) => ({
          exerciseId: exItem.exercise.id,
          numeroSerie: s.numeroSerie,
          seriesEsperadasSnapshot: exItem.seriesEsperadas,
          repsEsperadasSnapshot: exItem.repsEsperadas,
          pesoKg: parseDecimalBr(s.pesoInput, 0),
          repsFeitas: Math.max(1, Math.round(parseDecimalBr(s.repsInput, 1))),
          concluida: true,
          isPr: s.isPr,
          criadoEm: new Date().toISOString(),
        }))
    );

    if (completedSetsFlat.length === 0) {
      showToast(
        'Marque ao menos 1 série concluída',
        'Toque no botão [✓] das séries que você realmente realizou antes de finalizar.',
        'error'
      );
      return;
    }

    const expectedTotal = liveDraft.exercises.reduce(
      (acc, e) => acc + e.seriesEsperadas,
      0
    );
    const prCount = completedSetsFlat.filter((s) => s.isPr).length;

    confirmAction({
      title: 'Finalizar e Salvar Treino?',
      message: `Séries realizadas: ${completedSetsFlat.length} (planejadas: ${expectedTotal}).${
        prCount > 0 ? ` Você bateu ${prCount} Recorde(s) Pessoal(is)!` : ''
      }`,
      confirmLabel: 'Salvar Treino',
      onConfirm: async () => {
        const startIso = new Date(liveDraft.iniciadoEmMs).toISOString();
        const endDate = new Date();
        const saved = await saveCompletedWorkoutSession({
          id: liveDraft.sessionId,
          planId: liveDraft.planId,
          nomeTreino: liveDraft.nomeTreino,
          iniciadoEm: startIso,
          finalizadoEm: endDate.toISOString(),
          dataIso: dateToIsoLocal(endDate),
          duracaoSeg: elapsedSec,
          notas: liveDraft.notas,
          sets: completedSetsFlat,
        });

        setLiveDraft(null);
        setLiveFocusIdx(0);
        await loadAll();
        onDataChanged?.();
        setSubTab('history');
        showToast(
          'Treino salvo com sucesso!',
          `Volume total: ${formatNumBr(saved.volumeTotalKg, 0)} kg • ${saved.seriesTotais} séries`,
          'success'
        );
      },
    });
  };

  const discardLiveWorkout = () => {
    confirmAction({
      title: 'Descartar Treino Ao Vivo?',
      message: 'Todas as séries preenchidas neste treino não finalizado serão apagadas.',
      confirmLabel: 'Descartar',
      onConfirm: () => {
        setLiveDraft(null);
        setLiveFocusIdx(0);
        setSubTab('plans');
        showToast('Treino descartado', undefined, 'info');
      },
    });
  };

  const openEditHistorySession = (sess: WorkoutSession) => {
    setEditingSessionId(sess.id);
    setEditingSessionPlanId(sess.planId);
    setHistNome(sess.nomeTreino);
    setHistDataIso(sess.dataIso);
    setHistDuracaoMin(String(Math.max(1, Math.round(sess.duracaoSeg / 60))));
    setHistNotas(sess.notas || '');
    setHistIniciadoEm(sess.iniciadoEm);
    setHistFinalizadoEm(sess.finalizadoEm);
    setHistSetsDraft(
      (sess.sets || []).map((s) => ({
        localKey: s.id || generateId('hist_set'),
        exerciseId: s.exerciseId,
        numeroSerie: s.numeroSerie,
        seriesEsperadasSnapshot: s.seriesEsperadasSnapshot,
        repsEsperadasSnapshot: s.repsEsperadasSnapshot,
        pesoInput: String(s.pesoKg),
        repsInput: String(s.repsFeitas),
        isPr: s.isPr,
        criadoEm: s.criadoEm,
      }))
    );
    setHistoryEditOpen(true);
  };

  const updateHistSetField = (
    localKey: string,
    field: 'pesoInput' | 'repsInput',
    value: string
  ) => {
    setHistSetsDraft((prev) =>
      prev.map((s) => (s.localKey === localKey ? { ...s, [field]: value } : s))
    );
  };

  const removeHistSet = (localKey: string) => {
    setHistSetsDraft((prev) => {
      const next = prev.filter((s) => s.localKey !== localKey);
      // Renumerar por exercício
      const counters = new Map<string, number>();
      return next.map((s) => {
        const n = (counters.get(s.exerciseId) || 0) + 1;
        counters.set(s.exerciseId, n);
        return { ...s, numeroSerie: n };
      });
    });
  };

  const handleSaveHistoryEdit = async () => {
    if (!editingSessionId) return;
    if (!histNome.trim()) {
      showToast('Informe o nome do treino', undefined, 'error');
      return;
    }
    const dataIso = histDataIso.trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) {
      showToast('Data inválida', 'Use o formato AAAA-MM-DD', 'error');
      return;
    }
    if (histSetsDraft.length === 0) {
      showToast('Deixe ao menos 1 série', 'Ou apague o treino do histórico.', 'error');
      return;
    }

    const duracaoSeg = Math.max(
      60,
      Math.round(parseDecimalBr(histDuracaoMin, 45) * 60)
    );
    const sets = histSetsDraft.map((s) => ({
      exerciseId: s.exerciseId,
      numeroSerie: s.numeroSerie,
      seriesEsperadasSnapshot: s.seriesEsperadasSnapshot,
      repsEsperadasSnapshot: s.repsEsperadasSnapshot,
      pesoKg: Math.max(0, parseDecimalBr(s.pesoInput, 0)),
      repsFeitas: Math.max(1, Math.round(parseDecimalBr(s.repsInput, 1))),
      concluida: true,
      isPr: s.isPr,
      criadoEm: s.criadoEm || new Date().toISOString(),
    }));

    await saveCompletedWorkoutSession({
      id: editingSessionId,
      planId: editingSessionPlanId,
      nomeTreino: histNome.trim(),
      iniciadoEm: histIniciadoEm || new Date(`${dataIso}T12:00:00`).toISOString(),
      finalizadoEm: histFinalizadoEm || new Date(`${dataIso}T12:00:00`).toISOString(),
      dataIso,
      duracaoSeg,
      notas: histNotas.trim(),
      sets,
    });

    setHistoryEditOpen(false);
    setEditingSessionId(null);
    await loadAll();
    onDataChanged?.();
    showToast('Histórico atualizado', histNome.trim(), 'success');
  };

  // ======================= FICHA BUILDER =======================
  const openNewPlanModal = () => {
    setEditingPlanId(undefined);
    setPlanName('');
    setPlanDesc('');
    setPlanDays([1, 4]); // Seg / Qui
    setPlanItemsDraft([]);
    setPlanModalOpen(true);
  };

  const openEditPlanModal = (plan: WorkoutPlan) => {
    setEditingPlanId(plan.id);
    setPlanName(plan.nome);
    setPlanDesc(plan.descricao);
    setPlanDays(parsePlanWeekdays(plan.diasSemana));
    setPlanItemsDraft(
      plan.items.map((it) => ({
        localKey: generateId('draft_it'),
        exerciseId: it.exerciseId,
        seriesInput: String(it.seriesEsperadas),
        repsInput: it.repsEsperadas,
        restInput: String(it.descansoSeg),
      }))
    );
    setPlanModalOpen(true);
  };

  const handleSavePlan = async () => {
    if (!planName.trim()) {
      showToast('Informe o nome da ficha', 'Ex: Treino A — Superior', 'error');
      return;
    }
    if (planItemsDraft.length === 0) {
      showToast('Adicione pelo menos 1 exercício à ficha', undefined, 'error');
      return;
    }

    await saveWorkoutPlan({
      id: editingPlanId,
      nome: planName,
      descricao: planDesc,
      diasSemana: formatPlanWeekdays(planDays),
      items: planItemsDraft.map((d) => ({
        exerciseId: d.exerciseId,
        seriesEsperadas: Math.max(1, Math.round(parseDecimalBr(d.seriesInput, 3))),
        repsEsperadas: d.repsInput.trim() || '10-12',
        descansoSeg: Math.max(15, Math.round(parseDecimalBr(d.restInput, 90))),
      })),
    });

    setPlanModalOpen(false);
    await loadAll();
    showToast('Ficha de treino salva!', planName, 'success');
  };

  // ======================= NOVO EXERCÍCIO =======================
  const toggleMuscleSelection = (id: MuscleId, listType: 'primary' | 'secondary') => {
    if (listType === 'primary') {
      setNewExSecondary((prev) => prev.filter((m) => m !== id));
      setNewExPrimary((prev) =>
        prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
      );
    } else {
      if (newExPrimary.includes(id)) return;
      setNewExSecondary((prev) =>
        prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
      );
    }
  };

  const handleSaveCustomExercise = async () => {
    if (!newExName.trim()) {
      showToast('Digite o nome do exercício', undefined, 'error');
      return;
    }
    if (newExPrimary.length === 0) {
      showToast('Selecione ao menos 1 músculo primário', undefined, 'error');
      return;
    }

    await saveExercise({
      nome: newExName,
      categoria: newExCat,
      equipamento: newExEquip || 'Livre',
      musculosPrimarios: newExPrimary,
      musculosSecundarios: newExSecondary,
      instrucoes: newExInstructions || 'Execução controlada em amplitude completa.',
      isCustom: true,
    });

    setCreateExModal(false);
    setNewExName('');
    setNewExInstructions('');
    await loadAll();
    showToast('Exercício cadastrado com diagrama SVG!', newExName, 'success');
  };

  const inspectExerciseModal = async (ex: Exercise) => {
    setInspectedExercise(ex);
    const hist = await getExerciseHistoricalContext(ex.id);
    setInspectedStats({
      maxWeight: hist.historicalMaxWeight,
      best1Rm: hist.historicalBest1Rm,
    });
  };

  return (
    <View style={styles.container}>
      {/* Sub-navegação do Módulo de Treinos */}
      <View style={styles.subTabsBar}>
        {(
          [
            ['plans', 'Fichas'],
            ['live', liveDraft ? 'Ao Vivo ●' : 'Ao Vivo'],
            ['exercises', 'Exercícios'],
            ['history', 'Histórico'],
          ] as [SubTab, string][]
        ).map(([key, label]) => {
          const active = subTab === key;
          return (
            <Pressable
              key={key}
              style={[styles.subTabBtn, active && styles.subTabBtnActive]}
              onPress={() => setSubTab(key)}
            >
              <Text
                style={[
                  styles.subTabText,
                  active && styles.subTabTextActive,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* ==================== ABA 1: FICHAS DE TREINO ==================== */}
      {subTab === 'plans' && (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: contentBottomPad },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {liveDraft && (
            <Pressable
              style={styles.activeBanner}
              onPress={() => setSubTab('live')}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.activeBannerTag}>TREINO EM ANDAMENTO</Text>
                <Text style={styles.activeBannerTitle}>
                  {liveDraft.nomeTreino} • {formatSecondsToClock(elapsedSec)}
                </Text>
              </View>
              <Ionicons name="arrow-forward-circle" size={26} color={COLORS.black} />
            </Pressable>
          )}

          <View style={styles.headerActionsRow}>
            <Pressable style={styles.primaryActionBtn} onPress={openNewPlanModal}>
              <Ionicons name="add" size={18} color={COLORS.black} />
              <Text style={styles.primaryActionBtnText}>Nova Ficha</Text>
            </Pressable>
            <Pressable
              style={styles.outlineActionBtn}
              onPress={async () => {
                try {
                  const preview = await pickSinglePlanJsonForPreview();
                  if (!preview) return;
                  confirmAction({
                    title: 'Importar Ficha Individual?',
                    message: `Adicionar "${preview.nome}" (${preview.itemCount} exercícios) às suas fichas? Seus demais dados não serão alterados.`,
                    confirmLabel: 'Importar Ficha',
                    onConfirm: async () => {
                      const saved = await applyImportedSinglePlan(
                        preview.rawPayload
                      );
                      await loadAll();
                      onDataChanged?.();
                      showToast(
                        'Ficha importada com sucesso!',
                        `${saved.nome} • ${saved.itemCount} exercícios`,
                        'success'
                      );
                    },
                  });
                } catch (e: any) {
                  showToast('Falha ao importar ficha', e?.message, 'error');
                }
              }}
            >
              <Ionicons name="download-outline" size={16} color={COLORS.white} />
              <Text style={styles.outlineActionBtnText}>Importar ficha</Text>
            </Pressable>
            <Pressable
              style={styles.outlineActionBtn}
              onPress={() => startLiveWorkoutFromPlan(null)}
            >
              <Ionicons name="flash-outline" size={16} color={COLORS.white} />
              <Text style={styles.outlineActionBtnText}>Livre</Text>
            </Pressable>
          </View>

          {plans.length === 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Nenhuma ficha ainda</Text>
              <Text style={styles.cardSubtitle}>
                Nenhuma ficha ainda.
              </Text>
            </View>
          )}

          {plans.map((plan) => {
            const totalExpectedSets = plan.items.reduce(
              (acc, it) => acc + it.seriesEsperadas,
              0
            );
            const allPrimary = Array.from(
              new Set(
                plan.items.flatMap((it) => it.exercise?.musculosPrimarios || [])
              )
            );

            return (
              <View key={plan.id} style={styles.card}>
                <View style={styles.planHeaderRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{plan.nome}</Text>
                    {!!plan.descricao && (
                      <Text style={styles.cardSubtitle}>{plan.descricao}</Text>
                    )}
                  </View>
                  {!!plan.diasSemana && (
                    <View style={styles.dayBadge}>
                      <Text style={styles.dayBadgeText}>{plan.diasSemana}</Text>
                    </View>
                  )}
                </View>

                <View style={styles.metaStatsStrip}>
                  <Text style={styles.metaStatItem}>
                    {plan.items.length} exercícios
                  </Text>
                  <Text style={styles.metaDot}>•</Text>
                  <Text style={styles.metaStatItem}>
                    {totalExpectedSets} séries esperadas
                  </Text>
                  {allPrimary.length > 0 && (
                    <>
                      <Text style={styles.metaDot}>•</Text>
                      <Text style={styles.metaStatItem} numberOfLines={1}>
                        {allPrimary
                          .slice(0, 3)
                          .map((m) => MUSCLE_LABELS[m])
                          .join(', ')}
                      </Text>
                    </>
                  )}
                </View>

                <View style={styles.planExPreviewList}>
                  {plan.items.map((it, idx) => (
                    <View key={it.id} style={styles.planExRow}>
                      <Text style={styles.planExIndex}>{idx + 1}.</Text>
                      <Text style={styles.planExName} numberOfLines={1}>
                        {it.exercise?.nome || 'Exercício'}
                      </Text>
                      <Text style={styles.planExTarget}>
                        {it.seriesEsperadas}x {it.repsEsperadas} ({it.descansoSeg}s)
                      </Text>
                    </View>
                  ))}
                </View>

                <View style={styles.cardFooterBtns}>
                  <Pressable
                    style={styles.startWorkoutBtn}
                    onPress={() => startLiveWorkoutFromPlan(plan)}
                  >
                    <Ionicons name="play" size={16} color={COLORS.black} />
                    <Text style={styles.startWorkoutBtnText}>
                      Iniciar Treino
                    </Text>
                  </Pressable>

                  <Pressable
                    style={styles.iconSquareBtn}
                    onPress={async () => {
                      try {
                        const fileName = await exportSinglePlanJsonAndShare(
                          plan.id
                        );
                        showToast(
                          'Ficha exportada!',
                          fileName,
                          'success'
                        );
                      } catch (e: any) {
                        showToast('Erro ao exportar ficha', e?.message, 'error');
                      }
                    }}
                  >
                    <Ionicons
                      name="share-social-outline"
                      size={18}
                      color={COLORS.white}
                    />
                  </Pressable>

                  <Pressable
                    style={styles.iconSquareBtn}
                    onPress={() => openEditPlanModal(plan)}
                  >
                    <Ionicons name="create-outline" size={18} color={COLORS.white} />
                  </Pressable>

                  <Pressable
                    style={styles.iconSquareBtn}
                    onPress={() =>
                      confirmAction({
                        title: 'Excluir Ficha?',
                        message: `Deseja remover "${plan.nome}"? O histórico de treinos passados será mantido.`,
                        confirmLabel: 'Excluir',
                        destructive: true,
                        onConfirm: async () => {
                          await deleteWorkoutPlan(plan.id);
                          await loadAll();
                          showToast('Ficha removida', undefined, 'info');
                        },
                      })
                    }
                  >
                    <Ionicons name="trash-outline" size={18} color={COLORS.danger} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* ==================== ABA 2: TREINO AO VIVO ==================== */}
      {subTab === 'live' && (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: contentBottomPad },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {!liveDraft ? (
            <View style={styles.emptyLiveCard}>
              <Ionicons name="barbell-outline" size={40} color={COLORS.white} />
              <Text style={styles.emptyLiveTitle}>Nenhum Treino Ao Vivo</Text>
              <Text style={styles.emptyLiveDesc}>
                Escolha uma ficha com séries esperadas ou inicie um treino livre para registrar cargas, repetições e recordes pessoais.
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                <Pressable
                  style={styles.primaryActionBtn}
                  onPress={() => setSubTab('plans')}
                >
                  <Text style={styles.primaryActionBtnText}>Escolher Ficha</Text>
                </Pressable>
                <Pressable
                  style={styles.outlineActionBtn}
                  onPress={() => startLiveWorkoutFromPlan(null)}
                >
                  <Text style={styles.outlineActionBtnText}>Iniciar Livre</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              {/* Cabeçalho Fixo do Treino Ao Vivo */}
              <View style={styles.liveSummaryCard}>
                <View style={styles.liveTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.liveTitleText}>{liveDraft.nomeTreino}</Text>
                  </View>
                  <View style={styles.clockBox}>
                    <Ionicons name="time-outline" size={15} color={COLORS.white} />
                    <Text style={styles.clockValue}>
                      {formatSecondsToClock(elapsedSec)}
                    </Text>
                  </View>
                </View>

                {(() => {
                  const totalExpected = liveDraft.exercises.reduce(
                    (a, e) => a + e.seriesEsperadas,
                    0
                  );
                  const totalDone = liveDraft.exercises.reduce(
                    (a, e) => a + e.sets.filter((s) => s.concluida).length,
                    0
                  );
                  const totalVolume = liveDraft.exercises.reduce(
                    (a, e) =>
                      a +
                      e.sets
                        .filter((s) => s.concluida)
                        .reduce(
                          (sv, s) =>
                            sv +
                            parseDecimalBr(s.pesoInput, 0) *
                              Math.max(1, parseDecimalBr(s.repsInput, 1)),
                          0
                        ),
                    0
                  );

                  return (
                    <View style={styles.liveMetricsGrid}>
                      <View style={styles.liveMetricCell}>
                        <Text style={styles.liveMetricLabel}>Séries</Text>
                        <Text style={styles.liveMetricValue}>
                          {totalDone}/{totalExpected}
                        </Text>
                      </View>
                      <View style={styles.liveMetricCell}>
                        <Text style={styles.liveMetricLabel}>Volume</Text>
                        <Text style={styles.liveMetricValue}>
                          {formatNumBr(totalVolume, 0)} kg
                        </Text>
                      </View>
                    </View>
                  );
                })()}
              </View>

              {liveDraft.exercises.length === 0 ? (
                <View style={styles.emptyLiveCard}>
                  <Text style={styles.emptyLiveTitle}>Sem exercícios ainda</Text>
                  <Text style={styles.emptyLiveDesc}>
                    Adicione o primeiro exercício para começar a registrar as séries.
                  </Text>
                </View>
              ) : (
                (() => {
                  const totalEx = liveDraft.exercises.length;
                  const exIdx = Math.min(
                    Math.max(0, liveFocusIdx),
                    Math.max(0, totalEx - 1)
                  );
                  const exItem = liveDraft.exercises[exIdx];
                  const doneCount = exItem.sets.filter((s) => s.concluida).length;
                  const extraSets = Math.max(
                    0,
                    doneCount - exItem.seriesEsperadas
                  );
                  const showSvg = Boolean(
                    expandedAnatomyIds[exItem.exercise.id]
                  );
                  const stepDone =
                    doneCount >= exItem.seriesEsperadas;

                  return (
                    <>
                      <View style={styles.stepperBar}>
                        <Pressable
                          style={[
                            styles.stepNavBtn,
                            exIdx === 0 && styles.stepNavBtnDisabled,
                          ]}
                          disabled={exIdx === 0}
                          onPress={() => setLiveFocusIdx((i) => Math.max(0, i - 1))}
                          accessibilityLabel="Exercício anterior"
                        >
                          <Ionicons
                            name="chevron-back"
                            size={18}
                            color={exIdx === 0 ? COLORS.textDisabled : COLORS.white}
                          />
                        </Pressable>

                        <View style={styles.stepperCenter}>
                          <Text style={styles.stepperMeta}>
                            Exercício {exIdx + 1} de {totalEx}
                          </Text>
                          <View style={styles.stepDotsRow}>
                            {liveDraft.exercises.map((ex, i) => {
                              const done =
                                ex.sets.filter((s) => s.concluida).length >=
                                ex.seriesEsperadas;
                              const inProgress =
                                !done &&
                                ex.sets.some(
                                  (s) =>
                                    s.concluida ||
                                    Number(s.pesoInput.replace(',', '.')) > 0 ||
                                    Number(s.repsInput) > 0
                                );
                              return (
                                <Pressable
                                  key={`${ex.exercise.id}_${i}`}
                                  onPress={() => setLiveFocusIdx(i)}
                                  accessibilityLabel={`Exercício ${i + 1}${done ? ', concluído' : inProgress ? ', em andamento' : ''}`}
                                  style={[
                                    styles.stepDot,
                                    i === exIdx && styles.stepDotActive,
                                    inProgress && styles.stepDotInProgress,
                                    done && styles.stepDotDone,
                                  ]}
                                />
                              );
                            })}
                          </View>
                        </View>

                        <Pressable
                          style={[
                            styles.stepNavBtn,
                            exIdx >= totalEx - 1 && styles.stepNavBtnDisabled,
                          ]}
                          disabled={exIdx >= totalEx - 1}
                          onPress={() =>
                            setLiveFocusIdx((i) => Math.min(totalEx - 1, i + 1))
                          }
                          accessibilityLabel="Próximo exercício"
                        >
                          <Ionicons
                            name="chevron-forward"
                            size={18}
                            color={
                              exIdx >= totalEx - 1
                                ? COLORS.textDisabled
                                : COLORS.white
                            }
                          />
                        </Pressable>

                        <Pressable
                          style={styles.stepNavBtn}
                          onPress={() => setLiveExerciseListOpen(true)}
                          accessibilityLabel="Ver todos os exercícios"
                        >
                          <Ionicons name="menu" size={18} color={COLORS.white} />
                        </Pressable>
                      </View>

                      <View
                        key={`${exItem.exercise.id}_${exIdx}`}
                        style={styles.card}
                      >
                        <View style={styles.liveExHeader}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.cardTitle}>
                              {exItem.exercise.nome}
                            </Text>
                            <Text style={styles.liveTargetSubtitle}>
                              {exItem.seriesEsperadas}×{exItem.repsEsperadas}
                              {stepDone ? ' · concluído' : ''}
                            </Text>
                          </View>
                          <Pressable
                            style={styles.anatomyToggleBtn}
                            onPress={() =>
                              setExpandedAnatomyIds((prev) => ({
                                ...prev,
                                [exItem.exercise.id]: !prev[exItem.exercise.id],
                              }))
                            }
                          >
                            <Ionicons
                              name="body-outline"
                              size={15}
                              color={COLORS.white}
                            />
                            <Text style={styles.anatomyToggleText}>
                              {showSvg ? 'Ocultar' : 'Músculos'}
                            </Text>
                          </Pressable>
                        </View>

                        <View style={styles.expectedVsActualStrip}>
                          <Text style={styles.expectedVsActualText}>
                            {doneCount}/{exItem.seriesEsperadas}
                            {extraSets > 0 ? ` +${extraSets}` : ''}
                          </Text>
                          <Pressable
                            onPress={() =>
                              startRestTimer(
                                exItem.descansoSeg,
                                exItem.exercise.nome
                              )
                            }
                            style={styles.restMiniBtn}
                            accessibilityLabel="Iniciar descanso"
                          >
                            <Ionicons
                              name="timer-outline"
                              size={16}
                              color={COLORS.white}
                            />
                          </Pressable>
                        </View>

                        {showSvg && (
                          <View style={{ marginBottom: 12 }}>
                            <AnatomicalBodySvg
                              primaryMuscles={exItem.exercise.musculosPrimarios}
                              secondaryMuscles={
                                exItem.exercise.musculosSecundarios
                              }
                              size="compact"
                            />
                          </View>
                        )}

                        <View style={styles.setTableHead}>
                          <Text style={[styles.setHeadCol, { width: 28 }]}>
                            #
                          </Text>
                          <Text style={[styles.setHeadCol, { flex: 1.1 }]}>
                            ANT.
                          </Text>
                          <Text
                            style={[
                              styles.setHeadCol,
                              { width: 62, textAlign: 'center' },
                            ]}
                          >
                            KG
                          </Text>
                          <Text
                            style={[
                              styles.setHeadCol,
                              { width: 52, textAlign: 'center' },
                            ]}
                          >
                            REPS
                          </Text>
                          <Text
                            style={[
                              styles.setHeadCol,
                              { width: 72, textAlign: 'right' },
                            ]}
                          >
                            OK
                          </Text>
                        </View>

                        {exItem.sets.map((s, setIdx) => {
                          const prev = exItem.previousSets.find(
                            (p) => p.numeroSerie === s.numeroSerie
                          );
                          const isExtra =
                            s.numeroSerie > exItem.seriesEsperadas;

                          return (
                            <View
                              key={s.localId}
                              style={[
                                styles.setRow,
                                s.concluida && styles.setRowDone,
                              ]}
                            >
                              <View style={styles.setNumCell}>
                                <Text style={styles.setNumText}>
                                  {s.numeroSerie}
                                  {isExtra ? '+' : ''}
                                </Text>
                                {s.isPr && (
                                  <Ionicons
                                    name="trophy"
                                    size={11}
                                    color="#FACC15"
                                  />
                                )}
                              </View>

                              <Pressable
                                style={{ flex: 1.1 }}
                                onPress={() => {
                                  if (prev) {
                                    updateLiveSetField(
                                      exIdx,
                                      setIdx,
                                      'pesoInput',
                                      String(prev.pesoKg)
                                    );
                                    updateLiveSetField(
                                      exIdx,
                                      setIdx,
                                      'repsInput',
                                      String(prev.repsFeitas)
                                    );
                                  }
                                }}
                              >
                                <Text style={styles.prevSetText}>
                                  {prev
                                    ? `${formatNumBr(prev.pesoKg, 1)}×${prev.repsFeitas}`
                                    : '—'}
                                </Text>
                              </Pressable>

                              <TextInput
                                style={styles.setInput}
                                keyboardType="decimal-pad"
                                placeholder="0"
                                placeholderTextColor={COLORS.textDisabled}
                                value={s.pesoInput}
                                onChangeText={(txt) =>
                                  updateLiveSetField(
                                    exIdx,
                                    setIdx,
                                    'pesoInput',
                                    txt
                                  )
                                }
                              />

                              <TextInput
                                style={[styles.setInput, { width: 48 }]}
                                keyboardType="number-pad"
                                placeholder={exItem.repsEsperadas}
                                placeholderTextColor={COLORS.textDisabled}
                                value={s.repsInput}
                                onChangeText={(txt) =>
                                  updateLiveSetField(
                                    exIdx,
                                    setIdx,
                                    'repsInput',
                                    txt
                                  )
                                }
                              />

                              <View style={styles.setCheckCell}>
                                <Pressable
                                  style={[
                                    styles.checkBtn,
                                    s.concluida && styles.checkBtnDone,
                                  ]}
                                  onPress={() =>
                                    toggleLiveSetDone(exIdx, setIdx)
                                  }
                                >
                                  <Ionicons
                                    name="checkmark"
                                    size={16}
                                    color={
                                      s.concluida
                                        ? COLORS.black
                                        : COLORS.textMuted
                                    }
                                  />
                                </Pressable>
                                <Pressable
                                  style={styles.setDeleteBtn}
                                  hitSlop={6}
                                  onPress={() =>
                                    confirmAction({
                                      title: 'Excluir esta série?',
                                      message:
                                        'Remove a série do exercício. Útil se marcou por engano ou não fez.',
                                      confirmLabel: 'Excluir',
                                      destructive: true,
                                      onConfirm: () =>
                                        removeLiveSetAt(exIdx, setIdx),
                                    })
                                  }
                                  accessibilityLabel="Excluir série"
                                >
                                  <Ionicons
                                    name="trash-outline"
                                    size={15}
                                    color={COLORS.danger}
                                  />
                                </Pressable>
                              </View>
                            </View>
                          );
                        })}

                        <View style={styles.setFooterRow}>
                          <Pressable
                            style={styles.addSetBtn}
                            onPress={() => addExtraSetToLiveExercise(exIdx)}
                          >
                            <Ionicons
                              name="add"
                              size={15}
                              color={COLORS.white}
                            />
                            <Text style={styles.addSetBtnText}>
                              Adicionar Série
                            </Text>
                          </Pressable>
                        </View>

                      </View>
                    </>
                  );
                })()
              )}

              <Pressable
                style={styles.outlineFullBtn}
                onPress={() => setAddLiveExModal(true)}
              >
                <Ionicons
                  name="add-circle-outline"
                  size={18}
                  color={COLORS.white}
                />
                <Text style={styles.outlineActionBtnText}>
                  Adicionar Exercício ao Treino
                </Text>
              </Pressable>

              <View style={styles.finishActionsRow}>
                <Pressable
                  style={styles.discardBtn}
                  onPress={discardLiveWorkout}
                >
                  <Text style={styles.discardBtnText}>Descartar</Text>
                </Pressable>
                <Pressable
                  style={styles.finishBtn}
                  onPress={finishLiveWorkout}
                >
                  <Ionicons
                    name="checkmark-done"
                    size={18}
                    color={COLORS.black}
                  />
                  <Text style={styles.finishBtnText}>Finalizar Treino</Text>
                </Pressable>
              </View>
            </>
          )}
        </ScrollView>
      )}

      {/* ==================== ABA 3: BANCO DE EXERCÍCIOS & SVG ==================== */}
      {subTab === 'exercises' && (
        <View style={{ flex: 1 }}>
          <View style={styles.filterHeader}>
            <View style={styles.searchRow}>
              <View style={styles.searchInputBox}>
                <Ionicons name="search" size={16} color={COLORS.textMuted} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Buscar exercício ou equipamento..."
                  placeholderTextColor={COLORS.textMuted}
                  value={searchEx}
                  onChangeText={setSearchEx}
                  autoCorrect={false}
                  autoCapitalize="none"
                />
              </View>
              <Pressable
                style={styles.newExBtn}
                onPress={() => setCreateExModal(true)}
              >
                <Ionicons name="add" size={20} color={COLORS.black} />
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.catChipsRow}
            >
              {(['Todos', ...EXERCISE_CATEGORIES] as const).map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <Pressable
                    key={cat}
                    style={[styles.catChip, active && styles.catChipActive]}
                    onPress={() => setSelectedCategory(cat)}
                  >
                    <Text
                      style={[
                        styles.catChipText,
                        active && styles.catChipTextActive,
                      ]}
                    >
                      {cat}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <ScrollView
            contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: contentBottomPad },
          ]}
            showsVerticalScrollIndicator={false}
          >
            {filteredExercises.map((ex) => (
              <Pressable
                key={ex.id}
                style={styles.exerciseBankCard}
                onPress={() => inspectExerciseModal(ex)}
              >
                <View style={{ flex: 1 }}>
                  <View style={styles.exTitleLine}>
                    <Text style={styles.cardTitle}>{ex.nome}</Text>
                    {ex.isCustom && (
                      <View style={styles.customPill}>
                        <Text style={styles.customPillText}>SEU</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.cardSubtitle}>
                    {ex.categoria} • {ex.equipamento}
                  </Text>
                  <Text style={styles.muscleLineText}>
                    Alvo:{' '}
                    <Text style={{ color: COLORS.white, fontWeight: '700' }}>
                      {ex.musculosPrimarios.map((m) => MUSCLE_LABELS[m]).join(', ')}
                    </Text>
                    {ex.musculosSecundarios.length > 0
                      ? ` (+ ${ex.musculosSecundarios
                          .map((m) => MUSCLE_LABELS[m])
                          .join(', ')})`
                      : ''}
                  </Text>
                </View>
                <Ionicons name="body-outline" size={22} color={COLORS.white} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      {/* ==================== ABA 4: HISTÓRICO DE TREINOS ==================== */}
      {subTab === 'history' && (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: contentBottomPad },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {sessions.length === 0 ? (
            <View style={styles.emptyLiveCard}>
              <Ionicons name="calendar-outline" size={34} color={COLORS.textMuted} />
              <Text style={styles.emptyLiveTitle}>Sem treinos finalizados</Text>
              <Text style={styles.emptyLiveDesc}>
                Seus treinos concluídos aparecerão aqui com comparativo de séries esperadas vs. feitas, volume total e PRs.
              </Text>
            </View>
          ) : (
            <>
            <Pressable
              style={styles.clearHistoryBtn}
              onPress={() =>
                confirmAction({
                  title: 'Limpar histórico de treinos?',
                  message:
                    'Apaga todas as sessões finalizadas. As fichas continuam salvas.',
                  confirmLabel: 'Limpar tudo',
                  destructive: true,
                  onConfirm: async () => {
                    await clearAllWorkoutSessions();
                    await loadAll();
                    onDataChanged?.();
                    showToast('Histórico de treinos limpo', undefined, 'info');
                  },
                })
              }
            >
              <Ionicons name="trash-outline" size={14} color={COLORS.danger} />
              <Text style={[styles.clearHistoryBtnText, { color: COLORS.danger }]}>
                Limpar histórico ({sessions.length})
              </Text>
            </Pressable>
            {sessions.map((sess) => {
              const sets = sess.sets || [];
              const prSets = sets.filter((s) => s.isPr).length;

              // Agrupa por exercício para mostrar Esperadas vs Feitas
              const byExercise = new Map<
                string,
                {
                  nome: string;
                  esperadas: number;
                  feitas: number;
                  topSet: string;
                }
              >();
              for (const st of sets) {
                const exName =
                  exerciseMap.get(st.exerciseId)?.nome || st.exerciseId;
                const prev = byExercise.get(st.exerciseId) || {
                  nome: exName,
                  esperadas: st.seriesEsperadasSnapshot,
                  feitas: 0,
                  topSet: '',
                };
                prev.feitas += 1;
                prev.topSet = `${formatNumBr(st.pesoKg, 1)}kg × ${st.repsFeitas}`;
                byExercise.set(st.exerciseId, prev);
              }

              return (
                <View key={sess.id} style={styles.card}>
                  <View style={styles.planHeaderRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{sess.nomeTreino}</Text>
                      <Text style={styles.cardSubtitle}>
                        {formatDateTimeBr(sess.finalizadoEm)}
                      </Text>
                    </View>
                    <View style={styles.historyActionsRow}>
                      <Pressable
                        style={styles.historyActionBtn}
                        onPress={() => openEditHistorySession(sess)}
                        accessibilityLabel="Editar treino do histórico"
                      >
                        <Ionicons
                          name="create-outline"
                          size={18}
                          color={COLORS.white}
                        />
                      </Pressable>
                      <Pressable
                        style={styles.historyActionBtn}
                        onPress={() =>
                          confirmAction({
                            title: 'Apagar Registro de Treino?',
                            message: 'Esta sessão será removida do histórico.',
                            confirmLabel: 'Apagar',
                            destructive: true,
                            onConfirm: async () => {
                              await deleteWorkoutSession(sess.id);
                              await loadAll();
                              onDataChanged?.();
                            },
                          })
                        }
                        accessibilityLabel="Apagar treino do histórico"
                      >
                        <Ionicons
                          name="trash-outline"
                          size={18}
                          color={COLORS.danger}
                        />
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.metaStatsStrip}>
                    <Text style={styles.metaStatItem}>
                      Duração: {formatSecondsToClock(sess.duracaoSeg)}
                    </Text>
                    <Text style={styles.metaDot}>•</Text>
                    <Text style={styles.metaStatItem}>
                      Volume: {formatNumBr(sess.volumeTotalKg, 0)} kg
                    </Text>
                    <Text style={styles.metaDot}>•</Text>
                    <Text style={styles.metaStatItem}>
                      {sess.seriesTotais} séries
                    </Text>
                    {prSets > 0 && (
                      <>
                        <Text style={styles.metaDot}>•</Text>
                        <Text style={[styles.metaStatItem, { color: COLORS.white, fontWeight: '800' }]}>
                          {prSets} PR
                        </Text>
                      </>
                    )}
                  </View>

                  <View style={styles.planExPreviewList}>
                    {Array.from(byExercise.values()).map((row, idx) => (
                      <View key={idx} style={styles.planExRow}>
                        <Text style={styles.planExName} numberOfLines={1}>
                          {row.nome}
                        </Text>
                        <Text style={styles.planExTarget}>
                          Feitas {row.feitas}/{row.esperadas} • {row.topSet}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              );
            })}
            </>
          )}
        </ScrollView>
      )}

      {/* ==================== MODAL: DETALHE ANATÔMICO DO EXERCÍCIO ==================== */}
      <Modal
        visible={Boolean(inspectedExercise)}
        transparent
        animationType="slide"
        onRequestClose={() => setInspectedExercise(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 16) + 16 },
            ]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={2}>
                {inspectedExercise?.nome}
              </Text>
              <Pressable onPress={() => setInspectedExercise(null)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            {inspectedExercise && (
              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={styles.modalCategoryMeta}>
                  {inspectedExercise.categoria} • Equipamento:{' '}
                  {inspectedExercise.equipamento}
                </Text>

                <AnatomicalBodySvg
                  primaryMuscles={inspectedExercise.musculosPrimarios}
                  secondaryMuscles={inspectedExercise.musculosSecundarios}
                  size="full"
                />

                <View style={styles.instructionsBox}>
                  <Text style={styles.sectionLabel}>EXECUÇÃO & TÉCNICA</Text>
                  <Text style={styles.instructionsText}>
                    {inspectedExercise.instrucoes}
                  </Text>
                </View>

                {inspectedStats && (
                  <View style={styles.prSummaryRow}>
                    <View style={styles.prStatBox}>
                      <Text style={styles.prStatLabel}>Maior Carga (PR)</Text>
                      <Text style={styles.prStatVal}>
                        {inspectedStats.maxWeight > 0
                          ? `${formatNumBr(inspectedStats.maxWeight, 1)} kg`
                          : 'Sem registro'}
                      </Text>
                    </View>
                    <View style={styles.prStatBox}>
                      <Text style={styles.prStatLabel}>1RM Estimado</Text>
                      <Text style={styles.prStatVal}>
                        {inspectedStats.best1Rm > 0
                          ? `${formatNumBr(inspectedStats.best1Rm, 1)} kg`
                          : 'Sem registro'}
                      </Text>
                    </View>
                  </View>
                )}

                {inspectedExercise.isCustom && (
                  <Pressable
                    style={[styles.discardBtn, { marginTop: 14 }]}
                    onPress={() => {
                      const target = inspectedExercise;
                      setInspectedExercise(null);
                      confirmAction({
                        title: 'Excluir Exercício Personalizado?',
                        message: `Remover "${target.nome}" do banco local?`,
                        confirmLabel: 'Excluir',
                        destructive: true,
                        onConfirm: async () => {
                          await deleteCustomExercise(target.id);
                          await loadAll();
                        },
                      });
                    }}
                  >
                    <Text style={styles.discardBtnText}>
                      Excluir Exercício Personalizado
                    </Text>
                  </Pressable>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* ==================== MODAL: CRIAR NOVO EXERCÍCIO COM SVG ==================== */}
      <Modal
        visible={createExModal}
        transparent
        animationType="slide"
        onRequestClose={() => setCreateExModal(false)}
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
              <Text style={styles.modalTitle}>Novo exercício</Text>
              <Pressable onPress={() => setCreateExModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.inputLabel}>Nome do Exercício</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Ex: Supino Declinado Articulado"
                placeholderTextColor={COLORS.textMuted}
                value={newExName}
                onChangeText={setNewExName}
              />

              <Text style={styles.inputLabel}>Categoria</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, marginBottom: 12 }}
              >
                {EXERCISE_CATEGORIES.map((c) => (
                  <Pressable
                    key={c}
                    style={[styles.catChip, newExCat === c && styles.catChipActive]}
                    onPress={() => setNewExCat(c)}
                  >
                    <Text
                      style={[
                        styles.catChipText,
                        newExCat === c && styles.catChipTextActive,
                      ]}
                    >
                      {c}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Text style={styles.inputLabel}>Equipamento</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Ex: Máquina, Barra, Polia, Halteres"
                placeholderTextColor={COLORS.textMuted}
                value={newExEquip}
                onChangeText={setNewExEquip}
              />

              <Text style={styles.inputLabel}>
                Pré-visualização Anatômica (Tempo Real)
              </Text>
              <AnatomicalBodySvg
                primaryMuscles={newExPrimary}
                secondaryMuscles={newExSecondary}
                size="compact"
                showLegend={false}
              />

              <Text style={[styles.inputLabel, { marginTop: 12 }]}>
                Músculos Primários (Branco Sólido)
              </Text>
              <View style={styles.muscleWrapGrid}>
                {MUSCLE_DEFINITIONS.map((m) => {
                  const active = newExPrimary.includes(m.id);
                  return (
                    <Pressable
                      key={`prim_${m.id}`}
                      style={[styles.catChip, active && styles.catChipActive]}
                      onPress={() => toggleMuscleSelection(m.id, 'primary')}
                    >
                      <Text
                        style={[
                          styles.catChipText,
                          active && styles.catChipTextActive,
                        ]}
                      >
                        {m.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.inputLabel, { marginTop: 12 }]}>
                Músculos Secundários (Cinza Claro)
              </Text>
              <View style={styles.muscleWrapGrid}>
                {MUSCLE_DEFINITIONS.map((m) => {
                  const active = newExSecondary.includes(m.id);
                  const disabled = newExPrimary.includes(m.id);
                  return (
                    <Pressable
                      key={`sec_${m.id}`}
                      disabled={disabled}
                      style={[
                        styles.catChip,
                        active && styles.secChipActive,
                        disabled && { opacity: 0.35 },
                      ]}
                      onPress={() => toggleMuscleSelection(m.id, 'secondary')}
                    >
                      <Text style={styles.catChipText}>{m.label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.inputLabel, { marginTop: 12 }]}>
                Notas / Técnica (opcional)
              </Text>
              <TextInput
                style={[styles.textInput, { minHeight: 60 }]}
                multiline
                placeholder="Dicas de postura, pegada ou cadência..."
                placeholderTextColor={COLORS.textMuted}
                value={newExInstructions}
                onChangeText={setNewExInstructions}
              />

              <Pressable
                style={[styles.finishBtn, { marginTop: 14, marginBottom: 20 }]}
                onPress={handleSaveCustomExercise}
              >
                <Text style={styles.finishBtnText}>Salvar exercício</Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ==================== MODAL: LISTA DE EXERCÍCIOS DO TREINO AO VIVO ==================== */}
      <Modal
        visible={liveExerciseListOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setLiveExerciseListOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalSheet,
              {
                maxHeight: '80%',
                paddingBottom: Math.max(insets.bottom, 16) + 16,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Exercícios do treino
              </Text>
              <Pressable onPress={() => setLiveExerciseListOpen(false)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {(liveDraft?.exercises || []).map((ex, i) => {
                const doneCount = ex.sets.filter((s) => s.concluida).length;
                const done = doneCount >= ex.seriesEsperadas;
                const isCurrent = i === liveFocusIdx;
                return (
                  <Pressable
                    key={`${ex.exercise.id}_list_${i}`}
                    style={[
                      styles.exerciseListRow,
                      isCurrent && styles.exerciseListRowActive,
                    ]}
                    onPress={() => {
                      setLiveFocusIdx(i);
                      setLiveExerciseListOpen(false);
                    }}
                    accessibilityLabel={`${ex.exercise.nome}, ${doneCount} de ${ex.seriesEsperadas} séries`}
                  >
                    <Text style={styles.exerciseListIndex}>{i + 1}</Text>
                    <Text style={styles.exerciseListName} numberOfLines={1}>
                      {ex.exercise.nome}
                    </Text>
                    <Text style={styles.exerciseListProgress}>
                      {doneCount}/{ex.seriesEsperadas}
                    </Text>
                    {done ? (
                      <View style={styles.exerciseListDoneIcon}>
                        <Ionicons name="checkmark" size={14} color={COLORS.black} />
                      </View>
                    ) : (
                      <View style={{ width: 22 }} />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ==================== MODAL: EDITAR HISTÓRICO DE TREINO ==================== */}
      <Modal
        visible={historyEditOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setHistoryEditOpen(false)}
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
              <Text style={styles.modalTitle}>Editar histórico</Text>
              <Pressable onPress={() => setHistoryEditOpen(false)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.inputLabel}>Nome do treino</Text>
              <TextInput
                style={styles.textInput}
                value={histNome}
                onChangeText={setHistNome}
                placeholder="Ex: Peito A"
                placeholderTextColor={COLORS.textMuted}
              />

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1.2 }}>
                  <Text style={styles.inputLabel}>Data (AAAA-MM-DD)</Text>
                  <TextInput
                    style={styles.textInput}
                    value={histDataIso}
                    onChangeText={setHistDataIso}
                    placeholder="2026-12-08"
                    placeholderTextColor={COLORS.textMuted}
                    autoCapitalize="none"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Duração (min)</Text>
                  <TextInput
                    style={styles.textInput}
                    value={histDuracaoMin}
                    onChangeText={setHistDuracaoMin}
                    keyboardType="number-pad"
                    placeholder="45"
                    placeholderTextColor={COLORS.textMuted}
                  />
                </View>
              </View>

              <Text style={styles.inputLabel}>Notas</Text>
              <TextInput
                style={[styles.textInput, { minHeight: 56 }]}
                value={histNotas}
                onChangeText={setHistNotas}
                multiline
                placeholder="Observações do treino…"
                placeholderTextColor={COLORS.textMuted}
              />

              <Text style={[styles.sectionLabel, { marginTop: 4 }]}>
                SÉRIES ({histSetsDraft.length})
              </Text>
              {histSetsDraft.map((s) => {
                const exName =
                  exerciseMap.get(s.exerciseId)?.nome || 'Exercício';
                return (
                  <View key={s.localKey} style={styles.histSetRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.histSetExName} numberOfLines={1}>
                        {exName} · S{s.numeroSerie}
                        {s.isPr ? ' · PR' : ''}
                      </Text>
                      <View style={styles.histSetInputs}>
                        <TextInput
                          style={[styles.setInput, { width: 72 }]}
                          keyboardType="decimal-pad"
                          value={s.pesoInput}
                          onChangeText={(txt) =>
                            updateHistSetField(s.localKey, 'pesoInput', txt)
                          }
                          placeholder="kg"
                          placeholderTextColor={COLORS.textDisabled}
                        />
                        <Text style={styles.histSetX}>×</Text>
                        <TextInput
                          style={[styles.setInput, { width: 56 }]}
                          keyboardType="number-pad"
                          value={s.repsInput}
                          onChangeText={(txt) =>
                            updateHistSetField(s.localKey, 'repsInput', txt)
                          }
                          placeholder="reps"
                          placeholderTextColor={COLORS.textDisabled}
                        />
                      </View>
                    </View>
                    <Pressable
                      style={styles.histSetDelete}
                      onPress={() => removeHistSet(s.localKey)}
                      accessibilityLabel="Remover série"
                    >
                      <Ionicons
                        name="trash-outline"
                        size={16}
                        color={COLORS.danger}
                      />
                    </Pressable>
                  </View>
                );
              })}

              <Pressable
                style={[styles.finishBtn, { marginTop: 14, marginBottom: 20 }]}
                onPress={() => void handleSaveHistoryEdit()}
              >
                <Text style={styles.finishBtnText}>Salvar alterações</Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ==================== MODAL: MONTAR / EDITAR FICHA DE TREINO ==================== */}
      <Modal
        visible={planModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPlanModalOpen(false)}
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
              <Text style={styles.modalTitle}>
                {editingPlanId ? 'Editar ficha' : 'Nova ficha'}
              </Text>
              <Pressable onPress={() => setPlanModalOpen(false)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.inputLabel}>Nome da Ficha</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Ex: Treino A — Peito e Tríceps"
                placeholderTextColor={COLORS.textMuted}
                value={planName}
                onChangeText={setPlanName}
              />

              <Text style={styles.inputLabel}>Dias da Semana</Text>
              <View style={styles.weekdayRow}>
                {PLAN_WEEKDAY_OPTIONS.map((opt) => {
                  const active = planDays.includes(opt.day);
                  return (
                    <Pressable
                      key={opt.day}
                      style={[
                        styles.weekdayDot,
                        active && styles.weekdayDotActive,
                      ]}
                      onPress={() =>
                        setPlanDays((prev) => togglePlanWeekday(prev, opt.day))
                      }
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={opt.label}
                    >
                      <Text
                        style={[
                          styles.weekdayDotText,
                          active && styles.weekdayDotTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.inputLabel}>Foco / Descrição</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Ex: Hipertrofia"
                placeholderTextColor={COLORS.textMuted}
                value={planDesc}
                onChangeText={setPlanDesc}
              />

              <View style={styles.planSectionHeader}>
                <Text style={styles.sectionLabel}>
                  EXERCÍCIOS & SÉRIES ESPERADAS ({planItemsDraft.length})
                </Text>
                <Pressable
                  style={styles.miniWhiteBtn}
                  onPress={() => setPickExerciseForPlanModal(true)}
                >
                  <Ionicons name="add" size={14} color={COLORS.black} />
                  <Text style={styles.miniWhiteBtnText}>Adicionar</Text>
                </Pressable>
              </View>

              {planItemsDraft.map((item, idx) => {
                const ex = exerciseMap.get(item.exerciseId);
                return (
                  <View key={item.localKey} style={styles.planDraftItemCard}>
                    <View style={styles.planDraftTop}>
                      <Text style={styles.planDraftTitle} numberOfLines={1}>
                        {idx + 1}. {ex?.nome || 'Exercício'}
                      </Text>
                      <Pressable
                        onPress={() =>
                          setPlanItemsDraft((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                      >
                        <Ionicons name="close-circle" size={20} color={COLORS.textMuted} />
                      </Pressable>
                    </View>

                    <View style={styles.planDraftInputsRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.microLabel}>Séries Esperadas</Text>
                        <TextInput
                          style={styles.smallInput}
                          keyboardType="number-pad"
                          value={item.seriesInput}
                          onChangeText={(v) =>
                            setPlanItemsDraft((prev) =>
                              prev.map((p, i) =>
                                i === idx ? { ...p, seriesInput: v } : p
                              )
                            )
                          }
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.microLabel}>Reps Esperadas</Text>
                        <TextInput
                          style={styles.smallInput}
                          placeholder="10-12"
                          placeholderTextColor={COLORS.textMuted}
                          value={item.repsInput}
                          onChangeText={(v) =>
                            setPlanItemsDraft((prev) =>
                              prev.map((p, i) =>
                                i === idx ? { ...p, repsInput: v } : p
                              )
                            )
                          }
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.microLabel}>Descanso (s)</Text>
                        <TextInput
                          style={styles.smallInput}
                          keyboardType="number-pad"
                          value={item.restInput}
                          onChangeText={(v) =>
                            setPlanItemsDraft((prev) =>
                              prev.map((p, i) =>
                                i === idx ? { ...p, restInput: v } : p
                              )
                            )
                          }
                        />
                      </View>
                    </View>
                  </View>
                );
              })}

              <Pressable
                style={[styles.finishBtn, { marginTop: 14, marginBottom: 18 }]}
                onPress={handleSavePlan}
              >
                <Text style={styles.finishBtnText}>Salvar ficha</Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ==================== MODAL: SELECIONAR EXERCÍCIO (FICHA OU TREINO AO VIVO) ==================== */}
      <Modal
        visible={pickExerciseForPlanModal || addLiveExModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setPickExerciseForPlanModal(false);
          setAddLiveExModal(false);
        }}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View
            style={[
              styles.modalSheet,
              {
                maxHeight: '85%',
                paddingBottom: Math.max(insets.bottom, 16) + 16,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Escolher exercício</Text>
              <Pressable
                onPress={() => {
                  setPickExerciseForPlanModal(false);
                  setAddLiveExModal(false);
                }}
              >
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <TextInput
              style={styles.textInput}
              placeholder="Pesquisar exercício..."
              placeholderTextColor={COLORS.textMuted}
              value={searchEx}
              onChangeText={setSearchEx}
              autoCorrect={false}
              autoCapitalize="none"
            />

            <ScrollView showsVerticalScrollIndicator={false}>
              {filteredExercises.map((ex) => (
                <Pressable
                  key={ex.id}
                  style={styles.pickerRow}
                  onPress={() => {
                    if (addLiveExModal) {
                      addExerciseToLiveWorkout(ex);
                    } else {
                      setPlanItemsDraft((prev) => [
                        ...prev,
                        {
                          localKey: generateId('pit'),
                          exerciseId: ex.id,
                          seriesInput: '3',
                          repsInput: '10-12',
                          restInput: '90',
                        },
                      ]);
                      setPickExerciseForPlanModal(false);
                    }
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pickerRowTitle}>{ex.nome}</Text>
                    <Text style={styles.pickerRowSub}>
                      {ex.categoria} •{' '}
                      {ex.musculosPrimarios.map((m) => MUSCLE_LABELS[m]).join(', ')}
                    </Text>
                  </View>
                  <Ionicons name="add-circle" size={22} color={COLORS.white} />
                </Pressable>
              ))}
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
  subTabsBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.bgSecondary,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 6,
  },
  subTabBtn: {
    flex: 1,
    minWidth: 0,
    height: 36,
    paddingHorizontal: 4,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  subTabBtnActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  subTabText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  subTabTextActive: {
    color: COLORS.black,
    fontWeight: '900',
  },
  scrollContent: {
    padding: SPACING.lg,
    paddingBottom: 130,
    gap: 14,
  },
  stepperBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  stepNavBtn: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bgSecondary,
  },
  stepNavBtnDisabled: {
    opacity: 0.35,
  },
  stepperCenter: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },
  stepperMeta: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  stepDotsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  stepDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: COLORS.borderStrong,
  },
  stepDotActive: {
    width: 18,
    backgroundColor: COLORS.white,
  },
  stepDotInProgress: {
    backgroundColor: '#FACC15',
  },
  stepDotDone: {
    backgroundColor: COLORS.success,
  },
  exerciseListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: RADIUS.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  exerciseListRowActive: {
    backgroundColor: COLORS.bgSecondary,
  },
  exerciseListIndex: {
    width: 26,
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  exerciseListName: {
    flex: 1,
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
  exerciseListProgress: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  exerciseListDoneIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.lg,
    padding: 14,
  },
  activeBannerTag: {
    color: '#27272A',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  activeBannerTitle: {
    color: COLORS.black,
    fontSize: 15,
    fontWeight: '900',
    marginTop: 2,
  },
  headerActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.white,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  primaryActionBtnText: {
    color: COLORS.black,
    fontWeight: '800',
    fontSize: 13.5,
  },
  outlineActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.white,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  outlineActionBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 13.5,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  planHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  cardTitle: {
    color: COLORS.white,
    fontSize: 15.5,
    fontWeight: '800',
  },
  cardSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  dayBadge: {
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
  },
  dayBadgeText: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: '700',
  },
  metaStatsStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  metaStatItem: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  metaDot: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  planExPreviewList: {
    marginTop: 10,
    gap: 6,
  },
  planExRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  planExIndex: {
    color: COLORS.textMuted,
    fontSize: 12,
    width: 18,
  },
  planExName: {
    flex: 1,
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '600',
  },
  planExTarget: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  cardFooterBtns: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  startWorkoutBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.white,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  startWorkoutBtnText: {
    color: COLORS.black,
    fontSize: 13.5,
    fontWeight: '900',
  },
  iconSquareBtn: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  clearHistoryBtnText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  historyActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  historyActionBtn: {
    padding: 6,
  },
  histSetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  histSetExName: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  histSetInputs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  histSetX: {
    color: COLORS.textMuted,
    fontWeight: '800',
  },
  histSetDelete: {
    padding: 8,
  },
  emptyLiveCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 26,
    alignItems: 'center',
    gap: 8,
  },
  emptyLiveTitle: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: '800',
  },
  emptyLiveDesc: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  liveSummaryCard: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    borderColor: COLORS.white,
    padding: 14,
  },
  liveTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  liveBadgeText: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  liveTitleText: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: '900',
    marginTop: 2,
  },
  clockBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.md,
    gap: 5,
  },
  clockValue: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  liveMetricsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  liveMetricCell: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  liveMetricLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  liveMetricValue: {
    color: COLORS.white,
    fontSize: 14.5,
    fontWeight: '800',
    marginTop: 2,
  },
  liveExHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  liveTargetSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  anatomyToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
  },
  anatomyToggleText: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: '700',
  },
  expectedVsActualStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginVertical: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  expectedVsActualText: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  restMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  restMiniBtnText: {
    color: COLORS.white,
    fontSize: 11.5,
    fontWeight: '700',
  },
  setTableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    marginBottom: 4,
  },
  setHeadCol: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    gap: 6,
  },
  setRowDone: {
    backgroundColor: '#19191D',
  },
  setNumText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '800',
    paddingLeft: 4,
  },
  prevSetText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  setInput: {
    width: 66,
    height: 34,
    backgroundColor: COLORS.inputBg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    color: COLORS.white,
    textAlign: 'center',
    fontSize: 13.5,
    fontWeight: '700',
    paddingVertical: 0,
  },
  setNumCell: {
    width: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  setCheckCell: {
    width: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  setDeleteBtn: {
    width: 28,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBtn: {
    width: 30,
    height: 30,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBtnDone: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  setFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: 8,
  },
  addSetBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.bgSecondary,
    gap: 4,
  },
  addSetBtnText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  outlineFullBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.card,
    gap: 8,
  },
  finishActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  discardBtn: {
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discardBtnText: {
    color: COLORS.textSecondary,
    fontWeight: '700',
    fontSize: 13.5,
  },
  finishBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.white,
    gap: 8,
  },
  finishBtnText: {
    color: COLORS.black,
    fontWeight: '900',
    fontSize: 14.5,
  },
  filterHeader: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: COLORS.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 10,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  searchInputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    height: 42,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: COLORS.white,
    fontSize: 13.5,
  },
  newExBtn: {
    width: 42,
    height: 42,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catChipsRow: {
    gap: 6,
    paddingRight: 16,
  },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  catChipActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  secChipActive: {
    backgroundColor: '#3F3F46',
    borderColor: '#A1A1AA',
  },
  catChipText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  catChipTextActive: {
    color: COLORS.black,
    fontWeight: '900',
  },
  exerciseBankCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 12,
  },
  exTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  customPill: {
    backgroundColor: COLORS.white,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  customPillText: {
    color: COLORS.black,
    fontSize: 9.5,
    fontWeight: '900',
  },
  muscleLineText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 5,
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
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 12,
  },
  modalTitle: {
    flex: 1,
    color: COLORS.white,
    fontSize: 18,
    fontWeight: '900',
  },
  modalCategoryMeta: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    marginBottom: 12,
  },
  instructionsBox: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    marginTop: 12,
  },
  sectionLabel: {
    color: COLORS.textMuted,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 4,
  },
  instructionsText: {
    color: COLORS.white,
    fontSize: 13.5,
    lineHeight: 20,
  },
  prSummaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  prStatBox: {
    flex: 1,
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
  },
  prStatLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  prStatVal: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '900',
    marginTop: 3,
  },
  inputLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  weekdayRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  weekdayDot: {
    minWidth: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  weekdayDotActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  weekdayDotText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '800',
  },
  weekdayDotTextActive: {
    color: COLORS.black,
  },
  textInput: {
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    color: COLORS.white,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 12,
  },
  muscleWrapGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  planSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 8,
  },
  miniWhiteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
    gap: 4,
  },
  miniWhiteBtnText: {
    color: COLORS.black,
    fontSize: 12,
    fontWeight: '800',
  },
  planDraftItemCard: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    marginBottom: 8,
  },
  planDraftTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  planDraftTitle: {
    flex: 1,
    color: COLORS.white,
    fontSize: 13.5,
    fontWeight: '700',
  },
  planDraftInputsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  microLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    marginBottom: 4,
  },
  smallInput: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    color: COLORS.white,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 10,
  },
  pickerRowTitle: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
  pickerRowSub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
});
