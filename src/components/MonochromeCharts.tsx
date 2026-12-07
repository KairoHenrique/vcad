import React, { useState } from 'react';
import {
  Dimensions,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { COLORS, RADIUS } from '../theme/colors';
import { formatIsoToBrShort, formatNumBr } from '../utils/format';

const SCREEN_WIDTH = Dimensions.get('window').width;

// ======================= 1. GRÁFICO DE LINHA MONOCROMÁTICO =======================
export interface LinePoint {
  label: string;
  value: number;
  secondaryValue?: number;
}

export const MonochromeLineChart: React.FC<{
  data: LinePoint[];
  goalValue?: number;
  goalLabel?: string;
  unit?: string;
  secondaryUnit?: string;
  showSecondary?: boolean;
  height?: number;
  emptyText?: string;
}> = ({
  data,
  goalValue,
  goalLabel = 'Meta',
  unit = 'kg',
  secondaryUnit = '%',
  showSecondary = false,
  height = 195,
  emptyText = 'Sem registros suficientes para traçar a curva.',
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(
    data.length > 0 ? data.length - 1 : null
  );

  if (!data || data.length === 0) {
    return (
      <View style={[styles.emptyBox, { height: 130 }]}>
        <Text style={styles.emptyText}>{emptyText}</Text>
      </View>
    );
  }

  const width = Math.max(260, SCREEN_WIDTH - 68);
  const padL = 38;
  const padR = showSecondary ? 34 : 14;
  const padT = 18;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const vals = data.map((d) => d.value);
  if (typeof goalValue === 'number' && goalValue > 0) {
    vals.push(goalValue);
  }
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const span = Math.max(1, maxVal - minVal);
  const yMin = Math.max(0, minVal - span * 0.18);
  const yMax = maxVal + span * 0.18;

  const toX = (i: number) =>
    data.length === 1 ? padL + plotW / 2 : padL + (i / (data.length - 1)) * plotW;
  const toY = (v: number) =>
    padT + plotH - ((v - yMin) / Math.max(0.001, yMax - yMin)) * plotH;

  const linePath = data
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(idx).toFixed(1)} ${toY(pt.value).toFixed(1)}`)
    .join(' ');

  const areaPath =
    data.length > 1
      ? `${linePath} L ${toX(data.length - 1).toFixed(1)} ${(padT + plotH).toFixed(
          1
        )} L ${toX(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  // Escala secundária (% gordura)
  const secPoints = data.filter((d) => typeof d.secondaryValue === 'number');
  let secPath = '';
  if (showSecondary && secPoints.length >= 2) {
    const sVals = data.map((d) => d.secondaryValue ?? 0);
    const sMin = Math.min(...sVals) - 1.5;
    const sMax = Math.max(...sVals) + 1.5;
    const toSecY = (v: number) =>
      padT + plotH - ((v - sMin) / Math.max(0.1, sMax - sMin)) * plotH;
    secPath = data
      .map(
        (pt, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${toX(idx).toFixed(1)} ${toSecY(
            pt.secondaryValue ?? 0
          ).toFixed(1)}`
      )
      .join(' ');
  }

  const activeIndex =
    selectedIdx !== null && selectedIdx < data.length
      ? selectedIdx
      : data.length - 1;
  const activePoint = data[activeIndex];

  return (
    <View>
      {activePoint && (
        <View style={styles.tooltipStrip}>
          <Text style={styles.tooltipDate}>{activePoint.label}</Text>
          <View style={styles.tooltipMetrics}>
            <Text style={styles.tooltipPrimary}>
              {formatNumBr(activePoint.value, 1)} {unit}
            </Text>
            {showSecondary && typeof activePoint.secondaryValue === 'number' && (
              <Text style={styles.tooltipSecondary}>
                • {formatNumBr(activePoint.secondaryValue, 1)}
                {secondaryUnit} Gordura
              </Text>
            )}
          </View>
        </View>
      )}

      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="bwAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.24" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.0" />
          </LinearGradient>
        </Defs>

        {/* Linhas de grade horizontais */}
        {[0, 0.5, 1].map((ratio, idx) => {
          const y = padT + plotH * ratio;
          const labelVal = yMax - (yMax - yMin) * ratio;
          return (
            <React.Fragment key={idx}>
              <Line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke={COLORS.chartGrid}
                strokeWidth="1"
              />
              <SvgText
                x={padL - 6}
                y={y + 4}
                fill={COLORS.textMuted}
                fontSize="10"
                textAnchor="end"
              >
                {labelVal.toFixed(0)}
              </SvgText>
            </React.Fragment>
          );
        })}

        {/* Linha tracejada de Meta */}
        {typeof goalValue === 'number' && goalValue > 0 && (
          <>
            <Line
              x1={padL}
              y1={toY(goalValue)}
              x2={width - padR}
              y2={toY(goalValue)}
              stroke="#A1A1AA"
              strokeWidth="1.2"
              strokeDasharray="5,4"
            />
            <SvgText
              x={width - padR - 2}
              y={Math.max(12, toY(goalValue) - 4)}
              fill="#A1A1AA"
              fontSize="9"
              textAnchor="end"
            >
              {goalLabel}: {formatNumBr(goalValue, 1)}
              {unit}
            </SvgText>
          </>
        )}

        {/* Área sombreada cinza translúcida */}
        {areaPath !== '' && <Path d={areaPath} fill="url(#bwAreaGrad)" />}

        {/* Curva secundária (% Gordura) em cinza tracejado */}
        {secPath !== '' && (
          <Path
            d={secPath}
            fill="none"
            stroke="#71717A"
            strokeWidth="1.8"
            strokeDasharray="3,3"
          />
        )}

        {/* Curva principal em branco sólido */}
        {data.length > 1 && (
          <Path
            d={linePath}
            fill="none"
            stroke={COLORS.white}
            strokeWidth="2.4"
          />
        )}

        {/* Pontos e rótulos do eixo X */}
        {data.map((pt, idx) => {
          const cx = toX(idx);
          const cy = toY(pt.value);
          const isSelected = idx === activeIndex;
          const showLabel =
            data.length <= 7 ||
            idx === 0 ||
            idx === data.length - 1 ||
            idx === Math.floor(data.length / 2);

          return (
            <React.Fragment key={`${pt.label}_${idx}`}>
              <Circle
                cx={cx}
                cy={cy}
                r={isSelected ? 5 : 3.2}
                fill={isSelected ? COLORS.white : COLORS.black}
                stroke={COLORS.white}
                strokeWidth={2}
                onPress={() => setSelectedIdx(idx)}
              />
              {showLabel && (
                <SvgText
                  x={cx}
                  y={height - 6}
                  fill={isSelected ? COLORS.white : COLORS.textMuted}
                  fontSize="9.5"
                  textAnchor="middle"
                >
                  {pt.label}
                </SvgText>
              )}
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
};

// ======================= 2. GRÁFICO DE BARRAS COMPARATIVO P&B =======================
export interface DualBarPoint {
  label: string;
  primary: number; // Ingeridas (Branco)
  secondary: number; // Gasto Total (Cinza Chumbo)
}

export const MonochromeDualBarChart: React.FC<{
  data: DualBarPoint[];
  primaryLabel?: string;
  secondaryLabel?: string;
  height?: number;
}> = ({
  data,
  primaryLabel = 'Consumido',
  secondaryLabel = 'Gasto Total',
  height = 190,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number>(
    Math.max(0, data.length - 1)
  );

  if (!data || data.length === 0) {
    return (
      <View style={[styles.emptyBox, { height: 120 }]}>
        <Text style={styles.emptyText}>Sem dados no período selecionado.</Text>
      </View>
    );
  }

  const width = Math.max(260, SCREEN_WIDTH - 68);
  const padL = 38;
  const padR = 10;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(
    1500,
    ...data.map((d) => Math.max(d.primary, d.secondary))
  );
  const yMax = Math.ceil(maxVal * 1.12);

  const slotW = plotW / data.length;
  const barW = Math.max(3, Math.min(13, slotW * 0.34));

  const active = data[selectedIdx] || data[data.length - 1];
  const saldo = active ? active.primary - active.secondary : 0;

  return (
    <View>
      {active && (
        <View style={styles.tooltipStrip}>
          <Text style={styles.tooltipDate}>{active.label}</Text>
          <Text style={styles.tooltipSecondary}>
            {primaryLabel}:{' '}
            <Text style={styles.tooltipPrimary}>{active.primary} kcal</Text> •{' '}
            {secondaryLabel}: {active.secondary} kcal (
            {saldo <= 0 ? `${saldo} kcal` : `+${saldo} kcal`})
          </Text>
        </View>
      )}

      <Svg width={width} height={height}>
        {[0, 0.5, 1].map((ratio, idx) => {
          const y = padT + plotH * ratio;
          const val = Math.round(yMax * (1 - ratio));
          return (
            <React.Fragment key={idx}>
              <Line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke={COLORS.chartGrid}
                strokeWidth="1"
              />
              <SvgText
                x={padL - 5}
                y={y + 4}
                fill={COLORS.textMuted}
                fontSize="9.5"
                textAnchor="end"
              >
                {val}
              </SvgText>
            </React.Fragment>
          );
        })}

        {data.map((item, idx) => {
          const centerX = padL + idx * slotW + slotW / 2;
          const h1 = (item.primary / yMax) * plotH;
          const h2 = (item.secondary / yMax) * plotH;
          const showTick =
            data.length <= 8 ||
            idx === 0 ||
            idx === data.length - 1 ||
            idx % 6 === 0;

          return (
            <React.Fragment key={`${item.label}_${idx}`}>
              {/* Barra Gasto Total (Cinza-Chumbo) */}
              <Rect
                x={centerX + 1}
                y={padT + plotH - h2}
                width={barW}
                height={Math.max(2, h2)}
                rx={2}
                fill={COLORS.chartBarSecondary}
                onPress={() => setSelectedIdx(idx)}
              />
              {/* Barra Ingeridas (Branco Sólido) */}
              <Rect
                x={centerX - barW - 1}
                y={padT + plotH - h1}
                width={barW}
                height={Math.max(2, h1)}
                rx={2}
                fill={COLORS.chartBarPrimary}
                onPress={() => setSelectedIdx(idx)}
              />
              {showTick && (
                <SvgText
                  x={centerX}
                  y={height - 6}
                  fill={idx === selectedIdx ? COLORS.white : COLORS.textMuted}
                  fontSize="9"
                  textAnchor="middle"
                >
                  {item.label}
                </SvgText>
              )}
            </React.Fragment>
          );
        })}
      </Svg>

      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendBox, { backgroundColor: COLORS.white }]} />
          <Text style={styles.legendLabel}>{primaryLabel}</Text>
        </View>
        <View style={styles.legendItem}>
          <View
            style={[
              styles.legendBox,
              { backgroundColor: COLORS.chartBarSecondary },
            ]}
          />
          <Text style={styles.legendLabel}>{secondaryLabel}</Text>
        </View>
      </View>
    </View>
  );
};

// ======================= 3. BARRA DE DISTRIBUIÇÃO DE MACRONUTRIENTES =======================
export const MonochromeMacroDistribution: React.FC<{
  proteinaG: number;
  carboG: number;
  gorduraG: number;
  metaProteinaG: number;
  metaCarboG: number;
  metaGorduraG: number;
}> = ({
  proteinaG,
  carboG,
  gorduraG,
  metaProteinaG,
  metaCarboG,
  metaGorduraG,
}) => {
  const kcalP = proteinaG * 4;
  const kcalC = carboG * 4;
  const kcalG = gorduraG * 9;
  const hasIntake = kcalP + kcalC + kcalG > 0;
  const totalKcal = Math.max(1, kcalP + kcalC + kcalG);

  const pctP = hasIntake ? Math.round((kcalP / totalKcal) * 100) : 0;
  const pctC = hasIntake ? Math.round((kcalC / totalKcal) * 100) : 0;
  const pctG = hasIntake ? Math.max(0, 100 - pctP - pctC) : 0;

  return (
    <View style={styles.macroContainer}>
      <View style={styles.stackedTrack}>
        {hasIntake ? (
          <>
            <View
              style={[
                styles.stackedSeg,
                { flex: Math.max(1, kcalP), backgroundColor: COLORS.white },
              ]}
            />
            <View
              style={[
                styles.stackedSeg,
                { flex: Math.max(1, kcalC), backgroundColor: '#A1A1AA' },
              ]}
            />
            <View
              style={[
                styles.stackedSeg,
                { flex: Math.max(1, kcalG), backgroundColor: '#3F3F46' },
              ]}
            />
          </>
        ) : (
          <View
            style={[
              styles.stackedSeg,
              { flex: 1, backgroundColor: COLORS.chartBarSecondary },
            ]}
          />
        )}
      </View>

      <View style={styles.macroGrid}>
        <View style={styles.macroCol}>
          <View style={styles.macroTitleRow}>
            <View style={[styles.legendBox, { backgroundColor: COLORS.white }]} />
            <Text style={styles.macroName} numberOfLines={1}>
              Prot.
            </Text>
          </View>
          <Text style={styles.macroPct}>{pctP}%</Text>
          <Text style={styles.macroVal} numberOfLines={1}>
            {Math.round(proteinaG)}g
            <Text style={styles.macroGoal}>/{metaProteinaG}g</Text>
          </Text>
        </View>

        <View style={styles.macroCol}>
          <View style={styles.macroTitleRow}>
            <View style={[styles.legendBox, { backgroundColor: '#A1A1AA' }]} />
            <Text style={styles.macroName} numberOfLines={1}>
              Carbo
            </Text>
          </View>
          <Text style={styles.macroPct}>{pctC}%</Text>
          <Text style={styles.macroVal} numberOfLines={1}>
            {Math.round(carboG)}g
            <Text style={styles.macroGoal}>/{metaCarboG}g</Text>
          </Text>
        </View>

        <View style={styles.macroCol}>
          <View style={styles.macroTitleRow}>
            <View style={[styles.legendBox, { backgroundColor: '#3F3F46' }]} />
            <Text style={styles.macroName} numberOfLines={1}>
              Gord.
            </Text>
          </View>
          <Text style={styles.macroPct}>{pctG}%</Text>
          <Text style={styles.macroVal} numberOfLines={1}>
            {Math.round(gorduraG)}g
            <Text style={styles.macroGoal}>/{metaGorduraG}g</Text>
          </Text>
        </View>
      </View>
    </View>
  );
};

// ======================= 4. HEATMAP DE CONSISTÊNCIA SEMANAL / MENSAL P&B =======================
export interface HeatmapDay {
  dataIso: string;
  score: number; // 0..4
  treinosCount: number;
  kcalIngeridas: number;
}

export const MonochromeConsistencyHeatmap: React.FC<{
  days: HeatmapDay[];
  mode: '7d' | '28d';
  onToggleMode: (m: '7d' | '28d') => void;
}> = ({ days, mode, onToggleMode }) => {
  const visibleDays = mode === '7d' ? days.slice(-7) : days.slice(-28);

  const colorForScore = (score: number) => {
    if (score >= 4) return COLORS.heat4;
    if (score === 3) return COLORS.heat3;
    if (score === 2) return COLORS.heat2;
    if (score === 1) return COLORS.heat1;
    return COLORS.heat0;
  };

  return (
    <View>
      <View style={styles.heatHeader}>
        <Text style={styles.heatSubtitle}>
          Treino + Dieta + Meta de Água/Passos
        </Text>
        <View style={styles.modeSwitch}>
          <Pressable
            style={[styles.modeBtn, mode === '7d' && styles.modeBtnActive]}
            onPress={() => onToggleMode('7d')}
          >
            <Text
              style={[
                styles.modeBtnText,
                mode === '7d' && styles.modeBtnTextActive,
              ]}
            >
              7 dias
            </Text>
          </Pressable>
          <Pressable
            style={[styles.modeBtn, mode === '28d' && styles.modeBtnActive]}
            onPress={() => onToggleMode('28d')}
          >
            <Text
              style={[
                styles.modeBtnText,
                mode === '28d' && styles.modeBtnTextActive,
              ]}
            >
              28 dias
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.heatGrid}>
        {visibleDays.map((d) => {
          const bg = colorForScore(d.score);
          const textDark = d.score >= 3;
          return (
            <View
              key={d.dataIso}
              style={[
                styles.heatCell,
                mode === '7d' ? styles.heatCell7 : styles.heatCell28,
                { backgroundColor: bg },
              ]}
            >
              <Text
                style={[
                  styles.heatCellText,
                  textDark && { color: COLORS.black, fontWeight: '800' },
                ]}
              >
                {formatIsoToBrShort(d.dataIso)}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={styles.heatLegend}>
        <Text style={styles.legendScaleText}>Menor</Text>
        {[0, 1, 2, 3, 4].map((s) => (
          <View
            key={s}
            style={[styles.heatSwatch, { backgroundColor: colorForScore(s) }]}
          />
        ))}
        <Text style={styles.legendScaleText}>Máxima</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
  },
  emptyText: {
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: 'center',
  },
  tooltipStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 8,
    flexWrap: 'wrap',
    gap: 4,
  },
  tooltipDate: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  tooltipMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tooltipPrimary: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '800',
  },
  tooltipSecondary: {
    color: COLORS.textSecondary,
    fontSize: 11,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 18,
    marginTop: 6,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendBox: {
    width: 10,
    height: 10,
    borderRadius: 2,
  },
  legendLabel: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  macroContainer: {
    gap: 12,
  },
  stackedTrack: {
    flexDirection: 'row',
    height: 12,
    borderRadius: RADIUS.pill,
    overflow: 'hidden',
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 2,
  },
  stackedSeg: {
    height: '100%',
  },
  macroGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  macroCol: {
    flex: 1,
    minWidth: 0,
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  macroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 2,
    minWidth: 0,
  },
  macroName: {
    flex: 1,
    minWidth: 0,
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  macroPct: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 2,
  },
  macroVal: {
    color: COLORS.white,
    fontSize: 12.5,
    fontWeight: '800',
  },
  macroGoal: {
    color: COLORS.textMuted,
    fontSize: 10.5,
    fontWeight: '500',
  },
  heatHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  heatSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 11,
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  modeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  modeBtnActive: {
    backgroundColor: COLORS.white,
  },
  modeBtnText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  modeBtnTextActive: {
    color: COLORS.black,
  },
  heatGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  heatCell: {
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heatCell7: {
    flex: 1,
    minWidth: 38,
    height: 40,
  },
  heatCell28: {
    width: '12.5%',
    flexGrow: 1,
    height: 32,
  },
  heatCellText: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: '600',
  },
  heatLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
    marginTop: 10,
  },
  heatSwatch: {
    width: 12,
    height: 12,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  legendScaleText: {
    color: COLORS.textMuted,
    fontSize: 10,
  },
});
