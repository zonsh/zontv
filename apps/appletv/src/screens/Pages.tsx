import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useCallback, useMemo, type Ref } from 'react'
import { Button, Loading } from '../components/Button'
import { Failure } from '../components/Notice'
import { PlayButtons } from '../components/PlayButton'
import { RowsPage, type PageHandle } from '../components/RowsPage'
import { Txt } from '../components/Txt'
import type { Zone } from '../lib/back'
import type { Attach } from '../lib/focus'
import { useBrowse, useFavorites, useHome } from '../lib/library'
import { titleParams, useGo, watchParams } from '../lib/navigation'
import { useWords } from '../lib/words'
import { colors } from '../theme'

interface PageProps {
  ref?: Ref<PageHandle>
  onZone: (zone: Zone) => void
}

/** Play and More info under the title a page opens on. */
function FeaturedActions({ item, first, preferred }: { item: BaseItemDto; first: Attach; preferred: boolean }) {
  const t = useWords()
  const go = useGo()
  return (
    <>
      <PlayButtons item={item} first={first} preferred={preferred} />
      <Button icon="info" label={t.title.moreInfo} onPress={() => go.navigate('Title', titleParams(item))} />
    </>
  )
}

/**
 * `preferred`: Play takes the focus as the page appears. Only on Home, where the app opens: every
 * other place is chosen in the menu, which keeps the focus until Down leaves it.
 */
const actionsFor = (item: BaseItemDto | undefined, { preferred = false } = {}) => item && ((first: Attach) => <FeaturedActions item={item} first={first} preferred={preferred} />)

export function Home({ ref, onZone }: PageProps) {
  const t = useWords()
  const go = useGo()
  const { featured, featuredPending, rows, error, retry } = useHome(t)
  const open = useCallback((item: BaseItemDto) => go.navigate('Title', titleParams(item)), [go])
  const play = useCallback((item: BaseItemDto) => go.navigate('Watch', watchParams(item)), [go])
  // Continue watching goes on at once; every other card opens its page.
  const specs = useMemo(() => rows.map((r) => (r.key === 'continue' ? { ...r, onPress: play } : r)), [rows, play])
  if (error) return <Failure title={t.errors.other} error={error} onRetry={retry} />
  // The page waits for the title it opens on: the focus would land in the rows and be pulled up again.
  if (featuredPending) return <Loading label={t.player.loading} />
  return <RowsPage ref={ref} featured={featured} actions={actionsFor(featured, { preferred: true })} rows={specs} onPressItem={open} onZone={onZone} empty={<Txt variant="heading">{t.browse.empty}</Txt>} />
}

/** Films or Shows. */
export function Browse({ kind, ref, onZone }: PageProps & { kind: 'movie' | 'series' }) {
  const t = useWords()
  const go = useGo()
  const { featured, featuredPending, rows, error, retry } = useBrowse(kind, t)
  const open = useCallback((item: BaseItemDto) => go.navigate('Title', titleParams(item)), [go])
  if (error) return <Failure title={t.errors.other} error={error} onRetry={retry} />
  if (featuredPending) return <Loading label={t.player.loading} />
  return <RowsPage ref={ref} featured={featured} actions={actionsFor(featured)} rows={rows} onPressItem={open} onZone={onZone} empty={<Txt variant="heading">{t.browse.empty}</Txt>} />
}

/** Cards to a line of My list: exactly what fits between the page's edges, so a line never slides. */
const PER_LINE = 5

export function MyList({ ref, onZone }: PageProps) {
  const t = useWords()
  const go = useGo()
  const { data, error, refetch } = useFavorites()
  const open = useCallback((item: BaseItemDto) => go.navigate('Title', titleParams(item)), [go])
  const rows = useMemo(
    () =>
      data
        ? Array.from({ length: Math.ceil(data.length / PER_LINE) }, (_, i) => ({
            key: `line:${i}`,
            title: i ? '' : t.nav.myList,
            items: data.slice(i * PER_LINE, (i + 1) * PER_LINE),
            loading: false,
          }))
        : [{ key: 'line:0', title: t.nav.myList, items: undefined, loading: true }],
    [data, t],
  )
  if (error && !data) return <Failure title={t.errors.other} error={error} onRetry={() => void refetch()} />
  return (
    <RowsPage
      ref={ref}
      featured={undefined}
      rows={rows}
      onPressItem={open}
      onZone={onZone}
      empty={
        <>
          <Txt variant="heading">{t.browse.listEmpty}</Txt>
          <Txt color={colors.soft} style={{ marginTop: 16, maxWidth: 760 }}>
            {t.browse.listEmptyHint}
          </Txt>
        </>
      }
    />
  )
}
