import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueryClient } from '@tanstack/react-query'
import { haptic, toast } from '@zonsh/ui-native'
import { useState } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import { changeFavourite, changeWatched } from '../lib/library'
import { useWords } from '../lib/words'
import { Button, IconAction } from './Button'

/** What's shown at once and taken back if it doesn't save. */
function useOptimistic(now: boolean, save: (on: boolean) => Promise<void>) {
  const t = useWords()
  const [pressed, setPressed] = useState<boolean>()
  const on = pressed ?? now
  const toggle = () => {
    haptic.selection()
    setPressed(!on)
    save(!on).then(
      () => setPressed(undefined),
      () => {
        setPressed(undefined)
        toast({ title: t.settings.saveFailed, tone: 'destructive' })
      },
    )
  }
  return { on, toggle }
}

function useMyList(item: BaseItemDto) {
  const client = useQueryClient()
  return useOptimistic(!!item.UserData?.IsFavorite, (on) => changeFavourite(client, item, on))
}

/** My list as a capsule beside Play. */
export function ListButton({ item, style }: { item: BaseItemDto; style?: StyleProp<ViewStyle> }) {
  const t = useWords()
  const { on, toggle } = useMyList(item)
  return <Button glass icon={on ? 'check' : 'plus'} label={t.nav.myList} state={{ selected: on }} onPress={toggle} style={style} />
}

/** My list and Watched as icons over their words, on a title's page. */
export function ListAction({ item }: { item: BaseItemDto }) {
  const t = useWords()
  const { on, toggle } = useMyList(item)
  return <IconAction icon={on ? 'check' : 'plus'} label={t.nav.myList} on={on} onPress={toggle} />
}
export function WatchedAction({ item }: { item: BaseItemDto }) {
  const t = useWords()
  const client = useQueryClient()
  const { on, toggle } = useOptimistic(!!item.UserData?.Played, (now) => changeWatched(client, item, now))
  return <IconAction icon={on ? 'eye' : 'eye-off'} label={on ? t.title.watched : t.title.unwatched} on={on} onPress={toggle} />
}
