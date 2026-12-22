import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
  Skeleton,
  Spinner,
  toast,
} from '@zonsh/ui'
import { FilmIcon } from 'licht-icons/react'
import { useState, type FormEvent } from 'react'
import { useT } from '../i18n'
import { findTitle, identifyAs, librarySearches, type Identification } from '../lib/adminActions'
import { useItem } from '../lib/queries'
import { Picture } from './Picture'
import { keys, nameOf } from '@zontv/core'

/**
 * For an admin, a film or show the server took for another: looked up again by name and year, or
 * by an id, and the right one picked.
 */
export function IdentifyDialog({ item, open, onOpenChange }: { item: BaseItemDto; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent labels={{ close: t.identify.close }}>
        <DialogHeader>
          <DialogTitle>{t.identify.title}</DialogTitle>
          <DialogDescription>{t.identify.description}</DialogDescription>
        </DialogHeader>
        {open && <Identify item={item} close={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

interface Query {
  name: string
  year?: number
  id?: string
}

/**
 * The name and year in the title's folder (`Name (2004)`), as library managers
 * name it from what they know the title to be, so it's what to search for when the server's match is wrong.
 */
function fromFolder(item: BaseItemDto): Query | undefined {
  const parts = item.Path?.split(/[\\/]/) ?? []
  // A film's path is its file, a show's its folder.
  const folder = item.Type === 'Movie' ? parts.at(-2) : parts.at(-1)
  const found = folder?.match(/^(.+?)\s*\((\d{4})\)/)
  return found ? { name: found[1]!, year: Number(found[2]) } : undefined
}

function Identify({ item: given, close }: { item: BaseItemDto; close: () => void }) {
  // A card's title lacks its file and ids; the full one has them.
  const full = useItem(given.Id)
  if (full.isLoading)
    return (
      <DialogBody>
        <Skeleton className="h-16 w-full" />
      </DialogBody>
    )
  return <Lookup item={full.data ?? given} close={close} />
}

function Lookup({ item, close }: { item: BaseItemDto; close: () => void }) {
  const t = useT()
  const qc = useQueryClient()
  const [query, setQuery] = useState<Query>(() => fromFolder(item) ?? { name: item.Name ?? '', year: item.ProductionYear ?? undefined })
  const [applying, setApplying] = useState<Identification>()
  const searches = useQuery({ queryKey: keys.identify(item.Id, 'library'), staleTime: Infinity, queryFn: () => librarySearches(item) })
  const results = useQuery({
    queryKey: keys.identify(item.Id, query),
    enabled: (searches.data === true || searches.isError) && !!(query.name.trim() || query.id?.trim()),
    staleTime: Infinity,
    queryFn: () => findTitle(item, query),
  })

  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const year = Number(form.get('year'))
    setQuery({
      name: String(form.get('name') ?? ''),
      year: year > 0 ? year : undefined,
      id: String(form.get('id') ?? '') || undefined,
    })
  }

  const choose = async (result: Identification) => {
    setApplying(result)
    const name = resultName(result)
    try {
      await identifyAs(item, result)
      toast.success(t.identify.done(name))
      close()
      // Its name, pictures and ids show differently everywhere now.
      void qc.invalidateQueries({ predicate: (q) => nameOf(q) !== 'identify' && nameOf(q) !== 'artwork' })
    } catch {
      toast.error(t.actions.failed)
      setApplying(undefined)
    }
  }

  const file = item.Path?.split(/[\\/]/).pop()
  return (
    <DialogBody className="@container flex flex-col gap-5">
      {file && <p className="truncate font-mono text-xs text-muted-foreground">{t.identify.file(file)}</p>}
      <form className="grid gap-3 @md:grid-cols-[minmax(0,1fr)_6rem_10rem_auto] @md:items-end" onSubmit={search}>
        <Field name="name">
          <FieldLabel>{t.identify.name}</FieldLabel>
          <Input defaultValue={query.name} autoComplete="off" />
        </Field>
        <Field name="year">
          <FieldLabel>{t.identify.year}</FieldLabel>
          <Input defaultValue={query.year ?? ''} inputMode="numeric" autoComplete="off" />
        </Field>
        <Field name="id">
          <FieldLabel>{t.identify.id}</FieldLabel>
          <Input autoComplete="off" />
        </Field>
        <Button type="submit" variant="secondary" disabled={!!applying}>
          {t.identify.search}
        </Button>
      </form>

      {searches.data === false && (
        <Alert>
          <AlertDescription>{t.identify.offline}</AlertDescription>
        </Alert>
      )}
      {results.isError && (
        <Alert tone="destructive">
          <AlertDescription>{t.actions.failed}</AlertDescription>
        </Alert>
      )}
      {results.isFetching && !results.data && (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      )}
      {results.data?.length === 0 && <p className="text-sm text-muted-foreground">{t.identify.nothing}</p>}
      {!!results.data?.length && (
        <ItemGroup className="gap-2">
          {results.data.map((result, i) => {
            const name = resultName(result)
            // Sources' names come in either case (a library manager's `anilist`, the plugin's `AniList`).
            const known = new Map(Object.entries(item.ProviderIds ?? {}).map(([source, id]) => [source.toLowerCase(), id]))
            const current = Object.entries(result.ProviderIds ?? {}).some(([source, id]) => !!id && known.get(source.toLowerCase()) === id)
            return (
              <Item
                key={`${i}-${result.ProviderIds?.Tmdb ?? result.ProviderIds?.Imdb}`}
                variant="outline"
                render={<button type="button" disabled={!!applying} onClick={() => void choose(result)} />}
                aria-label={t.identify.choose(name)}
                className="text-left disabled:opacity-60"
              >
                <ItemMedia className="h-24 w-16 shrink-0 overflow-hidden border border-border bg-muted">
                  {/* None, or one the provider doesn't send: the same placeholder, not a broken mark. */}
                  <Picture
                    src={result.ImageUrl ?? undefined}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="size-full object-cover"
                    fallback={<FilmIcon className="m-auto text-muted-foreground" />}
                  />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>
                    {name}
                    {applying === result && <Spinner className="ml-2 size-4" />}
                  </ItemTitle>
                  <ItemDescription className="line-clamp-2">{result.Overview}</ItemDescription>
                  <p className="font-mono text-xs text-muted-foreground">
                    {[
                      result.SearchProviderName,
                      result.ProviderIds?.Tmdb && `TMDB ${result.ProviderIds.Tmdb}`,
                      result.ProviderIds?.Imdb,
                      result.ProviderIds?.Tvdb && `TVDB ${result.ProviderIds.Tvdb}`,
                      result.ProviderIds?.AniList && `AniList ${result.ProviderIds.AniList}`,
                      current && t.identify.current,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </ItemContent>
              </Item>
            )
          })}
        </ItemGroup>
      )}
    </DialogBody>
  )
}

/** A search result as it is named to the admin: with its year, when the source knows it. */
function resultName(result: Identification): string {
  return result.ProductionYear ? `${result.Name} (${result.ProductionYear})` : (result.Name ?? '')
}
