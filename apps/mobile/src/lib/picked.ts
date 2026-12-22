import { create } from 'zustand'

/**
 * Whether someone said who they are since the app was opened: with several profiles here, it asks
 * who's watching first. `ask`: whoever was in has signed out, and the next profile isn't theirs to
 * walk into: it's asked even with one left, which may have a PIN.
 */
export const usePicked = create<{ picked: boolean; ask: boolean }>(() => ({ picked: false, ask: false }))
