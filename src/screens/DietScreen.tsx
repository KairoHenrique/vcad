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
import { Ionicons } from '@expo/vector-icons';
import {
  KeyboardAvoidingView,
  KeyboardAwareScrollView,
} from 'react-native-keyboard-controller';
import { COLORS, RADIUS, SPACING } from '../theme/colors';
import { scoreTextMatch, textMatchesQuery } from '../utils/searchText';
import {
  DiaryEntry,
  FoodItem,
  MealSlot,
  Recipe,
  UserProfile,
  WaterLog,
} from '../types/models';
import {
  addDiaryEntry,
  addWaterLog,
  deleteCustomFood,
  clearDiaryEntriesByDate,
  clearWaterLogsByDate,
  deleteDiaryEntry,
  deleteRecipe,
  updateDiaryEntry,
  countOffCachedFoods,
  findFoodByBarcode,
  getAllFoods,
  getAllRecipes,
  getDiaryEntriesByDate,
  getUserProfile,
  getWaterLogsByDate,
  removeLatestWaterLog,
  upsertCachedFood,
  saveRecipe,
  updateUserProfile,
} from '../database/db';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import {
  fetchOffProductByBarcode,
  searchOffProductsByText,
} from '../services/openFoodFactsService';
import {
  analyzeFoodImageWithGemini,
  visionDraftToFoodForm,
} from '../services/foodVisionService';
import {
  downloadAndImportOffBrPack,
  getOffPackMeta,
} from '../services/offOfflinePackService';
import {
  askCameraOrGallery,
  captureImageFromCamera,
  pickImageFromLibrary,
} from '../utils/mediaCapture';
import { MonochromeMacroDistribution } from '../components/MonochromeCharts';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUI } from '../context/UIContext';
import { useContentBottomPadding } from '../hooks/useContentBottomPadding';
import {
  formatIsoToBrFull,
  formatNumBr,
  generateId,
  getTodayIso,
  parseDecimalBr,
  shiftIsoDate,
} from '../utils/format';
import { estimateDailyEnergyGuide } from '../utils/profileTargets';

type ConsumeLogMode = 'grams' | 'portion' | 'unit';

function portionGramsOf(food: FoodItem): number {
  const grams = food.porcaoPadraoG > 0 ? food.porcaoPadraoG : food.pesoUnidadeG;
  return grams > 0 ? grams : 100;
}

function unitGramsOf(food: FoodItem): number {
  const grams = food.pesoUnidadeG > 0 ? food.pesoUnidadeG : food.porcaoPadraoG;
  return grams > 0 ? grams : 100;
}

function hasDistinctHouseholdUnit(food: FoodItem): boolean {
  return Math.abs(portionGramsOf(food) - unitGramsOf(food)) > 0.5;
}

function recipePortionGrams(recipe: Recipe): number {
  const portions = Math.max(1, recipe.rendimentoPorcoes || 1);
  const total = recipe.pesoTotalG > 0 ? recipe.pesoTotalG : portions * 100;
  return Math.max(1, total / portions);
}

function formatQtyInput(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  const rounded = Math.round(value * 10) / 10;
  if (Math.abs(rounded - Math.round(rounded)) < 0.05) {
    return String(Math.round(rounded));
  }
  return rounded.toFixed(1).replace('.', ',');
}

function stepConsumeQty(currentRaw: string, delta: number): string {
  const current = Math.max(0, parseDecimalBr(currentRaw, 0));
  const next = Math.max(0.5, Math.round((current + delta) * 10) / 10);
  return formatQtyInput(next);
}

const MEAL_SLOTS: MealSlot[] = [
  'Café da Manhã',
  'Almoço',
  'Lanche da Tarde',
  'Jantar',
  'Pré / Pós-Treino',
];

type DietSubTab = 'diary' | 'recipes' | 'foods' | 'goals';

