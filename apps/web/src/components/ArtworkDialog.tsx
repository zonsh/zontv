import type { BaseItemDto, RemoteImageInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { ImageType } from '@jellyfin/sdk/lib/generated-client/models'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  AlertDescription,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Skeleton,
  Spinner,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
  toast,
} from '@zonsh/ui'
import { CheckIcon } from 'licht-icons/react'
import { useState } from 'react'
import { useT } from '../i18n'
import { chooseArtwork, findArtwork, type ArtworkType } from '../lib/adminActions'
import { displayTitle } from '../lib/format'
import { Picture } from './Picture'
import { IMAGE_QUALITY, itemImageUrl, keys, nameOf } from '@zontv/core'
import { getApi } from '../lib/session'

/** For an admin: the title's poster, background or logo picked from what the server's sources have. */
export function ArtworkDialog({ item, open, onOpenChange }: { item: BaseItemDto; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT()
  const kinds: { type: ArtworkType; label: string; shape: string }[] = [
    { type: ImageType.Primary, label: t.artwork.poster, shape: 'aspect-[2/3]' },
    { type: ImageType.Backdrop, label: t.artwork.background, shape: 'aspect-video' },
    // The wide cards (Continue watching, episodes) show this before the background.
    { type: ImageType.Thumb, label: t.artwork.thumb, shape: 'aspect-video' },
    { type: ImageType.Logo, label: t.artwork.logo, shape: 'aspect-[5/2]' },
  ]
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="full" labels={{ close: t.artwork.close }}>
        <DialogHeader>
          <DialogTitle>{t.artwork.title(displayTitle(item))}</DialogTitle>
          <DialogDescription>{t.artwork.description}</DialogDescription>
        </DialogHeader>
        {open && (
          <DialogBody>
            <Tabs defaultValue={ImageType.Primary}>
              <TabsList>
                {kinds.map((k) => (
                  <TabsTab key={k.type} value={k.type}>
                    {k.label}
                  </TabsTab>
                ))}
              </TabsList>
              {kinds.map((k) => (
                <TabsPanel key={k.type} value={k.type} className="pt-4">
                  <Pictures item={item} {...k} />
                </TabsPanel>
              ))}
            </Tabs>
          </DialogBody>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Pictures({ item, type, label, shape }: { item: BaseItemDto; type: ArtworkType; label: string; shape: string }) {
  const t = useT()
  const qc = useQueryClient()
  const [saving, setSaving] = useState<RemoteImageInfo>()
  // What was picked in this tab: it stays open, so another tab's picture can be picked next.
  const [chosen, setChosen] = useState<string>()
  const images = useQuery({
    queryKey: keys.artwork(item.Id, type),
    staleTime: 5 * 60_000,
    queryFn: () => findArtwork(item, type),
  })
  // As many side by side as the screen has room for; logos, wide and light, on a dark field.
  const grid =
    type === ImageType.Primary
      ? 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-10'
      : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5'

  const choose = async (image: RemoteImageInfo) => {
    setSaving(image)
    try {
      await chooseArtwork(item, image, type)
      toast.success(t.artwork.done)
      setChosen(image.Url ?? undefined)
      void qc.invalidateQueries({ predicate: (q) => nameOf(q) !== 'identify' && nameOf(q) !== 'artwork' })
    } catch {
      toast.error(t.actions.failed)
    } finally {
      setSaving(undefined)
    }
  }

  // The picture in use now, first in the grid: what a pick would replace. Its tag changes once
  // a pick is saved and the title is asked for again, so the new one shows here then.
  const tag = type === ImageType.Backdrop ? item.BackdropImageTags?.[0] : item.ImageTags?.[type]
  const current =
    item.Id && tag ? itemImageUrl(getApi(), item.Id, type, { maxWidth: type === ImageType.Primary ? 400 : 640, tag, quality: IMAGE_QUALITY }) : undefined
  const currentTile = current && (
    <figure className="flex flex-col gap-1.5" aria-label={t.artwork.currentLabel(label)}>
      <span className={`relative block w-full overflow-hidden border border-border ring-2 ring-foreground ${shape} ${type === ImageType.Logo ? 'bg-background p-3' : 'bg-muted'}`}>
        <Picture src={current} className={`size-full ${type === ImageType.Logo ? 'object-contain' : 'object-cover'}`} />
        <span className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-primary text-primary-foreground">
          <CheckIcon className="size-4" />
        </span>
      </span>
      <figcaption className="truncate font-mono text-11 text-foreground">{t.artwork.current}</figcaption>
    </figure>
  )

  if (images.isError)
    return (
      <Alert tone="destructive">
        <AlertDescription>{t.actions.failed}</AlertDescription>
      </Alert>
    )
  if (images.isPending)
    return (
      <div className={`grid gap-3 ${grid}`}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          // A tile as it will be, its caption line too, so the grid doesn't grow when they come.
          <div key={i} className="flex flex-col gap-1.5">
            <Skeleton shape="item" className={`w-full rounded-none ${shape}`} />
            <Skeleton shape="text" className="w-2/3 font-mono text-11" />
          </div>
        ))}
      </div>
    )
  if (!images.data.length)
    return (
      <div className="flex flex-col gap-4">
        {currentTile && <div className={`grid gap-3 ${grid}`}>{currentTile}</div>}
        <p className="text-sm text-muted-foreground">{t.artwork.nothing}</p>
      </div>
    )
  return (
    <div className={`grid gap-3 ${grid}`}>
      {currentTile}
      {images.data.map((image, i) => (
        <button
          key={image.Url ?? i}
          type="button"
          disabled={!!saving}
          onClick={() => void choose(image)}
          aria-label={t.artwork.choose(label, i + 1)}
          aria-pressed={!!image.Url && image.Url === chosen}
          className="group flex flex-col gap-1.5 text-left disabled:opacity-60"
        >
          <span
            // A cover like every other: square, a hairline edge, its own fill (the page's ground
            // behind a logo). Focus is the global outline on the button; the ring is the pointer's.
            className={`relative block w-full overflow-hidden border border-border ${shape} ${type === ImageType.Logo ? 'bg-background p-3' : 'bg-muted'} transition group-hover:ring-2 group-hover:ring-ring`}
          >
            {/* A provider's thumbnail that doesn't load leaves the tile's own fill, not a broken mark. */}
            <Picture
              src={image.ThumbnailUrl ?? image.Url ?? undefined}
              loading="lazy"
              referrerPolicy="no-referrer"
              className={`size-full ${type === ImageType.Logo ? 'object-contain' : 'object-cover'}`}
            />
            {!!image.Url && image.Url === chosen && saving !== image && (
              <span className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-primary text-primary-foreground">
                <CheckIcon className="size-4" />
              </span>
            )}
            {saving === image && (
              <span className="absolute inset-0 grid place-items-center bg-black/50">
                <Spinner className="size-6 text-foreground" />
              </span>
            )}
          </span>
          <span className="truncate font-mono text-11 text-muted-foreground">
            {[image.ProviderName, image.Language?.toUpperCase(), image.Width && image.Height && `${image.Width}×${image.Height}`].filter(Boolean).join(' · ')}
          </span>
        </button>
      ))}
    </div>
  )
}
