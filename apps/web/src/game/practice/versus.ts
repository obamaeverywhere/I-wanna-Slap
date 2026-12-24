/**
 * Same-screen 2-player mode: when on, the practice driver lets a second game controller play
 * fighter 1 instead of the bot. Chosen from the main menu, which only offers it while two
 * controllers are connected.
 */
import { create } from 'zustand'

export const useVersus = create<{ versus: boolean }>()(() => ({ versus: false }))

export const isVersus = () => useVersus.getState().versus
export const setVersus = (versus: boolean) => useVersus.setState({ versus })
