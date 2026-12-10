import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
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
import {
  KeyboardAvoidingView,
  KeyboardStickyView,
} from 'react-native-keyboard-controller';
import Animated, {
  Easing,
  FadeInDown,
  FadeInUp,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { COLORS, RADIUS, SPACING } from '../theme/colors';
import {
  AiChatMessage,
  AiCoachSettings,
  AiConversation,
  AiProviderId,
  AiSuggestedMeal,
  AiSuggestedRecipe,
  AiSuggestedWorkoutPlan,
  AiSuggestedWorkoutSession,
} from '../types/models';
import {
  addAiMessage,
  buildLightweightAiUserContext,
  createAiConversation,
  clearAllAiConversations,
  deleteAiConversation,
  getAiConversations,
  getAiMessages,
  markAiMealSavedInMessage,
  getUserProfile,
  markAiPlanSavedInMessage,
  markAiSessionSavedInMessage,
  markAiRecipeSavedInMessage,
  saveAiSuggestedMealToDiary,
  saveAiSuggestedRecipe,
  saveAiSuggestedWorkoutPlan,
  saveAiSuggestedWorkoutSession,
} from '../database/db';
import {
  DEFAULT_AI_SETTINGS,
  getStoredApiKey,
  loadAiCoachSettings,
  OPENAI_MODEL_PRESETS,
  sanitizeApiKey,
  saveAiCoachSettings,
  CoachImageAttachment,
  sendCoachChatCompletion,
  setStoredApiKey,
  validateGeminiApiKey,
} from '../services/aiCoachService';
import {
  askCameraOrGallery,
  captureImageFromCamera,
  pickImageFromLibrary,
} from '../utils/mediaCapture';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUI } from '../context/UIContext';
import {
  formatDateTimeBr,
  formatIsoToBrShort,
  formatNumBr,
} from '../utils/format';
import {
  COACH_DEFAULT_CHAT_TITLE,
  COACH_SHORT_NAME,
  coachEmptyGreeting,
} from '../utils/coachIdentity';
import { PressableScale } from '../components/PressableScale';
import { ChatMarkdownText } from '../components/ChatMarkdownText';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

const QUICK_PROMPTS = [
  {
    icon: 'barbell-outline' as const,
    label: 'Montar ficha',
    prompt: 'Monte uma ficha de treino para o meu perfil atual',
  },
  {
    icon: 'analytics-outline' as const,
    label: 'Minha balança',
    prompt:
      'Olhe minhas medidas da balança e diga se preciso ajustar calorias e proteína',
  },
  {
    icon: 'body-outline' as const,
    label: 'Sem academia',
    prompt: 'Monte um treino em casa, sem equipamentos',
  },
  {
    icon: 'nutrition-outline' as const,
    label: 'O que comer',
    prompt: 'Sugira uma refeição simples para o que ainda falta na minha dieta de hoje',
  },
];

