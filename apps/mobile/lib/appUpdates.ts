import { AppState } from 'react-native';
import * as Updates from 'expo-updates';
import { useCartStore } from '../store/cartStore';

// Fixes sent straight to phones (`pnpm ota`, scripts/ota.mjs), without a new
// store build. The phone looks for one each time the app starts and uses it
// from the next start on. But phones keep an app going in the background
// for days, so this also looks when the app's opened again -- and once a
// fix is on the phone, switches to it on coming back after a good while
// away. Never in the middle of something: not with an order in the cart,
// and not after just a quick look at another app.
const AWAY_MS = 30 * 60 * 1000;

export function watchForAppUpdates(): () => void {
  if (__DEV__ || !Updates.isEnabled) return () => {};
  let leftAt: number | null = null;
  let ready = false;
  let looking = false;

  const look = async () => {
    if (ready || looking) return;
    looking = true;
    try {
      const { isAvailable } = await Updates.checkForUpdateAsync();
      if (isAvailable) ready = (await Updates.fetchUpdateAsync()).isNew;
    } catch {
      // No connection: next time.
    } finally {
      looking = false;
    }
  };

  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'background') {
      leftAt = Date.now();
    } else if (state === 'active' && leftAt) {
      const away = Date.now() - leftAt;
      leftAt = null;
      if (ready && away > AWAY_MS && useCartStore.getState().items.length === 0) {
        Updates.reloadAsync().catch(() => {});
      } else {
        void look();
      }
    }
  });
  return () => sub.remove();
}
