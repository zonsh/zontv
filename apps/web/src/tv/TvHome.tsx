import { useMemo } from 'react'
import { useT } from '../i18n'
import { genreName } from '../lib/format'
import { languageName, libraryKind } from '../lib/libraryTitle'
import { useHomeData } from '../lib/useHomeData'
import { TvRowsPage, type RowSpec } from './TvRowsPage'

/** Home on a TV: the featured title, then Continue watching, My list, genres of the day and what's new. */
export function TvHome() {
  const t = useT()
  const data = useHomeData()
  const rows = useMemo<RowSpec[]>(
    () => [
      { key: 'continue', title: t.rows.continueWatching, items: data.watching.data, loading: data.watching.isPending, plays: true },
      { key: 'mine', title: t.rows.myList, items: data.mine, loading: data.favorites.isPending || !data.continuing },
      ...(data.forYou ? [{ key: 'forYou', title: t.rows.forYou, items: data.forYou.items, loading: data.forYou.loading }] : []),
      ...data.because.slice(0, 1).map((b) => ({ key: `because:${b.title.id}`, title: t.rows.because(b.title.name), items: b.items, loading: b.loading })),
      { key: 'top:movie', title: t.rows.top('movie'), items: data.top[0]?.data, loading: !!data.top[0]?.isPending, ranked: true },
      ...(data.discoverRows.fresh ? [{ key: 'fresh', title: t.rows.fresh, ...data.discoverRows.fresh }] : []),
      ...data.rows.slice(0, 2).map(({ genre, items, loading }) => ({ key: `genre:${genre.name}`, title: genreName(genre.name, t), items, loading })),
      ...data.discoverRows.themes.slice(0, 1).map((r) => ({ key: `theme:${r.key}`, title: t.rows.theme(r.key), items: r.items, loading: r.loading })),
      ...data.because.slice(1).map((b) => ({ key: `because:${b.title.id}`, title: t.rows.because(b.title.name), items: b.items, loading: b.loading })),
      { key: 'top:series', title: t.rows.top('series'), items: data.top[1]?.data, loading: !!data.top[1]?.isPending, ranked: true },
      ...(data.discoverRows.franchise ? [{ key: 'franchise', title: data.discoverRows.franchise.name, items: data.discoverRows.franchise.items, loading: data.discoverRows.franchise.loading }] : []),
      ...data.discoverRows.themes.slice(1).map((r) => ({ key: `theme:${r.key}`, title: t.rows.theme(r.key), items: r.items, loading: r.loading })),
      ...data.rows.slice(2).map(({ genre, items, loading }) => ({ key: `genre:${genre.name}`, title: genreName(genre.name, t), items, loading })),
      ...(data.libraries.data ?? []).map((lib, i) => {
        const kind = libraryKind(lib)
        const title = kind ? t.rows.newOf(kind.kind, kind.language && languageName(kind.language, t.locale)) : t.rows.newIn(lib.Name ?? '')
        return { key: `new:${lib.Id}`, title, items: data.newest[i], loading: !data.latest[i] || data.latest[i]!.isPending || !data.continuing }
      }),
    ],
    [t, data.watching.data, data.watching.isPending, data.mine, data.favorites.isPending, data.continuing, data.rows, data.libraries.data, data.newest, data.latest, data.because, data.top, data.discoverRows, data.forYou],
  )
  return (
    <TvRowsPage
      title={t.nav.home}
      featured={data.featured.data?.[0]}
      featuredPending={data.featured.isPending}
      rows={rows}
      empty={<p className="text-26 text-muted-foreground">{t.rows.emptyTitle}</p>}
    />
  )
}
