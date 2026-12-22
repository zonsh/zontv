import type { UserDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import { onlineManager, useQueries, useQuery } from '@tanstack/react-query'
import {
  Avatar,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Display,
  Form,
  OtpField,
  Spinner,
  toast,
} from '@zonsh/ui'
import { CloseIcon, PlusIcon } from 'licht-icons/react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { PasswordField } from '../components/PasswordField'
import { usePasswordSignIn } from '../lib/usePasswordSignIn'
import { TvLogo } from '../components/TvLogo'
import { useT } from '../i18n'
import { markPicked } from '../lib/picker'
import { avatarUrl, pinHash, pinOf } from '../lib/profile'
import { deviceProfile, type OpenRefusal } from '../lib/accounts'
import { useConnection } from '../lib/connection'
import { asker, clientFor, DEFAULT_SERVER, normalizeServerUrl, onAccounts, useSession, type Session } from '../lib/session'
import { useExclusive } from '../lib/useExclusive'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { problemOf } from '../lib/errors'
import { idOf, keys } from '@zontv/core'
import { isTv } from '../tv/detect'
import { useInitialFocus } from '../tv/spatial'

interface Profile {
  userId: string
  name: string
  image?: string
  /** Signed in on this device with a token the server still takes: no password needed. */
  ready: boolean
  /** Signed in on this device at all (else one the server shows, not yet here). */
  here: boolean
  /** An admin: asks for its password each time, so nobody on a shared device walks into it. */
  admin: boolean
  /** Its PIN's hash, where it has one: asked before it opens. On ZonTV's accounts only that there is one. */
  pin: string | null
  /** On ZonTV's accounts: the server opens it, and checks the PIN. */
  own: boolean
  /** Whether `pin` is the server's answer: until then a PIN may be there and nobody knows. */
  pinKnown: boolean
  /** Asks the server again, for a profile whose check hasn't answered yet. */
  recheck?: () => Promise<{ isSuccess: boolean; data?: { user: UserDto; pin: string | null } }>
}

/** Each profile on this device, checked with its own token (a revoked one needs the password again). */
function useDeviceProfiles(profiles: Session[]) {
  return useQueries({
    queries: profiles.map((p) => ({
      queryKey: keys.profile(p.userId, p.accessToken),
      staleTime: 5 * 60_000,
      retry: false,
      // Offline a check fails at once (unreachable, not refused: the PIN stays unknown) rather than
      // pausing, which would leave a touch on the profile waiting for the network with no word why.
      networkMode: 'always' as const,
      meta: { otherProfile: true },
      queryFn: async () => {
        if (onAccounts(p)) {
          const own = await deviceProfile(asker(), p.userId)
          const user: UserDto = { Id: own.id, Name: own.name, PrimaryImageTag: own.picture, Policy: { IsAdministrator: own.admin } as UserDto['Policy'] }
          return { user, pin: own.pin ? 'on' : null }
        }
        // A PIN that couldn't be read is unknown, never "none": the check fails and asks again.
        const [user, pin] = await Promise.all([
          getUserApi(clientFor(p.serverUrl, p.accessToken)).getCurrentUser().then((r) => r.data),
          pinOf(p.serverUrl, p.accessToken, p.userId),
        ])
        return { user, pin }
      },
    })),
  })
}

/** The profiles the server shows on its sign-in screen (none, if it hides them all). */
function usePublicProfiles(server: string) {
  return useQuery({
    queryKey: keys.publicUsers(server),
    staleTime: 5 * 60_000,
    meta: { otherProfile: true },
    queryFn: async () => (await getUserApi(clientFor(server)).getPublicUsers()).data,
  })
}

// The same address as the avatar elsewhere in the app, so it's fetched and cached once.
const imageOf = (server: string, user: UserDto | undefined) => avatarUrl(user, 256, clientFor(server))

/**
 * "Who's watching?" — every profile signed in on this device opens at a touch; one the server
 * shows but this device hasn't signed in yet asks for its password once.
 */
export function Profiles() {
  const t = useT()
  const navigate = useNavigate()
  const state = useLocation().state as { from?: string; back?: boolean } | null
  const from = state?.from ?? '/'
  const { session, profiles, switchTo, open: openOwn, remove } = useSession()
  const signedOut = useConnection((s) => s.signedOut)
  useDocumentTitle(t.profiles.title)
  const server = normalizeServerUrl(session?.serverUrl ?? profiles.at(-1)?.serverUrl ?? DEFAULT_SERVER)
  const checked = useDeviceProfiles(profiles)
  const publicUsers = usePublicProfiles(server).data ?? []
  const [asking, setAsking] = useState<{ name: string; admin?: boolean }>()
  const [pinFor, setPinFor] = useState<Profile>()
  const [managing, setManaging] = useState(false)
  /** The profile whose check is being asked again, after a touch. */
  const [checking, setChecking] = useState<string>()
  // A removal takes its button with it: the focus goes on to the next profile's (or the one
  // before, or Done, or with none left the heading) rather than to nowhere, and the removal is said.
  const removeButtons = useRef(new Map<string, HTMLButtonElement>())
  const doneButton = useRef<HTMLButtonElement>(null)
  const page = useRef<HTMLElement>(null)
  const focusNext = useRef<string | null>(undefined)
  const [removed, setRemoved] = useState('')
  // On a TV the remote starts on the profile watching (else the first).
  useInitialFocus(isTv)

  const onDevice: Profile[] = profiles.map((p, i) => {
    const check = checked[i]
    const { user, pin = null } = check?.data ?? {}
    // Only a sign-in the server refused needs the password; an unanswered check (offline) doesn't.
    const refused = check?.isError && problemOf(check.error) === 'signedOut'
    return {
      userId: p.userId,
      name: user?.Name ?? p.userName,
      image: imageOf(p.serverUrl, user),
      ready: !refused,
      here: true,
      admin: !!user?.Policy?.IsAdministrator,
      pin,
      own: onAccounts(p),
      pinKnown: !!check?.isSuccess,
      recheck: check?.refetch,
    }
  })
  const elsewhere: Profile[] = publicUsers
    .filter((u) => u.Id && !profiles.some((p) => p.userId === u.Id))
    .map((u) => ({ userId: idOf(u), name: u.Name ?? '', image: imageOf(server, u), ready: false, here: false, admin: false, pin: null, own: false, pinKnown: true }))

  const removeProfile = (profile: Profile) => {
    const index = onDevice.findIndex((p) => p.userId === profile.userId)
    focusNext.current = (onDevice[index + 1] ?? onDevice[index - 1])?.userId ?? null
    remove(profile.userId)
    setRemoved(t.profiles.removed(profile.name))
  }
  useLayoutEffect(() => {
    const next = focusNext.current
    if (next === undefined) return
    focusNext.current = undefined
    const heading = page.current?.querySelector('h1')
    const target = (next && removeButtons.current.get(next)) || doneButton.current || heading
    if (target === heading) heading?.setAttribute('tabindex', '-1')
    target?.focus()
  }, [profiles])

  // On a TV, the chosen face comes forward while everything else steps back into black, and the
  // app opens out of that, as the streaming apps do. Elsewhere it opens at once.
  const enter = (userId: string, then: () => void) => {
    const chosen = page.current?.querySelector<HTMLElement>(`[data-tv-profile-id="${userId}"]`)
    if (!isTv || !chosen || matchMedia('(prefers-reduced-motion: reduce)').matches) return then()
    const ease = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
    const others = [...(page.current?.querySelectorAll<HTMLElement>('h1, li, [data-slot="button"]') ?? [])].filter((el) => !el.contains(chosen))
    others.forEach((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: ease, fill: 'forwards' }))
    const face = chosen.firstElementChild as HTMLElement
    const box = face.getBoundingClientRect()
    const toCentre = `translate(${innerWidth / 2 - (box.left + box.width / 2)}px, ${innerHeight / 2 - (box.top + box.height / 2)}px)`
    chosen.animate([{ transform: 'none' }, { transform: `${toCentre} scale(1.35)` }], { duration: 520, easing: ease, fill: 'forwards' })
    chosen.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: 720, easing: 'ease-in', fill: 'forwards' }).finished.then(then, then)
  }
  // Opened from the menu, it goes back to where it was (no second entry in the history).
  const open = () => {
    markPicked()
    if (state?.back) navigate(-1)
    else navigate(from, { replace: true })
  }
  /** The server didn't open it at a touch (ZonTV's accounts): what it asks for instead. */
  const refused = (profile: Profile, { why }: OpenRefusal) => {
    if (why === 'pin') setPinFor(profile)
    else if (why === 'refused') toast.error(t.login.refused)
    else setAsking({ name: profile.name, admin: profile.admin })
  }
  const choose = async (chosen: Profile) => {
    // On ZonTV's accounts, one whose key has ended is opened anew rather than gone back to.
    const watching = chosen.userId === session?.userId && !(chosen.own && signedOut)
    let profile = chosen
    // Not answered yet (a slow server) or not readable: ask now, and open it only once the answer
    // says there's no PIN. Without an answer, its password is the way in.
    if (!watching && profile.ready && !profile.pinKnown) {
      if (checking) return
      // This page has no connection notice of its own: say why it can't be checked now.
      if (!onlineManager.isOnline()) return void toast.error(t.errors.offline)
      setChecking(profile.userId)
      const result = await profile.recheck?.().catch(() => undefined)
      setChecking(undefined)
      if (!result?.isSuccess || !result.data) return setAsking({ name: profile.name, admin: profile.admin })
      const { user, pin } = result.data
      profile = { ...profile, admin: !!user.Policy?.IsAdministrator, pin, pinKnown: true }
    }
    if (!profile.ready || (profile.admin && !watching)) return setAsking({ name: profile.name, admin: profile.admin })
    if (profile.pin && !watching) return setPinFor(profile)
    if (profile.own && !watching) {
      if (checking) return
      setChecking(profile.userId)
      const answer = await openOwn(profile.userId).catch(() => undefined)
      setChecking(undefined)
      if (!answer) return void toast.error(t.profiles.notOpened)
      if ('why' in answer) return refused(profile, answer)
      return enter(profile.userId, () => {
        answer.enter()
        open()
      })
    }
    enter(profile.userId, () => {
      switchTo(profile.userId)
      open()
    })
  }

  return (
    <main ref={page} data-tv-profiles="" className="relative flex min-h-dvh flex-col items-center justify-center px-6 py-24">
      {/* Outside the shell no header keeps it clear of the status bar (a home-screen iPhone). */}
      <TvLogo className="absolute top-[calc(env(safe-area-inset-top)+1.25rem)] left-6 ml-[max(0px,calc(var(--window-controls,0px)-2.5rem))] sm:left-10 lg:left-16 lg:ml-[max(0px,calc(var(--window-controls,0px)-4rem))]" />
      <Display as="h1" className="text-center">
        {managing ? t.profiles.manage : t.profiles.title}
      </Display>

      <ul className="mt-14 flex max-w-4xl flex-wrap justify-center gap-x-10 gap-y-12">
        {[...onDevice, ...(managing ? [] : elsewhere)].map((profile) => (
          <li key={profile.userId} className="relative">
            <button
              type="button"
              disabled={managing}
              aria-busy={checking === profile.userId}
              data-tv-focus=""
              data-tv-profile=""
              data-tv-profile-id={profile.userId}
              data-tv-default={profile.userId === session?.userId ? '' : undefined}
              onClick={() => void choose(profile)}
              className="group/profile focus-ring flex w-36 flex-col items-center gap-4 rounded-card p-2"
            >
              <Avatar
                size="2xl"
                name={profile.name}
                src={profile.image}
                className={`transition-shadow duration-(--duration) ease-(--ease) group-hover/profile:shadow-[0_0_0_3px_var(--background),0_0_0_5px_var(--foreground-soft)] ${managing ? 'opacity-60' : ''}`}
              />
              <span className="max-w-full truncate text-17 text-foreground-soft transition-colors duration-(--duration) group-hover/profile:text-foreground">
                {profile.name}
              </span>
              {profile.userId === session?.userId && <span className="eyebrow -mt-2">{t.profiles.watching}</span>}
              {checking === profile.userId && <Spinner size="sm" label={t.profiles.signingIn} className="-mt-2" />}
            </button>
            {/* Off this device, without its password: a profile signed in here for good otherwise stays. */}
            {managing && profile.here && (
              <Button
                variant="secondary"
                size="icon"
                ref={(button: HTMLButtonElement | null) => {
                  if (button) removeButtons.current.set(profile.userId, button)
                  else removeButtons.current.delete(profile.userId)
                }}
                aria-label={t.profiles.remove(profile.name)}
                data-tv-focus=""
                onClick={() => removeProfile(profile)}
                className="absolute top-1 right-3"
              >
                <CloseIcon />
              </Button>
            )}
          </li>
        ))}
        {!managing && (
          <li>
            <button
              type="button"
              data-tv-focus=""
              data-tv-profile=""
              onClick={() => navigate('/login?add', { state: { from } })}
              className="group/profile focus-ring flex w-36 flex-col items-center gap-4 rounded-card p-2"
            >
              <span className={`flex size-32 items-center justify-center rounded-full text-muted-foreground transition-colors duration-(--duration) group-hover/profile:text-foreground ${isTv ? 'border border-dashed border-field-edge group-hover/profile:border-foreground/40' : 'bg-white/10 group-hover/profile:bg-white/16'}`}>
                <PlusIcon className="size-8" aria-hidden />
              </span>
              <span className="text-17 text-foreground-soft transition-colors duration-(--duration) group-hover/profile:text-foreground">
                {t.profiles.add}
              </span>
            </button>
          </li>
        )}
      </ul>

      {onDevice.length > 0 && (
        <Button
          ref={doneButton}
          variant={managing ? 'primary' : 'ghost'}
          className="mt-12"
          data-tv-focus=""
          onClick={() => setManaging((m) => !m)}
        >
          {managing ? t.profiles.done : t.profiles.manage}
        </Button>
      )}

      <p aria-live="polite" className="sr-only">
        {removed}
      </p>

      <PasswordDialog server={server} profile={asking} onClose={() => setAsking(undefined)} onSignedIn={open} />
      <PinDialog
        profile={pinFor}
        onClose={() => setPinFor(undefined)}
        check={async (pin) => {
          if (!pinFor) return undefined
          if (!pinFor.own) {
            if (pinHash(pinFor.userId, pin) !== pinFor.pin) return t.profiles.wrongPin
            switchTo(pinFor.userId)
          } else {
            const answer = await openOwn(pinFor.userId, pin).catch(() => undefined)
            if (!answer) return t.profiles.notOpened
            if ('why' in answer) {
              if (answer.why === 'wait') return t.profiles.pinWait(Math.ceil(answer.waitMs / 60_000))
              if (answer.why === 'wrongPin') return answer.waitMs ? t.profiles.pinWait(Math.ceil(answer.waitMs / 60_000)) : t.profiles.wrongPin
              setPinFor(undefined)
              refused(pinFor, answer)
              return undefined
            }
            answer.enter()
          }
          setPinFor(undefined)
          open()
          return undefined
        }}
        // A PIN nobody remembers: the profile's password opens it too.
        onUsePassword={() => {
          if (!pinFor) return
          setAsking({ name: pinFor.name, admin: pinFor.admin })
          setPinFor(undefined)
        }}
      />
    </main>
  )
}

