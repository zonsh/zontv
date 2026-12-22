import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  Button,
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
  toast,
} from '@zonsh/ui'
import { BookmarkMinusIcon, BookmarkPlusIcon, CheckCircleIcon, DotCircleIcon, ArrowUpRightIcon, HomeIcon, ImageIcon, XCircleIcon, MoreIcon, PlayIcon, RefreshCwIcon, FileQuestionIcon, TvIcon } from 'licht-icons/react'
import { useState, type ComponentProps, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useT } from '../i18n'
import { jellyfinPage, refreshMetadata, removeFromContinue, setFavourite, setWatched } from '../lib/actions'
import { displayTitle, episodeLabel } from '../lib/format'
import { usePlay } from '../lib/play'
import { titlePath } from '../lib/routes'
import { useMe } from '../lib/profile'
import { refreshFavourites, refreshWatchState } from '../lib/queries'
import { lazyPart } from './LazyPart'

const { Part: ArtworkDialog } = lazyPart(() => import('./ArtworkDialog').then((m) => m.ArtworkDialog))
const { Part: IdentifyDialog } = lazyPart(() => import('./IdentifyDialog').then((m) => m.IdentifyDialog))

interface Action {
  key: string
  label: string
  icon: typeof HomeIcon
  run: () => void
  /** Starts a group of its own (the admin's). */
  apart?: boolean
}

interface Options {
  /** The title is in "Continue watching" here, which it can be taken out of. */
  inContinue?: boolean
  /** Offer playing it (where no Play button is in view, as on a card). */
  play?: boolean
}

/**
 * What can be done with a title, by whoever is watching: seen or not, My list, and for an admin its
 * metadata and artwork. With the dialogs those open, shown beside the menu (which closes as one opens).
 */
function useTitleActions(item: BaseItemDto, { inContinue, play }: Options = {}): { actions: Action[]; dialogs: ReactNode } {
  const t = useT()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const admin = !!useMe().data?.Policy?.IsAdministrator
  const player = usePlay(item)
  const watched = !!item.UserData?.Played
  const favourite = !!item.UserData?.IsFavorite
  const [dialog, setDialog] = useState<'identify' | 'artwork'>()
  type Name = 'identify' | 'artwork'
  // Each loaded once first opened, and kept: closing still animates. Apart, so one whose code
  // didn't come doesn't take the other with it, or toast about a dialog never opened.
  const [opened, setOpened] = useState<ReadonlySet<Name>>(new Set())
  const opener = (name: Name) => (open: boolean) => {
    if (open) setOpened((was) => (was.has(name) ? was : new Set(was).add(name)))
    setDialog((now) => (open ? name : now === name ? undefined : now))
  }
  // A dialog whose code didn't come: closed, and asked for again on its next opening.
  const failed = (name: Name) => () => {
    setDialog((now) => (now === name ? undefined : now))
    setOpened((was) => {
      const next = new Set(was)
      next.delete(name)
      return next
    })
  }
  // A film taken for another can be identified again; a show is named by its folder.
  const identifies = admin && (item.Type === 'Movie' || item.Type === 'Series')
  const artwork = admin && (item.Type === 'Movie' || item.Type === 'Series')

  // Done, then everything that shows it asked again; said briefly, as it's out of sight on a card.
  // A change to My list only refreshes My list and the title, not everything that shows progress.
  const run = (work: () => Promise<void>, done?: string, refresh: (qc: QueryClient) => Promise<void> = refreshWatchState) => async () => {
    try {
      await work()
      if (done) toast.success(done)
    } catch {
      toast.error(t.actions.failed)
    }
    void refresh(qc)
  }

  const actions: Action[] = []
  if (play) actions.push({ key: 'play', label: player.label, icon: PlayIcon, run: () => void player.play() })
  actions.push(
    watched
      ? { key: 'watched', label: t.actions.markUnwatched, icon: DotCircleIcon, run: run(() => setWatched(item, false), t.actions.markedUnwatched) }
      : { key: 'watched', label: t.actions.markWatched, icon: CheckCircleIcon, run: run(() => setWatched(item, true), t.actions.markedWatched) },
  )
  if (inContinue)
    actions.push({ key: 'continue', label: t.actions.removeFromContinue, icon: XCircleIcon, run: run(() => removeFromContinue(item), t.actions.removedFromContinue) })
  if (item.Type !== 'Episode' && item.Type !== 'Season')
    actions.push(
      favourite
        ? { key: 'list', label: t.actions.removeFromList, icon: BookmarkMinusIcon, run: run(() => setFavourite(item, false), undefined, refreshFavourites) }
        : { key: 'list', label: t.actions.addToList, icon: BookmarkPlusIcon, run: run(() => setFavourite(item, true), undefined, refreshFavourites) },
    )
  if (item.Type === 'Episode' && item.SeriesId)
    actions.push({ key: 'show', label: t.actions.goToShow, icon: TvIcon, run: () => navigate(titlePath(item.SeriesId)) })
  if (admin) {
    actions.push({ key: 'refresh', label: t.actions.refreshMetadata, icon: RefreshCwIcon, apart: true, run: run(() => refreshMetadata(item), t.actions.refreshing) })
    const page = jellyfinPage(item)
    if (identifies) actions.push({ key: 'identify', label: t.actions.identify, icon: FileQuestionIcon, run: () => opener('identify')(true) })
    if (artwork) actions.push({ key: 'artwork', label: t.actions.artwork, icon: ImageIcon, run: () => opener('artwork')(true) })
    if (page) actions.push({ key: 'edit', label: t.actions.editInJellyfin, icon: ArrowUpRightIcon, run: () => window.open(page, '_blank', 'noopener') })
  }
  const dialogs = (
    <>
      {/* Admins' tools, each loaded the first time it's opened. */}
      {identifies && opened.has('identify') && (
        <IdentifyDialog item={item} open={dialog === 'identify'} onOpenChange={opener('identify')} onFail={failed('identify')} />
      )}
      {artwork && opened.has('artwork') && (
        <ArtworkDialog item={item} open={dialog === 'artwork'} onOpenChange={opener('artwork')} onFail={failed('artwork')} />
      )}
    </>
  )
  return { actions, dialogs }
}

