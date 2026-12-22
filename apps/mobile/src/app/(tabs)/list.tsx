import { useMemo, useState } from 'react'
import { View } from 'react-native'
import { Button } from '../../components/Button'
import { Failure } from '../../components/Failure'
import { Loading } from '../../components/Loading'
import { Notice } from '../../components/Notice'
import { PosterGrid } from '../../components/PosterGrid'
import { Txt } from '../../components/Txt'
import { useFavorites } from '../../lib/library'
import { useLayout } from '../../lib/useLayout'
import { useWords } from '../../lib/words'

type Filter = 'all' | 'Movie' | 'Series'

/** My list: everything saved, as posters. Its filter shows only where there's both to choose from. */
export default function MyList() {
  const t = useWords()
  const layout = useLayout()
  const { data, error, isPending, isFetching, refetch } = useFavorites()
  const [filter, setFilter] = useState<Filter>('all')
  const both = !!data?.some((i) => i.Type === 'Movie') && data.some((i) => i.Type === 'Series')
  const items = useMemo(() => (data ?? []).filter((i) => !both || filter === 'all' || i.Type === filter), [data, both, filter])
  if (error && !data) return <Failure title={t.home.notLoaded} error={error} onRetry={() => void refetch()} retrying={isFetching} fill />
  const filters: { value: Filter; label: string }[] = [
    { value: 'all', label: t.browse.all },
    { value: 'Movie', label: t.nav.movies },
    { value: 'Series', label: t.nav.shows },
  ]
  return (
    <PosterGrid
      top
      items={items}
      empty={isPending ? <Loading /> : <Notice icon="bookmark" title={t.browse.listEmpty} hint={t.browse.listEmptyHint} top={layout.height * 0.14} />}
      head={
        <View style={{ paddingTop: layout.top + 8, paddingBottom: 12, paddingLeft: layout.left, paddingRight: layout.right, gap: 16 }}>
          <Txt variant="display">{t.nav.myList}</Txt>
          {both && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {filters.map(({ value, label }) => (
                <Button key={value} small kind={value === filter ? 'primary' : 'quiet'} label={label} state={{ selected: value === filter }} onPress={() => setFilter(value)} />
              ))}
            </View>
          )}
        </View>
      }
    />
  )
}