/** A profile's PIN, before it opens on a shared device. */
function PinDialog({
  profile,
  onClose,
  check: tryPin,
  onUsePassword,
}: {
  profile: Profile | undefined
  onClose: () => void
  /** Tries a PIN: opens the profile, or gives back what to say. */
  check: (pin: string) => Promise<string | undefined>
  onUsePassword: () => void
}) {
  const t = useT()
  const [value, setValue] = useState('')
  const [wrong, setWrong] = useState<string>()
  // One at a time: the server counts each.
  const { run: check, pending } = useExclusive(async (pin: string) => {
    const said = await tryPin(pin)
    setWrong(said)
    setValue('')
  })

  return (
    <Dialog
      open={!!profile}
      onOpenChange={(open) => {
        if (open) return
        setValue('')
        setWrong(undefined)
        onClose()
      }}
    >
      <DialogContent size="sm" labels={{ close: t.profiles.close }}>
        <DialogHeader>
          <DialogTitle>{profile && t.profiles.pin(profile.name)}</DialogTitle>
          <DialogDescription>{t.profiles.pinDescription}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-3">
          <OtpField
            length={4}
            size="lg"
            mask
            aria-label={profile ? t.profiles.pin(profile.name) : undefined}
            value={value}
            onValueChange={(next) => {
              setValue(next)
              if (next) setWrong(undefined)
            }}
            // Not disabled meanwhile: that would take the focus from it.
            aria-busy={pending}
            onValueComplete={(pin) => void check(pin)}
          />
          {wrong && (
            <p role="alert" className="text-sm text-destructive">
              {wrong}
            </p>
          )}
          <Button
            variant="link"
            onClick={() => {
              setValue('')
              setWrong(undefined)
              onUsePassword()
            }}
          >
            {t.profiles.usePassword}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** The password for a profile this device hasn't signed in yet (or whose sign-in ran out). */
function PasswordDialog({
  server,
  profile,
  onClose,
  onSignedIn,
}: {
  server: string
  profile: { name: string; admin?: boolean } | undefined
  onClose: () => void
  onSignedIn: () => void
}) {
  const t = useT()
  // An admin account is never locked, so a wrong password doesn't count down to it.
  const { submit, pending, error, clearError } = usePasswordSignIn(server, profile?.name, { onSignedIn, counted: !profile?.admin })

  return (
    <Dialog
      open={!!profile}
      onOpenChange={(open) => {
        if (open) return
        clearError()
        onClose()
      }}
    >
      <DialogContent size="sm" labels={{ close: t.profiles.close }}>
        <DialogHeader>
          <DialogTitle>{profile && t.profiles.password(profile.name)}</DialogTitle>
          <DialogDescription>{profile?.admin ? t.profiles.adminPassword : t.profiles.passwordDescription}</DialogDescription>
        </DialogHeader>
        <Form errors={error ? { password: error } : {}} onFormSubmit={submit}>
          <PasswordField username={profile?.name} error={error} />
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="secondary" />}>{t.profiles.cancel}</DialogClose>
            <Button type="submit" loading={pending} loadingLabel={t.profiles.signingIn}>
              {t.profiles.signIn}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
