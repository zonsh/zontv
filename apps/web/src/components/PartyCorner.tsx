import {
  Avatar,
  AvatarGroup,
  Button,
  CopyButton,
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
  Spinner,
  toast,
} from '@zonsh/ui'
import { PlayIcon, UsersIcon } from 'licht-icons/react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n'
import { leaveParty, startParty, useParty } from '../lib/party'
import { TICKS_PER_SECOND } from '../lib/format'
import { joinPlayback } from '../lib/partyPlayer'
import { useSession } from '../lib/session'
import { quietly } from '../lib/errors'

/**
 * The player's corner for watching together: start a party with what plays, or, in one, who is
 * there, the link to send, and the way out. Inside the player, so it stays in full screen, and it
 * goes with the controls when they do; the wait for everyone stays.
 */
export function PartyCorner({ itemId, video }: { itemId: string; video: React.RefObject<HTMLVideoElement | null> }) {
  const t = useT()
  const userName = useSession((s) => s.session?.userName) ?? ''
  const { groupId, members, state, pending, blocked, problem } = useParty()
  const [layer, setLayer] = useState<HTMLDivElement | null>(null)
  const corner = useRef<HTMLDivElement>(null)

  // zon/ui's player has no place for an action in its title bar: the bar keeps clear of this
  // corner instead (index.css), by its width as it changes (a label, the faces in a party), so the
  // title is cut short before it runs under the button.
  useEffect(() => {
    const el = corner.current
    const player = el?.closest<HTMLElement>('[data-slot="video-player"]')
    if (!el || !player) return
    const resize = new ResizeObserver(() => player.style.setProperty('--party-corner', `${el.offsetWidth}px`))
    resize.observe(el)
    return () => {
      resize.disconnect()
      player.style.removeProperty('--party-corner')
    }
  }, [])
  // A party that ends under the viewer (it was closed, or the way back to it ran out) says so at
  // once: the popover, where the reason also shows, is closed while watching.
  const wasIn = useRef(groupId)
  useEffect(() => {
    if (wasIn.current && !groupId && problem) toast.error(t.party[problem])
    wasIn.current = groupId
  }, [groupId, problem, t])
  const link = groupId ? new URL(`/party/${groupId}`, location.href).href : undefined

  const start = () =>
    void startParty(t.party.groupName(userName), itemId, (video.current?.currentTime ?? 0) * TICKS_PER_SECOND).catch(quietly('starting a watch party'))

  return (
    <div ref={setLayer} data-party-corner className="pointer-events-none size-full">
      {/* The others play, but this browser plays with sound only after a tap here. */}
      {groupId && blocked && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <div className="pointer-events-auto flex max-w-xs flex-col items-center gap-3 rounded-item material-menu p-5 text-center">
            <Button size="lg" onClick={() => video.current && joinPlayback(video.current)}>
              <PlayIcon />
              {t.party.watchAlong}
            </Button>
            <p className="text-13 text-muted-foreground">{t.party.watchAlongDescription}</p>
          </div>
        </div>
      )}
      <div ref={corner} className="pointer-events-auto absolute top-3 right-3 mr-[max(0px,calc(var(--window-controls-end,0px)-0.75rem))] flex flex-col items-end gap-2">
        <div data-party-button className="transition-opacity duration-(--duration-fade) ease-(--ease) in-data-idle:pointer-events-none in-data-idle:opacity-0">
          {/* What went wrong (a start that failed, a party that ended) shows here until it's closed. */}
          <Popover onOpenChange={(open) => !open && problem && useParty.setState({ problem: undefined })}>
            <PopoverTrigger
              render={
                // A round with its icon, as the player's other buttons; what it does is written out
                // under the pointer, or with the keyboard on it (on a TV the player's own label says it).
                <Button
                  variant="ghost"
                  size="sm"
                  className="group/party h-10 min-w-10 gap-0 rounded-full px-2.5 text-foreground pointer-coarse:h-11 pointer-coarse:min-w-11 [&_svg:not([class*='size-'])]:size-5"
                  aria-label={groupId ? t.party.title : t.party.start}
                >
                  {groupId ? (
                    <AvatarGroup size="sm" max={4}>
                      {members.map((name) => (
                        <Avatar key={name} name={name} size="sm" />
                      ))}
                    </AvatarGroup>
                  ) : (
                    <UsersIcon />
                  )}
                  <span
                    aria-hidden
                    className="grid grid-cols-[0fr] opacity-0 transition-[grid-template-columns,opacity] duration-(--duration-glide) ease-(--ease-glide) group-hover/party:grid-cols-[1fr] group-hover/party:opacity-100 group-focus-visible/party:grid-cols-[1fr] group-focus-visible/party:opacity-100 group-data-popup-open/party:grid-cols-[1fr] group-data-popup-open/party:opacity-100 pointer-coarse:hidden in-[.tv]:hidden"
                  >
                    <span className="min-w-0 overflow-hidden">
                      <span className="block ps-2 pe-1 whitespace-nowrap">{groupId ? t.party.watching(members.length) : t.party.start}</span>
                    </span>
                  </span>
                </Button>
              }
            />
            {/* Kept in the player, not the page: in full screen only the player shows. In the whole
                layer, not the corner, which narrows when a party starts (the button's label) and
                would carry the popup out of the window with it. */}
            <PopoverContent align="end" className="pointer-events-auto w-80" portal={{ container: layer }}>
              <PopoverTitle>{t.party.title}</PopoverTitle>
              {groupId ? (
                <div className="flex flex-col gap-4">
                  <ul className="flex flex-col gap-2">
                    {members.map((name) => (
                      <li key={name} className="flex items-center gap-2 text-15">
                        <Avatar name={name} size="sm" />
                        {name}
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-col gap-1.5">
                    <p className="font-mono text-12 text-muted-foreground uppercase">{t.party.invite}</p>
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 truncate rounded-item bg-control-surface px-2 py-1.5 text-13">{link}</code>
                      <CopyButton value={link!} size="sm" labels={{ copy: t.party.copy, copied: t.party.copied }} />
                    </div>
                  </div>
                  <Button variant="secondary" onClick={() => void leaveParty()}>
                    {t.party.leave}
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  {problem && (
                    <p role="alert" className="text-13 text-destructive">
                      {problem === 'failed' ? t.party.startFailed : t.party[problem]}
                    </p>
                  )}
                  <PopoverDescription>{t.party.startDescription}</PopoverDescription>
                  <Button onClick={start} disabled={pending}>
                    {pending ? <Spinner /> : <UsersIcon />}
                    {t.party.startAction}
                  </Button>
                </div>
              )}
            </PopoverContent>
          </Popover>
        </div>
        {groupId && state === 'Waiting' && (
          <p role="status" className="flex items-center gap-2 rounded-item material-menu px-3 py-1.5 text-13 text-foreground">
            <Spinner />
            {t.party.waiting}
          </p>
        )}
      </div>
    </div>
  )
}
