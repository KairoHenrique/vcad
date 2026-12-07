import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ActivityLevel,
  BodyType,
  FitnessGoal,
  SexType,
} from '../types/models';
import { COLORS, RADIUS, SPACING } from '../theme/colors';
import {
  completeOnboarding,
  getStoredUserProfile,
} from '../database/db';
import { formatNumBr, parseDecimalBr } from '../utils/format';
import {
  ComputedTargets,
  computeProfileTargets,
  ProfileAnswers,
  suggestGoalWeight,
} from '../utils/profileTargets';

const STEPS = [
  'nome',
  'sexo',
  'idade',
  'altura',
  'peso',
  'corpo',
  'objetivo',
  'atividade',
  'meta',
  'revisao',
] as const;

type StepId = (typeof STEPS)[number];

const BODY_OPTIONS: { id: BodyType; title: string; detail: string }[] = [
  {
    id: 'ectomorfo',
    title: 'Ectomorfo',
    detail: 'Estrutura magra. Custa ganhar peso e músculo.',
  },
  {
    id: 'mesomorfo',
    title: 'Mesomorfo',
    detail: 'Estrutura atlética. Responde bem a treino.',
  },
  {
    id: 'endomorfo',
    title: 'Endomorfo',
    detail: 'Estrutura larga. Acumula gordura com mais facilidade.',
  },
];

const GOAL_OPTIONS: { id: FitnessGoal; title: string; detail: string }[] = [
  {
    id: 'emagrecer',
    title: 'Perder gordura',
    detail: 'Déficit moderado, proteína alta.',
  },
  {
    id: 'hipertrofia',
    title: 'Ganhar massa',
    detail: 'Superávit leve para construir músculo.',
  },
  {
    id: 'manter',
    title: 'Manter',
    detail: 'Segurar o peso e a performance.',
  },
  {
    id: 'recomposicao',
    title: 'Recomposição',
    detail: 'Perder gordura e manter músculo.',
  },
];

const ACTIVITY_OPTIONS: { id: ActivityLevel; title: string; detail: string }[] = [
  { id: 'sedentario', title: 'Sedentário', detail: 'Quase sem treino no dia.' },
  { id: 'leve', title: 'Leve', detail: 'Caminhada ou treino 1–2 vezes.' },
  { id: 'moderado', title: 'Moderado', detail: 'Treino 3–4 vezes por semana.' },
  { id: 'intenso', title: 'Intenso', detail: 'Treino 5–6 vezes por semana.' },
  { id: 'atleta', title: 'Atleta', detail: 'Treino diário ou trabalho físico pesado.' },
];

interface ChoiceOption {
  id: string;
  title: string;
  detail: string;
}

