import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { COLORS, RADIUS, SPACING } from '../theme/colors';
import {
  BioimpedanceRecord,
  BioStatusLabel,
  BleOffsetConfig,
  BleRawPacketLog,
  OkokMetricItem,
  RegisteredScale,
  UserProfile,
} from '../types/models';
import {
  addBioimpedanceRecord,
  clearRegisteredScale,
  clearAllBioimpedanceRecords,
  deleteBioimpedanceRecord,
  getBioimpedanceRecords,
  getUserProfile,
  saveRegisteredScale,
  updateBioimpedancePhoto,
  updateUserProfile,
} from '../database/db';
import {
  formatBleMac,
  okokBleScanner,
} from '../services/bleOkokService';
import { readLatestWeightFromHealthConnect } from '../services/healthConnectService';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUI } from '../context/UIContext';
import { useContentBottomPadding } from '../hooks/useContentBottomPadding';
import {
  calculateBodyComposition,
  formatDateTimeBr,
  formatIsoToBrShort,
  formatNumBr,
  getTodayIso,
  parseDecimalBr,
  shiftIsoDate,
} from '../utils/format';
import { buildOkok16MetricsReport } from '../utils/okokBioimpedance';
import {
  askProgressPhotoSource,
  captureProgressPhotoUri,
  persistProgressPhoto,
  pickProgressPhotoUri,
} from '../utils/progressPhoto';
import { DraggableOrderList } from '../components/DraggableOrderList';
import {
  applyOkokMetricPrefs,
  DEFAULT_OKOK_METRIC_ORDER,
  DEFAULT_OKOK_METRIC_PREFS,
  loadOkokMetricPrefs,
  OkokMetricPrefs,
  saveOkokMetricPrefs,
  stripMetricTitleNumber,
} from '../utils/okokMetricPrefs';

/**
 * Componente de Barra de Faixa em Escala P&B + Selo de Status ("Baixo", "Saudável", "Excelente", "Alto", "Obeso")
 */
const OkokMetricRangeCard: React.FC<{
  item: OkokMetricItem;
  expanded?: boolean;
  dragging?: boolean;
  onPress?: () => void;
  showDragHandle?: boolean;
}> = ({
  item,
  expanded = false,
  dragging = false,
  onPress,
  showDragHandle = false,
}) => {

  const span = Math.max(0.001, item.maxScale - item.minScale);
  const clampedPos = Math.max(
    0.02,
    Math.min(0.98, (item.numericValue - item.minScale) / span)
  );

  // Calcula larguras proporcionais de cada segmento
  const points = [item.minScale, ...item.thresholds, item.maxScale];
  const segments = item.segmentLabels.map((label, idx) => {
    const start = points[idx] ?? item.minScale;
    const end = points[idx + 1] ?? item.maxScale;
    const flexVal = Math.max(0.12, (end - start) / span);
    return { label, start, end, flexVal };
  });

  const segmentBgFor = (label: BioStatusLabel): string => {
    switch (label) {
      case 'Excelente':
        return '#E4E4E7';
      case 'Saudável':
        return '#A1A1AA';
      case 'Baixo':
        return '#3F3F46';
      case 'Alto':
        return '#52525B';
      case 'Obeso':
        return '#27272A';
    }
  };

  const badgeStyleFor = (status: BioStatusLabel) => {
    if (status === 'Excelente') {
      return {
        bg: COLORS.white,
        border: COLORS.white,
        text: COLORS.black,
      };
    }
    if (status === 'Saudável') {
      return {
        bg: '#D4D4D8',
        border: COLORS.white,
        text: COLORS.black,
      };
    }
    if (status === 'Obeso') {
      return {
        bg: COLORS.black,
        border: COLORS.white,
        text: COLORS.white,
      };
    }
    return {
      bg: COLORS.bgSecondary,
      border: COLORS.borderStrong,
      text: COLORS.white,
    };
  };

  const badgeColors = badgeStyleFor(item.status);

  const body = (
    <>
      <View style={styles.okokTopRow}>
        {showDragHandle ? (
          <View style={styles.metricDragHandle}>
            <Ionicons name="menu" size={18} color={COLORS.textMuted} />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.okokTitle} numberOfLines={1}>
            {stripMetricTitleNumber(item.titulo)}
          </Text>
          <View style={styles.okokValuesInline}>
            <Text style={styles.okokPrimaryVal}>{item.valorPrincipal}</Text>
            {!!item.valorSecundario && (
              <Text style={styles.okokSecondaryVal}>
                {item.valorSecundario}
              </Text>
            )}
          </View>
        </View>

        <View
          style={[
            styles.statusBadge,
            {
              backgroundColor: badgeColors.bg,
              borderColor: badgeColors.border,
            },
          ]}
        >
          <Text style={[styles.statusBadgeText, { color: badgeColors.text }]}>
            {item.status}
          </Text>
        </View>
      </View>

      <View style={styles.scaleWrapper}>
        <View style={styles.scaleSegmentsRow}>
          {segments.map((seg, idx) => (
            <View
              key={`${item.key}_seg_${idx}`}
              style={[
                styles.scaleSegment,
                {
                  flex: seg.flexVal,
                  backgroundColor: segmentBgFor(seg.label),
                },
              ]}
            />
          ))}
        </View>
        <View
          style={[
            styles.pointerMarker,
            { left: `${(clampedPos * 100).toFixed(1)}%` as any },
          ]}
        >
          <View style={styles.pointerDiamond} />
        </View>
      </View>

      {expanded && !dragging ? (
        <View style={styles.idealBox}>
          <Text style={styles.idealRangeText}>{item.faixaIdealTexto}</Text>
          <Text style={styles.explanationText}>{item.explicacao}</Text>
        </View>
      ) : null}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        style={[
          styles.okokMetricCard,
          dragging && styles.okokMetricCardDragging,
        ]}
        onPress={onPress}
      >
        {body}
      </Pressable>
    );
  }

  return (
    <View
      style={[
        styles.okokMetricCard,
        dragging && styles.okokMetricCardDragging,
      ]}
    >
      {body}
    </View>
  );
};

const METRIC_CARD_SLOT_H = 118;

