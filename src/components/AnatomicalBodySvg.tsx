import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { COLORS, RADIUS } from '../theme/colors';
import { MuscleId } from '../types/models';
import { MUSCLE_LABELS } from '../data/muscles';

interface AnatomicalBodySvgProps {
  primaryMuscles: MuscleId[];
  secondaryMuscles: MuscleId[];
  size?: 'compact' | 'full';
  showLegend?: boolean;
}

/**
 * Diagrama Anatômico Muscular em SVG (Frente e Costas lado a lado)
 * Estética estrita P&B:
 * - Músculo Primário: Branco Sólido (#FFFFFF)
 * - Músculo Secundário: Cinza Claro (#71717A)
 * - Silhueta / Músculos inativos: Cinza Escuro (#1A1A1E) com contorno (#2E2E34)
 */
export const AnatomicalBodySvg: React.FC<AnatomicalBodySvgProps> = ({
  primaryMuscles,
  secondaryMuscles,
  size = 'full',
  showLegend = true,
}) => {
  const primSet = new Set(primaryMuscles);
  const secSet = new Set(secondaryMuscles);

  const fillFor = (id: MuscleId): string => {
    if (primSet.has(id)) return COLORS.musclePrimary;
    if (secSet.has(id)) return COLORS.muscleSecondary;
    return COLORS.muscleBase;
  };

  const strokeFor = (id: MuscleId): string => {
    if (primSet.has(id)) return COLORS.white;
    if (secSet.has(id)) return '#A1A1AA';
    return COLORS.muscleStroke;
  };

  const svgWidth = size === 'compact' ? 88 : 132;
  const svgHeight = size === 'compact' ? 168 : 246;

  return (
    <View style={styles.wrapper}>
      <View style={styles.figuresRow}>
        {/* ================= FRENTE ================= */}
        <View style={styles.figureCol}>
          <Text style={styles.viewLabel}>FRENTE</Text>
          <Svg width={svgWidth} height={svgHeight} viewBox="0 0 120 230">
            <G>
              {/* Cabeça & Pescoço */}
              <Circle
                cx="60"
                cy="18"
                r="12"
                fill="#141417"
                stroke={COLORS.muscleStroke}
                strokeWidth="1.2"
              />
              <Rect
                x="55"
                y="29"
                width="10"
                height="8"
                rx="2"
                fill="#141417"
                stroke={COLORS.muscleStroke}
                strokeWidth="1"
              />

              {/* Trapézio Frontal */}
              <Path
                d="M44 37 L55 33 L65 33 L76 37 L70 43 L50 43 Z"
                fill={fillFor('traps')}
                stroke={strokeFor('traps')}
                strokeWidth="1.1"
              />

              {/* Deltóide Lateral / Frontal Esquerdo & Direito */}
              <Path
                d="M43 38 C33 40 28 47 28 56 L38 58 L44 45 Z"
                fill={
                  primSet.has('front_delts')
                    ? fillFor('front_delts')
                    : fillFor('side_delts')
                }
                stroke={
                  primSet.has('front_delts')
                    ? strokeFor('front_delts')
                    : strokeFor('side_delts')
                }
                strokeWidth="1.1"
              />
              <Path
                d="M77 38 C87 40 92 47 92 56 L82 58 L76 45 Z"
                fill={
                  primSet.has('front_delts')
                    ? fillFor('front_delts')
                    : fillFor('side_delts')
                }
                stroke={
                  primSet.has('front_delts')
                    ? strokeFor('front_delts')
                    : strokeFor('side_delts')
                }
                strokeWidth="1.1"
              />

              {/* Peitoral Esquerdo & Direito */}
              <Path
                d="M44 43 L59 43 L59 64 C52 66 43 64 40 57 Z"
                fill={fillFor('chest')}
                stroke={strokeFor('chest')}
                strokeWidth="1.2"
              />
              <Path
                d="M76 43 L61 43 L61 64 C68 66 77 64 80 57 Z"
                fill={fillFor('chest')}
                stroke={strokeFor('chest')}
                strokeWidth="1.2"
              />

              {/* Bíceps Esquerdo & Direito */}
              <Path
                d="M28 58 L38 59 L35 83 L25 81 Z"
                fill={fillFor('biceps')}
                stroke={strokeFor('biceps')}
                strokeWidth="1.1"
              />
              <Path
                d="M92 58 L82 59 L85 83 L95 81 Z"
                fill={fillFor('biceps')}
                stroke={strokeFor('biceps')}
                strokeWidth="1.1"
              />

              {/* Antebraços Frontais */}
              <Path
                d="M24 83 L34 85 L29 112 L20 109 Z"
                fill={fillFor('forearms')}
                stroke={strokeFor('forearms')}
                strokeWidth="1.1"
              />
              <Path
                d="M96 83 L86 85 L91 112 L100 109 Z"
                fill={fillFor('forearms')}
                stroke={strokeFor('forearms')}
                strokeWidth="1.1"
              />

              {/* Oblíquos / Core Lateral */}
              <Path
                d="M41 65 L49 66 L48 103 L41 99 Z"
                fill={fillFor('obliques')}
                stroke={strokeFor('obliques')}
                strokeWidth="1"
              />
              <Path
                d="M79 65 L71 66 L72 103 L79 99 Z"
                fill={fillFor('obliques')}
                stroke={strokeFor('obliques')}
                strokeWidth="1"
              />

              {/* Abdômen Reto (Gomos superiores + inferiores) */}
              <Path
                d="M50 66 L70 66 L68 106 L52 106 Z"
                fill={fillFor('abs')}
                stroke={strokeFor('abs')}
                strokeWidth="1.2"
              />
              <Path
                d="M60 67 L60 105 M51 78 L69 78 M51 90 L69 90"
                stroke={COLORS.bgPrimary}
                strokeWidth="1"
              />

              {/* Adutores (Interno da Coxa) */}
              <Path
                d="M53 108 L59 108 L57 146 L52 138 Z"
                fill={fillFor('adductors')}
                stroke={strokeFor('adductors')}
                strokeWidth="1"
              />
              <Path
                d="M67 108 L61 108 L63 146 L68 138 Z"
                fill={fillFor('adductors')}
                stroke={strokeFor('adductors')}
                strokeWidth="1"
              />

              {/* Quadríceps Esquerdo & Direito */}
              <Path
                d="M41 103 L52 108 L52 140 L55 160 L41 160 C37 140 37 120 41 103 Z"
                fill={fillFor('quads')}
                stroke={strokeFor('quads')}
                strokeWidth="1.2"
              />
              <Path
                d="M79 103 L68 108 L68 140 L65 160 L79 160 C83 140 83 120 79 103 Z"
                fill={fillFor('quads')}
                stroke={strokeFor('quads')}
                strokeWidth="1.2"
              />

              {/* Panturrilhas Frontais / Tibial */}
              <Path
                d="M41 164 L54 164 L51 212 L42 212 C39 194 39 178 41 164 Z"
                fill={fillFor('calves')}
                stroke={strokeFor('calves')}
                strokeWidth="1.1"
              />
              <Path
                d="M79 164 L66 164 L69 212 L78 212 C81 194 81 178 79 164 Z"
                fill={fillFor('calves')}
                stroke={strokeFor('calves')}
                strokeWidth="1.1"
              />
            </G>
          </Svg>
        </View>

        {/* ================= COSTAS ================= */}
        <View style={styles.figureCol}>
          <Text style={styles.viewLabel}>COSTAS</Text>
          <Svg width={svgWidth} height={svgHeight} viewBox="0 0 120 230">
            <G>
              {/* Cabeça & Pescoço */}
              <Circle
                cx="60"
                cy="18"
                r="12"
                fill="#141417"
                stroke={COLORS.muscleStroke}
                strokeWidth="1.2"
              />

              {/* Trapézio Completo (Superior / Médio) */}
              <Path
                d="M44 35 L60 30 L76 35 L68 62 L60 68 L52 62 Z"
                fill={fillFor('traps')}
                stroke={strokeFor('traps')}
                strokeWidth="1.2"
              />

              {/* Deltóide Posterior / Lateral */}
              <Path
                d="M43 37 C33 39 28 47 28 56 L39 57 L45 45 Z"
                fill={
                  primSet.has('rear_delts')
                    ? fillFor('rear_delts')
                    : fillFor('side_delts')
                }
                stroke={
                  primSet.has('rear_delts')
                    ? strokeFor('rear_delts')
                    : strokeFor('side_delts')
                }
                strokeWidth="1.1"
              />
              <Path
                d="M77 37 C87 39 92 47 92 56 L81 57 L75 45 Z"
                fill={
                  primSet.has('rear_delts')
                    ? fillFor('rear_delts')
                    : fillFor('side_delts')
                }
                stroke={
                  primSet.has('rear_delts')
                    ? strokeFor('rear_delts')
                    : strokeFor('side_delts')
                }
                strokeWidth="1.1"
              />

              {/* Romboides / Meio das Costas */}
              <Path
                d="M45 45 L52 61 L46 68 L41 56 Z"
                fill={fillFor('upper_back')}
                stroke={strokeFor('upper_back')}
                strokeWidth="1.1"
              />
              <Path
                d="M75 45 L68 61 L74 68 L79 56 Z"
                fill={fillFor('upper_back')}
                stroke={strokeFor('upper_back')}
                strokeWidth="1.1"
              />

              {/* Latíssimo do Dorso (Dorsal / Asa) */}
              <Path
                d="M40 57 L52 65 L52 92 L43 88 Z"
                fill={fillFor('lats')}
                stroke={strokeFor('lats')}
                strokeWidth="1.2"
              />
              <Path
                d="M80 57 L68 65 L68 92 L77 88 Z"
                fill={fillFor('lats')}
                stroke={strokeFor('lats')}
                strokeWidth="1.2"
              />

              {/* Lombar / Eretores da Espinha */}
              <Path
                d="M52 69 L68 69 L67 98 L53 98 Z"
                fill={fillFor('lower_back')}
                stroke={strokeFor('lower_back')}
                strokeWidth="1.1"
              />

              {/* Tríceps Esquerdo & Direito */}
              <Path
                d="M28 58 L38 59 L35 84 L25 82 Z"
                fill={fillFor('triceps')}
                stroke={strokeFor('triceps')}
                strokeWidth="1.2"
              />
              <Path
                d="M92 58 L82 59 L85 84 L95 82 Z"
                fill={fillFor('triceps')}
                stroke={strokeFor('triceps')}
                strokeWidth="1.2"
              />

              {/* Antebraços Posteriores */}
              <Path
                d="M24 84 L34 86 L29 112 L20 109 Z"
                fill={fillFor('forearms')}
                stroke={strokeFor('forearms')}
                strokeWidth="1.1"
              />
              <Path
                d="M96 84 L86 86 L91 112 L100 109 Z"
                fill={fillFor('forearms')}
                stroke={strokeFor('forearms')}
                strokeWidth="1.1"
              />

              {/* Glúteos Esquerdo & Direito */}
              <Path
                d="M42 99 L59 99 L59 123 C50 126 41 122 40 111 Z"
                fill={fillFor('glutes')}
                stroke={strokeFor('glutes')}
                strokeWidth="1.2"
              />
              <Path
                d="M78 99 L61 99 L61 123 C70 126 79 122 80 111 Z"
                fill={fillFor('glutes')}
                stroke={strokeFor('glutes')}
                strokeWidth="1.2"
              />

              {/* Posterior de Coxa (Isquiotibiais) */}
              <Path
                d="M40 123 L57 125 L54 161 L41 161 C38 147 38 134 40 123 Z"
                fill={fillFor('hamstrings')}
                stroke={strokeFor('hamstrings')}
                strokeWidth="1.2"
              />
              <Path
                d="M80 123 L63 125 L66 161 L79 161 C82 147 82 134 80 123 Z"
                fill={fillFor('hamstrings')}
                stroke={strokeFor('hamstrings')}
                strokeWidth="1.2"
              />

              {/* Panturrilhas (Gastrocnêmio + Sóleo) */}
              <Path
                d="M41 165 L54 165 C56 180 54 195 51 212 L43 212 C39 195 38 179 41 165 Z"
                fill={fillFor('calves')}
                stroke={strokeFor('calves')}
                strokeWidth="1.2"
              />
              <Path
                d="M79 165 L66 165 C64 180 66 195 69 212 L77 212 C81 195 82 179 79 165 Z"
                fill={fillFor('calves')}
                stroke={strokeFor('calves')}
                strokeWidth="1.2"
              />
            </G>
          </Svg>
        </View>
      </View>

      {showLegend && (
        <View style={styles.legendSection}>
          <View style={styles.legendSwatches}>
            <View style={styles.swatchItem}>
              <View style={[styles.swatchDot, { backgroundColor: COLORS.white }]} />
              <Text style={styles.swatchText}>Primário</Text>
            </View>
            <View style={styles.swatchItem}>
              <View
                style={[
                  styles.swatchDot,
                  { backgroundColor: COLORS.muscleSecondary },
                ]}
              />
              <Text style={styles.swatchText}>Secundário</Text>
            </View>
          </View>

          <View style={styles.muscleTagsWrap}>
            {primaryMuscles.map((m) => (
              <View key={`p_${m}`} style={styles.primaryTag}>
                <Text style={styles.primaryTagText}>{MUSCLE_LABELS[m]}</Text>
              </View>
            ))}
            {secondaryMuscles.map((m) => (
              <View key={`s_${m}`} style={styles.secondaryTag}>
                <Text style={styles.secondaryTagText}>{MUSCLE_LABELS[m]}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  figuresRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 18,
  },
  figureCol: {
    alignItems: 'center',
  },
  viewLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  legendSection: {
    width: '100%',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 8,
  },
  legendSwatches: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 18,
  },
  swatchItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  swatchDot: {
    width: 10,
    height: 10,
    borderRadius: 2,
  },
  swatchText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  muscleTagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  primaryTag: {
    backgroundColor: COLORS.white,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
  },
  primaryTagText: {
    color: COLORS.black,
    fontSize: 11,
    fontWeight: '800',
  },
  secondaryTag: {
    backgroundColor: '#1E1E22',
    borderWidth: 1,
    borderColor: COLORS.muscleSecondary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
  },
  secondaryTagText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
});