export const CoachAiScreen: React.FC<{
  onWorkoutPlanSaved?: () => void;
  onMealSaved?: () => void;
  onSessionSaved?: () => void;
}> = ({ onWorkoutPlanSaved, onMealSaved, onSessionSaved }) => {
  const { showToast, confirmAction } = useUI();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const isNearBottomRef = useRef(true);
  const initialScrolledRef = useRef(false);
  const [showScrollDownBtn, setShowScrollDownBtn] = useState(false);
  const reducedMotion = useReducedMotion();

  const [settings, setSettings] = useState<AiCoachSettings>(DEFAULT_AI_SETTINGS);
  const [hasApiKey, setHasApiKey] = useState(false);

  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeConv, setActiveConv] = useState<AiConversation | null>(null);
  const [messages, setMessages] = useState<AiChatMessage[]>([]);

  const [promptInput, setPromptInput] = useState('');
  const [pendingImage, setPendingImage] = useState<
    (CoachImageAttachment & { previewUri: string }) | null
  >(null);
  const [sending, setSending] = useState(false);

  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [cfgProvider, setCfgProvider] = useState<AiProviderId>('gemini');
  const [cfgModel, setCfgModel] = useState('gemini-2.5-flash');
  const [cfgBaseUrl, setCfgBaseUrl] = useState('https://api.openai.com/v1');
  const [cfgApiKeyInput, setCfgApiKeyInput] = useState('');
  const [showApiKeyPlain, setShowApiKeyPlain] = useState(false);

  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [contextPreviewModal, setContextPreviewModal] = useState(false);
  const [contextPreview, setContextPreview] = useState<Record<
    string,
    any
  > | null>(null);
  const [profileNome, setProfileNome] = useState('');

  const initializeCoach = useCallback(async () => {
    const loadedSettings = await loadAiCoachSettings();
    setSettings(loadedSettings);
    const key = await getStoredApiKey(loadedSettings.provider);
    setHasApiKey(Boolean(key.trim()));
    try {
      const prof = await getUserProfile();
      setProfileNome(prof?.nome || '');
    } catch {
      setProfileNome('');
    }

    let convList = await getAiConversations();
    if (convList.length === 0) {
      const created = await createAiConversation(COACH_DEFAULT_CHAT_TITLE);
      convList = [created];
    }
    setConversations(convList);
    const current = convList[0];
    setActiveConv(current);
    const msgList = await getAiMessages(current.id);
    setMessages(msgList);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void initializeCoach();
    }, 0);
    return () => clearTimeout(timer);
  }, [initializeCoach]);

  const openSettingsModal = async () => {
    setCfgProvider(settings.provider);
    setCfgModel(settings.model);
    setCfgBaseUrl(settings.openaiBaseUrl);
    const storedKey = await getStoredApiKey(settings.provider);
    setCfgApiKeyInput(storedKey);
    setShowApiKeyPlain(false);
    setSettingsModalOpen(true);
  };

  const handleSwitchProviderInModal = async (nextProv: AiProviderId) => {
    void Haptics.selectionAsync();
    setCfgProvider(nextProv);
    setCfgModel(
      nextProv === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'
    );
    const storedKey = await getStoredApiKey(nextProv);
    setCfgApiKeyInput(storedKey);
  };

  const handleSaveByokSettings = async () => {
    const cleanedKey = sanitizeApiKey(cfgApiKeyInput);
    let modelToSave =
      cfgProvider === 'gemini'
        ? 'gemini-2.5-flash'
        : cfgModel.trim() || 'gpt-4o-mini';

    if (cfgProvider === 'gemini' && cleanedKey) {
      const check = await validateGeminiApiKey(cleanedKey);
      if (!check.ok) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        showToast('Chave Gemini', check.message, 'error');
        return;
      }
      if (check.models[0]) {
        modelToSave = check.models[0];
      }
      showToast('Chave validada', check.message, 'success');
    }

    const nextSettings: AiCoachSettings = {
      ...settings,
      provider: cfgProvider,
      model: modelToSave,
      openaiBaseUrl: cfgBaseUrl.trim() || 'https://api.openai.com/v1',
    };
    await saveAiCoachSettings(nextSettings);
    await setStoredApiKey(cfgProvider, cleanedKey);

    setSettings(nextSettings);
    setCfgApiKeyInput(cleanedKey);
    setHasApiKey(Boolean(cleanedKey));
    setSettingsModalOpen(false);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    showToast(
      'Seu coach está pronto',
      cleanedKey ? 'Conexão salva neste celular.' : 'Conexão removida.',
      'success'
    );
  };

  const handleToggleSendContext = async (enabled: boolean) => {
    void Haptics.selectionAsync();
    const next = { ...settings, sendUserContext: enabled };
    setSettings(next);
    await saveAiCoachSettings(next);
  };

  const handleStartNewConversation = async () => {
    const created = await createAiConversation('Nova conversa');
    const convList = await getAiConversations();
    setConversations(convList);
    setActiveConv(created);
    setMessages([]);
    setHistoryModalOpen(false);
    showToast('Nova conversa com seu coach', undefined, 'info');
  };

  const handleSelectConversation = async (conv: AiConversation) => {
    setActiveConv(conv);
    const msgs = await getAiMessages(conv.id);
    setMessages(msgs);
    setHistoryModalOpen(false);
  };

  const attachCoachPhoto = () => {
    askCameraOrGallery(
      () => {
        void (async () => {
          const img = await captureImageFromCamera({ needBase64: true, quality: 0.65 });
          if (!img?.base64) return;
          setPendingImage({
            base64: img.base64,
            mimeType: img.mimeType,
            previewUri: img.uri,
          });
        })();
      },
      () => {
        void (async () => {
          const img = await pickImageFromLibrary({ needBase64: true, quality: 0.65 });
          if (!img?.base64) return;
          setPendingImage({
            base64: img.base64,
            mimeType: img.mimeType,
            previewUri: img.uri,
          });
        })();
      },
      {
        title: 'Foto para o coach',
        message:
          'Prato, rótulo, execução ou progresso — o coach analisa no contexto do treino/dieta.',
      }
    );
  };

  const handleSendMessage = async (overrideText?: string) => {
    const textToSend = (overrideText ?? promptInput).trim();
    const imageToSend = pendingImage;
    if ((!textToSend && !imageToSend) || sending) return;

    const apiKey = await getStoredApiKey(settings.provider);
    if (!apiKey.trim()) {
      showToast(
        'Conecte seu coach primeiro',
        'Abra as configurações e cole sua chave gratuita.',
        'info'
      );
      openSettingsModal();
      return;
    }

    const displayText =
      textToSend ||
      (imageToSend ? '📷 Foto enviada para análise' : '');

    let conv = activeConv;
    if (!conv) {
      conv = await createAiConversation(displayText.slice(0, 40) || 'Foto');
      setActiveConv(conv);
    }

    setPromptInput('');
    setPendingImage(null);
    setSending(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const historyBeforeSend = messages;
    const savedUserMsg = await addAiMessage({
      conversationId: conv.id,
      role: 'user',
      content: displayText,
      updateTitleWith:
        historyBeforeSend.length === 0 ? displayText : undefined,
    });
    setMessages((prev) => [...prev, savedUserMsg]);

    try {
      const reply = await sendCoachChatCompletion({
        settings,
        apiKey,
        history: historyBeforeSend,
        userPrompt: textToSend,
        image: imageToSend
          ? { base64: imageToSend.base64, mimeType: imageToSend.mimeType }
          : null,
      });

      // Gemini pode ter trocado de modelo sozinho — sincroniza o estado local
      if (settings.provider === 'gemini') {
        const refreshed = await loadAiCoachSettings();
        setSettings(refreshed);
      }

      const savedAssistant = await addAiMessage({
        conversationId: conv.id,
        role: 'assistant',
        content: reply.cleanText,
        suggestedPlans: reply.plans,
        suggestedMeals: reply.meals,
        suggestedSessions: reply.sessions,
        suggestedRecipes: reply.recipes,
      });
      setMessages((prev) => [...prev, savedAssistant]);
      const convList = await getAiConversations();
      setConversations(convList);
      requestAnimationFrame(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      });
    } catch (e: any) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      showToast('Seu coach não respondeu', e?.message, 'error');
    } finally {
      setSending(false);
    }
  };

  const handleSaveSuggestedPlan = async (
    messageId: string,
    planIndex: number,
    plan: AiSuggestedWorkoutPlan
  ) => {
    try {
      const saved = await saveAiSuggestedWorkoutPlan(plan);
      await markAiPlanSavedInMessage(messageId, planIndex);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                savedPlanIndexes: [...m.savedPlanIndexes, planIndex],
              }
            : m
        )
      );
      onWorkoutPlanSaved?.();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(
        'Ficha salva',
        `"${saved.nome}" já está em Treinos.`,
        'success'
      );
    } catch (e: any) {
      showToast('Erro ao salvar ficha', e?.message, 'error');
    }
  };

  const handleSaveSuggestedMeal = async (
    messageId: string,
    mealIndex: number,
    meal: AiSuggestedMeal
  ) => {
    try {
      const count = await saveAiSuggestedMealToDiary(meal);
      await markAiMealSavedInMessage(messageId, mealIndex);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                savedMealIndexes: [...(m.savedMealIndexes || []), mealIndex],
              }
            : m
        )
      );
      onMealSaved?.();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(
        'Refeição no diário',
        `${meal.refeicao} · ${count} item(ns)`,
        'success'
      );
    } catch (e: any) {
      showToast('Erro ao salvar refeição', e?.message, 'error');
    }
  };

  const handleSaveSuggestedSession = async (
    messageId: string,
    sessionIndex: number,
    session: AiSuggestedWorkoutSession
  ) => {
    try {
      const saved = await saveAiSuggestedWorkoutSession(session);
      await markAiSessionSavedInMessage(messageId, sessionIndex);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                savedSessionIndexes: [
                  ...(m.savedSessionIndexes || []),
                  sessionIndex,
                ],
              }
            : m
        )
      );
      onSessionSaved?.();
      onWorkoutPlanSaved?.();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(
        'Treino no histórico',
        `${saved.nomeTreino} · ${saved.seriesTotais} séries · ${formatNumBr(
          saved.volumeTotalKg,
          0
        )} kg`,
        'success'
      );
    } catch (e: any) {
      showToast('Erro ao registrar treino', e?.message, 'error');
    }
  };

  const handleSaveSuggestedRecipe = async (
    messageId: string,
    recipeIndex: number,
    recipe: AiSuggestedRecipe
  ) => {
    try {
      const saved = await saveAiSuggestedRecipe(recipe);
      await markAiRecipeSavedInMessage(messageId, recipeIndex);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                savedRecipeIndexes: [
                  ...(m.savedRecipeIndexes || []),
                  recipeIndex,
                ],
              }
            : m
        )
      );
      onMealSaved?.();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(
        'Receita salva!',
        `${saved.nome} · ${Math.round(saved.kcalTotal)} kcal (${saved.rendimentoPorcoes} porç.)`,
        'success'
      );
    } catch (err: any) {
      showToast('Erro ao salvar receita', err?.message, 'error');
    }
  };

  return (
    <View style={styles.container}>
      {/* Barra superior — coach pessoal */}
      <View style={styles.topHeader}>
        <View style={styles.lunaIdentity}>
          <LunaAvatar size={36} pulse={!reducedMotion && messages.length === 0} />
          <View style={styles.lunaIdentityText}>
            <Text style={styles.lunaName}>{COACH_SHORT_NAME}</Text>
            <PressableScale
              style={styles.convChip}
              onPress={() => setHistoryModalOpen(true)}
              accessibilityLabel="Abrir conversas"
            >
              <Text style={styles.convChipText} numberOfLines={1}>
                {activeConv?.titulo || 'Nova conversa'}
              </Text>
              <Ionicons
                name="chevron-down"
                size={12}
                color={COLORS.textMuted}
              />
            </PressableScale>
          </View>
        </View>

        <View style={styles.topActions}>
          <PressableScale
            style={styles.iconAction}
            onPress={handleStartNewConversation}
            accessibilityLabel="Nova conversa"
          >
            <Ionicons name="create-outline" size={18} color={COLORS.white} />
          </PressableScale>

          <PressableScale
            style={[
              styles.iconAction,
              !hasApiKey && styles.iconActionWarn,
            ]}
            onPress={openSettingsModal}
            accessibilityLabel="Configurar chave do seu coach"
            haptic="light"
          >
            <Ionicons
              name={hasApiKey ? 'shield-checkmark' : 'key-outline'}
              size={17}
              color={hasApiKey ? COLORS.luna : COLORS.white}
            />
          </PressableScale>
        </View>
      </View>

      {/* Faixa de contexto — mais enxuta */}
      <View style={styles.contextStrip}>
        <View style={styles.contextLeft}>
          <View
            style={[
              styles.contextDot,
              settings.sendUserContext && styles.contextDotOn,
            ]}
          />
          <Text style={styles.contextTitle}>Usar meus dados</Text>
          <PressableScale
            style={styles.inspectJsonBtn}
            onPress={async () => {
              const snap = await buildLightweightAiUserContext();
              setContextPreview(snap);
              setContextPreviewModal(true);
            }}
            haptic="none"
          >
            <Text style={styles.inspectJsonText}>Ver</Text>
          </PressableScale>
        </View>
        <Switch
          value={settings.sendUserContext}
          onValueChange={handleToggleSendContext}
          trackColor={{ false: '#27272A', true: COLORS.luna }}
          thumbColor={settings.sendUserContext ? COLORS.black : '#A1A1AA'}
        />
      </View>

      <View style={styles.chatAreaWrap}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.chatContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={(e) => {
            const { layoutMeasurement, contentOffset, contentSize } =
              e.nativeEvent;
            const distanceFromBottom =
              contentSize.height - (contentOffset.y + layoutMeasurement.height);
            const nearBottom = distanceFromBottom < 90;
            isNearBottomRef.current = nearBottom;
            const shouldShow =
              !nearBottom &&
              contentSize.height > layoutMeasurement.height + 60;
            if (shouldShow !== showScrollDownBtn) {
              setShowScrollDownBtn(shouldShow);
            }
          }}
          onContentSizeChange={() => {
            if (messages.length > 0 && isNearBottomRef.current) {
              const animated = initialScrolledRef.current;
              initialScrolledRef.current = true;
              scrollRef.current?.scrollToEnd({ animated });
            }
          }}
        >
        {messages.length === 0 ? (
          <Animated.View
            entering={
              reducedMotion
                ? undefined
                : FadeInDown.duration(420).easing(EASE_OUT)
            }
            style={styles.emptyWelcomeBox}
          >
            <View style={styles.emptyHeroGlow}>
              <LunaAvatar size={72} pulse={!reducedMotion} />
            </View>
            <Text style={styles.emptyTitle}>
              {coachEmptyGreeting(profileNome)}
            </Text>
            <Text style={styles.emptyDesc}>
              Te ajudo com treino, dieta e medidas do corpo. Só assuntos de
              academia — do seu jeito, com os seus dados.
            </Text>

            {!hasApiKey && (
              <PressableScale
                style={styles.setupKeyBannerBtn}
                onPress={openSettingsModal}
                haptic="light"
              >
                <Ionicons name="fitness" size={16} color={COLORS.black} />
                <Text style={styles.setupKeyBannerText}>Começar</Text>
              </PressableScale>
            )}

            <View style={styles.quickGrid}>
              {QUICK_PROMPTS.map((qp, idx) => (
                <Animated.View
                  key={qp.label}
                  entering={
                    reducedMotion
                      ? undefined
                      : FadeInUp.delay(80 + idx * 60)
                          .duration(320)
                          .easing(EASE_OUT)
                  }
                  style={styles.quickPromptWrap}
                >
                  <PressableScale
                    style={styles.quickPromptCard}
                    onPress={() => handleSendMessage(qp.prompt)}
                  >
                    <View style={styles.quickIconWrap}>
                      <Ionicons
                        name={qp.icon}
                        size={16}
                        color={COLORS.luna}
                      />
                    </View>
                    <Text style={styles.quickPromptLabel}>{qp.label}</Text>
                    <Text style={styles.quickPromptText} numberOfLines={2}>
                      {qp.prompt}
                    </Text>
                  </PressableScale>
                </Animated.View>
              ))}
            </View>
          </Animated.View>
        ) : (
          messages.map((msg, index) => {
            const isUser = msg.role === 'user';
            return (
              <Animated.View
                key={msg.id}
                entering={
                  reducedMotion
                    ? undefined
                    : FadeInUp.delay(Math.min(index, 6) * 30)
                        .duration(280)
                        .easing(EASE_OUT)
                }
                style={[
                  styles.messageWrap,
                  isUser ? styles.messageWrapUser : styles.messageWrapAssistant,
                ]}
              >
                {!isUser && (
                  <View style={styles.assistantMeta}>
                    <LunaAvatar size={22} />
                    <Text style={styles.assistantName}>{COACH_SHORT_NAME}</Text>
                  </View>
                )}
                <View
                  style={[
                    styles.bubble,
                    isUser ? styles.bubbleUser : styles.bubbleAssistant,
                  ]}
                >
                  {isUser ? (
                    <Text
                      style={[
                        styles.bubbleText,
                        { color: COLORS.black, fontWeight: '600' },
                      ]}
                    >
                      {msg.content}
                    </Text>
                  ) : (
                    <ChatMarkdownText
                      content={msg.content}
                      style={styles.bubbleText}
                    />
                  )}
                </View>

                {!isUser &&
                  msg.suggestedPlans &&
                  msg.suggestedPlans.map((plan, pIdx) => {
                    const alreadySaved = msg.savedPlanIndexes.includes(pIdx);
                    return (
                      <View
                        key={`${msg.id}_plan_${pIdx}`}
                        style={styles.suggestedPlanCard}
                      >
                        <View style={styles.planCardTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.planBadge}>Ficha pronta</Text>
                            <Text style={styles.planCardTitle}>{plan.nome}</Text>
                            {!!plan.descricao && (
                              <Text style={styles.planCardSub}>
                                {plan.descricao}
                                {plan.diasSemana ? ` · ${plan.diasSemana}` : ''}
                              </Text>
                            )}
                          </View>
                        </View>

                        <View style={styles.planExercisesList}>
                          {plan.exercicios.map((ex, eIdx) => (
                            <Text key={eIdx} style={styles.planExLine}>
                              {eIdx + 1}. {ex.nome} —{' '}
                              <Text style={styles.planExStrong}>
                                {ex.seriesEsperadas}x {ex.repsEsperadas}
                              </Text>{' '}
                              ({ex.descansoSeg}s)
                            </Text>
                          ))}
                        </View>

                        <PressableScale
                          disabled={alreadySaved}
                          style={[
                            styles.savePlanOneTapBtn,
                            alreadySaved && styles.savePlanOneTapBtnDone,
                          ]}
                          onPress={() =>
                            handleSaveSuggestedPlan(msg.id, pIdx, plan)
                          }
                          haptic="light"
                        >
                          <Ionicons
                            name={
                              alreadySaved ? 'checkmark-circle' : 'download'
                            }
                            size={17}
                            color={alreadySaved ? COLORS.white : COLORS.black}
                          />
                          <Text
                            style={[
                              styles.savePlanOneTapText,
                              alreadySaved && { color: COLORS.white },
                            ]}
                          >
                            {alreadySaved ? 'Salva no Treinos' : 'Salvar ficha'}
                          </Text>
                        </PressableScale>
                      </View>
                    );
                  })}

                {!isUser &&
                  msg.suggestedMeals &&
                  msg.suggestedMeals.map((meal, mIdx) => {
                    const alreadySaved = (msg.savedMealIndexes || []).includes(
                      mIdx
                    );
                    const totalKcal = meal.itens.reduce(
                      (s, it) => s + it.kcal,
                      0
                    );
                    const totalP = meal.itens.reduce(
                      (s, it) => s + it.proteina,
                      0
                    );
                    return (
                      <View
                        key={`${msg.id}_meal_${mIdx}`}
                        style={styles.suggestedPlanCard}
                      >
                        <View style={styles.planCardTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.planBadge}>Diário</Text>
                            <Text style={styles.planCardTitle}>
                              {meal.refeicao}
                            </Text>
                            <Text style={styles.planCardSub}>
                              {Math.round(totalKcal)} kcal · P{' '}
                              {formatNumBr(totalP, 0)}g
                            </Text>
                          </View>
                        </View>

                        <View style={styles.planExercisesList}>
                          {meal.itens.map((it, iIdx) => (
                            <Text key={iIdx} style={styles.planExLine}>
                              {it.nome} —{' '}
                              <Text style={styles.planExStrong}>
                                {it.quantidadeTexto}
                              </Text>{' '}
                              ({Math.round(it.kcal)} kcal)
                            </Text>
                          ))}
                        </View>

                        <PressableScale
                          disabled={alreadySaved}
                          style={[
                            styles.savePlanOneTapBtn,
                            alreadySaved && styles.savePlanOneTapBtnDone,
                          ]}
                          onPress={() =>
                            handleSaveSuggestedMeal(msg.id, mIdx, meal)
                          }
                          haptic="light"
                        >
                          <Ionicons
                            name={
                              alreadySaved
                                ? 'checkmark-circle'
                                : 'restaurant-outline'
                            }
                            size={17}
                            color={alreadySaved ? COLORS.white : COLORS.black}
                          />
                          <Text
                            style={[
                              styles.savePlanOneTapText,
                              alreadySaved && { color: COLORS.white },
                            ]}
                          >
                            {alreadySaved
                              ? 'Salva no Diário'
                              : 'Registrar no app'}
                          </Text>
                        </PressableScale>
                      </View>
                    );
                  })}

                {!isUser &&
                  msg.suggestedSessions &&
                  msg.suggestedSessions.map((session, sIdx) => {
                    const alreadySaved = (
                      msg.savedSessionIndexes || []
                    ).includes(sIdx);
                    const setCount = session.exercicios.reduce(
                      (n, ex) => n + ex.series.length,
                      0
                    );
                    return (
                      <View
                        key={`${msg.id}_session_${sIdx}`}
                        style={styles.suggestedPlanCard}
                      >
                        <View style={styles.planCardTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.planBadge}>Histórico</Text>
                            <Text style={styles.planCardTitle}>
                              {session.nomeTreino}
                            </Text>
                            <Text style={styles.planCardSub}>
                              {session.dataIso || 'hoje'} ·{' '}
                              {session.exercicios.length} exercício(s) ·{' '}
                              {setCount} séries
                              {session.duracaoMin
                                ? ` · ~${session.duracaoMin} min`
                                : ''}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.planExercisesList}>
                          {session.exercicios.map((ex, eIdx) => (
                            <Text key={eIdx} style={styles.planExLine}>
                              {eIdx + 1}. {ex.nome} —{' '}
                              <Text style={styles.planExStrong}>
                                {ex.series
                                  .map(
                                    (s) =>
                                      `${formatNumBr(s.pesoKg, 0)}kg×${s.reps}`
                                  )
                                  .join(', ')}
                              </Text>
                            </Text>
                          ))}
                        </View>

                        <PressableScale
                          disabled={alreadySaved}
                          style={[
                            styles.savePlanOneTapBtn,
                            alreadySaved && styles.savePlanOneTapBtnDone,
                          ]}
                          onPress={() =>
                            handleSaveSuggestedSession(msg.id, sIdx, session)
                          }
                          haptic="light"
                        >
                          <Ionicons
                            name={
                              alreadySaved
                                ? 'checkmark-circle'
                                : 'calendar-outline'
                            }
                            size={17}
                            color={alreadySaved ? COLORS.white : COLORS.black}
                          />
                          <Text
                            style={[
                              styles.savePlanOneTapText,
                              alreadySaved && { color: COLORS.white },
                            ]}
                          >
                            {alreadySaved
                              ? 'Salvo no Histórico'
                              : 'Registrar no histórico'}
                          </Text>
                        </PressableScale>
                      </View>
                    );
                  })}

                {!isUser &&
                  msg.suggestedRecipes &&
                  msg.suggestedRecipes.map((recipe, rIdx) => {
                    const alreadySaved = (msg.savedRecipeIndexes || []).includes(
                      rIdx
                    );
                    const totKcal = recipe.ingredientes.reduce(
                      (a, i) => a + i.kcal,
                      0
                    );
                    const totP = recipe.ingredientes.reduce(
                      (a, i) => a + i.proteina,
                      0
                    );
                    const totC = recipe.ingredientes.reduce(
                      (a, i) => a + i.carbo,
                      0
                    );
                    const totG = recipe.ingredientes.reduce(
                      (a, i) => a + i.gordura,
                      0
                    );
                    return (
                      <View
                        key={`${msg.id}_rec_${rIdx}`}
                        style={styles.suggestedPlanCard}
                      >
                        <View style={styles.planCardTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.planBadge}>
                              Receita · {recipe.rendimentoPorcoes}{' '}
                              {recipe.rendimentoPorcoes === 1
                                ? 'porção'
                                : 'porções'}
                            </Text>
                            <Text style={styles.planCardTitle}>
                              {recipe.nome}
                            </Text>
                            <Text style={styles.planCardSub}>
                              {Math.round(totKcal)} kcal · P{' '}
                              {formatNumBr(totP, 0)}g · C{' '}
                              {formatNumBr(totC, 0)}g · G{' '}
                              {formatNumBr(totG, 0)}g
                            </Text>
                          </View>
                        </View>

                        <View style={{ marginTop: 6, gap: 3 }}>
                          {recipe.ingredientes.map((ing, iIdx) => (
                            <Text key={iIdx} style={styles.planExLine}>
                              • {ing.nome} ({Math.round(ing.gramas)}g) —{' '}
                              {Math.round(ing.kcal)} kcal
                            </Text>
                          ))}
                        </View>

                        {recipe.preparoNotas ? (
                          <Text
                            style={[
                              styles.planCardSub,
                              { marginTop: 6, marginBottom: 4 },
                            ]}
                          >
                            {recipe.preparoNotas}
                          </Text>
                        ) : null}

                        <PressableScale
                          style={[
                            styles.savePlanOneTapBtn,
                            alreadySaved && styles.savePlanOneTapBtnDone,
                          ]}
                          onPress={() =>
                            handleSaveSuggestedRecipe(msg.id, rIdx, recipe)
                          }
                          disabled={alreadySaved}
                          haptic="light"
                        >
                          <Ionicons
                            name={
                              alreadySaved
                                ? 'checkmark-circle'
                                : 'restaurant-outline'
                            }
                            size={17}
                            color={alreadySaved ? COLORS.white : COLORS.black}
                          />
                          <Text
                            style={[
                              styles.savePlanOneTapText,
                              alreadySaved && { color: COLORS.white },
                            ]}
                          >
                            {alreadySaved
                              ? 'Salva em Receitas'
                              : 'Salvar em Receitas'}
                          </Text>
                        </PressableScale>
                      </View>
                    );
                  })}
              </Animated.View>
            );
          })
        )}

        {sending && (
          <Animated.View
            entering={reducedMotion ? undefined : FadeInUp.duration(200)}
            exiting={reducedMotion ? undefined : FadeOut.duration(150)}
            style={styles.loadingBubble}
          >
            <LunaAvatar size={22} />
            <TypingDots />
          </Animated.View>
        )}
        </ScrollView>

        {showScrollDownBtn && messages.length > 0 && (
          <Pressable
            style={styles.scrollDownFab}
            onPress={() => {
              isNearBottomRef.current = true;
              setShowScrollDownBtn(false);
              scrollRef.current?.scrollToEnd({ animated: true });
            }}
            accessibilityLabel="Ir para o final do chat"
          >
            <Ionicons name="chevron-down" size={20} color={COLORS.white} />
          </Pressable>
        )}
      </View>

      {/* Composer sobe junto com o teclado */}
      <KeyboardStickyView offset={{ closed: 0, opened: 0 }}>
        {pendingImage ? (
          <View style={styles.pendingPhotoBar}>
            <Image
              source={{ uri: pendingImage.previewUri }}
              style={styles.pendingPhotoThumb}
            />
            <Text style={styles.pendingPhotoText} numberOfLines={1}>
              Foto pronta para enviar
            </Text>
            <Pressable
              onPress={() => setPendingImage(null)}
              hitSlop={8}
              accessibilityLabel="Remover foto"
            >
              <Ionicons name="close-circle" size={20} color={COLORS.textMuted} />
            </Pressable>
          </View>
        ) : null}
        <View style={styles.composerBar}>
          <PressableScale
            style={styles.attachPhotoBtn}
            onPress={attachCoachPhoto}
            disabled={sending}
            haptic="light"
            accessibilityLabel="Anexar foto"
          >
            <Ionicons name="camera-outline" size={20} color={COLORS.white} />
          </PressableScale>
          <TextInput
            style={styles.composerInput}
            placeholder="Pergunte ou mande uma foto…"
            placeholderTextColor={COLORS.textMuted}
            multiline
            value={promptInput}
            onChangeText={setPromptInput}
          />
          <PressableScale
            style={[
              styles.sendBtn,
              ((!promptInput.trim() && !pendingImage) || sending) &&
                styles.sendBtnDisabled,
            ]}
            disabled={(!promptInput.trim() && !pendingImage) || sending}
            onPress={() => handleSendMessage()}
            haptic="light"
            accessibilityLabel="Enviar"
          >
            <Ionicons name="arrow-up" size={18} color={COLORS.black} />
          </PressableScale>
        </View>
      </KeyboardStickyView>

      {/* Modal config */}
      <Modal
        visible={settingsModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSettingsModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior="padding"
        >
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 16) + 16 },
            ]}
          >
            <View style={styles.modalGrabber} />
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleRow}>
                <LunaAvatar size={28} />
                <View>
                  <Text style={styles.modalTitle}>Conectar seu coach</Text>
                  <Text style={styles.modalSubtitle}>
                    Sua chave fica só neste celular
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={() => setSettingsModalOpen(false)}
                hitSlop={12}
              >
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.inputLabel}>De onde vem seu coach</Text>
              <View style={styles.providerSwitchRow}>
                <PressableScale
                  style={[
                    styles.providerBtn,
                    cfgProvider === 'gemini' && styles.providerBtnActive,
                  ]}
                  onPress={() => handleSwitchProviderInModal('gemini')}
                >
                  <Text
                    style={[
                      styles.providerBtnText,
                      cfgProvider === 'gemini' && styles.providerBtnTextActive,
                    ]}
                  >
                    Google
                  </Text>
                </PressableScale>

                <PressableScale
                  style={[
                    styles.providerBtn,
                    cfgProvider === 'openai' && styles.providerBtnActive,
                  ]}
                  onPress={() => handleSwitchProviderInModal('openai')}
                >
                  <Text
                    style={[
                      styles.providerBtnText,
                      cfgProvider === 'openai' && styles.providerBtnTextActive,
                    ]}
                  >
                    OpenAI
                  </Text>
                </PressableScale>
              </View>

              <Text style={styles.inputLabel}>Sua chave</Text>
              <View style={styles.secretInputRow}>
                <TextInput
                  style={styles.secretInput}
                  secureTextEntry={!showApiKeyPlain}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder={
                    cfgProvider === 'gemini' ? 'AIzaSy…' : 'sk-…'
                  }
                  placeholderTextColor={COLORS.textMuted}
                  value={cfgApiKeyInput}
                  onChangeText={setCfgApiKeyInput}
                />
                <Pressable
                  style={styles.eyeBtn}
                  onPress={() => setShowApiKeyPlain((v) => !v)}
                >
                  <Ionicons
                    name={showApiKeyPlain ? 'eye-off-outline' : 'eye-outline'}
                    size={19}
                    color={COLORS.white}
                  />
                </Pressable>
              </View>

              {cfgProvider === 'gemini' ? (
                <View style={styles.autoModelHint}>
                  <Ionicons
                    name="sparkles-outline"
                    size={16}
                    color={COLORS.white}
                  />
                  <Text style={styles.autoModelHintText}>
                    Modelo automático: seu coach tenta várias versões do Gemini até
                    uma responder. Você só cola a chave.
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={styles.inputLabel}>Versão</Text>
                  <View style={styles.modelChipsWrap}>
                    {OPENAI_MODEL_PRESETS.map((preset) => (
                      <PressableScale
                        key={preset}
                        style={[
                          styles.modelChip,
                          cfgModel === preset && styles.modelChipActive,
                        ]}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          setCfgModel(preset);
                        }}
                      >
                        <Text
                          style={[
                            styles.modelChipText,
                            cfgModel === preset && styles.modelChipTextActive,
                          ]}
                        >
                          {preset}
                        </Text>
                      </PressableScale>
                    ))}
                  </View>

                  <TextInput
                    style={styles.textInput}
                    autoCapitalize="none"
                    placeholder="Ou digite o nome da versão"
                    placeholderTextColor={COLORS.textMuted}
                    value={cfgModel}
                    onChangeText={setCfgModel}
                  />
                </>
              )}

              {cfgProvider === 'openai' && (
                <>
                  <Text style={styles.inputLabel}>Endereço do serviço</Text>
                  <TextInput
                    style={styles.textInput}
                    autoCapitalize="none"
                    value={cfgBaseUrl}
                    onChangeText={setCfgBaseUrl}
                  />
                </>
              )}

              <PressableScale
                style={styles.saveSettingsBtn}
                onPress={handleSaveByokSettings}
                haptic="light"
              >
                <Ionicons name="lock-closed" size={16} color={COLORS.black} />
                <Text style={styles.saveSettingsBtnText}>Salvar</Text>
              </PressableScale>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Histórico */}
      <Modal
        visible={historyModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setHistoryModalOpen(false)}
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
            <View style={styles.modalGrabber} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Conversas</Text>
              <Pressable onPress={() => setHistoryModalOpen(false)} hitSlop={12}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <PressableScale
              style={[styles.saveSettingsBtn, { marginBottom: 12 }]}
              onPress={handleStartNewConversation}
            >
              <Ionicons name="add-circle" size={17} color={COLORS.black} />
              <Text style={styles.saveSettingsBtnText}>Nova conversa</Text>
            </PressableScale>

            {conversations.length > 0 ? (
              <Pressable
                style={styles.clearAllHistoryBtn}
                onPress={() =>
                  confirmAction({
                    title: 'Apagar todas as conversas?',
                    message: 'Limpa todo o histórico do seu coach neste celular.',
                    confirmLabel: 'Apagar tudo',
                    destructive: true,
                    onConfirm: async () => {
                      await clearAllAiConversations();
                      await initializeCoach();
                      setHistoryModalOpen(false);
                      showToast('Histórico do coach limpo', undefined, 'info');
                    },
                  })
                }
              >
                <Ionicons name="trash-outline" size={14} color={COLORS.danger} />
                <Text style={styles.clearAllHistoryBtnText}>
                  Limpar todo o histórico
                </Text>
              </Pressable>
            ) : null}

            <ScrollView showsVerticalScrollIndicator={false}>
              {conversations.map((c) => {
                const isCurrent = activeConv?.id === c.id;
                return (
                  <PressableScale
                    key={c.id}
                    style={[
                      styles.convRow,
                      isCurrent && styles.convRowCurrent,
                    ]}
                    onPress={() => handleSelectConversation(c)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.convRowTitle} numberOfLines={1}>
                        {c.titulo}
                      </Text>
                      <Text style={styles.convRowDate}>
                        {formatDateTimeBr(c.atualizadoEm)}
                      </Text>
                    </View>
                    <Pressable
                      hitSlop={10}
                      onPress={() =>
                        confirmAction({
                          title: 'Excluir conversa?',
                          message: `Apagar o histórico de "${c.titulo}"?`,
                          confirmLabel: 'Apagar',
                          destructive: true,
                          onConfirm: async () => {
                            await deleteAiConversation(c.id);
                            await initializeCoach();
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
                  </PressableScale>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Preview amigável do contexto do coach */}
      <Modal
        visible={contextPreviewModal}
        transparent
        animationType="fade"
        onRequestClose={() => setContextPreviewModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalSheet,
              {
                maxHeight: '86%',
                paddingBottom: Math.max(insets.bottom, 16) + 16,
              },
            ]}
          >
            <View style={styles.modalGrabber} />
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.modalTitle}>O que seu coach usa</Text>
                <Text style={styles.modalSubtitle}>
                  Resumo simples dos seus dados no app — sem código.
                </Text>
              </View>
              <Pressable
                onPress={() => setContextPreviewModal(false)}
                hitSlop={12}
              >
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
            >
              {contextPreview ? (
                <FriendlyContextPreview data={contextPreview} />
              ) : (
                <Text style={styles.contextEmptyText}>
                  Nenhum dado disponível agora.
                </Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

function ContextSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.contextCard}>
      <Text style={styles.contextCardTitle}>{title}</Text>
      {children}
    </View>
  );
}

function ContextRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.contextRow}>
      <Text style={styles.contextRowLabel}>{label}</Text>
      <Text style={styles.contextRowValue}>{value}</Text>
    </View>
  );
}

function FriendlyContextPreview({ data }: { data: Record<string, any> }) {
  const perfil = data.perfil || {};
  const metas = perfil.metas || {};
  const hoje = data.hoje || {};
  const bio = data.ultimaBioimpedancia;
  const fichas: any[] = Array.isArray(data.fichasAtuais) ? data.fichasAtuais : [];
  const treinos: any[] = Array.isArray(data.ultimosTreinosRealizados)
    ? data.ultimosTreinosRealizados
    : [];

  const bioText =
    bio && typeof bio === 'object'
      ? `${formatNumBr(Number(bio.pesoKg) || 0, 1)} kg · ${formatNumBr(
          Number(bio.gorduraPct) || 0,
          1
        )}% gordura · ${formatIsoToBrShort(String(bio.data || ''))}`
      : 'Ainda sem pesagem registrada';

  const saldo = Number(hoje.saldoCaloricoKcal) || 0;
  const saldoLabel =
    saldo > 0
      ? `+${saldo} kcal (comeu mais que gastou)`
      : saldo < 0
        ? `${saldo} kcal (gastou mais que comeu)`
        : 'Em equilíbrio';

  return (
    <>
      <ContextSection title="Seu perfil">
        <ContextRow label="Nome" value={String(perfil.nome || '—')} />
        <ContextRow
          label="Idade / altura"
          value={`${perfil.idade || '—'} anos · ${perfil.alturaCm || '—'} cm`}
        />
        <ContextRow label="Sexo" value={String(perfil.sexo || '—')} />
      </ContextSection>

      <ContextSection title="Metas">
        <ContextRow
          label="Peso / gordura"
          value={`${formatNumBr(Number(metas.pesoKg) || 0, 1)} kg · ${formatNumBr(
            Number(metas.gorduraPct) || 0,
            1
          )}%`}
        />
        <ContextRow
          label="Calorias do dia"
          value={`${Math.round(Number(metas.kcalDiaria) || 0)} kcal`}
        />
        <ContextRow
          label="Macros"
          value={`P ${Math.round(Number(metas.proteinaG) || 0)}g · C ${Math.round(
            Number(metas.carboG) || 0
          )}g · G ${Math.round(Number(metas.gorduraG) || 0)}g`}
        />
        <ContextRow
          label="Água / passos"
          value={`${Math.round(Number(metas.aguaMl) || 0)} ml · ${Math.round(
            Number(metas.passos) || 0
          )} passos`}
        />
      </ContextSection>

      <ContextSection title="Hoje">
        <ContextRow
          label="Comeu"
          value={`${Math.round(Number(hoje.caloriasConsumidas) || 0)} kcal`}
        />
        <ContextRow
          label="Macros de hoje"
          value={`P ${Math.round(Number(hoje.proteinaConsumidaG) || 0)}g · C ${Math.round(
            Number(hoje.carboConsumidoG) || 0
          )}g · G ${Math.round(Number(hoje.gorduraConsumidaG) || 0)}g`}
        />
        <ContextRow
          label="Água"
          value={`${Math.round(Number(hoje.aguaBebidaMl) || 0)} ml`}
        />
        <ContextRow
          label="Gasto estimado"
          value={`${Math.round(Number(hoje.gastoTotalEstimadoKcal) || 0)} kcal`}
        />
        <ContextRow label="Saldo" value={saldoLabel} />
        {hoje.healthConnect ? (
          <ContextRow
            label="Passos / sono"
            value={`${hoje.healthConnect.passos || 0} passos · ${Math.round(
              (Number(hoje.healthConnect.sonoMinutos) || 0) / 60
            )}h sono`}
          />
        ) : null}
      </ContextSection>

      <ContextSection title="Última pesagem">
        <Text style={styles.contextPlain}>{bioText}</Text>
      </ContextSection>

      <ContextSection title="Suas fichas">
        {fichas.length === 0 ? (
          <Text style={styles.contextPlain}>Nenhuma ficha salva ainda.</Text>
        ) : (
          fichas.map((f, idx) => (
            <View key={`${f.nome}_${idx}`} style={styles.contextListItem}>
              <Text style={styles.contextListTitle}>{f.nome}</Text>
              <Text style={styles.contextPlain}>
                {f.dias ? `Dias: ${f.dias}` : 'Sem dias definidos'}
                {Array.isArray(f.exercicios) && f.exercicios.length > 0
                  ? ` · ${f.exercicios.length} exercícios`
                  : ''}
              </Text>
            </View>
          ))
        )}
      </ContextSection>

      <ContextSection title="Últimos treinos">
        {treinos.length === 0 ? (
          <Text style={styles.contextPlain}>Nenhum treino finalizado ainda.</Text>
        ) : (
          treinos.map((t, idx) => (
            <View key={`${t.treino}_${idx}`} style={styles.contextListItem}>
              <Text style={styles.contextListTitle}>{t.treino}</Text>
              <Text style={styles.contextPlain}>
                {formatIsoToBrShort(String(t.data || ''))} · {t.duracaoMin || 0}{' '}
                min · {formatNumBr(Number(t.volumeTotalKg) || 0, 0)} kg de volume
              </Text>
            </View>
          ))
        )}
      </ContextSection>
    </>
  );
};

function LunaAvatar({
  size,
  pulse = false,
}: {
  size: number;
  pulse?: boolean;
}) {
  const reduced = useReducedMotion();
  const glow = useSharedValue(0.55);

  useEffect(() => {
    if (!pulse || reduced) {
      glow.set(0.7);
      return;
    }
    glow.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 1200, easing: EASE_OUT }),
          withTiming(0.55, { duration: 1200, easing: EASE_OUT })
        ),
        -1,
        false
      )
    );
  }, [pulse, reduced, glow]);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: glow.get(),
    transform: [{ scale: 0.92 + glow.get() * 0.1 }],
  }));

  return (
    <View style={{ width: size, height: size }}>
      {pulse && !reduced ? (
        <Animated.View
          style={[
            styles.lunaGlowRing,
            {
              width: size + 10,
              height: size + 10,
              borderRadius: (size + 10) / 2,
              left: -5,
              top: -5,
            },
            glowStyle,
          ]}
        />
      ) : null}
      <View
        style={[
          styles.lunaAvatarCore,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
          },
        ]}
      >
        <Ionicons
          name="fitness"
          size={Math.max(12, Math.round(size * 0.48))}
          color={COLORS.black}
        />
      </View>
    </View>
  );
}

