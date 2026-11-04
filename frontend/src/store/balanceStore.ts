import { create } from 'zustand';
import { getBalance } from '../services/billingService';
import type { Balance } from '../types';

type BalanceState = {
  balance: Balance | null;
  /** Reads the balance from the server. A failure keeps what is shown. */
  refresh: () => Promise<void>;
  clear: () => void;
};

/** The user's credits, for the chip in the header. Pages that spend or buy call `refresh` afterwards. */
export const useBalanceStore = create<BalanceState>((set) => ({
  balance: null,
  refresh: async () => {
    try {
      set({ balance: await getBalance() });
    } catch {
      /* keep the last known balance */
    }
  },
  clear: () => set({ balance: null }),
}));
