import { ActionSheet, haptic, toast, type ActionSheetAction } from '@zonsh/ui-native'
import { displayTitle, episodeLabel, playLabel } from '@zontv/core'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useEffect } from 'react'
import { changeFavourite, changeWatched, takeOutOfContinue, useItem } from '../lib/library'
import { titleRoute, watchRoute } from '../lib/routes'
import { useTitleMenu } from '../lib/titleMenu'
import { useWords } from '../lib/words'

/** What can be done with a title without opening it: a card held down, or its dots. Mounted once, over the whole app. */
export function TitleMenu() {
  const t = useWords()
  const router = useRouter()
  const client = useQueryClient()
  const { item, inContinue, open } = useTitleMenu()
  const episode = item?.Type === 'Episode'
  // A list belongs to a title, not to one of its episodes; whether it's on it, the title itself says.
  const { data: title } = useItem(open ? ((episode ? item?.SeriesId : item?.Id) ?? undefined) : undefined)
  useEffect(() => {
    if (open) haptic.impact('light')
  }, [open])
  if (!item) return null
  const run = (work: Promise<unknown>) => void work.catch(() => toast({ title: t.settings.saveFailed, tone: 'destructive' }))
  const saved = !!title?.UserData?.IsFavorite
  const watched = !!item.UserData?.Played
  const actions: ActionSheetAction[] = [
    ...(item.Type === 'Series' ? [] : [{ label: playLabel(item, t), onPress: () => router.push(watchRoute(item)) }]),
    { label: t.title.moreInfo, onPress: () => router.push(titleRoute(item)) },
    ...(title ? [{ label: saved ? t.title.offList : t.title.toList, onPress: () => run(changeFavourite(client, title, !saved)) }] : []),
    { label: watched ? t.title.markUnwatched : t.title.markWatched, onPress: () => run(changeWatched(client, item, !watched)) },
    ...(inContinue ? [{ label: t.title.takeOut, destructive: true, onPress: () => run(takeOutOfContinue(client, item)) }] : []),
  ]
  return <ActionSheet open={open} onOpenChange={(now) => useTitleMenu.setState({ open: now })} title={displayTitle(item)} message={episodeLabel(item, t)} actions={actions} cancelLabel={t.home.cancel} />
}