/** The title's actions behind a "…" button: on a title's page, on an episode's row. */
export function TitleMenu({
  item,
  large,
  ...options
}: {
  item: BaseItemDto
  /** Beside the large buttons of a title's page: as tall as they are, raised like them. */
  large?: boolean
} & Options) {
  const t = useT()
  const { actions, dialogs } = useTitleActions(item, options)
  return (
    <>
      <Menu>
        <MenuTrigger
          render={
            <Button
              variant={large ? 'secondary' : 'ghost'}
              size={large ? 'lg' : 'icon'}
              // An episode's own name, not its show's: every row of a season has one.
              aria-label={t.actions.more(episodeLabel(item, t) ?? (item.Type === 'Season' ? (item.Name ?? '') : displayTitle(item)))}
              className={large ? 'aspect-square px-0' : undefined}
            />
          }
        >
          <MoreIcon />
        </MenuTrigger>
        <MenuContent align="end">
          {actions.map((a) => (
            <MenuGroupItem key={a.key} action={a} separator={MenuSeparator} item={MenuItem} />
          ))}
        </MenuContent>
      </Menu>
      {dialogs}
    </>
  )
}

type MenuContentProps = ComponentProps<typeof MenuContent>
type Anchor = NonNullable<MenuContentProps['positioner']>['anchor']

/**
 * The same actions at a point: a right click on a card, a long press on a phone, or the context-menu
 * key. One for all of a page's cards (CardMenu), opened by them rather than by a trigger of its own.
 */
export function TitleMenuAt({
  item,
  anchor,
  open,
  onOpenChange,
  finalFocus,
  ...options
}: {
  item: BaseItemDto
  anchor: Anchor
  open: boolean
  onOpenChange: (open: boolean, details: { reason: string }) => void
  /** Where focus goes back to once it closes: the card, as there is no trigger. */
  finalFocus?: MenuContentProps['finalFocus']
} & Options) {
  const { actions, dialogs } = useTitleActions(item, options)
  return (
    <>
      <Menu open={open} onOpenChange={onOpenChange}>
        <MenuContent positioner={{ anchor }} side="bottom" align="start" sideOffset={4} finalFocus={finalFocus}>
          {actions.map((a) => (
            <MenuGroupItem key={a.key} action={a} separator={MenuSeparator} item={MenuItem} />
          ))}
        </MenuContent>
      </Menu>
      {dialogs}
    </>
  )
}

function MenuGroupItem({
  action: a,
  separator: Separator,
  item: Item,
}: {
  action: Action
  separator: (props: object) => ReactNode
  item: (props: { onClick: () => void; children: ReactNode }) => ReactNode
}) {
  return (
    <>
      {a.apart && <Separator />}
      <Item onClick={a.run}>
        <a.icon />
        {a.label}
      </Item>
    </>
  )
}
