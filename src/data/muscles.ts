import { ExerciseCategory, MuscleId } from '../types/models';

export interface MuscleDefinition {
  id: MuscleId;
  label: string;
  view: 'front' | 'back' | 'both';
}

export const MUSCLE_DEFINITIONS: MuscleDefinition[] = [
  { id: 'chest', label: 'Peitoral', view: 'front' },
  { id: 'front_delts', label: 'Deltóide Anterior', view: 'front' },
  { id: 'side_delts', label: 'Deltóide Lateral', view: 'both' },
  { id: 'rear_delts', label: 'Deltóide Posterior', view: 'back' },
  { id: 'traps', label: 'Trapézio', view: 'both' },
  { id: 'lats', label: 'Latíssimo (Dorsal)', view: 'back' },
  { id: 'upper_back', label: 'Romboides / Meio das Costas', view: 'back' },
  { id: 'lower_back', label: 'Lombar / Eretores', view: 'back' },
  { id: 'biceps', label: 'Bíceps', view: 'front' },
  { id: 'triceps', label: 'Tríceps', view: 'back' },
  { id: 'forearms', label: 'Antebraços', view: 'both' },
  { id: 'abs', label: 'Abdômen Reto', view: 'front' },
  { id: 'obliques', label: 'Oblíquos / Core', view: 'front' },
  { id: 'quads', label: 'Quadríceps', view: 'front' },
  { id: 'adductors', label: 'Adutores', view: 'front' },
  { id: 'hamstrings', label: 'Posterior de Coxa', view: 'back' },
  { id: 'glutes', label: 'Glúteos', view: 'back' },
  { id: 'calves', label: 'Panturrilhas', view: 'both' },
];

export const MUSCLE_LABELS: Record<MuscleId, string> = MUSCLE_DEFINITIONS.reduce(
  (acc, item) => {
    acc[item.id] = item.label;
    return acc;
  },
  {} as Record<MuscleId, string>
);

export const EXERCISE_CATEGORIES: ExerciseCategory[] = [
  'Peito',
  'Costas',
  'Pernas',
  'Ombros',
  'Bíceps',
  'Tríceps',
  'Abdômen/Core',
  'Cardio',
];
