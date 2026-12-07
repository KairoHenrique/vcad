import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS } from '../theme/colors';
import { dateToIsoLocal, getTodayIso } from '../utils/format';

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const MONTHS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export interface TrainingCalendarProps {
  year: number;
  month: number; // 0-11
  workoutCounts: Record<string, number>;
  expectedWeekdays: number[]; // 0 Dom … 6 Sáb
  onChangeMonth: (year: number, month: number) => void;
}

export const TrainingCalendar: React.FC<TrainingCalendarProps> = ({
  year,
  month,
  workoutCounts,
  expectedWeekdays,
  onChangeMonth,
}) => {
  const todayIso = getTodayIso();
  const expectedSet = useMemo(
    () => new Set(expectedWeekdays),
    [expectedWeekdays]
  );
  const cells = useMemo(() => buildMonthCells(year, month), [year, month]);

  const trainedDays = cells.filter(
    (cell) => cell && (workoutCounts[cell] || 0) > 0
  ).length;
  const expectedDays = cells.filter((cell) => {
    if (!cell) return false;
    const weekday = new Date(
      Number(cell.slice(0, 4)),
      Number(cell.slice(5, 7)) - 1,
      Number(cell.slice(8, 10))
    ).getDay();
    return expectedSet.has(weekday);
  }).length;

  const goPrev = () => {
    if (month === 0) onChangeMonth(year - 1, 11);
    else onChangeMonth(year, month - 1);
  };

  const goNext = () => {
    if (month === 11) onChangeMonth(year + 1, 0);
    else onChangeMonth(year, month + 1);
  };

  return (
    <View>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mês anterior"
          style={styles.navBtn}
          onPress={goPrev}
        >
          <Ionicons name="chevron-back" size={18} color={COLORS.white} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.monthTitle}>
            {MONTHS[month]} {year}
          </Text>
          <Text style={styles.monthSub}>
            {expectedDays > 0
              ? `${trainedDays}/${expectedDays} feitos`
              : trainedDays > 0
                ? `${trainedDays} feitos`
                : 'Sem treinos'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Próximo mês"
          style={styles.navBtn}
          onPress={goNext}
        >
          <Ionicons name="chevron-forward" size={18} color={COLORS.white} />
        </Pressable>
      </View>

      <View style={styles.weekRow}>
        {WEEKDAYS.map((label, index) => (
          <Text
            key={`${label}_${index}`}
            style={[
              styles.weekLabel,
              expectedSet.has(index) && styles.weekLabelExpected,
            ]}
          >
            {label}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((iso, index) => {
          if (!iso) {
            return <View key={`empty_${index}`} style={styles.dayCell} />;
          }
          const weekday = new Date(
            Number(iso.slice(0, 4)),
            Number(iso.slice(5, 7)) - 1,
            Number(iso.slice(8, 10))
          ).getDay();
          const trained = (workoutCounts[iso] || 0) > 0;
          const expected = expectedSet.has(weekday);
          const isToday = iso === todayIso;
          return (
            <View
              key={iso}
              style={[
                styles.dayCell,
                expected && !trained && styles.dayExpected,
                trained && styles.dayTrained,
                isToday && styles.dayToday,
              ]}
            >
              <Text
                style={[
                  styles.dayNumber,
                  expected && !trained && styles.dayNumberExpected,
                  trained && styles.dayNumberTrained,
                  isToday && !trained && !expected && styles.dayNumberToday,
                ]}
              >
                {Number(iso.slice(8, 10))}
              </Text>
              {trained ? <View style={styles.dotDone} /> : null}
              {expected && !trained ? <View style={styles.dotExpected} /> : null}
            </View>
          );
        })}
      </View>

      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.dayTrained]} />
          <Text style={styles.legendText}>Feito</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.dayExpected]} />
          <Text style={styles.legendText}>Esperado</Text>
        </View>
      </View>
    </View>
  );
};

function buildMonthCells(year: number, month: number): (string | null)[] {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startPad = first.getDay();
  const cells: (string | null)[] = [];
  for (let i = 0; i < startPad; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(dateToIsoLocal(new Date(year, month, day)));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    alignItems: 'center',
    gap: 2,
  },
  monthTitle: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '800',
  },
  monthSub: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekLabel: {
    flex: 1,
    textAlign: 'center',
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  weekLabelExpected: {
    color: COLORS.white,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.md,
    marginBottom: 4,
  },
  dayExpected: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.card,
  },
  dayTrained: {
    backgroundColor: COLORS.white,
    borderWidth: 0,
  },
  dayToday: {
    borderWidth: 1,
    borderColor: COLORS.white,
  },
  dayNumber: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
  dayNumberExpected: {
    color: COLORS.white,
  },
  dayNumberTrained: {
    color: COLORS.black,
  },
  dayNumberToday: {
    color: COLORS.white,
  },
  dotDone: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.black,
    marginTop: 3,
  },
  dotExpected: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.textMuted,
    marginTop: 3,
  },
  legend: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 18,
    marginTop: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendSwatch: {
    width: 12,
    height: 12,
    borderRadius: 3,
  },
  legendText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
});