function ChoiceList({
  options,
  value,
  onChange,
}: {
  options: ChoiceOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <View style={styles.choiceList}>
      {options.map((option) => {
        const selected = value === option.id;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            onPress={() => onChange(option.id)}
            style={[styles.choice, selected && styles.choiceOn]}
          >
            <Text style={[styles.choiceTitle, selected && styles.choiceTitleOn]}>
              {option.title}
            </Text>
            <Text style={[styles.choiceDetail, selected && styles.choiceDetailOn]}>
              {option.detail}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function NumberField({
  value,
  onChange,
  unit,
  placeholder,
}: {
  value: string;
  onChange: (next: string) => void;
  unit: string;
  placeholder: string;
}) {
  return (
    <View style={styles.numberRow}>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={COLORS.textMuted}
        keyboardType="decimal-pad"
        style={styles.numberInput}
      />
      <Text style={styles.numberUnit}>{unit}</Text>
    </View>
  );
}

function OnboardingFields({
  step,
  nome,
  sexo,
  idade,
  altura,
  peso,
  tipoCorpo,
  objetivo,
  atividade,
  metaPeso,
  preview,
  error,
  onNome,
  onSexo,
  onIdade,
  onAltura,
  onPeso,
  onTipoCorpo,
  onObjetivo,
  onAtividade,
  onMetaPeso,
}: {
  step: StepId;
  nome: string;
  sexo: SexType | '';
  idade: string;
  altura: string;
  peso: string;
  tipoCorpo: BodyType | '';
  objetivo: FitnessGoal | '';
  atividade: ActivityLevel | '';
  metaPeso: string;
  preview: ComputedTargets | null;
  error: string;
  onNome: (value: string) => void;
  onSexo: (value: SexType) => void;
  onIdade: (value: string) => void;
  onAltura: (value: string) => void;
  onPeso: (value: string) => void;
  onTipoCorpo: (value: BodyType) => void;
  onObjetivo: (value: FitnessGoal) => void;
  onAtividade: (value: ActivityLevel) => void;
  onMetaPeso: (value: string) => void;
}) {
  return (
    <>
      <Text style={styles.title}>{titleFor(step)}</Text>
      {subtitleFor(step) ? (
        <Text style={styles.subtitle}>{subtitleFor(step)}</Text>
      ) : null}
      {step === 'nome' && (
        <TextInput
          value={nome}
          onChangeText={onNome}
          placeholder="Seu nome"
          placeholderTextColor={COLORS.textMuted}
          style={styles.textInput}
          autoCapitalize="words"
          autoCorrect={false}
        />
      )}
      {step === 'sexo' && (
        <ChoiceList
          options={[
            { id: 'M', title: 'Homem', detail: 'Usado no cálculo de gasto e bioimpedância.' },
            { id: 'F', title: 'Mulher', detail: 'Usado no cálculo de gasto e bioimpedância.' },
          ]}
          value={sexo}
          onChange={(id) => onSexo(id === 'F' ? 'F' : 'M')}
        />
      )}
      {step === 'idade' && (
        <NumberField value={idade} onChange={onIdade} unit="anos" placeholder="28" />
      )}
      {step === 'altura' && (
        <NumberField value={altura} onChange={onAltura} unit="cm" placeholder="178" />
      )}
      {step === 'peso' && (
        <NumberField value={peso} onChange={onPeso} unit="kg" placeholder="70" />
      )}
      {step === 'corpo' && (
        <ChoiceList
          options={BODY_OPTIONS}
          value={tipoCorpo}
          onChange={(id) => onTipoCorpo(id as BodyType)}
        />
      )}
      {step === 'objetivo' && (
        <ChoiceList
          options={GOAL_OPTIONS}
          value={objetivo}
          onChange={(id) => onObjetivo(id as FitnessGoal)}
        />
      )}
      {step === 'atividade' && (
        <ChoiceList
          options={ACTIVITY_OPTIONS}
          value={atividade}
          onChange={(id) => onAtividade(id as ActivityLevel)}
        />
      )}
      {step === 'meta' && (
        <NumberField value={metaPeso} onChange={onMetaPeso} unit="kg" placeholder="70" />
      )}
      {step === 'revisao' && preview && (
        <View style={styles.reviewCard}>
          <ReviewRow label="Calorias" value={`${preview.metaKcal} kcal`} />
          <ReviewRow label="Proteína" value={`${preview.metaProteinaG} g`} />
          <ReviewRow label="Carboidrato" value={`${preview.metaCarboG} g`} />
          <ReviewRow label="Gordura" value={`${preview.metaGorduraG} g`} />
          <ReviewRow label="Água" value={`${preview.metaAguaMl} ml`} />
          <ReviewRow label="Passos" value={String(preview.metaPassos)} />
          <ReviewRow label="Meta de peso" value={`${formatNumBr(preview.metaPesoKg, 1)} kg`} />
          <Text style={styles.reviewNote}>Metas do dia. Os registros começam em zero.</Text>
        </View>
      )}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </>
  );
}

export const OnboardingScreen: React.FC<{
  onFinished: () => void;
}> = ({ onFinished }) => {
  const insets = useSafeAreaInsets();
  const [stepIndex, setStepIndex] = useState(0);
  const [nome, setNome] = useState('');
  const [sexo, setSexo] = useState<SexType | ''>('');
  const [idade, setIdade] = useState('');
  const [altura, setAltura] = useState('');
  const [peso, setPeso] = useState('');
  const [tipoCorpo, setTipoCorpo] = useState<BodyType | ''>('');
  const [objetivo, setObjetivo] = useState<FitnessGoal | ''>('');
  const [atividade, setAtividade] = useState<ActivityLevel | ''>('');
  const [metaPeso, setMetaPeso] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const stored = await getStoredUserProfile();
      if (!active || !stored || stored.onboardingCompleto) return;
      setNome(stored.nome === 'Atleta Vcad' ? '' : stored.nome);
      setSexo(stored.sexo);
      if (stored.idade > 0) setIdade(String(stored.idade));
      if (stored.alturaCm > 0) setAltura(String(stored.alturaCm));
      if (stored.pesoAtualKg > 0) setPeso(formatNumBr(stored.pesoAtualKg, 1));
      if (stored.tipoCorpo) setTipoCorpo(stored.tipoCorpo);
      if (stored.objetivo) setObjetivo(stored.objetivo);
      if (stored.nivelAtividade) setAtividade(stored.nivelAtividade);
      if (stored.metaPesoKg > 0 && stored.nome !== 'Atleta Vcad') {
        setMetaPeso(formatNumBr(stored.metaPesoKg, 1));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const step = STEPS[stepIndex];
  const answers = readAnswers({
    nome,
    sexo,
    idade,
    altura,
    peso,
    tipoCorpo,
    objetivo,
    atividade,
    metaPeso,
  });
  const preview = step === 'revisao' && answers ? computeProfileTargets(answers) : null;

  const goNext = async () => {
    const problem = validateStep(step, {
      nome,
      sexo,
      idade,
      altura,
      peso,
      tipoCorpo,
      objetivo,
      atividade,
      metaPeso,
    });
    if (problem) {
      setError(problem);
      return;
    }
    setError('');

    if (step === 'atividade' && !metaPeso.trim() && objetivo) {
      const pesoNum = parseDecimalBr(peso, 0);
      if (pesoNum > 0) {
        setMetaPeso(formatNumBr(suggestGoalWeight(pesoNum, objetivo), 1));
      }
    }

    if (step !== 'revisao') {
      setStepIndex((current) => current + 1);
      return;
    }

    if (!answers) {
      setError('Revise os dados antes de continuar.');
      return;
    }

    setSaving(true);
    try {
      await completeOnboarding(answers);
      onFinished();
    } catch {
      setError('Não foi possível salvar o perfil neste aparelho.');
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
      behavior="padding"
    >
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <Image
            source={require('../../assets/logo.png')}
            style={styles.brandLogo}
            accessibilityLabel="Vcad"
          />
          <Text style={styles.brand}>VCAD</Text>
        </View>
        <Text style={styles.progressLabel}>
          {stepIndex + 1} de {STEPS.length}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.trackFill, { width: `${((stepIndex + 1) / STEPS.length) * 100}%` }]} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <OnboardingFields
          step={step}
          nome={nome}
          sexo={sexo}
          idade={idade}
          altura={altura}
          peso={peso}
          tipoCorpo={tipoCorpo}
          objetivo={objetivo}
          atividade={atividade}
          metaPeso={metaPeso}
          preview={preview}
          error={error}
          onNome={setNome}
          onSexo={setSexo}
          onIdade={setIdade}
          onAltura={setAltura}
          onPeso={setPeso}
          onTipoCorpo={setTipoCorpo}
          onObjetivo={setObjetivo}
          onAtividade={setAtividade}
          onMetaPeso={setMetaPeso}
        />
      </ScrollView>

      <View style={styles.footer}>
        {stepIndex > 0 ? (
          <Pressable
            accessibilityRole="button"
            style={styles.backBtn}
            onPress={() => {
              setError('');
              setStepIndex((current) => Math.max(0, current - 1));
            }}
            disabled={saving}
          >
            <Text style={styles.backBtnText}>Voltar</Text>
          </Pressable>
        ) : (
          <View style={styles.backSpacer} />
        )}
        <Pressable
          accessibilityRole="button"
          style={styles.nextBtn}
          onPress={() => {
            void goNext();
          }}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color={COLORS.black} />
          ) : (
            <Text style={styles.nextBtnText}>
              {step === 'revisao' ? 'Começar' : 'Continuar'}
            </Text>
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
};

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.reviewRow}>
      <Text style={styles.reviewLabel}>{label}</Text>
      <Text style={styles.reviewValue}>{value}</Text>
    </View>
  );
}

interface StepDraft {
  nome: string;
  sexo: SexType | '';
  idade: string;
  altura: string;
  peso: string;
  tipoCorpo: BodyType | '';
  objetivo: FitnessGoal | '';
  atividade: ActivityLevel | '';
  metaPeso: string;
}

function readAnswers(draft: StepDraft): ProfileAnswers | null {
  if (draft.sexo !== 'M' && draft.sexo !== 'F') return null;
  if (!draft.tipoCorpo || !draft.objetivo || !draft.atividade) return null;
  const idadeNum = Math.round(parseDecimalBr(draft.idade, 0));
  const alturaNum = parseDecimalBr(draft.altura, 0);
  const pesoNum = parseDecimalBr(draft.peso, 0);
  const metaNum = parseDecimalBr(draft.metaPeso, 0);
  if (draft.nome.trim().length < 2) return null;
  if (idadeNum < 12 || idadeNum > 100) return null;
  if (alturaNum < 120 || alturaNum > 230) return null;
  if (pesoNum < 30 || pesoNum > 250) return null;
  if (metaNum < 30 || metaNum > 250) return null;
  return {
    nome: draft.nome.trim(),
    sexo: draft.sexo,
    idade: idadeNum,
    alturaCm: alturaNum,
    pesoAtualKg: pesoNum,
    tipoCorpo: draft.tipoCorpo,
    objetivo: draft.objetivo,
    nivelAtividade: draft.atividade,
    metaPesoKg: metaNum,
  };
}

function validateStep(step: StepId, draft: StepDraft): string | null {
  if (step === 'nome' && draft.nome.trim().length < 2) {
    return 'Digite seu nome para continuar.';
  }
  if (step === 'sexo' && draft.sexo !== 'M' && draft.sexo !== 'F') {
    return 'Escolha o sexo usado nos cálculos.';
  }
  if (step === 'idade') {
    const value = Math.round(parseDecimalBr(draft.idade, 0));
    if (value < 12 || value > 100) return 'Informe uma idade entre 12 e 100 anos.';
  }
  if (step === 'altura') {
    const value = parseDecimalBr(draft.altura, 0);
    if (value < 120 || value > 230) return 'Informe a altura entre 120 e 230 cm.';
  }
  if (step === 'peso') {
    const value = parseDecimalBr(draft.peso, 0);
    if (value < 30 || value > 250) return 'Informe o peso atual entre 30 e 250 kg.';
  }
  if (step === 'corpo' && !draft.tipoCorpo) return 'Escolha o tipo de corpo.';
  if (step === 'objetivo' && !draft.objetivo) return 'Escolha o objetivo.';
  if (step === 'atividade' && !draft.atividade) return 'Escolha a rotina de atividade.';
  if (step === 'meta') {
    const value = parseDecimalBr(draft.metaPeso, 0);
    if (value < 30 || value > 250) return 'Informe a meta de peso entre 30 e 250 kg.';
  }
  return null;
}

function titleFor(step: StepId): string {
  switch (step) {
    case 'nome':
      return 'Vamos montar seu perfil';
    case 'sexo':
      return 'Sexo biológico';
    case 'idade':
      return 'Quantos anos você tem?';
    case 'altura':
      return 'Qual é a sua altura?';
    case 'peso':
      return 'Qual é o seu peso agora?';
    case 'corpo':
      return 'Qual é o seu tipo de corpo?';
    case 'objetivo':
      return 'Qual é o objetivo?';
    case 'atividade':
      return 'Como é a sua rotina?';
    case 'meta':
      return 'Qual peso você quer atingir?';
    case 'revisao':
      return 'Suas metas iniciais';
  }
}

function subtitleFor(step: StepId): string {
  switch (step) {
    case 'nome':
      return '';
    case 'sexo':
      return '';
    case 'idade':
      return '';
    case 'altura':
      return '';
    case 'peso':
      return '';
    case 'corpo':
      return '';
    case 'objetivo':
      return '';
    case 'atividade':
      return '';
    case 'meta':
      return '';
    case 'revisao':
      return 'Dá para ajustar depois.';
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgPrimary,
  },
  header: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandLogo: {
    width: 36,
    height: 24,
    resizeMode: 'contain',
  },
  brand: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 2,
  },
  progressLabel: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  track: {
    marginTop: 12,
    marginHorizontal: SPACING.lg,
    height: 3,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.border,
    overflow: 'hidden',
  },
  trackFill: {
    height: 3,
    backgroundColor: COLORS.white,
  },
  scroll: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 28,
    paddingBottom: 24,
  },
  title: {
    color: COLORS.white,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
    marginBottom: 22,
  },
  textInput: {
    backgroundColor: COLORS.inputBg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    color: COLORS.white,
    fontSize: 18,
    fontWeight: '600',
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  numberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  numberInput: {
    flex: 1,
    backgroundColor: COLORS.inputBg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    color: COLORS.white,
    fontSize: 28,
    fontWeight: '700',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  numberUnit: {
    color: COLORS.textSecondary,
    fontSize: 16,
    fontWeight: '700',
    width: 48,
  },
  choiceList: {
    gap: 8,
  },
  choice: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  choiceOn: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  choiceTitle: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '800',
  },
  choiceTitleOn: {
    color: COLORS.black,
  },
  choiceDetail: {
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: 3,
  },
  choiceDetailOn: {
    color: '#3F3F46',
  },
  reviewCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 12,
  },
  reviewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  reviewLabel: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  reviewValue: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '800',
  },
  reviewNote: {
    color: COLORS.textMuted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },
  errorText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 16,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: SPACING.lg,
    paddingTop: 8,
    paddingBottom: 12,
  },
  backSpacer: {
    width: 104,
  },
  backBtn: {
    width: 104,
    height: 52,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 15,
  },
  nextBtn: {
    flex: 1,
    height: 52,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextBtnText: {
    color: COLORS.black,
    fontWeight: '800',
    fontSize: 16,
  },
});
