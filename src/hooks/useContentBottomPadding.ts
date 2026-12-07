import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUI } from '../context/UIContext';

/** Altura visual da pill de abas (sem inset do sistema). */
export const APP_TAB_BAR_HEIGHT = 72;

/** Altura aproximada da barra do cronômetro de descanso. */
export const REST_TIMER_BAR_HEIGHT = 64;

/**
 * Padding inferior para ScrollViews/listas acima da navbar do app + barra do sistema.
 * Inclui espaço extra quando o cronômetro de descanso está ativo.
 */
export function useContentBottomPadding(extra = 20): number {
  const insets = useSafeAreaInsets();
  const { restTimerRunning } = useUI();
  const systemBottom = Math.max(insets.bottom, 10);
  const timerSpace = restTimerRunning ? REST_TIMER_BAR_HEIGHT : 0;
  return APP_TAB_BAR_HEIGHT + systemBottom + timerSpace + extra;
}
