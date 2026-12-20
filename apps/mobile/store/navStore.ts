import { create } from 'zustand';

// Whether the customer has started an order -- picked Pickup or Delivery on
// Home, or opened the menu -- since opening the app or signing in. Deals and
// an empty Orders tab use it to send them back to the menu rather than Home.
// Deliberately not saved: every launch starts on Home.
interface NavState {
  orderStarted: boolean;
  setOrderStarted: (started: boolean) => void;
}

export const useNavStore = create<NavState>((set) => ({
  orderStarted: false,
  setOrderStarted: (orderStarted) => set({ orderStarted }),
}));