export const ScaleBleScreen: React.FC<{ onDataChanged?: () => void }> = ({
  onDataChanged,
}) => {
  const { showToast, confirmAction } = useUI();
  const insets = useSafeAreaInsets();
  const contentBottomPad = useContentBottomPadding();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [records, setRecords] = useState<BioimpedanceRecord[]>([]);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  // Scanner BLE + balança cadastrada
  const [isScanning, setIsScanning] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [diagnosticOpen, setDiagnosticOpen] = useState(false);
  const [registeredScale, setRegisteredScale] = useState<RegisteredScale | null>(
    null
  );
  const [discoveredScales, setDiscoveredScales] = useState<
    { deviceId: string; deviceName: string; rssi: number }[]
  >([]);
  const [liveReading, setLiveReading] = useState<{
    weightKg: number;
    impedanceOhm: number | null;
    stabilized: boolean;
    deviceName: string;
    deviceId: string;
    rawHex: string;
    protocolName: string;
  } | null>(null);
  const [rawPackets, setRawPackets] = useState<BleRawPacketLog[]>([]);
  const autoSavedRef = useRef(false);
  const autoRegisterRef = useRef<{
    deviceId: string;
    deviceName: string;
    hits: number;
    done: boolean;
  } | null>(null);

  const [renameModalOpen, setRenameModalOpen] = useState(false);
  const [renameInput, setRenameInput] = useState('');
  const [metricPrefs, setMetricPrefs] = useState<OkokMetricPrefs>(
    DEFAULT_OKOK_METRIC_PREFS
  );
  const [metricsDragging, setMetricsDragging] = useState(false);
  const [organizeMode, setOrganizeMode] = useState(false);
  const [metricOrderVersion, setMetricOrderVersion] = useState(0);
  const [draftMetricOrder, setDraftMetricOrder] = useState<string[]>([]);
  const [expandedMetricKey, setExpandedMetricKey] = useState<string | null>(
    null
  );

  // Configuração de Offset BLE
  const [offsetModalOpen, setOffsetModalOpen] = useState(false);
  const [useCustomOffset, setUseCustomOffset] = useState(false);
  const [weightByteIdxInput, setWeightByteIdxInput] = useState('2');
  const [weightDivisorInput, setWeightDivisorInput] = useState('100');
  const [impByteIdxInput, setImpByteIdxInput] = useState('4');
  const [littleEndian, setLittleEndian] = useState(false);

  // Modal Lançamento Manual
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualWeight, setManualWeight] = useState('');
  const [manualBf, setManualBf] = useState('');
  const [manualImpedance, setManualImpedance] = useState('');
  const [manualPhotoUri, setManualPhotoUri] = useState<string | null>(null);
  const [photoPreviewUri, setPhotoPreviewUri] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [prof, bioList, prefs] = await Promise.all([
      getUserProfile(),
      getBioimpedanceRecords(120),
      loadOkokMetricPrefs(),
    ]);
    setProfile(prof);
    setRegisteredScale(prof.registeredScale);
    setMetricPrefs(prefs);
    setRecords(bioList);
    if (bioList.length > 0) {
      setSelectedRecordId((prev) =>
        prev && bioList.some((r) => r.id === prev) ? prev : bioList[0].id
      );
    }

    const cfg = prof.bleOffsetConfig;
    setUseCustomOffset(cfg.useCustomOffset);
    setWeightByteIdxInput(String(cfg.weightByteIndex));
    setWeightDivisorInput(String(cfg.weightDivisor));
    setImpByteIdxInput(String(cfg.impedanceByteIndex));
    setLittleEndian(cfg.littleEndian);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => {
      clearTimeout(timer);
      okokBleScanner.stopScan();
    };
  }, [loadData]);

  const persistReadingToBioHistory = useCallback(
    async (params: {
      pesoKg: number;
      impedanciaOhm: number | null;
      rawHex: string | null;
      origem: 'ble_okok' | 'health_connect' | 'manual';
      gorduraPctOverride?: number | null;
      fotoUri?: string | null;
    }) => {
      const prof = profile || (await getUserProfile());
      const comp = calculateBodyComposition({
        pesoKg: params.pesoKg,
        alturaCm: prof.alturaCm,
        idade: prof.idade,
        sexo: prof.sexo,
        impedanciaOhm: params.impedanciaOhm,
        gorduraPctOverride: params.gorduraPctOverride,
      });

      const saved = await addBioimpedanceRecord({
        dataHoraIso: new Date().toISOString(),
        dataIso: getTodayIso(),
        origem: params.origem,
        ...comp,
        pesoKg: Number(params.pesoKg.toFixed(2)),
        impedanciaOhm: params.impedanciaOhm,
        rawHex: params.rawHex,
        fotoUri: params.fotoUri ?? null,
      });

      setSelectedRecordId(saved.id);
      await loadData();
      onDataChanged?.();
      return saved;
    },
    [profile, loadData, onDataChanged]
  );

  const attachProgressPhotoToRecord = useCallback(
    async (recordId: string, sourceUri: string) => {
      const localUri = await persistProgressPhoto(sourceUri, recordId);
      await updateBioimpedancePhoto(recordId, localUri);
      await loadData();
      onDataChanged?.();
      showToast('Foto de progresso salva', undefined, 'success');
    },
    [loadData, onDataChanged, showToast]
  );

  /** Não bloqueia a balança com Alert — foto fica opcional no histórico. */
  const offerProgressPhotoAfterSave = useCallback(
    (_recordId: string) => {
      showToast(
        'Pesagem ok',
        'Quer foto de progresso? Toque na câmera no histórico.',
        'info'
      );
    },
    [showToast]
  );

  const handleAddPhotoToRecord = useCallback(
    (recordId: string) => {
      askProgressPhotoSource(
        () => {
          void (async () => {
            const uri = await captureProgressPhotoUri();
            if (uri) await attachProgressPhotoToRecord(recordId, uri);
          })();
        },
        () => {
          void (async () => {
            const uri = await pickProgressPhotoUri();
            if (uri) await attachProgressPhotoToRecord(recordId, uri);
          })();
        }
      );
    },
    [attachProgressPhotoToRecord]
  );

  const handleStartWeighing = async (diagMode = diagnosticOpen) => {
    const prof = profile || (await getUserProfile());
    const savedScale = prof.registeredScale || registeredScale;

    if (!savedScale && !diagMode) {
      showToast(
        'Cadastre sua balança',
        'Toque em “Cadastrar balança” e escolha a sua na lista.',
        'info'
      );
      return;
    }

    autoSavedRef.current = false;
    setLiveReading(null);
    setIsRegistering(false);
    setIsScanning(true);
    setMetricsDragging(false);
    setOrganizeMode(false);

    try {
      await okokBleScanner.startPassiveScan({
        diagnosticMode: diagMode,
        offsetConfig: prof.bleOffsetConfig,
        preferredDeviceId: diagMode ? null : savedScale?.deviceId,
        preferredDeviceName: diagMode ? null : savedScale?.deviceName,
        onLiveWeight: async (reading) => {
          setLiveReading(reading);
          if (reading.stabilized && !autoSavedRef.current) {
            autoSavedRef.current = true;
            okokBleScanner.stopScan();
            setIsScanning(false);

            try {
              const saved = await persistReadingToBioHistory({
                pesoKg: reading.weightKg,
                impedanciaOhm: reading.impedanceOhm,
                rawHex: reading.rawHex,
                origem: 'ble_okok',
              });

              showToast(
                `Pesagem salva: ${formatNumBr(saved.pesoKg, 2)} kg`,
                `Gordura ${formatNumBr(saved.gorduraPct, 1)}% · Músculo ${formatNumBr(
                  saved.massaMuscularEsqueleticaKg || 0,
                  1
                )} kg`,
                'success'
              );
              // Delay curto para não travar o fluxo BLE com UI
              setTimeout(() => offerProgressPhotoAfterSave(saved.id), 400);
            } catch (e: any) {
              setIsScanning(false);
              showToast(
                'Falha ao salvar pesagem',
                e?.message || 'Tente de novo.',
                'error'
              );
            }
          }
        },
        onRawPacket: (pkt) => {
          setRawPackets((prev) => [pkt, ...prev].slice(0, 35));
        },
        onError: (errMsg) => {
          setIsScanning(false);
          showToast('Bluetooth', errMsg, 'error');
        },
      });
    } catch (e: any) {
      setIsScanning(false);
      showToast(
        'Bluetooth',
        e?.message || 'Não foi possível iniciar a leitura.',
        'error'
      );
    }
  };

  const handleSelectScale = useCallback(
    async (
      device: { deviceId: string; deviceName: string },
      opts?: { auto?: boolean }
    ) => {
      if (autoRegisterRef.current?.done) return;
      autoRegisterRef.current = {
        deviceId: device.deviceId,
        deviceName: device.deviceName,
        hits: autoRegisterRef.current?.hits || 0,
        done: true,
      };
      okokBleScanner.stopScan();
      setIsScanning(false);
      setIsRegistering(false);
      const next = await saveRegisteredScale(device);
      setRegisteredScale(next.registeredScale);
      setProfile(next);
      setDiscoveredScales([]);
      showToast(
        opts?.auto ? 'Balança detectada' : 'Balança cadastrada',
        `${device.deviceName || 'Minha balança'} · MAC ${formatBleMac(
          device.deviceId
        )}`,
        'success'
      );
    },
    [showToast]
  );

  const handleOpenRenameScale = () => {
    if (!registeredScale) return;
    setRenameInput(registeredScale.deviceName);
    setRenameModalOpen(true);
  };

  const handleSaveRenameScale = async () => {
    if (!registeredScale) return;
    const name = renameInput.trim() || 'Minha balança';
    const next = await saveRegisteredScale({
      deviceId: registeredScale.deviceId,
      deviceName: name,
    });
    setRegisteredScale(next.registeredScale);
    setProfile(next);
    setRenameModalOpen(false);
    showToast('Nome atualizado', name, 'success');
  };

  const handleStartRegisterScale = async () => {
    const prof = profile || (await getUserProfile());
    setDiscoveredScales([]);
    setIsRegistering(true);
    setIsScanning(true);
    setLiveReading(null);
    autoRegisterRef.current = null;

    await okokBleScanner.startPassiveScan({
      diagnosticMode: false,
      discoveryMode: true,
      offsetConfig: prof.bleOffsetConfig,
      preferredDeviceId: null,
      onDeviceFound: (device) => {
        setDiscoveredScales((prev) => {
          const next = prev.some((d) => d.deviceId === device.deviceId)
            ? prev.map((d) =>
                d.deviceId === device.deviceId
                  ? { ...d, rssi: device.rssi, deviceName: device.deviceName }
                  : d
              )
            : [...prev, device];
          return next.sort((a, b) => b.rssi - a.rssi).slice(0, 8);
        });
      },
      onLiveWeight: (reading) => {
        setLiveReading(reading);
        if (autoRegisterRef.current?.done) return;
        if (reading.weightKg < 15 || reading.weightKg > 250) return;

        autoRegisterRef.current = {
          deviceId: reading.deviceId,
          deviceName: reading.deviceName,
          hits: (autoRegisterRef.current?.deviceId === reading.deviceId
            ? autoRegisterRef.current.hits
            : 0) + 1,
          done: false,
        };

        setDiscoveredScales((prev) => {
          if (prev.some((d) => d.deviceId === reading.deviceId)) return prev;
          return [
            {
              deviceId: reading.deviceId,
              deviceName: reading.deviceName,
              rssi: -50,
            },
            ...prev,
          ];
        });

        // Só cadastra sozinho quando o peso TOTAL estabilizou
        if (reading.stabilized) {
          void handleSelectScale(
            {
              deviceId: reading.deviceId,
              deviceName: reading.deviceName,
            },
            { auto: true }
          );
        }
      },
      onRawPacket: () => {},
      onError: (errMsg) => {
        setIsScanning(false);
        setIsRegistering(false);
        showToast('Bluetooth', errMsg, 'error');
      },
    });
  };

  const handleForgetScale = () => {
    confirmAction({
      title: 'Remover balança?',
      message: 'Você vai precisar cadastrar de novo para pesar pelo Bluetooth.',
      confirmLabel: 'Remover',
      destructive: true,
      onConfirm: async () => {
        const next = await clearRegisteredScale();
        setRegisteredScale(null);
        setProfile(next);
        showToast('Balança removida', undefined, 'info');
      },
    });
  };

  const handleStopWeighing = () => {
    okokBleScanner.stopScan();
    setIsScanning(false);
    setIsRegistering(false);
  };

  const handleImportFromHealthConnect = async () => {
    try {
      const latest = await readLatestWeightFromHealthConnect();
      if (!latest) {
        showToast(
          'Nenhum peso encontrado no Health Connect',
          'Verifique as permissões ou registre um peso no Samsung Health.',
          'info'
        );
        return;
      }
      const saved = await persistReadingToBioHistory({
        pesoKg: latest.pesoKg,
        impedanciaOhm: null,
        rawHex: null,
        origem: 'health_connect',
      });
      showToast(
        `Peso importado + 16 métricas calculadas!`,
        `${formatNumBr(saved.pesoKg, 2)} kg • IMC ${formatNumBr(saved.imc, 1)}`,
        'success'
      );
      offerProgressPhotoAfterSave(saved.id);
    } catch (e: any) {
      showToast(
        'Não foi possível ler do Health Connect',
        e?.message || 'Use o lançamento manual ou instale o APK nativo.',
        'error'
      );
    }
  };

  const handleSaveManualEntry = async () => {
    const peso = parseDecimalBr(manualWeight, 0);
    if (peso < 25 || peso > 300) {
      showToast('Informe um peso válido entre 25 kg e 300 kg', undefined, 'error');
      return;
    }
    const bf = manualBf.trim() ? parseDecimalBr(manualBf, 0) : null;
    const imp = manualImpedance.trim()
      ? Math.round(parseDecimalBr(manualImpedance, 0))
      : null;

    let fotoUri: string | null = null;
    if (manualPhotoUri) {
      // id ainda não existe — grava temp e atualiza após insert
      fotoUri = manualPhotoUri;
    }

    const saved = await persistReadingToBioHistory({
      pesoKg: peso,
      impedanciaOhm: imp && imp >= 120 ? imp : null,
      gorduraPctOverride: bf && bf > 2 && bf < 65 ? bf : null,
      rawHex: null,
      origem: 'manual',
      fotoUri: null,
    });

    if (fotoUri) {
      await attachProgressPhotoToRecord(saved.id, fotoUri);
    }

    setManualModalOpen(false);
    setManualWeight('');
    setManualBf('');
    setManualImpedance('');
    setManualPhotoUri(null);
    showToast(
      'Análise de 16 métricas gerada!',
      `${formatNumBr(saved.pesoKg, 2)} kg • BF ${formatNumBr(
        saved.gorduraPct,
        1
      )}% • Idade Metab. ${saved.idadeMetabolica || profile?.idade} anos`,
      'success'
    );
  };

  const handleSaveBleOffsetConfig = async () => {
    if (!profile) return;
    const nextCfg: BleOffsetConfig = {
      useCustomOffset,
      weightByteIndex: Math.max(
        0,
        Math.round(parseDecimalBr(weightByteIdxInput, 2))
      ),
      weightDivisor: Math.max(1, parseDecimalBr(weightDivisorInput, 100)),
      impedanceByteIndex: Math.round(parseDecimalBr(impByteIdxInput, 4)),
      littleEndian,
    };
    await updateUserProfile({ ...profile, bleOffsetConfig: nextCfg });
    await loadData();
    setOffsetModalOpen(false);
    showToast('Configuração de Offset BLE salva!', undefined, 'success');
  };

  const latestBio = records[0] || null;
  const previousBio = records[1] || null;
  const inspectedBio =
    records.find((r) => r.id === selectedRecordId) || latestBio;

  // Comparativos Automáticos do Topo (Diferença vs Última, Melhor 30 dias, Falta X kg p/ Meta)
  const topComparison = useMemo(() => {
    if (!profile || !latestBio) {
      return null;
    }

    // 1. Diferença vs. Última Pesagem
    let diffWeightText = '1ª pesagem';
    let diffSubText = 'Sem anterior';
    if (previousBio) {
      const dw = latestBio.pesoKg - previousBio.pesoKg;
      const dbf = latestBio.gorduraPct - previousBio.gorduraPct;
      const signW = dw > 0 ? '+' : '';
      const signBf = dbf > 0 ? '+' : '';
      diffWeightText = `${signW}${formatNumBr(dw, 2)} kg`;
      diffSubText = `${signBf}${formatNumBr(dbf, 1)}% BF vs. ${formatIsoToBrShort(
        previousBio.dataIso
      )}`;
    }

    // 2. Melhor Peso dos Últimos 30 Dias
    const cutoff30Iso = shiftIsoDate(getTodayIso(), -30);
    const last30 = records.filter((r) => r.dataIso >= cutoff30Iso);
    const pool = last30.length > 0 ? last30 : [latestBio];

    // Melhor peso = o mais próximo da meta (ou menor peso se meta <= peso inicial)
    const bestRecord = pool.reduce((best, cur) => {
      const distCur = Math.abs(cur.pesoKg - profile.metaPesoKg);
      const distBest = Math.abs(best.pesoKg - profile.metaPesoKg);
      return distCur < distBest ? cur : best;
    }, pool[0]);

    // 3. Falta X kg para a Meta
    const remainingToGoal = latestBio.pesoKg - profile.metaPesoKg;
    let goalHeadline = 'Meta atingida!';
    let goalSub = `Alvo: ${formatNumBr(profile.metaPesoKg, 1)} kg`;
    if (Math.abs(remainingToGoal) >= 0.1) {
      if (remainingToGoal > 0) {
        goalHeadline = `-${formatNumBr(remainingToGoal, 2)} kg`;
        goalSub = `Faltam p/ ${formatNumBr(profile.metaPesoKg, 1)} kg`;
      } else {
        goalHeadline = `+${formatNumBr(Math.abs(remainingToGoal), 2)} kg`;
        goalSub = `Faltam p/ ${formatNumBr(profile.metaPesoKg, 1)} kg`;
      }
    }

    return {
      diffWeightText,
      diffSubText,
      best30WeightText: `${formatNumBr(bestRecord.pesoKg, 2)} kg`,
      best30DateText: `Em ${formatIsoToBrShort(bestRecord.dataIso)}`,
      goalHeadline,
      goalSub,
    };
  }, [profile, latestBio, previousBio, records]);

  // Relatório completo de 16 métricas OKOK para o registro inspecionado
  const okokReport = useMemo(() => {
    if (!profile || !inspectedBio) return null;
    return buildOkok16MetricsReport(inspectedBio, profile);
  }, [profile, inspectedBio]);

  const visibleOkokMetrics = useMemo(() => {
    if (!okokReport) return [];
    return applyOkokMetricPrefs(okokReport.metrics, metricPrefs);
  }, [okokReport, metricPrefs]);

  const organizeMetrics = useMemo(() => {
    if (!okokReport) return [];
    if (!organizeMode || draftMetricOrder.length === 0) {
      return visibleOkokMetrics;
    }
    return applyOkokMetricPrefs(okokReport.metrics, {
      order: draftMetricOrder,
      hidden: [],
    });
  }, [okokReport, organizeMode, draftMetricOrder, visibleOkokMetrics]);

  const metricDragItems = useMemo(
    () =>
      organizeMetrics.map((m) => ({
        key: m.key,
        label: stripMetricTitleNumber(m.titulo),
      })),
    [organizeMetrics]
  );

  const metricByKey = useMemo(() => {
    const map = new Map<string, OkokMetricItem>();
    for (const m of organizeMetrics) map.set(m.key, m);
    return map;
  }, [organizeMetrics]);

  const handleMetricPress = useCallback((key: string) => {
    if (organizeMode) return;
    setExpandedMetricKey((prev) => (prev === key ? null : key));
  }, [organizeMode]);

  const toggleOrganizeMode = useCallback(() => {
    if (organizeMode) {
      // Sai do modo: persiste a ordem do rascunho
      const next = {
        order: draftMetricOrder.length
          ? draftMetricOrder
          : metricPrefs.order,
        hidden: [] as string[],
      };
      setMetricPrefs(next);
      void saveOkokMetricPrefs(next);
      setOrganizeMode(false);
      setMetricsDragging(false);
      showToast('Ordem das métricas salva', undefined, 'success');
      return;
    }
    setDraftMetricOrder([...metricPrefs.order]);
    setExpandedMetricKey(null);
    setMetricsDragging(false);
    setOrganizeMode(true);
  }, [organizeMode, draftMetricOrder, metricPrefs.order, showToast]);

  const applyDefaultMetricOrder = useCallback(() => {
    const nextOrder = [...DEFAULT_OKOK_METRIC_ORDER];
    if (organizeMode) {
      setDraftMetricOrder(nextOrder);
      setMetricOrderVersion((version) => version + 1);
      showToast('Ordem padrão', 'Toque em Pronto para salvar', 'info');
      return;
    }
    const next = { order: nextOrder, hidden: [] as string[] };
    setMetricPrefs(next);
    setDraftMetricOrder(nextOrder);
    void saveOkokMetricPrefs(next);
    showToast('Ordem padrão aplicada', undefined, 'success');
  }, [organizeMode, showToast]);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: contentBottomPad },
        ]}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!metricsDragging}
      >
        {/* ==================== TOPO: COMPARATIVO AUTOMÁTICO ==================== */}
        <View style={styles.topCompareStrip}>
          <View style={styles.compareCell}>
            <Text style={styles.compareLabel}>ÚLTIMA</Text>
            <Text style={styles.compareValue}>
              {topComparison ? topComparison.diffWeightText : '—'}
            </Text>
          </View>

          <View style={styles.compareCell}>
            <Text style={styles.compareLabel}>MELHOR 30D</Text>
            <Text style={styles.compareValue}>
              {topComparison ? topComparison.best30WeightText : '—'}
            </Text>
          </View>

          <View style={[styles.compareCell, styles.compareCellHighlight]}>
            <Text style={[styles.compareLabel, { color: '#27272A' }]}>META</Text>
            <Text style={[styles.compareValue, { color: COLORS.black }]}>
              {topComparison
                ? topComparison.goalHeadline
                : profile
                ? `${formatNumBr(profile.metaPesoKg, 1)} kg`
                : '—'}
            </Text>
          </View>
        </View>

        {/* ==================== CARD SCANNER BLE OKOK ==================== */}
        <View style={styles.scaleHeroCard}>
          <View style={styles.heroTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>Peso</Text>
            </View>
            <View
              style={[
                styles.statusDotPill,
                isScanning && styles.statusDotPillActive,
              ]}
            >
              <Text
                style={[
                  styles.statusDotText,
                  isScanning && { color: COLORS.black },
                ]}
              >
                {isScanning ? 'LENDO' : 'OK'}
              </Text>
            </View>
          </View>

          <View style={styles.weightDisplayBox}>
            <Text style={styles.bigWeightNumber}>
              {liveReading
                ? formatNumBr(liveReading.weightKg, 2)
                : inspectedBio
                ? formatNumBr(inspectedBio.pesoKg, 2)
                : '00,00'}
              <Text style={styles.bigWeightUnit}> kg</Text>
            </Text>

            <Text style={styles.weightSubStatus}>
              {isRegistering
                ? liveReading
                  ? liveReading.stabilized
                    ? 'Cadastrando…'
                    : 'Fique parado…'
                  : 'Suba e fique parado'
                : isScanning
                ? liveReading
                  ? liveReading.stabilized
                    ? 'Peso estável'
                    : 'Fique parado…'
                  : 'Suba na balança'
                : inspectedBio
                ? formatDateTimeBr(inspectedBio.dataHoraIso)
                : registeredScale
                  ? 'Toque em Pesar'
                  : 'Cadastre a balança'}
            </Text>

            {liveReading && !liveReading.stabilized && isScanning && !isRegistering && (
              <Pressable
                style={styles.captureNowBtn}
                onPress={async () => {
                  handleStopWeighing();
                  const saved = await persistReadingToBioHistory({
                    pesoKg: liveReading.weightKg,
                    impedanciaOhm: liveReading.impedanceOhm,
                    rawHex: liveReading.rawHex,
                    origem: 'ble_okok',
                  });
                  showToast(
                    'Leitura capturada + 16 métricas calculadas!',
                    undefined,
                    'success'
                  );
                  offerProgressPhotoAfterSave(saved.id);
                }}
              >
                <Text style={styles.captureNowBtnText}>
                  Salvar {formatNumBr(liveReading.weightKg, 1)} kg
                </Text>
              </Pressable>
            )}
          </View>

          <View style={styles.scaleRegistryCard}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.scaleRegistryLabel}>Sua balança</Text>
              <Text style={styles.scaleRegistryName} numberOfLines={1}>
                {registeredScale
                  ? registeredScale.deviceName
                  : 'Nenhuma cadastrada'}
              </Text>
              {registeredScale ? (
                <Text style={styles.scaleRegistryMac} numberOfLines={1}>
                  MAC {formatBleMac(registeredScale.deviceId)}
                </Text>
              ) : null}
            </View>
            {registeredScale ? (
              <View style={styles.scaleRegistryActions}>
                <Pressable
                  style={styles.scaleRegistryAction}
                  onPress={handleOpenRenameScale}
                >
                  <Text style={styles.scaleRegistryActionText}>Nome</Text>
                </Pressable>
                <Pressable
                  style={styles.scaleRegistryAction}
                  onPress={handleForgetScale}
                >
                  <Text style={styles.scaleRegistryActionText}>Trocar</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                style={styles.scaleRegistryActionPrimary}
                onPress={handleStartRegisterScale}
                disabled={isScanning}
              >
                <Text style={styles.scaleRegistryActionPrimaryText}>
                  Cadastrar
                </Text>
              </Pressable>
            )}
          </View>

          {isRegistering && (
            <View style={styles.discoveryBox}>
              <Text style={styles.discoveryTitle}>
                {discoveredScales.length === 0
                  ? 'Suba e fique parado'
                  : liveReading && !liveReading.stabilized
                    ? 'Estabilizando…'
                    : 'Toque para confirmar'}
              </Text>
              {discoveredScales.map((d) => (
                <Pressable
                  key={d.deviceId}
                  style={styles.discoveryRow}
                  onPress={() => handleSelectScale(d)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.discoveryName}>{d.deviceName}</Text>
                    <Text style={styles.discoveryMeta}>
                      MAC {formatBleMac(d.deviceId)} · {d.rssi} dBm
                    </Text>
                  </View>
                  <Ionicons name="checkmark-circle" size={20} color={COLORS.white} />
                </Pressable>
              ))}
            </View>
          )}

          {!isScanning ? (
            <Pressable
              style={styles.weighNowBtn}
              onPress={() => handleStartWeighing(diagnosticOpen)}
            >
              <Ionicons name="bluetooth" size={19} color={COLORS.black} />
              <Text style={styles.weighNowBtnText}>
                {registeredScale ? 'Pesar' : 'Cadastre a balança'}
              </Text>
            </Pressable>
          ) : (
            <Pressable style={styles.stopScanBtn} onPress={handleStopWeighing}>
              <Ionicons name="stop-circle-outline" size={19} color={COLORS.white} />
              <Text style={styles.stopScanBtnText}>
                {isRegistering ? 'Cancelar' : 'Parar'}
              </Text>
            </Pressable>
          )}

          <View style={styles.fallbackBtnsRow}>
            <Pressable
              style={styles.secondaryBtn}
              onPress={handleImportFromHealthConnect}
            >
              <Ionicons name="sync-outline" size={15} color={COLORS.white} />
              <Text style={styles.secondaryBtnText}>Samsung Health</Text>
            </Pressable>

            <Pressable
              style={styles.secondaryBtn}
              onPress={() => setManualModalOpen(true)}
            >
              <Ionicons name="create-outline" size={15} color={COLORS.white} />
              <Text style={styles.secondaryBtnText}>Digitar peso</Text>
            </Pressable>
          </View>

          {!registeredScale && !isScanning ? (
            <Pressable
              style={styles.diagToggleBtn}
              onPress={handleStartRegisterScale}
            >
              <Ionicons name="add-circle-outline" size={15} color={COLORS.white} />
              <Text style={styles.diagToggleText}>Cadastrar balança</Text>
            </Pressable>
          ) : null}

          <Pressable
            style={[
              styles.diagToggleBtn,
              diagnosticOpen && styles.diagToggleBtnActive,
            ]}
            onPress={() => {
              const next = !diagnosticOpen;
              setDiagnosticOpen(next);
              if (isScanning && !isRegistering) {
                handleStartWeighing(next);
              }
            }}
          >
            <Ionicons
              name="construct-outline"
              size={15}
              color={diagnosticOpen ? COLORS.black : COLORS.textSecondary}
            />
            <Text
              style={[
                styles.diagToggleText,
                diagnosticOpen && { color: COLORS.black, fontWeight: '800' },
              ]}
            >
              Ajuste
            </Text>
          </Pressable>
        </View>

        {/* PAINEL DE DIAGNÓSTICO BLE EM TEMPO REAL */}
        {diagnosticOpen && (
          <View style={styles.diagPanel}>
            <View style={styles.diagHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Sinal BLE</Text>
              </View>
              <Pressable
                style={styles.offsetBtn}
                onPress={() => setOffsetModalOpen(true)}
              >
                <Ionicons name="construct-outline" size={14} color={COLORS.black} />
                <Text style={styles.offsetBtnText}>Offset</Text>
              </Pressable>
            </View>

            <View style={styles.diagActionsStrip}>
              <Text style={styles.microUpper}>
                PACOTES CAPTURADOS: {rawPackets.length}
              </Text>
              <Pressable onPress={() => setRawPackets([])}>
                <Text style={styles.clearLogsText}>Limpar</Text>
              </Pressable>
            </View>

            {rawPackets.length === 0 ? (
              <Text style={styles.emptyDiagText}>
                Toque em &quot;Pesar Agora&quot; e suba na balança para inspecionar os bytes HEX recebidos.
              </Text>
            ) : (
              rawPackets.slice(0, 10).map((pkt, i) => {
                const hexTokens =
                  pkt.manufacturerHex !== '—'
                    ? pkt.manufacturerHex.split(' ')
                    : [];
                return (
                  <View key={`${pkt.timestamp}_${i}`} style={styles.rawPacketBox}>
                    <View style={styles.rawPacketTop}>
                      <Text style={styles.rawDeviceName}>
                        {pkt.deviceName} ({pkt.rssi} dBm)
                      </Text>
                      <Text style={styles.rawTimestamp}>{pkt.timestamp}</Text>
                    </View>
                    <Text style={styles.rawMacText}>MAC: {pkt.deviceId}</Text>

                    {hexTokens.length > 0 ? (
                      <View style={styles.hexGrid}>
                        {hexTokens.map((byteHex, bIdx) => (
                          <View key={bIdx} style={styles.hexCell}>
                            <Text style={styles.hexIdx}>
                              {String(bIdx).padStart(2, '0')}
                            </Text>
                            <Text style={styles.hexVal}>{byteHex}</Text>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <Text style={styles.rawMacText}>
                        ServiceData: {pkt.serviceDataHex}
                      </Text>
                    )}

                    <Text style={styles.rawParsedLine}>
                      Protocolo: {pkt.protocolDetected}
                      {pkt.parsedWeightKg !== null
                        ? ` • Peso: ${formatNumBr(pkt.parsedWeightKg, 2)} kg`
                        : ''}
                      {pkt.parsedImpedanceOhm !== null
                        ? ` • Imp: ${pkt.parsedImpedanceOhm} Ω`
                        : ''}
                    </Text>
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* ==================== MÉTRICAS OKOK ==================== */}
        {okokReport && profile && inspectedBio && metricDragItems.length > 0 ? (
          <View style={styles.reportSection}>
            <View style={styles.organizeBar}>
              <Pressable
                style={[
                  styles.organizeMetricsBtn,
                  organizeMode && styles.organizeMetricsBtnActive,
                ]}
                onPress={toggleOrganizeMode}
              >
                <Ionicons
                  name={organizeMode ? 'checkmark' : 'swap-vertical'}
                  size={16}
                  color={organizeMode ? COLORS.black : COLORS.white}
                />
                <Text
                  style={[
                    styles.organizeMetricsBtnText,
                    organizeMode && styles.organizeMetricsBtnTextActive,
                  ]}
                >
                  {organizeMode ? 'Pronto' : 'Organizar'}
                </Text>
              </Pressable>
              <Pressable
                style={styles.organizeMetricsBtn}
                onPress={applyDefaultMetricOrder}
              >
                <Ionicons name="refresh" size={16} color={COLORS.white} />
                <Text style={styles.organizeMetricsBtnText}>Padrão</Text>
              </Pressable>
              {organizeMode ? (
                <Text style={styles.metricReorderHint}>
                  Arraste os cards para mudar a ordem
                </Text>
              ) : null}
            </View>

            {organizeMode ? (
              <DraggableOrderList
                key={metricOrderVersion}
                items={metricDragItems}
                itemHeight={METRIC_CARD_SLOT_H}
                reorderEnabled
                onDraggingChange={setMetricsDragging}
                onOrderChange={setDraftMetricOrder}
                renderItem={({ itemKey, dragging }) => {
                  const item = metricByKey.get(itemKey);
                  if (!item) return null;
                  return (
                    <OkokMetricRangeCard
                      item={item}
                      dragging={dragging}
                      showDragHandle
                    />
                  );
                }}
              />
            ) : (
              visibleOkokMetrics.map((m) => (
                <OkokMetricRangeCard
                  key={m.key}
                  item={m}
                  expanded={expandedMetricKey === m.key}
                  onPress={() => handleMetricPress(m.key)}
                />
              ))
            )}
          </View>
        ) : null}

        {/* ==================== HISTÓRICO DE PESAGENS ==================== */}
        <View style={styles.historyHeaderRow}>
          <Text style={[styles.sectionHeaderTitle, { marginTop: 0 }]}>
            Histórico ({records.length})
          </Text>
          {records.length > 0 ? (
            <Pressable
              style={styles.clearHistoryBtn}
              onPress={() =>
                confirmAction({
                  title: 'Limpar pesagens?',
                  message:
                    'Apaga todo o histórico de peso e bioimpedância. Não dá para desfazer.',
                  confirmLabel: 'Limpar tudo',
                  destructive: true,
                  onConfirm: async () => {
                    await clearAllBioimpedanceRecords();
                    setSelectedRecordId(null);
                    setLiveReading(null);
                    await loadData();
                    onDataChanged?.();
                    showToast('Histórico de pesagem limpo', undefined, 'info');
                  },
                })
              }
            >
              <Ionicons name="trash-outline" size={14} color={COLORS.danger} />
              <Text style={styles.clearHistoryBtnText}>Limpar</Text>
            </Pressable>
          ) : null}
        </View>

        {records.map((rec) => {
          const originLabel =
            rec.origem === 'ble_okok'
              ? 'Balança'
              : rec.origem === 'health_connect'
              ? 'Samsung'
              : 'Manual';
          const isInspected = inspectedBio?.id === rec.id;

          return (
            <Pressable
              key={rec.id}
              style={[
                styles.card,
                isInspected && { borderColor: COLORS.white, borderWidth: 1.5 },
              ]}
              onPress={() => setSelectedRecordId(rec.id)}
            >
              <View style={styles.histHeaderRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={styles.histWeight}>
                      {formatNumBr(rec.pesoKg, 2)} kg
                    </Text>
                    {isInspected && (
                      <View style={styles.viewingPill}>
                        <Text style={styles.viewingPillText}>ATUAL</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.cardSubtitle}>
                    {formatDateTimeBr(rec.dataHoraIso)}
                  </Text>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {rec.fotoUri ? (
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation?.();
                        setPhotoPreviewUri(rec.fotoUri!);
                      }}
                    >
                      <Image
                        source={{ uri: rec.fotoUri }}
                        style={styles.histPhotoThumb}
                      />
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation?.();
                        handleAddPhotoToRecord(rec.id);
                      }}
                      hitSlop={8}
                      accessibilityLabel="Adicionar foto de progresso"
                    >
                      <Ionicons
                        name="camera-outline"
                        size={18}
                        color={COLORS.white}
                      />
                    </Pressable>
                  )}
                  <View style={styles.originBadge}>
                    <Text style={styles.originBadgeText}>{originLabel}</Text>
                  </View>
                  <Pressable
                    onPress={() =>
                      confirmAction({
                        title: 'Apagar Pesagem?',
                        message: `Excluir o registro de ${formatNumBr(
                          rec.pesoKg,
                          2
                        )} kg?`,
                        confirmLabel: 'Excluir',
                        destructive: true,
                        onConfirm: async () => {
                          await deleteBioimpedanceRecord(rec.id);
                          await loadData();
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
                </View>
              </View>

              <View style={styles.histCompactGrid}>
                <Text style={styles.histItem}>
                  BF: <Text style={styles.histStrong}>{formatNumBr(rec.gorduraPct, 1)}%</Text>
                </Text>
                <Text style={styles.histItem}>
                  SMM:{' '}
                  <Text style={styles.histStrong}>
                    {rec.massaMuscularEsqueleticaKg
                      ? `${formatNumBr(rec.massaMuscularEsqueleticaKg, 1)}kg`
                      : `${formatNumBr(rec.massaMuscularKg * 0.6, 1)}kg`}
                  </Text>
                </Text>
                <Text style={styles.histItem}>
                  LBM:{' '}
                  <Text style={styles.histStrong}>
                    {formatNumBr(rec.massaMagraKg, 1)}kg
                  </Text>
                </Text>
                <Text style={styles.histItem}>
                  Água: <Text style={styles.histStrong}>{formatNumBr(rec.aguaPct, 1)}%</Text>
                </Text>
                <Text style={styles.histItem}>
                  Visceral: <Text style={styles.histStrong}>{rec.gorduraVisceral}</Text>
                </Text>
                <Text style={styles.histItem}>
                  TMB: <Text style={styles.histStrong}>{rec.tmbKcal} kcal</Text>
                </Text>
              </View>

              {!!rec.rawHex && (
                <Text style={styles.savedHexNote} numberOfLines={1}>
                  HEX: {rec.rawHex}
                </Text>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      <Modal
        visible={!!photoPreviewUri}
        transparent
        animationType="fade"
        onRequestClose={() => setPhotoPreviewUri(null)}
      >
        <Pressable
          style={styles.photoPreviewOverlay}
          onPress={() => setPhotoPreviewUri(null)}
        >
          {photoPreviewUri ? (
            <Image
              source={{ uri: photoPreviewUri }}
              style={styles.photoPreviewImage}
              resizeMode="contain"
            />
          ) : null}
          <Text style={styles.photoPreviewHint}>Toque para fechar</Text>
        </Pressable>
      </Modal>

      {/* ==================== MODAL: RENOMEAR BALANÇA ==================== */}
      <Modal
        visible={renameModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setRenameModalOpen(false)}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 16) + 16 },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Nome da balança</Text>
              <Pressable onPress={() => setRenameModalOpen(false)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            {registeredScale ? (
              <Text style={styles.scaleRegistryMac}>
                MAC {formatBleMac(registeredScale.deviceId)}
              </Text>
            ) : null}

            <Text style={styles.inputLabel}>Como você quer chamar</Text>
            <TextInput
              style={styles.textInput}
              placeholder="Ex: Balança do quarto"
              placeholderTextColor={COLORS.textMuted}
              value={renameInput}
              onChangeText={setRenameInput}
              autoFocus
              maxLength={40}
            />

            <Pressable style={styles.weighNowBtn} onPress={handleSaveRenameScale}>
              <Text style={styles.weighNowBtnText}>Salvar nome</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ==================== MODAL: ENTRADA MANUAL ==================== */}
      <Modal
        visible={manualModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setManualModalOpen(false)}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 16) + 16 },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Digitar peso</Text>
              <Pressable onPress={() => setManualModalOpen(false)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <Text style={styles.inputLabel}>Peso (kg) *</Text>
            <TextInput
              style={styles.textInput}
              keyboardType="decimal-pad"
              placeholder="Ex: 79,4"
              placeholderTextColor={COLORS.textMuted}
              value={manualWeight}
              onChangeText={setManualWeight}
            />

            <Text style={styles.inputLabel}>
              Impedância (opcional, se a balança mostrar)
            </Text>
            <TextInput
              style={styles.textInput}
              keyboardType="number-pad"
              placeholder="Ex: 485"
              placeholderTextColor={COLORS.textMuted}
              value={manualImpedance}
              onChangeText={setManualImpedance}
            />

            <Text style={styles.inputLabel}>% gordura (opcional)</Text>
            <TextInput
              style={styles.textInput}
              keyboardType="decimal-pad"
              placeholder="Ex: 15,2"
              placeholderTextColor={COLORS.textMuted}
              value={manualBf}
              onChangeText={setManualBf}
            />

            <Text style={styles.inputLabel}>Foto de progresso (opcional)</Text>
            {manualPhotoUri ? (
              <View style={styles.manualPhotoRow}>
                <Pressable onPress={() => setPhotoPreviewUri(manualPhotoUri)}>
                  <Image
                    source={{ uri: manualPhotoUri }}
                    style={styles.manualPhotoThumb}
                  />
                </Pressable>
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => setManualPhotoUri(null)}
                >
                  <Ionicons name="trash-outline" size={15} color={COLORS.danger} />
                  <Text style={styles.secondaryBtnText}>Remover</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                style={styles.secondaryBtn}
                onPress={() =>
                  askProgressPhotoSource(
                    () => {
                      void (async () => {
                        const uri = await captureProgressPhotoUri();
                        if (uri) setManualPhotoUri(uri);
                      })();
                    },
                    () => {
                      void (async () => {
                        const uri = await pickProgressPhotoUri();
                        if (uri) setManualPhotoUri(uri);
                      })();
                    }
                  )
                }
              >
                <Ionicons name="camera-outline" size={15} color={COLORS.white} />
                <Text style={styles.secondaryBtnText}>Tirar / escolher foto</Text>
              </Pressable>
            )}

            <Pressable style={styles.weighNowBtn} onPress={handleSaveManualEntry}>
              <Text style={styles.weighNowBtnText}>Salvar pesagem</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ==================== MODAL: CALIBRAÇÃO DE OFFSET BLE ==================== */}
      <Modal
        visible={offsetModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setOffsetModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 16) + 16 },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Calibrar Offset de Bytes BLE</Text>
              <Pressable onPress={() => setOffsetModalOpen(false)}>
                <Ionicons name="close" size={24} color={COLORS.white} />
              </Pressable>
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>
                Forçar Offset Manual de Bytes
              </Text>
              <Switch
                value={useCustomOffset}
                onValueChange={setUseCustomOffset}
                trackColor={{ false: '#27272A', true: COLORS.white }}
                thumbColor={useCustomOffset ? COLORS.black : '#A1A1AA'}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Índice Byte do Peso</Text>
                <TextInput
                  style={styles.textInput}
                  keyboardType="number-pad"
                  value={weightByteIdxInput}
                  onChangeText={setWeightByteIdxInput}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Divisor (ex: 100 ou 200)</Text>
                <TextInput
                  style={styles.textInput}
                  keyboardType="number-pad"
                  value={weightDivisorInput}
                  onChangeText={setWeightDivisorInput}
                />
              </View>
            </View>

            <Text style={styles.inputLabel}>
              Índice Byte da Impedância (uint16)
            </Text>
            <TextInput
              style={styles.textInput}
              keyboardType="number-pad"
              value={impByteIdxInput}
              onChangeText={setImpByteIdxInput}
            />

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>
                Ordem Little-Endian (padrão OKOK é Big-Endian)
              </Text>
              <Switch
                value={littleEndian}
                onValueChange={setLittleEndian}
                trackColor={{ false: '#27272A', true: COLORS.white }}
                thumbColor={littleEndian ? COLORS.black : '#A1A1AA'}
              />
            </View>

            <Pressable
              style={styles.weighNowBtn}
              onPress={handleSaveBleOffsetConfig}
            >
              <Text style={styles.weighNowBtnText}>Salvar Offset BLE</Text>
            </Pressable>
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
  topCompareStrip: {
    flexDirection: 'row',
    gap: 8,
  },
  compareCell: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 11,
    paddingHorizontal: 9,
  },
  compareCellHighlight: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  compareLabel: {
    color: COLORS.textMuted,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  compareValue: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '900',
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  compareSub: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 2,
  },
  scaleHeroCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    padding: 16,
    gap: 12,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  microUpper: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  heroTitle: {
    color: COLORS.white,
    fontSize: 19,
    fontWeight: '900',
    marginTop: 2,
  },
  statusDotPill: {
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  statusDotPillActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  statusDotText: {
    color: COLORS.textSecondary,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  weightDisplayBox: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  bigWeightNumber: {
    color: COLORS.white,
    fontSize: 42,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  bigWeightUnit: {
    fontSize: 20,
    color: COLORS.textSecondary,
    fontWeight: '700',
  },
  weightSubStatus: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 16,
  },
  captureNowBtn: {
    marginTop: 10,
    backgroundColor: COLORS.white,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  captureNowBtnText: {
    color: COLORS.black,
    fontSize: 12,
    fontWeight: '900',
  },
  scaleRegistryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  scaleRegistryLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  scaleRegistryName: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '800',
  },
  scaleRegistryMac: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  scaleRegistryActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scaleRegistryAction: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  scaleRegistryActionText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  scaleRegistryActionPrimary: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.white,
  },
  scaleRegistryActionPrimaryText: {
    color: COLORS.black,
    fontSize: 12,
    fontWeight: '800',
  },
  discoveryBox: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: 10,
    gap: 8,
  },
  discoveryTitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  discoveryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  discoveryName: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
  discoveryMeta: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  weighNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.white,
    paddingVertical: 13,
    borderRadius: RADIUS.md,
    gap: 8,
  },
  weighNowBtnText: {
    color: COLORS.black,
    fontSize: 14.5,
    fontWeight: '900',
  },
  stopScanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1.5,
    borderColor: COLORS.white,
    paddingVertical: 13,
    borderRadius: RADIUS.md,
    gap: 8,
  },
  stopScanBtnText: {
    color: COLORS.white,
    fontSize: 14.5,
    fontWeight: '800',
  },
  fallbackBtnsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  secondaryBtnText: {
    color: COLORS.white,
    fontSize: 12.5,
    fontWeight: '700',
  },
  diagToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgPrimary,
    gap: 6,
  },
  diagToggleBtnActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  diagToggleText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  diagPanel: {
    backgroundColor: '#0D0D10',
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.white,
    padding: 14,
    gap: 10,
  },
  diagHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  offsetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    gap: 4,
  },
  offsetBtnText: {
    color: COLORS.black,
    fontSize: 11.5,
    fontWeight: '900',
  },
  diagActionsStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  clearLogsText: {
    color: COLORS.white,
    fontSize: 11.5,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  emptyDiagText: {
    color: COLORS.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  rawPacketBox: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    gap: 4,
  },
  rawPacketTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  rawDeviceName: {
    color: COLORS.white,
    fontSize: 12.5,
    fontWeight: '800',
  },
  rawTimestamp: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  rawMacText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontFamily: 'monospace',
  },
  hexGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginVertical: 4,
  },
  hexCell: {
    backgroundColor: COLORS.bgPrimary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    alignItems: 'center',
  },
  hexIdx: {
    color: COLORS.textMuted,
    fontSize: 8.5,
    fontFamily: 'monospace',
  },
  hexVal: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  rawParsedLine: {
    color: COLORS.textSecondary,
    fontSize: 11,
  },
  reportSection: {
    gap: 10,
  },
  organizeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  organizeMetricsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.bgSecondary,
  },
  organizeMetricsBtnActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  organizeMetricsBtnText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  organizeMetricsBtnTextActive: {
    color: COLORS.black,
  },
  metricReorderHint: {
    color: COLORS.textMuted,
    fontSize: 12,
    flex: 1,
  },
  metricDragHandle: {
    width: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 2,
  },
  okokMetricCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 8,
    flex: 1,
  },
  okokMetricCardDragging: {
    borderColor: COLORS.white,
  },
  histPhotoThumb: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  manualPhotoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
  },
  manualPhotoThumb: {
    width: 72,
    height: 72,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  photoPreviewOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  photoPreviewImage: {
    width: '100%',
    height: '78%',
  },
  photoPreviewHint: {
    color: COLORS.textMuted,
    marginTop: 12,
    fontSize: 13,
  },
  okokTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  okokTitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  okokValuesInline: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 2,
  },
  okokPrimaryVal: {
    color: COLORS.white,
    fontSize: 19,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  okokSecondaryVal: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  statusBadge: {
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  scaleWrapper: {
    position: 'relative',
    height: 16,
    justifyContent: 'center',
    marginTop: 2,
  },
  scaleSegmentsRow: {
    flexDirection: 'row',
    height: 8,
    borderRadius: RADIUS.pill,
    overflow: 'hidden',
    gap: 2,
  },
  scaleSegment: {
    height: '100%',
  },
  pointerMarker: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    marginLeft: -6,
    width: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointerDiamond: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: COLORS.white,
    borderWidth: 2.5,
    borderColor: COLORS.black,
  },
  zoneLabelsRow: {
    flexDirection: 'row',
    gap: 2,
  },
  zoneLabelText: {
    color: COLORS.textMuted,
    fontSize: 9.5,
    textAlign: 'center',
    fontWeight: '600',
  },
  zoneLabelTextActive: {
    color: COLORS.white,
    fontWeight: '900',
  },
  idealBox: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 3,
  },
  idealRangeText: {
    color: COLORS.white,
    fontSize: 11.5,
    fontWeight: '700',
  },
  explanationText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 16,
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
  sectionHeaderTitle: {
    color: COLORS.white,
    fontSize: 15.5,
    fontWeight: '900',
    marginTop: 6,
  },
  historyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    marginBottom: 4,
  },
  clearHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  clearHistoryBtnText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  histHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  histWeight: {
    color: COLORS.white,
    fontSize: 18,
    fontWeight: '900',
  },
  viewingPill: {
    backgroundColor: COLORS.white,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  viewingPillText: {
    color: COLORS.black,
    fontSize: 8.5,
    fontWeight: '900',
  },
  originBadge: {
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
  },
  originBadgeText: {
    color: COLORS.white,
    fontSize: 9.5,
    fontWeight: '800',
  },
  histCompactGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  histItem: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  histStrong: {
    color: COLORS.white,
    fontWeight: '800',
  },
  savedHexNote: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontFamily: 'monospace',
    marginTop: 6,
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
    marginBottom: 14,
  },
  modalTitle: {
    color: COLORS.white,
    fontSize: 18,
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
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    gap: 10,
  },
  switchLabel: {
    flex: 1,
    color: COLORS.white,
    fontSize: 13.5,
    fontWeight: '600',
  },
});