export const DietScreen: React.FC<{ onDataChanged?: () => void }> = ({
  onDataChanged,
}) => {
  const { showToast, confirmAction } = useUI();
  const insets = useSafeAreaInsets();
  const contentBottomPad = useContentBottomPadding();

  const [subTab, setSubTab] = useState<DietSubTab>('diary');
  const [selectedDateIso, setSelectedDateIso] = useState<string>(getTodayIso());

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>([]);
  const [waterLogs, setWaterLogs] = useState<WaterLog[]>([]);

  // Modal de Lançar Alimento / Receita no Diário
  const [launchModalOpen, setLaunchModalOpen] = useState(false);
  const [targetMeal, setTargetMeal] = useState<MealSlot>('Almoço');
  const [launchSourceTab, setLaunchSourceTab] = useState<'foods' | 'recipes'>('foods');
  const [launchSearch, setLaunchSearch] = useState('');
  const [selectedFoodToLog, setSelectedFoodToLog] = useState<FoodItem | null>(null);
  const [selectedRecipeToLog, setSelectedRecipeToLog] = useState<Recipe | null>(null);
  const [logMode, setLogMode] = useState<ConsumeLogMode>('portion');
  const [logAmountInput, setLogAmountInput] = useState('100');

  // Montador de Receitas ("Minhas Receitas")
  const [recipeModalOpen, setRecipeModalOpen] = useState(false);
  const [editingRecipeId, setEditingRecipeId] = useState<string | undefined>(undefined);
  const [recName, setRecName] = useState('');
  const [recPortionsInput, setRecPortionsInput] = useState('1');
  const [recNotes, setRecNotes] = useState('');
  const [recIngredientsDraft, setRecIngredientsDraft] = useState<
    { localKey: string; foodId: string; gramsInput: string }[]
  >([]);
  const [pickIngredientModal, setPickIngredientModal] = useState(false);
  const [ingSearch, setIngSearch] = useState('');

  // Modal Novo Alimento Personalizado
  const [newFoodModalOpen, setNewFoodModalOpen] = useState(false);
  const [nfName, setNfName] = useState('');
  const [nfCat, setNfCat] = useState('Personalizado');
  const [nfUnitName, setNfUnitName] = useState('Unidade / Porção');
  const [nfUnitWeight, setNfUnitWeight] = useState('100');
  const [nfKcal100, setNfKcal100] = useState('');
  const [nfProt100, setNfProt100] = useState('');
  const [nfCarb100, setNfCarb100] = useState('');
  const [nfFat100, setNfFat100] = useState('');
  const [nfBarcode, setNfBarcode] = useState('');
  const [nfMarca, setNfMarca] = useState('');
  const [nfServingSize, setNfServingSize] = useState('');
  const [nfFonte, setNfFonte] = useState<'custom' | 'off' | 'vision'>('custom');

  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  const [barcodeBusy, setBarcodeBusy] = useState(false);
  const [offRemoteResults, setOffRemoteResults] = useState<
    Array<
      Omit<FoodItem, 'id' | 'isCustom'> & { barcode?: string; offCode?: string }
    >
  >([]);
  const [offSearching, setOffSearching] = useState(false);
  const [visionBusy, setVisionBusy] = useState(false);
  const [offPackCount, setOffPackCount] = useState(0);
  const [offPackBusy, setOffPackBusy] = useState(false);
  const [offPackProgress, setOffPackProgress] = useState('');

  // Lançamento rápido: só kcal (sem detalhar o alimento)
  const [quickKcalModalOpen, setQuickKcalModalOpen] = useState(false);
  const [quickLabel, setQuickLabel] = useState('');
  const [quickKcal, setQuickKcal] = useState('');
  const [quickProt, setQuickProt] = useState('');
  const [quickCarb, setQuickCarb] = useState('');
  const [quickFat, setQuickFat] = useState('');

  // Editar item já lançado no diário
  const [editingMealGroup, setEditingMealGroup] = useState<MealSlot | null>(null);
  const [editEntryModalOpen, setEditEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<DiaryEntry | null>(null);
  const [editEntryName, setEditEntryName] = useState('');
  const [editEntryQty, setEditEntryQty] = useState('');
  const [editEntryGrams, setEditEntryGrams] = useState('');
  const [editEntryKcal, setEditEntryKcal] = useState('');
  const [editEntryProt, setEditEntryProt] = useState('');
  const [editEntryCarb, setEditEntryCarb] = useState('');
  const [editEntryFat, setEditEntryFat] = useState('');
  const [editEntryMeal, setEditEntryMeal] = useState<MealSlot>('Almoço');

  // Pesquisa no banco de alimentos
  const [foodBankSearch, setFoodBankSearch] = useState('');

  // Metas & Atalhos de Água
  const [goalKcal, setGoalKcal] = useState('0');
  const [goalProt, setGoalProt] = useState('0');
  const [goalCarb, setGoalCarb] = useState('0');
  const [goalFat, setGoalFat] = useState('0');
  const [goalWater, setGoalWater] = useState('0');
  const [waterPresetsInput, setWaterPresetsInput] = useState('');

  const loadAll = useCallback(async () => {
    const [prof, fdList, recList, diaryList, watList] = await Promise.all([
      getUserProfile(),
      getAllFoods(),
      getAllRecipes(),
      getDiaryEntriesByDate(selectedDateIso),
      getWaterLogsByDate(selectedDateIso),
    ]);
    setProfile(prof);
    setFoods(fdList);
    setRecipes(recList);
    setDiaryEntries(diaryList);
    setWaterLogs(watList);

    setGoalKcal(String(prof.metaKcal));
    setGoalProt(String(prof.metaProteinaG));
    setGoalCarb(String(prof.metaCarboG));
    setGoalFat(String(prof.metaGorduraG));
    setGoalWater(String(prof.metaAguaMl));
    setWaterPresetsInput(prof.atalhosAguaMl.join(', '));
  }, [selectedDateIso]);

  useEffect(() => {
    void (async () => {
      const meta = await getOffPackMeta();
      if (meta?.count) setOffPackCount(meta.count);
      else setOffPackCount(await countOffCachedFoods());
    })();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAll]);

  const foodMap = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);

  const totalsToday = useMemo(() => {
    return diaryEntries.reduce(
      (acc, item) => {
        acc.kcal += item.kcal;
        acc.proteina += item.proteina;
        acc.carbo += item.carbo;
        acc.gordura += item.gordura;
        return acc;
      },
      { kcal: 0, proteina: 0, carbo: 0, gordura: 0 }
    );
  }, [diaryEntries]);

  const energyGuide = useMemo(
    () => (profile ? estimateDailyEnergyGuide(profile) : null),
    [profile]
  );

  const totalWaterMl = useMemo(
    () => waterLogs.reduce((sum, w) => sum + w.ml, 0),
    [waterLogs]
  );

  // Cálculo em tempo real do Montador de Receitas por Gramas
  const liveRecipeCalc = useMemo(() => {
    let totalWeightG = 0;
    let totalKcal = 0;
    let totalP = 0;
    let totalC = 0;
    let totalG = 0;

    for (const row of recIngredientsDraft) {
      const fd = foodMap.get(row.foodId);
      if (!fd) continue;
      const g = Math.max(0, parseDecimalBr(row.gramsInput, 0));
      const factor = g / 100;
      totalWeightG += g;
      totalKcal += fd.kcal100g * factor;
      totalP += fd.proteina100g * factor;
      totalC += fd.carbo100g * factor;
      totalG += fd.gordura100g * factor;
    }

    const portions = Math.max(1, parseDecimalBr(recPortionsInput, 1));
    const per100Factor = totalWeightG > 0 ? 100 / totalWeightG : 0;

    return {
      totalWeightG,
      totalKcal,
      totalP,
      totalC,
      totalG,
      portions,
      portionWeightG: totalWeightG / portions,
      kcalPerPortion: totalKcal / portions,
      pPerPortion: totalP / portions,
      cPerPortion: totalC / portions,
      gPerPortion: totalG / portions,
      kcalPer100g: totalKcal * per100Factor,
      pPer100g: totalP * per100Factor,
      cPer100g: totalC * per100Factor,
      gPer100g: totalG * per100Factor,
    };
  }, [recIngredientsDraft, recPortionsInput, foodMap]);

  // ======================= LANÇAR NO DIÁRIO =======================
  const openQuickKcalForMeal = (meal: MealSlot) => {
    setTargetMeal(meal);
    setQuickLabel('');
    setQuickKcal('');
    setQuickProt('');
    setQuickCarb('');
    setQuickFat('');
    setQuickKcalModalOpen(true);
  };

  const openEditDiaryEntry = (ent: DiaryEntry) => {
    setEditingEntry(ent);
    setEditEntryName(ent.nomeItem);
    setEditEntryQty(ent.quantidadeTexto);
    setEditEntryGrams(
      ent.gramasConsumidas > 0 ? String(ent.gramasConsumidas) : ''
    );
    setEditEntryKcal(String(Math.round(ent.kcal)));
    setEditEntryProt(String(ent.proteina));
    setEditEntryCarb(String(ent.carbo));
    setEditEntryFat(String(ent.gordura));
    setEditEntryMeal(ent.refeicao);
    setEditEntryModalOpen(true);
  };

  const confirmEditDiaryEntry = async () => {
    if (!editingEntry) return;
    const nomeItem = editEntryName.trim();
    if (nomeItem.length < 1) {
      showToast('Informe o nome do item', undefined, 'error');
      return;
    }
    const kcal = Math.max(0, parseDecimalBr(editEntryKcal, 0));
    if (kcal <= 0) {
      showToast('Informe as calorias', undefined, 'error');
      return;
    }
    await updateDiaryEntry(editingEntry.id, {
      refeicao: editEntryMeal,
      nomeItem,
      quantidadeTexto: editEntryQty.trim() || 'Porção',
      gramasConsumidas: Math.max(0, parseDecimalBr(editEntryGrams, 0)),
      kcal,
      proteina: Math.max(0, parseDecimalBr(editEntryProt, 0)),
      carbo: Math.max(0, parseDecimalBr(editEntryCarb, 0)),
      gordura: Math.max(0, parseDecimalBr(editEntryFat, 0)),
    });
    setEditEntryModalOpen(false);
    setEditingEntry(null);
    await loadAll();
    onDataChanged?.();
    showToast('Item atualizado', undefined, 'success');
  };

  const confirmQuickKcalEntry = async () => {
    const kcal = Math.max(0, parseDecimalBr(quickKcal, 0));
    if (kcal <= 0) {
      showToast('Informe as calorias', undefined, 'error');
      return;
    }
    const proteina = Math.max(0, parseDecimalBr(quickProt, 0));
    const carbo = Math.max(0, parseDecimalBr(quickCarb, 0));
    const gordura = Math.max(0, parseDecimalBr(quickFat, 0));
    const nomeItem = (quickLabel.trim() || 'Calorias').slice(0, 60);

    await addDiaryEntry({
      dataIso: selectedDateIso,
      refeicao: targetMeal,
      itemTipo: 'food',
      refId: 'quick_kcal',
      nomeItem,
      gramasConsumidas: 0,
      quantidadeTexto: 'Lançamento rápido',
      kcal,
      proteina,
      carbo,
      gordura,
    });

    setQuickKcalModalOpen(false);
    await loadAll();
    onDataChanged?.();
    showToast(
      `Adicionado em ${targetMeal}`,
      `${nomeItem} · ${Math.round(kcal)} kcal`,
      'success'
    );
  };

  const openLaunchForMeal = (meal: MealSlot, tab: 'foods' | 'recipes' = 'foods') => {
    setTargetMeal(meal);
    setLaunchSourceTab(tab);
    setSelectedFoodToLog(null);
    setSelectedRecipeToLog(null);
    setLaunchSearch('');
    setLaunchModalOpen(true);
  };

  const openOneTapRecipeLaunch = (rec: Recipe) => {
    setTargetMeal('Almoço');
    setLaunchSourceTab('recipes');
    setSelectedFoodToLog(null);
    setSelectedRecipeToLog(rec);
    setLogMode('portion');
    setLogAmountInput('1');
    setLaunchModalOpen(true);
  };

  const selectFoodForLogging = (fd: FoodItem) => {
    setSelectedFoodToLog(fd);
    setSelectedRecipeToLog(null);
    setLogMode('portion');
    setLogAmountInput('1');
  };

  const selectRecipeForLogging = (rec: Recipe) => {
    setSelectedRecipeToLog(rec);
    setSelectedFoodToLog(null);
    setLogMode('portion');
    setLogAmountInput('1');
  };

  const previewLoggedMacros = useMemo(() => {
    const val = Math.max(0, parseDecimalBr(logAmountInput, 0));
    if (selectedFoodToLog) {
      const portionG = portionGramsOf(selectedFoodToLog);
      const unitG = unitGramsOf(selectedFoodToLog);
      const distinctUnit = hasDistinctHouseholdUnit(selectedFoodToLog);
      let grams = val;
      let qtyText = `${formatNumBr(grams, 0)}g`;
      if (logMode === 'unit' && distinctUnit) {
        grams = val * unitG;
        qtyText = `${formatNumBr(val, 1)} × ${selectedFoodToLog.unidadeNome} (${formatNumBr(grams, 0)}g)`;
      } else if (logMode !== 'grams') {
        grams = val * portionG;
        qtyText = `${formatNumBr(val, 1)} porção(ões) (${formatNumBr(grams, 0)}g)`;
      }
      const factor = grams / 100;
      return {
        grams,
        qtyText,
        kcal: selectedFoodToLog.kcal100g * factor,
        proteina: selectedFoodToLog.proteina100g * factor,
        carbo: selectedFoodToLog.carbo100g * factor,
        gordura: selectedFoodToLog.gordura100g * factor,
      };
    }

    if (selectedRecipeToLog) {
      const totalG = Math.max(1, selectedRecipeToLog.pesoTotalG);
      const portionG = recipePortionGrams(selectedRecipeToLog);
      const grams = logMode === 'grams' ? val : val * portionG;
      const ratio = grams / totalG;
      return {
        grams,
        qtyText:
          logMode === 'grams'
            ? `${formatNumBr(grams, 0)}g da receita`
            : `${formatNumBr(val, 1)} porção(ões) (${formatNumBr(grams, 0)}g)`,
        kcal: selectedRecipeToLog.kcalTotal * ratio,
        proteina: selectedRecipeToLog.proteinaTotal * ratio,
        carbo: selectedRecipeToLog.carboTotal * ratio,
        gordura: selectedRecipeToLog.gorduraTotal * ratio,
      };
    }

    return null;
  }, [selectedFoodToLog, selectedRecipeToLog, logMode, logAmountInput]);

  const consumeBase = useMemo(() => {
    if (selectedFoodToLog) {
      return {
        portionG: portionGramsOf(selectedFoodToLog),
        unitG: unitGramsOf(selectedFoodToLog),
        unitName: selectedFoodToLog.unidadeNome?.trim() || 'Unidade',
        distinctUnit: hasDistinctHouseholdUnit(selectedFoodToLog),
        isRecipe: false,
      };
    }
    if (selectedRecipeToLog) {
      const portionG = recipePortionGrams(selectedRecipeToLog);
      return {
        portionG,
        unitG: portionG,
        unitName: 'porção',
        distinctUnit: false,
        isRecipe: true,
      };
    }
    return null;
  }, [selectedFoodToLog, selectedRecipeToLog]);

  const consumePortionHint = useMemo(() => {
    if (!consumeBase) return '';
    const grams = `${formatNumBr(consumeBase.portionG, 0)}g`;
    if (consumeBase.isRecipe) return `1 porção = ${grams}`;
    const genericName = /^por[cç][aã]o/i.test(consumeBase.unitName);
    if (!consumeBase.distinctUnit && !genericName) {
      return `1 porção = ${grams} (${consumeBase.unitName})`;
    }
    return `1 porção = ${grams}`;
  }, [consumeBase]);

  const chooseLogMode = (mode: ConsumeLogMode) => {
    if (!consumeBase) {
      setLogMode(mode);
      return;
    }
    const qty = Math.max(0, parseDecimalBr(logAmountInput, 0));
    const grams =
      logMode === 'grams'
        ? qty
        : logMode === 'unit' && consumeBase.distinctUnit
          ? qty * consumeBase.unitG
          : qty * consumeBase.portionG;
    if (mode === 'grams') {
      setLogMode('grams');
      setLogAmountInput(
        String(Math.max(1, Math.round(grams || consumeBase.portionG)))
      );
      return;
    }
    const useUnit = mode === 'unit' && consumeBase.distinctUnit;
    const each = useUnit ? consumeBase.unitG : consumeBase.portionG;
    const count = grams > 0 ? grams / each : 1;
    setLogMode(useUnit ? 'unit' : 'portion');
    setLogAmountInput(formatQtyInput(count));
  };

  const confirmAddToDiary = async () => {
    if (!previewLoggedMacros || previewLoggedMacros.grams <= 0) {
      showToast('Informe uma quantidade válida em gramas ou porções', undefined, 'error');
      return;
    }

    const isRecipe = Boolean(selectedRecipeToLog);
    const nome = isRecipe
      ? selectedRecipeToLog!.nome
      : selectedFoodToLog!.nome;
    const refId = isRecipe ? selectedRecipeToLog!.id : selectedFoodToLog!.id;

    await addDiaryEntry({
      dataIso: selectedDateIso,
      refeicao: targetMeal,
      itemTipo: isRecipe ? 'recipe' : 'food',
      refId,
      nomeItem: nome,
      gramasConsumidas: previewLoggedMacros.grams,
      quantidadeTexto: previewLoggedMacros.qtyText,
      kcal: previewLoggedMacros.kcal,
      proteina: previewLoggedMacros.proteina,
      carbo: previewLoggedMacros.carbo,
      gordura: previewLoggedMacros.gordura,
    });

    setLaunchModalOpen(false);
    setSelectedFoodToLog(null);
    setSelectedRecipeToLog(null);
    await loadAll();
    onDataChanged?.();
    showToast(
      `Adicionado em ${targetMeal}`,
      `${nome} (${Math.round(previewLoggedMacros.kcal)} kcal)`,
      'success'
    );
  };

  // ======================= SALVAR RECEITA POR GRAMAS =======================
  const openNewRecipeBuilder = () => {
    setEditingRecipeId(undefined);
    setRecName('');
    setRecPortionsInput('1');
    setRecNotes('');
    setRecIngredientsDraft([]);
    setRecipeModalOpen(true);
  };

  const openEditRecipeBuilder = (rec: Recipe) => {
    setEditingRecipeId(rec.id);
    setRecName(rec.nome);
    setRecPortionsInput(String(rec.rendimentoPorcoes));
    setRecNotes(rec.preparoNotas);
    setRecIngredientsDraft(
      rec.ingredientes.map((ing) => ({
        localKey: generateId('ri'),
        foodId: ing.foodId,
        gramsInput: String(ing.gramas),
      }))
    );
    setRecipeModalOpen(true);
  };

  const handleSaveRecipe = async () => {
    if (!recName.trim()) {
      showToast('Dê um nome para sua receita', 'Ex: Bolo de Caneca Proteico', 'error');
      return;
    }
    const validIngs = recIngredientsDraft
      .map((i) => ({
        foodId: i.foodId,
        gramas: parseDecimalBr(i.gramsInput, 0),
      }))
      .filter((i) => i.gramas > 0);

    if (validIngs.length === 0) {
      showToast(
        'Adicione ingredientes com peso em gramas (g)',
        'Informe quantos gramas de cada ingrediente foram usados.',
        'error'
      );
      return;
    }

    const saved = await saveRecipe({
      id: editingRecipeId,
      nome: recName,
      rendimentoPorcoes: Math.max(1, parseDecimalBr(recPortionsInput, 1)),
      preparoNotas: recNotes,
      ingredientesInput: validIngs,
    });

    setRecipeModalOpen(false);
    await loadAll();
    showToast(
      'Receita salva na biblioteca!',
      `Peso total: ${formatNumBr(saved.pesoTotalG, 0)}g • ${Math.round(
        saved.kcalTotal
      )} kcal`,
      'success'
    );
  };

  const resetNewFoodForm = () => {
    setNfName('');
    setNfCat('Personalizado');
    setNfUnitName('Unidade / Porção');
    setNfUnitWeight('100');
    setNfKcal100('');
    setNfProt100('');
    setNfCarb100('');
    setNfFat100('');
    setNfBarcode('');
    setNfMarca('');
    setNfServingSize('');
    setNfFonte('custom');
  };

  const openNewFoodForm = (
    draft?: Partial<Omit<FoodItem, 'id' | 'isCustom'>> & { barcode?: string }
  ) => {
    if (draft) {
      setNfName(draft.nome || '');
      setNfCat(draft.categoria || 'Personalizado');
      setNfUnitName(draft.unidadeNome || 'Porção');
      setNfUnitWeight(String(draft.pesoUnidadeG || draft.porcaoPadraoG || 100));
      setNfKcal100(
        draft.kcal100g != null ? String(draft.kcal100g) : ''
      );
      setNfProt100(
        draft.proteina100g != null ? String(draft.proteina100g) : ''
      );
      setNfCarb100(draft.carbo100g != null ? String(draft.carbo100g) : '');
      setNfFat100(draft.gordura100g != null ? String(draft.gordura100g) : '');
      setNfBarcode(draft.barcode || '');
      setNfMarca(draft.marca || '');
      setNfServingSize(draft.servingSize || '');
      setNfFonte(
        draft.fonte === 'off' || draft.fonte === 'vision' ? draft.fonte : 'custom'
      );
    } else {
      resetNewFoodForm();
    }
    setNewFoodModalOpen(true);
  };

  // ======================= SALVAR NOVO ALIMENTO =======================
  const handleSaveCustomFood = async () => {
    if (!nfName.trim()) {
      showToast('Digite o nome do alimento', undefined, 'error');
      return;
    }
    const kcal = parseDecimalBr(nfKcal100, -1);
    if (kcal < 0) {
      showToast('Informe as calorias por 100g', undefined, 'error');
      return;
    }

    const saved = await upsertCachedFood({
      nome: nfName,
      categoria: nfCat || 'Personalizado',
      porcaoPadraoG: parseDecimalBr(nfUnitWeight, 100),
      unidadeNome: nfUnitName || 'Porção',
      pesoUnidadeG: Math.max(1, parseDecimalBr(nfUnitWeight, 100)),
      kcal100g: kcal,
      proteina100g: parseDecimalBr(nfProt100, 0),
      carbo100g: parseDecimalBr(nfCarb100, 0),
      gordura100g: parseDecimalBr(nfFat100, 0),
      fibra100g: 0,
      barcode: nfBarcode,
      marca: nfMarca,
      servingSize: nfServingSize,
      fonte: nfFonte,
    });

    setNewFoodModalOpen(false);
    resetNewFoodForm();
    await loadAll();
    showToast('Alimento cadastrado no banco!', saved.nome, 'success');
  };

  const handleBarcodeScanned = async (code: string) => {
    setBarcodeBusy(true);
    try {
      const local = await findFoodByBarcode(code);
      if (local) {
        setBarcodeScannerOpen(false);
        selectFoodForLogging(local);
        setLaunchModalOpen(true);
        showToast('Encontrado no banco local', local.nome, 'success');
        return;
      }

      const remote = await fetchOffProductByBarcode(code);
      if (remote.ok) {
        const cached = await upsertCachedFood(remote.food);
        await loadAll();
        setBarcodeScannerOpen(false);
        selectFoodForLogging(cached);
        setLaunchModalOpen(true);
        showToast('Encontrado no Open Food Facts', cached.nome, 'success');
        return;
      }

      setBarcodeScannerOpen(false);
      openNewFoodForm({
        nome: '',
        categoria: 'Personalizado',
        porcaoPadraoG: 100,
        unidadeNome: 'Porção',
        pesoUnidadeG: 100,
        kcal100g: 0,
        proteina100g: 0,
        carbo100g: 0,
        gordura100g: 0,
        fibra100g: 0,
        barcode: code,
        fonte: 'custom',
      });
      showToast(
        'Código não encontrado',
        'Cadastre o alimento — o código já veio preenchido.',
        'info'
      );
    } finally {
      setBarcodeBusy(false);
    }
  };

  const runFoodVision = async (from: 'camera' | 'gallery') => {
    setVisionBusy(true);
    try {
      const img =
        from === 'camera'
          ? await captureImageFromCamera()
          : await pickImageFromLibrary();
      if (!img?.base64) return;
      showToast('Lendo imagem…', 'Gemini Vision', 'info');
      const draft = await analyzeFoodImageWithGemini({
        base64: img.base64,
        mimeType: img.mimeType,
      });
      openNewFoodForm(visionDraftToFoodForm(draft));
      showToast(
        'Leitura pronta — confira e salve',
        draft.observacao || `Confiança ${draft.confianca}`,
        'success'
      );
    } catch (e: any) {
      showToast('Falha na leitura por foto', e?.message, 'error');
    } finally {
      setVisionBusy(false);
    }
  };

  const handleReadFoodByPhoto = () => {
    askCameraOrGallery(
      () => void runFoodVision('camera'),
      () => void runFoodVision('gallery')
    );
  };

  const handleDownloadOffPack = async () => {
    if (offPackBusy) return;
    setOffPackBusy(true);
    setOffPackProgress('Iniciando…');
    try {
      const meta = await downloadAndImportOffBrPack((p) => {
        setOffPackProgress(p.message);
      });
      setOffPackCount(meta.count);
      await loadAll();
      showToast(
        'Base OFF offline pronta',
        `${meta.count} produtos para escanear sem internet`,
        'success'
      );
    } catch (e: any) {
      showToast(
        'Não deu para baixar a base OFF',
        e?.message ||
          'Gere updates/off-br-pack.json.gz e publique no GitHub.',
        'error'
      );
    } finally {
      setOffPackBusy(false);
      setOffPackProgress('');
    }
  };

  const handleImportOffDraft = async (
    draft: Omit<FoodItem, 'id' | 'isCustom'> & { barcode?: string }
  ) => {
    const cached = await upsertCachedFood(draft);
    await loadAll();
    selectFoodForLogging(cached);
    setLaunchModalOpen(true);
    showToast('Salvo no cache local', cached.nome, 'success');
  };

  // ======================= ÁGUA & METAS =======================
  const handleQuickAddWater = async (ml: number) => {
    await addWaterLog(selectedDateIso, ml);
    await loadAll();
    onDataChanged?.();
    showToast(`+${ml} ml de água registrados`, undefined, 'success');
  };

  const handleSaveDietGoals = async () => {
    if (!profile) return;
    const parsedShortcuts = waterPresetsInput
      .split(/[;,]/)
      .map((s) => Math.round(parseDecimalBr(s, 0)))
      .filter((n) => n >= 50 && n <= 3000);

    const updated: UserProfile = {
      ...profile,
      metaKcal: Math.max(800, Math.round(parseDecimalBr(goalKcal, profile.metaKcal))),
      metaProteinaG: Math.max(30, Math.round(parseDecimalBr(goalProt, profile.metaProteinaG))),
      metaCarboG: Math.max(20, Math.round(parseDecimalBr(goalCarb, profile.metaCarboG))),
      metaGorduraG: Math.max(20, Math.round(parseDecimalBr(goalFat, profile.metaGorduraG))),
      metaAguaMl: Math.max(500, Math.round(parseDecimalBr(goalWater, profile.metaAguaMl))),
      atalhosAguaMl:
        parsedShortcuts.length > 0 ? parsedShortcuts : [250, 500, 710],
    };

    await updateUserProfile(updated);
    await loadAll();
    onDataChanged?.();
    showToast('Metas de Dieta e Água atualizadas!', undefined, 'success');
  };

  const filteredBankFoods = useMemo(() => {
    const q = foodBankSearch.trim();
    if (!q) return foods;
    return foods
      .map((f) => {
        const nameScore = scoreTextMatch(f.nome, q);
        const brandScore = f.marca ? scoreTextMatch(f.marca, q) * 0.85 : 0;
        const catScore = scoreTextMatch(f.categoria, q) * 0.6;
        const barScore = f.barcode ? scoreTextMatch(f.barcode, q) : 0;
        const score = Math.max(nameScore, brandScore, catScore, barScore);
        return { f, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.f.nome.localeCompare(b.f.nome))
      .map((item) => item.f);
  }, [foods, foodBankSearch]);

  useEffect(() => {
    const q = foodBankSearch.trim();
    if (q.length < 3) {
      setOffRemoteResults([]);
      setOffSearching(false);
      return;
    }
    let cancelled = false;
    setOffSearching(true);
    const timer = setTimeout(() => {
      void (async () => {
        const remote = await searchOffProductsByText(q, 20);
        if (!cancelled) {
          setOffRemoteResults(remote);
          setOffSearching(false);
        }
      })();
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [foodBankSearch]);

  return (
    <View style={styles.container}>
      {/* Sub-abas do Módulo Dieta */}
      <View style={styles.subTabsBar}>
        {(
          [
            ['diary', 'Diário'],
            ['recipes', 'Receitas'],
            ['foods', 'Alimentos'],
            ['goals', 'Metas'],
          ] as [DietSubTab, string][]
        ).map(([key, label]) => {
          const active = subTab === key;
          return (
            <Pressable
              key={key}
              style={[styles.subTabBtn, active && styles.subTabBtnActive]}
              onPress={() => setSubTab(key)}
            >
              <Text
                style={[styles.subTabText, active && styles.subTabTextActive]}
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

      {/* ==================== ABA 1: DIÁRIO ALIMENTAR & ÁGUA ==================== */}
      {subTab === 'diary' && (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: contentBottomPad },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Seletor de Data */}
          <View style={styles.dateSelector}>
            <Pressable
              style={styles.dateArrow}
              onPress={() =>
                setSelectedDateIso((d) => shiftIsoDate(d, -1))
              }
            >
              <Ionicons name="chevron-back" size={18} color={COLORS.white} />
            </Pressable>
            <Pressable onPress={() => setSelectedDateIso(getTodayIso())}>
              <Text style={styles.dateText}>
                {selectedDateIso === getTodayIso()
                  ? `Hoje • ${formatIsoToBrFull(selectedDateIso)}`
                  : formatIsoToBrFull(selectedDateIso)}
              </Text>
            </Pressable>
            <Pressable
              style={styles.dateArrow}
              onPress={() =>
                setSelectedDateIso((d) => shiftIsoDate(d, 1))
              }
            >
              <Ionicons name="chevron-forward" size={18} color={COLORS.white} />
            </Pressable>
          </View>

          {(diaryEntries.length > 0 || waterLogs.length > 0) && (
            <Pressable
              style={styles.clearDayBtn}
              onPress={() =>
                confirmAction({
                  title: 'Limpar este dia?',
                  message:
                    'Apaga refeições e água deste dia. Não dá para desfazer.',
                  confirmLabel: 'Limpar dia',
                  destructive: true,
                  onConfirm: async () => {
                    await clearDiaryEntriesByDate(selectedDateIso);
                    await clearWaterLogsByDate(selectedDateIso);
                    await loadAll();
                    onDataChanged?.();
                    showToast('Dia limpo', undefined, 'info');
                  },
                })
              }
            >
              <Ionicons name="trash-outline" size={14} color={COLORS.danger} />
              <Text style={styles.clearDayBtnText}>Limpar dia</Text>
            </Pressable>
          )}

          {/* Resumo Calórico e Macros do Dia */}
          {profile && (
            <View style={styles.card}>
              <View style={styles.kcalHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.microUpper}>LIMITE DO DIA</Text>
                  <Text style={styles.kcalBigText}>
                    {Math.round(totalsToday.kcal)}{' '}
                    <Text style={styles.kcalGoalSub}>
                      / {profile.metaKcal} kcal
                    </Text>
                  </Text>
                </View>
                <View style={styles.remainingBadge}>
                  <Text style={styles.remainingLabel}>Restante</Text>
                  <Text style={styles.remainingValue}>
                    {Math.round(profile.metaKcal - totalsToday.kcal)} kcal
                  </Text>
                </View>
              </View>

              {energyGuide ? (
                <View style={styles.energyGuideBox}>
                  <Text style={styles.energyGuideTitle}>
                    {energyGuide.summaryLine}
                  </Text>
                  <Text style={styles.energyGuideDetail}>
                    {energyGuide.detailLine}
                  </Text>
                  <Text style={styles.energyGuideMeta}>
                    Limite médio diário: {energyGuide.metaKcal} kcal · TMB{' '}
                    {energyGuide.tmbKcal} kcal
                  </Text>
                </View>
              ) : (
                <Text style={styles.energyGuideFallback}>
                  Limite do dia: {profile.metaKcal} kcal (ajuste em Metas)
                </Text>
              )}

              <View style={styles.kcalProgressTrack}>
                <View
                  style={[
                    styles.kcalProgressFill,
                    {
                      width: `${
                        profile.metaKcal > 0
                          ? Math.min(
                              100,
                              Math.round((totalsToday.kcal / profile.metaKcal) * 100)
                            )
                          : 0
                      }%`,
                    },
                  ]}
                />
              </View>

              <MonochromeMacroDistribution
                proteinaG={totalsToday.proteina}
                carboG={totalsToday.carbo}
                gorduraG={totalsToday.gordura}
                metaProteinaG={profile.metaProteinaG}
                metaCarboG={profile.metaCarboG}
                metaGorduraG={profile.metaGorduraG}
              />
            </View>
          )}

          {/* Contador de Água com Atalhos Personalizáveis */}
          {profile && (
            <View style={styles.card}>
              <View style={styles.waterHeaderRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="water" size={18} color={COLORS.white} />
                  <View>
                    <Text style={styles.cardTitle}>
                      Hidratação: {totalWaterMl} / {profile.metaAguaMl} ml
                    </Text>
                    <Text style={styles.cardSubtitle}>
                      {profile.metaAguaMl > 0
                        ? Math.min(
                            100,
                            Math.round((totalWaterMl / profile.metaAguaMl) * 100)
                          )
                        : 0}
                      % da meta diária
                    </Text>
                  </View>
                </View>

                {waterLogs.length > 0 && (
                  <Pressable
                    style={styles.undoWaterBtn}
                    onPress={async () => {
                      await removeLatestWaterLog(selectedDateIso);
                      await loadAll();
                      onDataChanged?.();
                      showToast('Último registro de água desfeito');
                    }}
                  >
                    <Ionicons name="arrow-undo" size={15} color={COLORS.textSecondary} />
                  </Pressable>
                )}
              </View>

              <View style={styles.kcalProgressTrack}>
                <View
                  style={[
                    styles.kcalProgressFill,
                    {
                      width: `${
                        profile.metaAguaMl > 0
                          ? Math.min(
                              100,
                              Math.round((totalWaterMl / profile.metaAguaMl) * 100)
                            )
                          : 0
                      }%`,
                    },
                  ]}
                />
              </View>

              <View style={styles.waterQuickRow}>
                {profile.atalhosAguaMl.map((ml) => (
                  <Pressable
                    key={ml}
                    style={styles.waterQuickBtn}
                    onPress={() => handleQuickAddWater(ml)}
                  >
                    <Text style={styles.waterQuickBtnText}>+{ml} ml</Text>
                  </Pressable>
                ))}
                <Pressable
                  style={styles.waterEditBtn}
                  onPress={() => setSubTab('goals')}
                >
                  <Ionicons name="options-outline" size={16} color={COLORS.white} />
                </Pressable>
              </View>
            </View>
          )}

          {/* Slots de Refeições */}
          {MEAL_SLOTS.map((meal) => {
            const entries = diaryEntries.filter((e) => e.refeicao === meal);
            const mealKcal = entries.reduce((s, e) => s + e.kcal, 0);
            const mealP = entries.reduce((s, e) => s + e.proteina, 0);
            const mealC = entries.reduce((s, e) => s + e.carbo, 0);
            const mealG = entries.reduce((s, e) => s + e.gordura, 0);
            const groupEditing = editingMealGroup === meal;

            return (
              <View key={meal} style={styles.card}>
                <View style={styles.mealHeader}>
                  <View style={styles.mealHeaderText}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {meal}
                    </Text>
                    <Text style={styles.cardSubtitle} numberOfLines={2}>
                      {Math.round(mealKcal)} kcal • P {Math.round(mealP)}g • C{' '}
                      {Math.round(mealC)}g • G {Math.round(mealG)}g
                    </Text>
                  </View>
                  <View style={styles.mealAddRow}>
                    {entries.length > 0 ? (
                      <Pressable
                        style={[
                          styles.addMealItemBtnGhost,
                          groupEditing && styles.addMealItemBtnGhostActive,
                        ]}
                        onPress={() =>
                          setEditingMealGroup((prev) =>
                            prev === meal ? null : meal
                          )
                        }
                      >
                        <Ionicons
                          name="create-outline"
                          size={14}
                          color={groupEditing ? COLORS.black : COLORS.white}
                        />
                        <Text
                          style={[
                            styles.addMealItemBtnGhostText,
                            groupEditing && { color: COLORS.black },
                          ]}
                        >
                          {groupEditing ? 'Pronto' : 'Editar'}
                        </Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      style={styles.addMealItemBtnGhost}
                      onPress={() => openQuickKcalForMeal(meal)}
                    >
                      <Text style={styles.addMealItemBtnGhostText}>Só kcal</Text>
                    </Pressable>
                    <Pressable
                      style={styles.addMealItemBtnGhost}
                      onPress={() => {
                        setTargetMeal(meal);
                        handleReadFoodByPhoto();
                      }}
                      disabled={visionBusy}
                      accessibilityLabel="Ler alimento por foto"
                    >
                      <Ionicons
                        name={visionBusy ? 'hourglass-outline' : 'camera-outline'}
                        size={14}
                        color={COLORS.white}
                      />
                      <Text style={styles.addMealItemBtnGhostText}>Foto</Text>
                    </Pressable>
                    <Pressable
                      style={styles.addMealItemBtn}
                      onPress={() => openLaunchForMeal(meal, 'foods')}
                    >
                      <Ionicons name="add" size={16} color={COLORS.black} />
                      <Text style={styles.addMealItemBtnText}>Alimento</Text>
                    </Pressable>
                  </View>
                </View>

                {entries.length > 0 && (
                  <View style={styles.mealEntriesList}>
                    {entries.map((ent) => (
                      <Pressable
                        key={ent.id}
                        style={styles.diaryEntryRow}
                        delayLongPress={420}
                        onLongPress={() => openEditDiaryEntry(ent)}
                        onPress={() => {
                          if (groupEditing) openEditDiaryEntry(ent);
                        }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.diaryItemName}>
                            {ent.nomeItem}{' '}
                            {ent.itemTipo === 'recipe' && (
                              <Text style={styles.recipeTagInline}>[RECEITA]</Text>
                            )}
                          </Text>
                          <Text style={styles.diaryItemSub}>
                            {ent.quantidadeTexto} • P {formatNumBr(ent.proteina, 1)}g | C{' '}
                            {formatNumBr(ent.carbo, 1)}g | G {formatNumBr(ent.gordura, 1)}g
                          </Text>
                        </View>
                        <Text style={styles.diaryItemKcal}>
                          {Math.round(ent.kcal)} kcal
                        </Text>
                        {groupEditing ? (
                          <Pressable
                            style={styles.diaryEditBtn}
                            onPress={() => openEditDiaryEntry(ent)}
                            hitSlop={8}
                          >
                            <Ionicons
                              name="create-outline"
                              size={18}
                              color={COLORS.white}
                            />
                          </Pressable>
                        ) : null}
                        <Pressable
                          onPress={() =>
                            confirmAction({
                              title: 'Excluir do diário?',
                              message: `Remover "${ent.nomeItem}"?`,
                              confirmLabel: 'Excluir',
                              destructive: true,
                              onConfirm: async () => {
                                await deleteDiaryEntry(ent.id);
                                await loadAll();
                                onDataChanged?.();
                              },
                            })
                          }
                        >
                          <Ionicons
                            name="trash-outline"
                            size={18}
                            color={COLORS.danger}
                          />
                        </Pressable>
                      </Pressable>
                    ))}
                    {groupEditing ? (
                      <Text style={styles.diaryEditHint}>
                        Toque no item ou no lápis para editar. Segurar também funciona.
                      </Text>
                    ) : null}
                  </View>
                )}
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* ==================== ABA 2: MONTADOR DE RECEITAS POR GRAMAS ==================== */}
      {subTab === 'recipes' && (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: contentBottomPad },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.bannerExplainCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Montador de Receitas por Gramas</Text>
              <Text style={styles.cardSubtitle}>
                Some vários ingredientes digitando o peso exato em gramas (g) de cada um. O Vcad calcula automaticamente os macros totais, por 100g e por porção.
              </Text>
            </View>
          </View>

          <Pressable style={styles.primaryFullBtn} onPress={openNewRecipeBuilder}>
            <Ionicons name="restaurant" size={17} color={COLORS.black} />
            <Text style={styles.primaryFullBtnText}>
              Criar Nova Receita por Gramas
            </Text>
          </Pressable>

          {recipes.map((rec) => {
            const per100Factor = rec.pesoTotalG > 0 ? 100 / rec.pesoTotalG : 0;
            const portionG = rec.pesoTotalG / Math.max(1, rec.rendimentoPorcoes);
            const portionKcal = rec.kcalTotal / Math.max(1, rec.rendimentoPorcoes);

            return (
              <View key={rec.id} style={styles.card}>
                <View style={styles.mealHeader}>
                  <View style={styles.mealHeaderText}>
                    <Text style={styles.cardTitle} numberOfLines={2}>
                      {rec.nome}
                    </Text>
                    <Text style={styles.cardSubtitle} numberOfLines={2}>
                      Peso total: {formatNumBr(rec.pesoTotalG, 0)}g • Rendimento:{' '}
                      {rec.rendimentoPorcoes} porção(ões) ({formatNumBr(portionG, 0)}g)
                    </Text>
                  </View>
                </View>

                <View style={styles.recipeMacrosComparison}>
                  <View style={styles.recipeMacroBox}>
                    <Text style={styles.microUpper}>RECEITA INTEIRA</Text>
                    <Text style={styles.recipeBoxKcal}>
                      {Math.round(rec.kcalTotal)} kcal
                    </Text>
                    <Text style={styles.recipeBoxSub}>
                      P {formatNumBr(rec.proteinaTotal, 1)}g • C{' '}
                      {formatNumBr(rec.carboTotal, 1)}g • G{' '}
                      {formatNumBr(rec.gorduraTotal, 1)}g
                    </Text>
                  </View>

                  <View style={styles.recipeMacroBox}>
                    <Text style={styles.microUpper}>POR 100G / PORÇÃO</Text>
                    <Text style={styles.recipeBoxKcal}>
                      {Math.round(rec.kcalTotal * per100Factor)} kcal{' '}
                      <Text style={{ fontSize: 11, color: COLORS.textSecondary }}>
                        /100g
                      </Text>
                    </Text>
                    <Text style={styles.recipeBoxSub}>
                      1 porção = {Math.round(portionKcal)} kcal
                    </Text>
                  </View>
                </View>

                <View style={styles.ingListCompact}>
                  {rec.ingredientes.map((ing) => (
                    <Text key={ing.id} style={styles.ingCompactLine}>
                      • {formatNumBr(ing.gramas, 0)}g {ing.nomeAlimento} (
                      {Math.round(ing.kcal)} kcal)
                    </Text>
                  ))}
                </View>

                <View style={styles.recipeFooterRow}>
                  <Pressable
                    style={styles.oneTapDiaryBtn}
                    onPress={() => openOneTapRecipeLaunch(rec)}
                  >
                    <Ionicons name="flash" size={15} color={COLORS.black} />
                    <Text style={styles.oneTapDiaryBtnText}>
                      Lançar no Diário (1 Toque)
                    </Text>
                  </Pressable>

                  <Pressable
                    style={styles.squareIconBtn}
                    onPress={() => openEditRecipeBuilder(rec)}
                  >
                    <Ionicons name="create-outline" size={18} color={COLORS.white} />
                  </Pressable>

                  <Pressable
                    style={styles.squareIconBtn}
                    onPress={() =>
                      confirmAction({
                        title: 'Excluir Receita?',
                        message: `Remover "${rec.nome}" de Minhas Receitas?`,
                        confirmLabel: 'Excluir',
                        destructive: true,
                        onConfirm: async () => {
                          await deleteRecipe(rec.id);
                          await loadAll();
                        },
                      })
                    }
                  >
                    <Ionicons
                      name="trash-outline"
                      size={18}
                      color={COLORS.danger}
                    />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* ==================== ABA 3: ALIMENTOS ==================== */}
      {subTab === 'foods' && (
        <View style={{ flex: 1 }}>
          <View style={styles.searchBarTop}>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={16} color={COLORS.textMuted} />
              <TextInput
                style={styles.searchField}
                placeholder="Buscar nome ou marca…"
                placeholderTextColor={COLORS.textMuted}
                value={foodBankSearch}
                onChangeText={setFoodBankSearch}
                autoCorrect={false}
                autoCapitalize="none"
                clearButtonMode="while-editing"
              />
              {foodBankSearch.length > 0 ? (
                <Pressable onPress={() => setFoodBankSearch('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={16} color={COLORS.textMuted} />
                </Pressable>
              ) : null}
            </View>
            <Pressable
              style={styles.scanFoodBtn}
              onPress={() => setBarcodeScannerOpen(true)}
              accessibilityLabel="Escanear código de barras"
            >
              <Ionicons name="barcode-outline" size={18} color={COLORS.white} />
            </Pressable>
            <Pressable
              style={styles.scanFoodBtn}
              onPress={handleReadFoodByPhoto}
              disabled={visionBusy}
              accessibilityLabel="Ler por foto"
            >
              <Ionicons
                name={visionBusy ? 'hourglass-outline' : 'camera-outline'}
                size={18}
                color={COLORS.white}
              />
            </Pressable>
            <Pressable
              style={styles.newFoodBtn}
              onPress={() => openNewFoodForm()}
            >
              <Ionicons name="add" size={20} color={COLORS.black} />
            </Pressable>
          </View>
          <View style={styles.foodSmartActions}>
            <Pressable
              style={styles.foodSmartChip}
              onPress={() => setBarcodeScannerOpen(true)}
            >
              <Ionicons name="barcode-outline" size={14} color={COLORS.white} />
              <Text style={styles.foodSmartChipText}>Escanear código</Text>
            </Pressable>
            <Pressable
              style={styles.foodSmartChip}
              onPress={handleReadFoodByPhoto}
              disabled={visionBusy}
            >
              <Ionicons name="image-outline" size={14} color={COLORS.white} />
              <Text style={styles.foodSmartChipText}>
                {visionBusy ? 'Lendo…' : 'Ler por foto'}
              </Text>
            </Pressable>
            <Pressable
              style={styles.foodSmartChip}
              onPress={() => void handleDownloadOffPack()}
              disabled={offPackBusy}
            >
              <Ionicons
                name={offPackBusy ? 'cloud-download' : 'cloud-download-outline'}
                size={14}
                color={COLORS.white}
              />
              <Text style={styles.foodSmartChipText}>
                {offPackBusy
                  ? 'Baixando OFF…'
                  : offPackCount > 0
                    ? `OFF offline (${offPackCount})`
                    : 'Baixar OFF BR'}
              </Text>
            </Pressable>
          </View>
          {offPackBusy && offPackProgress ? (
            <Text style={styles.offSectionHint}>{offPackProgress}</Text>
          ) : null}

          <KeyboardAwareScrollView
            style={{ flex: 1 }}
            contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: contentBottomPad },
          ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            bottomOffset={24}
            keyboardDismissMode="on-drag"
          >
            {filteredBankFoods.length === 0 &&
            offRemoteResults.length === 0 &&
            !offSearching ? (
              <View style={styles.emptyFoodSearch}>
                <Text style={styles.emptyFoodSearchTitle}>Nada encontrado</Text>
                <Text style={styles.emptyFoodSearchSub}>
                  Tente outro nome, escaneie o código ou leia o rótulo por foto.
                </Text>
              </View>
            ) : (
              filteredBankFoods.map((fd) => (
                <Pressable
                  key={fd.id}
                  style={styles.foodCardRow}
                  onPress={() => {
                    setTargetMeal('Almoço');
                    selectFoodForLogging(fd);
                    setLaunchModalOpen(true);
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.foodName}>{fd.nome}</Text>
                      {fd.isCustom && (
                        <View style={styles.customBadge}>
                          <Text style={styles.customBadgeText}>SEU</Text>
                        </View>
                      )}
                      {fd.fonte === 'off' ? (
                        <View style={styles.customBadge}>
                          <Text style={styles.customBadgeText}>OFF</Text>
                        </View>
                      ) : null}
                      {fd.fonte === 'taco' && !fd.isCustom ? (
                        <View style={styles.customBadge}>
                          <Text style={styles.customBadgeText}>TACO</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.foodMeta}>
                      100g: {Math.round(fd.kcal100g)} kcal • P {formatNumBr(fd.proteina100g, 1)}g •
                      C {formatNumBr(fd.carbo100g, 1)}g • G {formatNumBr(fd.gordura100g, 1)}g
                    </Text>
                    <Text style={styles.foodUnitSub}>
                      Unidade: {fd.unidadeNome} ({formatNumBr(fd.pesoUnidadeG, 0)}g ={' '}
                      {Math.round((fd.kcal100g * fd.pesoUnidadeG) / 100)} kcal)
                      {fd.marca ? ` · ${fd.marca}` : ''}
                    </Text>
                  </View>

                  {fd.isCustom ? (
                    <Pressable
                      onPress={() =>
                        confirmAction({
                          title: 'Excluir alimento?',
                          message: `Remover "${fd.nome}"?`,
                          confirmLabel: 'Excluir',
                          destructive: true,
                          onConfirm: async () => {
                            await deleteCustomFood(fd.id);
                            await loadAll();
                          },
                        })
                      }
                    >
                      <Ionicons name="trash-outline" size={18} color={COLORS.danger} />
                    </Pressable>
                  ) : (
                    <Ionicons name="add-circle-outline" size={22} color={COLORS.white} />
                  )}
                </Pressable>
              ))
            )}

            {offSearching ? (
              <Text style={styles.offSectionHint}>Buscando no Open Food Facts…</Text>
            ) : null}

            {offRemoteResults.length > 0 ? (
              <View style={{ gap: 8, marginTop: 8 }}>
                <Text style={styles.offSectionTitle}>Open Food Facts (online)</Text>
                {offRemoteResults.map((item, idx) => (
                  <Pressable
                    key={`off_${item.barcode || item.nome}_${idx}`}
                    style={styles.foodCardRow}
                    onPress={() => void handleImportOffDraft(item)}
                  >
                    <View style={{ flex: 1 }}>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <Text style={styles.foodName}>{item.nome}</Text>
                        <View style={styles.customBadge}>
                          <Text style={styles.customBadgeText}>OFF</Text>
                        </View>
                      </View>
                      <Text style={styles.foodMeta}>
                        100g: {Math.round(item.kcal100g)} kcal • P{' '}
                        {formatNumBr(item.proteina100g, 1)}g • C{' '}
                        {formatNumBr(item.carbo100g, 1)}g • G{' '}
                        {formatNumBr(item.gordura100g, 1)}g
                      </Text>
                      <Text style={styles.foodUnitSub}>
                        {item.servingSize
                          ? `Porção: ${item.servingSize}`
                          : item.unidadeNome}
                        {item.barcode ? ` · EAN ${item.barcode}` : ''}
                      </Text>
                    </View>
                    <Ionicons
                      name="cloud-download-outline"
                      size={20}
                      color={COLORS.white}
                    />
                  </Pressable>
                ))}
              </View>
            ) : null}
          </KeyboardAwareScrollView>
        </View>
      )}

      {/* ==================== ABA 4: METAS & ATALHOS DE ÁGUA ==================== */}
      {subTab === 'goals' && (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: contentBottomPad },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Metas Diárias de Nutrição</Text>
            <Text style={[styles.cardSubtitle, { marginBottom: 14 }]}>
              Configure suas calorias-alvo e divisão de macronutrientes em gramas.
            </Text>

            <Text style={styles.inputLabel}>Limite de calorias do dia (kcal)</Text>
            <TextInput
              style={styles.textInput}
              keyboardType="number-pad"
              value={goalKcal}
              onChangeText={setGoalKcal}
            />
            {energyGuide ? (
              <View style={styles.energyGuideBox}>
                <Text style={styles.energyGuideTitle}>
                  {energyGuide.summaryLine}
                </Text>
                <Text style={styles.energyGuideDetail}>
                  {energyGuide.detailLine}
                </Text>
                <Text style={styles.energyGuideMeta}>
                  Use o limite perto dessa faixa para ter noção clara do déficit
                  ou superávit médio do dia.
                </Text>
              </View>
            ) : null}

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Proteínas (g)</Text>
                <TextInput
                  style={styles.textInput}
                  keyboardType="number-pad"
                  value={goalProt}
                  onChangeText={setGoalProt}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Carboidratos (g)</Text>
                <TextInput
                  style={styles.textInput}
                  keyboardType="number-pad"
                  value={goalCarb}
                  onChangeText={setGoalCarb}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Gorduras (g)</Text>
                <TextInput
                  style={styles.textInput}
                  keyboardType="number-pad"
                  value={goalFat}
                  onChangeText={setGoalFat}
                />
              </View>
            </View>

            <Text style={styles.inputLabel}>Meta Diária de Água (ml)</Text>
            <TextInput
              style={styles.textInput}
              keyboardType="number-pad"
              value={goalWater}
              onChangeText={setGoalWater}
            />

            <Text style={styles.inputLabel}>
              Botões Rápidos de Água (ml separados por vírgula)
            </Text>
            <TextInput
              style={styles.textInput}
              placeholder="250, 500, 710"
              placeholderTextColor={COLORS.textMuted}
              value={waterPresetsInput}
              onChangeText={setWaterPresetsInput}
            />

            <Pressable style={styles.primaryFullBtn} onPress={handleSaveDietGoals}>
              <Text style={styles.primaryFullBtnText}>Salvar Metas & Água</Text>
            </Pressable>
          </View>
        </ScrollView>
      )}

      {/* ==================== MODAL: LANÇAR NO DIÁRIO ==================== */}
      <Modal
        visible={launchModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setLaunchModalOpen(false)}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View
            style={[
              styles.modalSheet,
              {
                maxHeight: '90%',
                paddingBottom: Math.max(insets.bottom, 16) + 16,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Lançar refeição</Text>
              <Pressable onPress={() => setLaunchModalOpen(false)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            {/* Seletor de Refeição */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6, marginBottom: 10 }}
            >
              {MEAL_SLOTS.map((m) => (
                <Pressable
                  key={m}
                  style={[
                    styles.pillChip,
                    targetMeal === m && styles.pillChipActive,
                  ]}
                  onPress={() => setTargetMeal(m)}
                >
                  <Text
                    style={[
                      styles.pillChipText,
                      targetMeal === m && styles.pillChipTextActive,
                    ]}
                  >
                    {m}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            {/* Caso já tenha selecionado um alimento ou receita para digitar gramas/porções */}
            {selectedFoodToLog || selectedRecipeToLog ? (
              <View style={styles.selectedLoggerBox}>
                <View style={styles.selectedLoggerTop}>
                  <Text style={styles.cardTitle}>
                    {selectedFoodToLog?.nome || selectedRecipeToLog?.nome}
                  </Text>
                  <Pressable
                    onPress={() => {
                      setSelectedFoodToLog(null);
                      setSelectedRecipeToLog(null);
                    }}
                  >
                    <Text style={styles.changeLinkText}>Trocar</Text>
                  </Pressable>
                </View>

                <View style={styles.unitModeSwitch}>
                  <Pressable
                    style={[
                      styles.unitModeBtn,
                      logMode === 'grams' && styles.unitModeBtnActive,
                    ]}
                    onPress={() => chooseLogMode('grams')}
                  >
                    <Text
                      style={[
                        styles.unitModeText,
                        logMode === 'grams' && styles.unitModeTextActive,
                      ]}
                    >
                      Gramas
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.unitModeBtn,
                      logMode === 'portion' && styles.unitModeBtnActive,
                    ]}
                    onPress={() => chooseLogMode('portion')}
                  >
                    <Text
                      style={[
                        styles.unitModeText,
                        logMode === 'portion' && styles.unitModeTextActive,
                      ]}
                    >
                      1 porção
                    </Text>
                  </Pressable>
                  {consumeBase?.distinctUnit ? (
                    <Pressable
                      style={[
                        styles.unitModeBtn,
                        logMode === 'unit' && styles.unitModeBtnActive,
                      ]}
                      onPress={() => chooseLogMode('unit')}
                    >
                      <Text
                        numberOfLines={2}
                        style={[
                          styles.unitModeText,
                          logMode === 'unit' && styles.unitModeTextActive,
                        ]}
                      >
                        {consumeBase.unitName}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                <Text style={styles.inputLabel}>
                  {logMode === 'grams'
                    ? 'Quantidade em gramas (g)'
                    : logMode === 'unit'
                      ? `Número de ${consumeBase?.unitName || 'unidades'}`
                      : 'Número de porções'}
                </Text>
                {logMode === 'grams' ? (
                  <TextInput
                    style={styles.bigQtyInput}
                    keyboardType="decimal-pad"
                    value={logAmountInput}
                    onChangeText={setLogAmountInput}
                    autoFocus
                  />
                ) : (
                  <>
                    <View style={styles.qtyRow}>
                      <Pressable
                        style={styles.qtyStepBtn}
                        onPress={() =>
                          setLogAmountInput(stepConsumeQty(logAmountInput, -0.5))
                        }
                        accessibilityLabel="Diminuir quantidade"
                      >
                        <Ionicons name="remove" size={22} color={COLORS.white} />
                      </Pressable>
                      <TextInput
                        style={[styles.bigQtyInput, styles.qtyRowInput]}
                        keyboardType="decimal-pad"
                        value={logAmountInput}
                        onChangeText={setLogAmountInput}
                        autoFocus
                      />
                      <Pressable
                        style={styles.qtyStepBtn}
                        onPress={() =>
                          setLogAmountInput(stepConsumeQty(logAmountInput, 0.5))
                        }
                        accessibilityLabel="Aumentar quantidade"
                      >
                        <Ionicons name="add" size={22} color={COLORS.white} />
                      </Pressable>
                    </View>
                    <View style={styles.portionQuickRow}>
                      {['0.5', '1', '1.5', '2', '3'].map((chip) => {
                        const active =
                          parseDecimalBr(logAmountInput, 0) ===
                          parseDecimalBr(chip, 0);
                        return (
                          <Pressable
                            key={chip}
                            style={[
                              styles.portionQuickChip,
                              active && styles.portionQuickChipActive,
                            ]}
                            onPress={() => setLogAmountInput(chip)}
                          >
                            <Text
                              style={[
                                styles.portionQuickChipText,
                                active && styles.portionQuickChipTextActive,
                              ]}
                            >
                              {chip.replace('.', ',')}
                              {logMode === 'portion' ? '×' : ''}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </>
                )}
                {logMode !== 'grams' && consumeBase ? (
                  <View style={styles.portionMathBox}>
                    <Text style={styles.portionHint}>
                      {logMode === 'unit'
                        ? `1 ${consumeBase.unitName} = ${formatNumBr(consumeBase.unitG, 0)}g`
                        : consumePortionHint}
                    </Text>
                    <Text style={styles.portionMathTotal}>
                      {formatNumBr(parseDecimalBr(logAmountInput, 0), 1)} ×{' '}
                      {formatNumBr(
                        logMode === 'unit' && consumeBase.distinctUnit
                          ? consumeBase.unitG
                          : consumeBase.portionG,
                        0
                      )}
                      g ={' '}
                      <Text style={styles.portionMathTotalStrong}>
                        {previewLoggedMacros
                          ? `${formatNumBr(previewLoggedMacros.grams, 0)}g`
                          : '—'}
                      </Text>
                    </Text>
                  </View>
                ) : null}

                {previewLoggedMacros && (
                  <View style={styles.previewCalcBox}>
                    <Text style={styles.previewKcal}>
                      {Math.round(previewLoggedMacros.kcal)} kcal
                    </Text>
                    <Text style={styles.previewMacros}>
                      Proteínas: {formatNumBr(previewLoggedMacros.proteina, 1)}g • Carbo:{' '}
                      {formatNumBr(previewLoggedMacros.carbo, 1)}g • Gorduras:{' '}
                      {formatNumBr(previewLoggedMacros.gordura, 1)}g
                    </Text>
                  </View>
                )}

                <Pressable style={styles.primaryFullBtn} onPress={confirmAddToDiary}>
                  <Text style={styles.primaryFullBtnText}>
                    Confirmar Lançamento em {targetMeal}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <>
                <View style={styles.unitModeSwitch}>
                  <Pressable
                    style={[
                      styles.unitModeBtn,
                      launchSourceTab === 'foods' && styles.unitModeBtnActive,
                    ]}
                    onPress={() => setLaunchSourceTab('foods')}
                  >
                    <Text
                      style={[
                        styles.unitModeText,
                        launchSourceTab === 'foods' && styles.unitModeTextActive,
                      ]}
                    >
                      Alimentos ({foods.length})
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.unitModeBtn,
                      launchSourceTab === 'recipes' && styles.unitModeBtnActive,
                    ]}
                    onPress={() => setLaunchSourceTab('recipes')}
                  >
                    <Text
                      style={[
                        styles.unitModeText,
                        launchSourceTab === 'recipes' && styles.unitModeTextActive,
                      ]}
                    >
                      Minhas Receitas ({recipes.length})
                    </Text>
                  </Pressable>
                </View>

                <TextInput
                  style={styles.textInput}
                  placeholder="Filtrar por nome..."
                  placeholderTextColor={COLORS.textMuted}
                  value={launchSearch}
                  onChangeText={setLaunchSearch}
                  autoCorrect={false}
                  autoCapitalize="none"
                />

                <ScrollView
                  style={{ maxHeight: 330 }}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  {launchSourceTab === 'foods'
                    ? foods
                        .map((f) => ({
                          f,
                          score: Math.max(
                            scoreTextMatch(f.nome, launchSearch),
                            f.marca ? scoreTextMatch(f.marca, launchSearch) * 0.85 : 0
                          ),
                        }))
                        .filter((item) => item.score > 0)
                        .sort((a, b) => b.score - a.score || a.f.nome.localeCompare(b.f.nome))
                        .map(({ f: fd }) => (
                          <Pressable
                            key={fd.id}
                            style={styles.pickerRow}
                            onPress={() => selectFoodForLogging(fd)}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={styles.foodName}>{fd.nome}</Text>
                              <Text style={styles.foodMeta}>
                                {Math.round(fd.kcal100g)} kcal/100g • P{' '}
                                {formatNumBr(fd.proteina100g, 1)}g • C{' '}
                                {formatNumBr(fd.carbo100g, 1)}g • G{' '}
                                {formatNumBr(fd.gordura100g, 1)}g
                              </Text>
                            </View>
                            <Ionicons
                              name="chevron-forward"
                              size={18}
                              color={COLORS.white}
                            />
                          </Pressable>
                        ))
                    : recipes
                        .filter((r) => textMatchesQuery(r.nome, launchSearch))
                        .map((rec) => (
                          <Pressable
                            key={rec.id}
                            style={styles.pickerRow}
                            onPress={() => selectRecipeForLogging(rec)}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={styles.foodName}>{rec.nome}</Text>
                              <Text style={styles.foodMeta}>
                                Total {formatNumBr(rec.pesoTotalG, 0)}g (
                                {Math.round(rec.kcalTotal)} kcal) •{' '}
                                {rec.rendimentoPorcoes} porção(ões)
                              </Text>
                            </View>
                            <Ionicons
                              name="chevron-forward"
                              size={18}
                              color={COLORS.white}
                            />
                          </Pressable>
                        ))}
                </ScrollView>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ==================== MODAL: MONTADOR DE RECEITAS POR GRAMAS ==================== */}
      <Modal
        visible={recipeModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setRecipeModalOpen(false)}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View
            style={[
              styles.modalSheet,
              {
                maxHeight: '94%',
                paddingBottom: Math.max(insets.bottom, 16) + 16,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingRecipeId ? 'Editar receita' : 'Montar receita'}
              </Text>
              <Pressable onPress={() => setRecipeModalOpen(false)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 2 }}>
                  <Text style={styles.inputLabel}>Nome da Receita</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Ex: Frango Cremoso Fit"
                    placeholderTextColor={COLORS.textMuted}
                    value={recName}
                    onChangeText={setRecName}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Porções</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                    value={recPortionsInput}
                    onChangeText={setRecPortionsInput}
                  />
                </View>
              </View>

              {/* Painel Ao Vivo de Cálculo Automático */}
              <View style={styles.liveRecipeCalcPanel}>
                <View style={styles.calcCol}>
                  <Text style={styles.microUpper}>RECEITA INTEIRA</Text>
                  <Text style={styles.calcHighlight}>
                    {formatNumBr(liveRecipeCalc.totalWeightG, 0)} g •{' '}
                    {Math.round(liveRecipeCalc.totalKcal)} kcal
                  </Text>
                  <Text style={styles.calcSub}>
                    P {formatNumBr(liveRecipeCalc.totalP, 1)}g | C{' '}
                    {formatNumBr(liveRecipeCalc.totalC, 1)}g | G{' '}
                    {formatNumBr(liveRecipeCalc.totalG, 1)}g
                  </Text>
                </View>
                <View style={styles.calcDivider} />
                <View style={styles.calcCol}>
                  <Text style={styles.microUpper}>POR 100G / PORÇÃO</Text>
                  <Text style={styles.calcHighlight}>
                    100g: {Math.round(liveRecipeCalc.kcalPer100g)} kcal
                  </Text>
                  <Text style={styles.calcSub}>
                    1 porção ({formatNumBr(liveRecipeCalc.portionWeightG, 0)}g):{' '}
                    {Math.round(liveRecipeCalc.kcalPerPortion)} kcal
                  </Text>
                </View>
              </View>

              <View style={styles.ingSectionTop}>
                <Text style={styles.microUpper}>
                  INGREDIENTES & PESO USADO (GRAMAS)
                </Text>
                <Pressable
                  style={styles.addMealItemBtn}
                  onPress={() => {
                    setIngSearch('');
                    setPickIngredientModal(true);
                  }}
                >
                  <Ionicons name="add" size={15} color={COLORS.black} />
                  <Text style={styles.addMealItemBtnText}>+ Ingrediente</Text>
                </Pressable>
              </View>

              {recIngredientsDraft.length === 0 ? (
                <View style={styles.emptyIngBox}>
                  <Text style={styles.cardSubtitle}>
                    Toque em “+ Ingrediente”, escolha o alimento e informe quantos gramas usou.
                  </Text>
                </View>
              ) : (
                recIngredientsDraft.map((row, idx) => {
                  const fd = foodMap.get(row.foodId);
                  const g = parseDecimalBr(row.gramsInput, 0);
                  const rowKcal = fd ? (fd.kcal100g * g) / 100 : 0;
                  const rowP = fd ? (fd.proteina100g * g) / 100 : 0;

                  return (
                    <View key={row.localKey} style={styles.ingDraftRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.foodName} numberOfLines={1}>
                          {fd?.nome || 'Ingrediente'}
                        </Text>
                        <Text style={styles.foodMeta}>
                          {Math.round(rowKcal)} kcal • P {formatNumBr(rowP, 1)}g
                        </Text>
                      </View>

                      <View style={styles.gramsInputWrap}>
                        <TextInput
                          style={styles.gramsInput}
                          keyboardType="decimal-pad"
                          value={row.gramsInput}
                          onChangeText={(val) =>
                            setRecIngredientsDraft((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, gramsInput: val } : item
                              )
                            )
                          }
                        />
                        <Text style={styles.gramsSuffix}>g</Text>
                      </View>

                      <Pressable
                        onPress={() =>
                          setRecIngredientsDraft((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                      >
                        <Ionicons
                          name="trash-outline"
                      size={18}
                      color={COLORS.danger}
                        />
                      </Pressable>
                    </View>
                  );
                })
              )}

              <Text style={[styles.inputLabel, { marginTop: 10 }]}>
                Modo de Preparo / Notas (opcional)
              </Text>
              <TextInput
                style={styles.textInput}
                placeholder="Ex: Cozinhar em fogo médio..."
                placeholderTextColor={COLORS.textMuted}
                value={recNotes}
                onChangeText={setRecNotes}
              />

              <Pressable
                style={[styles.primaryFullBtn, { marginBottom: 16 }]}
                onPress={handleSaveRecipe}
              >
                <Text style={styles.primaryFullBtnText}>
                  Salvar receita
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ==================== MODAL: ESCOLHER INGREDIENTE PARA A RECEITA ==================== */}
      <Modal
        visible={pickIngredientModal}
        transparent
        animationType="fade"
        onRequestClose={() => setPickIngredientModal(false)}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View
            style={[
              styles.modalSheet,
              {
                maxHeight: '84%',
                paddingBottom: Math.max(insets.bottom, 16) + 16,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Escolher ingrediente</Text>
              <Pressable onPress={() => setPickIngredientModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <TextInput
              style={styles.textInput}
              placeholder="Buscar ingrediente..."
              placeholderTextColor={COLORS.textMuted}
              value={ingSearch}
              onChangeText={setIngSearch}
              autoCorrect={false}
              autoCapitalize="none"
            />

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {foods
                .map((f) => ({
                  f,
                  score: Math.max(
                    scoreTextMatch(f.nome, ingSearch),
                    f.marca ? scoreTextMatch(f.marca, ingSearch) * 0.85 : 0
                  ),
                }))
                .filter((item) => item.score > 0)
                .sort((a, b) => b.score - a.score || a.f.nome.localeCompare(b.f.nome))
                .map(({ f: fd }) => (
                  <Pressable
                    key={fd.id}
                    style={styles.pickerRow}
                    onPress={() => {
                      setRecIngredientsDraft((prev) => [
                        ...prev,
                        {
                          localKey: generateId('ing'),
                          foodId: fd.id,
                          gramsInput: String(fd.porcaoPadraoG || 100),
                        },
                      ]);
                      setPickIngredientModal(false);
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.foodName}>{fd.nome}</Text>
                      <Text style={styles.foodMeta}>
                        100g = {Math.round(fd.kcal100g)} kcal (P{' '}
                        {formatNumBr(fd.proteina100g, 1)}g • C{' '}
                        {formatNumBr(fd.carbo100g, 1)}g • G{' '}
                        {formatNumBr(fd.gordura100g, 1)}g)
                      </Text>
                    </View>
                    <Ionicons name="add-circle" size={22} color={COLORS.white} />
                  </Pressable>
                ))}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ==================== MODAL: EDITAR ITEM DO DIÁRIO ==================== */}
      <Modal
        visible={editEntryModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setEditEntryModalOpen(false);
          setEditingEntry(null);
        }}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 16) + 16 },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Editar item</Text>
                <Text style={styles.cardSubtitle}>
                  Ajuste nome, quantidade e macros
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  setEditEntryModalOpen(false);
                  setEditingEntry(null);
                }}
              >
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.inputLabel}>Refeição</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
              >
                {MEAL_SLOTS.map((meal) => {
                  const active = editEntryMeal === meal;
                  return (
                    <Pressable
                      key={meal}
                      style={[
                        styles.mealChip,
                        active && styles.mealChipActive,
                      ]}
                      onPress={() => setEditEntryMeal(meal)}
                    >
                      <Text
                        style={[
                          styles.mealChipText,
                          active && styles.mealChipTextActive,
                        ]}
                      >
                        {meal}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Text style={styles.inputLabel}>Nome</Text>
              <TextInput
                style={styles.textInput}
                value={editEntryName}
                onChangeText={setEditEntryName}
                placeholderTextColor={COLORS.textMuted}
              />

              <Text style={styles.inputLabel}>Quantidade (texto)</Text>
              <TextInput
                style={styles.textInput}
                value={editEntryQty}
                onChangeText={setEditEntryQty}
                placeholder="Ex: 150g / 1 unidade"
                placeholderTextColor={COLORS.textMuted}
              />

              <Text style={styles.inputLabel}>Gramas (opcional)</Text>
              <TextInput
                style={styles.textInput}
                keyboardType="decimal-pad"
                value={editEntryGrams}
                onChangeText={setEditEntryGrams}
                placeholderTextColor={COLORS.textMuted}
              />

              <Text style={styles.inputLabel}>Calorias *</Text>
              <TextInput
                style={styles.textInput}
                keyboardType="decimal-pad"
                value={editEntryKcal}
                onChangeText={setEditEntryKcal}
                placeholderTextColor={COLORS.textMuted}
              />

              <Text style={styles.inputLabel}>Macros (g)</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>P</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                    value={editEntryProt}
                    onChangeText={setEditEntryProt}
                    placeholderTextColor={COLORS.textMuted}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>C</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                    value={editEntryCarb}
                    onChangeText={setEditEntryCarb}
                    placeholderTextColor={COLORS.textMuted}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>G</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                    value={editEntryFat}
                    onChangeText={setEditEntryFat}
                    placeholderTextColor={COLORS.textMuted}
                  />
                </View>
              </View>

              <Pressable
                style={styles.primaryBtn}
                onPress={() => void confirmEditDiaryEntry()}
              >
                <Text style={styles.primaryBtnText}>Salvar alteração</Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ==================== MODAL: SÓ CALORIAS ==================== */}
      <Modal
        visible={quickKcalModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setQuickKcalModalOpen(false)}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 16) + 16 },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Só calorias</Text>
                <Text style={styles.cardSubtitle}>{targetMeal}</Text>
              </View>
              <Pressable onPress={() => setQuickKcalModalOpen(false)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <Text style={styles.inputLabel}>Nome (opcional)</Text>
            <TextInput
              style={styles.textInput}
              placeholder="Ex: almoço fora / lanche"
              placeholderTextColor={COLORS.textMuted}
              value={quickLabel}
              onChangeText={setQuickLabel}
            />

            <Text style={styles.inputLabel}>Calorias *</Text>
            <TextInput
              style={styles.textInput}
              keyboardType="decimal-pad"
              placeholder="Ex: 450"
              placeholderTextColor={COLORS.textMuted}
              value={quickKcal}
              onChangeText={setQuickKcal}
              autoFocus
            />

            <Text style={styles.inputLabel}>Macros (opcional)</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>P (g)</Text>
                <TextInput
                  style={styles.textInput}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={COLORS.textMuted}
                  value={quickProt}
                  onChangeText={setQuickProt}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>C (g)</Text>
                <TextInput
                  style={styles.textInput}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={COLORS.textMuted}
                  value={quickCarb}
                  onChangeText={setQuickCarb}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>G (g)</Text>
                <TextInput
                  style={styles.textInput}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={COLORS.textMuted}
                  value={quickFat}
                  onChangeText={setQuickFat}
                />
              </View>
            </View>

            <Pressable style={styles.primaryBtn} onPress={confirmQuickKcalEntry}>
              <Text style={styles.primaryBtnText}>Lançar no diário</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ==================== MODAL: CADASTRAR ALIMENTO PERSONALIZADO ==================== */}
      <Modal
        visible={newFoodModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setNewFoodModalOpen(false)}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 16) + 16 },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Novo alimento</Text>
              <Pressable
                onPress={() => {
                  setNewFoodModalOpen(false);
                  resetNewFoodForm();
                }}
              >
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.inputLabel}>Nome do Alimento</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Ex: Barra de Proteína Bold"
                placeholderTextColor={COLORS.textMuted}
                value={nfName}
                onChangeText={setNfName}
              />

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Marca</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Opcional"
                    placeholderTextColor={COLORS.textMuted}
                    value={nfMarca}
                    onChangeText={setNfMarca}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Código de barras</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="EAN / UPC"
                    placeholderTextColor={COLORS.textMuted}
                    keyboardType="number-pad"
                    value={nfBarcode}
                    onChangeText={setNfBarcode}
                  />
                </View>
              </View>

              <Text style={styles.inputLabel}>Porção no rótulo</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Ex: 30g / 1 unidade"
                placeholderTextColor={COLORS.textMuted}
                value={nfServingSize}
                onChangeText={setNfServingSize}
              />

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1.4 }}>
                  <Text style={styles.inputLabel}>Nome da Unidade</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Ex: Unidade / Scoop"
                    placeholderTextColor={COLORS.textMuted}
                    value={nfUnitName}
                    onChangeText={setNfUnitName}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Peso da Unid. (g)</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                    value={nfUnitWeight}
                    onChangeText={setNfUnitWeight}
                  />
                </View>
              </View>

              <Text style={styles.microUpper}>
                TABELA NUTRICIONAL POR 100 GRAMAS (100g)
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Kcal / 100g</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={COLORS.textMuted}
                    value={nfKcal100}
                    onChangeText={setNfKcal100}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Proteína (g)</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={COLORS.textMuted}
                    value={nfProt100}
                    onChangeText={setNfProt100}
                  />
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Carboidratos (g)</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={COLORS.textMuted}
                    value={nfCarb100}
                    onChangeText={setNfCarb100}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Gorduras (g)</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={COLORS.textMuted}
                    value={nfFat100}
                    onChangeText={setNfFat100}
                  />
                </View>
              </View>

              <Pressable
                style={[styles.primaryFullBtn, { marginBottom: 14 }]}
                onPress={handleSaveCustomFood}
              >
                <Text style={styles.primaryFullBtnText}>Salvar alimento</Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <BarcodeScannerModal
        visible={barcodeScannerOpen}
        busy={barcodeBusy}
        onClose={() => {
          if (!barcodeBusy) setBarcodeScannerOpen(false);
        }}
        onScanned={(code) => void handleBarcodeScanned(code)}
      />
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
  dateSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  clearDayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  clearDayBtnText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  dateArrow: {
    padding: 4,
  },
  dateText: {
    color: COLORS.white,
    fontSize: 13.5,
    fontWeight: '800',
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  kcalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  microUpper: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  kcalBigText: {
    color: COLORS.white,
    fontSize: 22,
    fontWeight: '900',
    marginTop: 2,
  },
  kcalGoalSub: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  remainingBadge: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: 'flex-end',
  },
  remainingLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
  },
  remainingValue: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '800',
  },
  kcalProgressTrack: {
    height: 6,
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.pill,
    overflow: 'hidden',
    marginVertical: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  kcalProgressFill: {
    height: '100%',
    backgroundColor: COLORS.white,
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
    lineHeight: 17,
  },
  waterHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  undoWaterBtn: {
    padding: 6,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  waterQuickRow: {
    flexDirection: 'row',
    gap: 8,
  },
  waterQuickBtn: {
    flex: 1,
    backgroundColor: COLORS.white,
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    alignItems: 'center',
  },
  waterQuickBtnText: {
    color: COLORS.black,
    fontSize: 12.5,
    fontWeight: '900',
  },
  waterEditBtn: {
    width: 38,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealHeader: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 10,
  },
  mealHeaderText: {
    width: '100%',
    flexShrink: 0,
  },
  mealAddRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    gap: 6,
    width: '100%',
  },
  addMealItemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    gap: 4,
  },
  addMealItemBtnText: {
    color: COLORS.black,
    fontSize: 12,
    fontWeight: '800',
  },
  addMealItemBtnGhost: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  addMealItemBtnGhostActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  addMealItemBtnGhostText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  diaryEditBtn: {
    padding: 4,
  },
  diaryEditHint: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 4,
  },
  energyGuideBox: {
    marginTop: 12,
    marginBottom: 4,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 3,
  },
  energyGuideTitle: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '800',
  },
  energyGuideDetail: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  energyGuideMeta: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  energyGuideFallback: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 10,
  },
  mealChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  mealChipActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  mealChipText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  mealChipTextActive: {
    color: COLORS.black,
  },
  primaryBtn: {
    marginTop: 14,
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: COLORS.black,
    fontSize: 15,
    fontWeight: '800',
  },
  mealEntriesList: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 8,
  },
  diaryEntryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  diaryItemName: {
    color: COLORS.white,
    fontSize: 13.5,
    fontWeight: '700',
  },
  recipeTagInline: {
    color: COLORS.textSecondary,
    fontSize: 10.5,
    fontWeight: '800',
  },
  diaryItemSub: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    marginTop: 1,
  },
  diaryItemKcal: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '800',
  },
  bannerExplainCard: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: 14,
  },
  primaryFullBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.white,
    paddingVertical: 13,
    borderRadius: RADIUS.md,
    gap: 8,
  },
  primaryFullBtnText: {
    color: COLORS.black,
    fontSize: 14,
    fontWeight: '900',
  },
  recipeMacrosComparison: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  recipeMacroBox: {
    flex: 1,
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
  },
  recipeBoxKcal: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '900',
    marginTop: 3,
  },
  recipeBoxSub: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  ingListCompact: {
    marginTop: 10,
    gap: 3,
  },
  ingCompactLine: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  recipeFooterRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  oneTapDiaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.white,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  oneTapDiaryBtnText: {
    color: COLORS.black,
    fontSize: 12.5,
    fontWeight: '900',
  },
  squareIconBtn: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBarTop: {
    flexDirection: 'row',
    padding: SPACING.lg,
    paddingBottom: 10,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  searchBox: {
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
  searchField: {
    flex: 1,
    color: COLORS.white,
    fontSize: 13.5,
    paddingVertical: 0,
  },
  emptyFoodSearch: {
    paddingVertical: 36,
    alignItems: 'center',
    gap: 6,
  },
  emptyFoodSearchTitle: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '800',
  },
  emptyFoodSearchSub: {
    color: COLORS.textMuted,
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: 24,
  },
  newFoodBtn: {
    width: 42,
    height: 42,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanFoodBtn: {
    width: 42,
    height: 42,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  foodSmartActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: SPACING.lg,
    paddingBottom: 10,
  },
  foodSmartChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.card,
  },
  foodSmartChipText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  offSectionTitle: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 2,
  },
  offSectionHint: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 8,
  },
  foodCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 13,
    gap: 10,
  },
  foodName: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
  foodMeta: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  foodUnitSub: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  customBadge: {
    backgroundColor: COLORS.white,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 3,
  },
  customBadgeText: {
    color: COLORS.black,
    fontSize: 9,
    fontWeight: '900',
  },
  inputLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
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
  pillChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pillChipActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  pillChipText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  pillChipTextActive: {
    color: COLORS.black,
    fontWeight: '900',
  },
  unitModeSwitch: {
    flexDirection: 'row',
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    marginBottom: 12,
  },
  unitModeBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
  },
  unitModeBtnActive: {
    backgroundColor: COLORS.white,
  },
  unitModeText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  unitModeTextActive: {
    color: COLORS.black,
    fontWeight: '900',
  },
  selectedLoggerBox: {
    gap: 10,
  },
  selectedLoggerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  changeLinkText: {
    color: COLORS.white,
    fontSize: 12.5,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  bigQtyInput: {
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1.5,
    borderColor: COLORS.white,
    borderRadius: RADIUS.md,
    color: COLORS.white,
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
    paddingVertical: 10,
  },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  qtyRowInput: {
    flex: 1,
  },
  qtyStepBtn: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.white,
    backgroundColor: COLORS.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  portionHint: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  portionQuickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  portionQuickChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.bgSecondary,
  },
  portionQuickChipActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  portionQuickChipText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '700',
  },
  portionQuickChipTextActive: {
    color: COLORS.black,
  },
  portionMathBox: {
    marginTop: 8,
    gap: 4,
    padding: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgSecondary,
  },
  portionMathTotal: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  portionMathTotalStrong: {
    color: COLORS.white,
    fontWeight: '800',
  },
  previewCalcBox: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    alignItems: 'center',
  },
  previewKcal: {
    color: COLORS.white,
    fontSize: 20,
    fontWeight: '900',
  },
  previewMacros: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 8,
  },
  liveRecipeCalcPanel: {
    flexDirection: 'row',
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.white,
    padding: 12,
    marginBottom: 14,
    gap: 10,
  },
  calcCol: {
    flex: 1,
  },
  calcDivider: {
    width: 1,
    backgroundColor: COLORS.borderStrong,
  },
  calcHighlight: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '900',
    marginTop: 3,
  },
  calcSub: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  ingSectionTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  emptyIngBox: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginBottom: 10,
  },
  ingDraftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    marginBottom: 8,
    gap: 10,
  },
  gramsInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 8,
  },
  gramsInput: {
    width: 58,
    height: 34,
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'right',
    paddingVertical: 0,
  },
  gramsSuffix: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 3,
  },
});
