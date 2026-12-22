import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { create } from 'zustand'

/** The title whose menu is open, from any card of the app: one sheet for all of them (components/TitleMenu). */
export const useTitleMenu = create<{ item?: BaseItemDto; inContinue: boolean; open: boolean }>(() => ({ inContinue: false, open: false }))

export const openMenu = (item: BaseItemDto, { inContinue = false } = {}) => useTitleMenu.setState({ item, inContinue, open: true })