function TypingDots() {
  const reduced = useReducedMotion();
  const a = useSharedValue(0.35);
  const b = useSharedValue(0.35);
  const c = useSharedValue(0.35);

  useEffect(() => {
    if (reduced) {
      a.set(1);
      b.set(1);
      c.set(1);
      return;
    }
    const beat = (sv: typeof a, delay: number) => {
      sv.set(
        withDelay(
          delay,
          withRepeat(
            withSequence(
              withTiming(1, { duration: 280, easing: EASE_OUT }),
              withTiming(0.35, { duration: 280, easing: EASE_OUT })
            ),
            -1,
            false
          )
        )
      );
    };
    beat(a, 0);
    beat(b, 120);
    beat(c, 240);
  }, [reduced, a, b, c]);

  const styleA = useAnimatedStyle(() => ({ opacity: a.get() }));
  const styleB = useAnimatedStyle(() => ({ opacity: b.get() }));
  const styleC = useAnimatedStyle(() => ({ opacity: c.get() }));

  return (
    <View style={styles.dotsRow}>
      <Animated.View style={[styles.dot, styleA]} />
      <Animated.View style={[styles.dot, styleB]} />
      <Animated.View style={[styles.dot, styleC]} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bgPrimary,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 12,
    backgroundColor: COLORS.bgPrimary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  lunaIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  lunaIdentityText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  lunaName: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  convChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
    paddingRight: 4,
  },
  convChipText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
    maxWidth: 160,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconAction: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconActionWarn: {
    borderColor: COLORS.luna,
    backgroundColor: COLORS.lunaSoft,
  },
  contextStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 10,
    backgroundColor: COLORS.bgSecondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  contextLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  contextDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.borderStrong,
  },
  contextDotOn: {
    backgroundColor: COLORS.luna,
  },
  contextTitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  inspectJsonBtn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
  },
  inspectJsonText: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  chatAreaWrap: {
    flex: 1,
    position: 'relative',
  },
  scrollDownFab: {
    position: 'absolute',
    right: 14,
    bottom: 12,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  chatContent: {
    padding: SPACING.lg,
    paddingBottom: 28,
    gap: 14,
  },
  emptyWelcomeBox: {
    alignItems: 'center',
    gap: 12,
    paddingTop: 8,
  },
  emptyHeroGlow: {
    marginBottom: 4,
    padding: 18,
    borderRadius: 999,
    backgroundColor: COLORS.lunaSoft,
  },
  emptyTitle: {
    color: COLORS.white,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  emptyDesc: {
    color: COLORS.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
    paddingHorizontal: 8,
  },
  setupKeyBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
    gap: 8,
    marginTop: 4,
  },
  setupKeyBannerText: {
    color: COLORS.black,
    fontSize: 14,
    fontWeight: '800',
  },
  quickGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 10,
  },
  quickPromptWrap: {
    width: '48%',
    flexGrow: 1,
  },
  quickPromptCard: {
    minHeight: 112,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 6,
  },
  quickIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.lunaSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  quickPromptLabel: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '800',
  },
  quickPromptText: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    lineHeight: 16,
  },
  messageWrap: {
    width: '100%',
    gap: 8,
  },
  messageWrapUser: {
    alignItems: 'flex-end',
  },
  messageWrapAssistant: {
    alignItems: 'flex-start',
  },
  assistantMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 2,
  },
  assistantName: {
    color: COLORS.luna,
    fontSize: 12,
    fontWeight: '700',
  },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  bubbleUser: {
    maxWidth: '90%',
    backgroundColor: COLORS.white,
    borderBottomRightRadius: 6,
  },
  bubbleAssistant: {
    alignSelf: 'stretch',
    width: '100%',
    maxWidth: '100%',
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomLeftRadius: 6,
  },
  bubbleText: {
    color: COLORS.white,
    fontSize: 14.5,
    lineHeight: 21,
  },
  suggestedPlanCard: {
    width: '94%',
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.lunaGlow,
    padding: 14,
    gap: 10,
  },
  planCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  planBadge: {
    color: COLORS.luna,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  planCardTitle: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  planCardSub: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    marginTop: 2,
    lineHeight: 17,
  },
  planExercisesList: {
    gap: 5,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  planExLine: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
  },
  planExStrong: {
    color: COLORS.white,
    fontWeight: '800',
  },
  savePlanOneTapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.white,
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
    gap: 6,
  },
  savePlanOneTapBtnDone: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  savePlanOneTapText: {
    color: COLORS.black,
    fontSize: 14,
    fontWeight: '800',
  },
  loadingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: COLORS.cardElevated,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  loadingText: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.luna,
  },
  pendingPhotoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SPACING.md,
    paddingTop: 8,
    backgroundColor: COLORS.bgSecondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  pendingPhotoThumb: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  pendingPhotoText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: SPACING.md,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: COLORS.bgSecondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    gap: 10,
  },
  attachPhotoBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    marginBottom: 4,
  },
  composerInput: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    backgroundColor: COLORS.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    color: COLORS.white,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.35,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.xl,
    paddingTop: 8,
  },
  modalGrabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.borderStrong,
    marginBottom: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  modalTitle: {
    color: COLORS.white,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  modalSubtitle: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 1,
  },
  inputLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  providerSwitchRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  providerBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
  },
  providerBtnActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  providerBtnText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  providerBtnTextActive: {
    color: COLORS.black,
    fontWeight: '800',
  },
  secretInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    marginBottom: 16,
  },
  secretInput: {
    flex: 1,
    color: COLORS.white,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  eyeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  autoModelHint: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    marginBottom: 14,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  autoModelHintText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  modelChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  modelChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modelChipActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  modelChipText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  modelChipTextActive: {
    color: COLORS.black,
    fontWeight: '800',
  },
  textInput: {
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.lg,
    color: COLORS.white,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    marginBottom: 14,
  },
  saveSettingsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.white,
    paddingVertical: 14,
    borderRadius: RADIUS.lg,
    gap: 8,
    marginTop: 4,
  },
  saveSettingsBtnText: {
    color: COLORS.black,
    fontSize: 15,
    fontWeight: '800',
  },
  clearAllHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    marginBottom: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  clearAllHistoryBtnText: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },
  convRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginBottom: 8,
    gap: 10,
  },
  convRowCurrent: {
    borderColor: COLORS.luna,
    backgroundColor: COLORS.lunaSoft,
  },
  convRowTitle: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
  convRowDate: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  contextEmptyText: {
    color: COLORS.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  contextCard: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 8,
  },
  contextCardTitle: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 2,
  },
  contextRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  contextRowLabel: {
    color: COLORS.textMuted,
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 0,
  },
  contextRowValue: {
    color: COLORS.white,
    fontSize: 12.5,
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
  },
  contextPlain: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  contextListItem: {
    gap: 2,
    paddingTop: 2,
  },
  contextListTitle: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '700',
  },
  lunaAvatarCore: {
    backgroundColor: COLORS.luna,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lunaGlowRing: {
    position: 'absolute',
    backgroundColor: COLORS.lunaGlow,
  },
});
