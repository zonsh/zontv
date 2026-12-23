import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Field,
  FieldDescription,
  FieldItem,
  FieldLabel,
  Fieldset,
  FieldsetLegend,
  Heading,
  NativeSelect,
  NativeSelectOption,
  OtpField,
  Radio,
  RadioGroup,
  Section,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Spinner,
  Switch,
  ToggleGroup,
  ToggleGroupItem,
  toast,
} from '@zonsh/ui'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { SubtitlePlaybackMode as SubtitleMode } from '@jellyfin/sdk/lib/generated-client/models'
import { LogOutIcon } from 'licht-icons/react'
import { useState, type ReactNode } from 'react'
import { AvatarEditor } from '../components/AvatarEditor'
import { LoadError } from '../components/ErrorBoundary'
import { usePush } from '../lib/push'
import { isTv } from '../tv/detect'
import { isProfileLanguage } from '@zontv/core'
import { LANGUAGES, useLanguage, useT, type Language } from '../i18n'
import { isSubtitleSize, SUBTITLE_SCALE, SUBTITLE_SIZES, useDeviceSettings, usePreferences } from '../lib/preferences'
import {
  avatarUrl,
  removeAvatar,
  saveLanguage,
  savePin,
  savePreference,
  useMe,
  usePin,
  useRefreshMe,
  useSaveConfiguration,
  useServerName,
} from '../lib/profile'
import { useLanguageList } from '../lib/languages'
import { PAGE_FOOT, PAGE_TOP } from '../lib/page'
import { endDevice, type SignedInDevice, signedInDevices } from '../lib/accounts'
import { timeAgo } from '../lib/activity'
import { lookForHome, useAtHome } from '../lib/atHome'
import { asker, onAccounts, useSession } from '../lib/session'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { FINE_POINTER, useMediaQuery } from '../lib/useMediaQuery'
import { keys } from '@zontv/core'

const SUBTITLE_MODES = [SubtitleMode.Default, SubtitleMode.Smart, SubtitleMode.Always, SubtitleMode.OnlyForced, SubtitleMode.None]
/** No preferred language: the title's own default track, or whatever subtitles it marks. */
const ANY = '__any'
/** The player's subtitle size at the default scale, full screen on this display, for the preview. */
const SUBTITLE_BASE = 'clamp(15px, 2.2vw, 44px)'
/** Settings are read one after another: the library's section spacing is for long pages. */
const SECTION = 'py-10 md:py-12 [&_[data-slot=section-label]]:mb-6'
/** In place of a select or a switch whose value is the profile's, until the profile is in. */
const SELECT_HELD = <Skeleton shape="field" className="w-80 max-w-full" />
const SWITCH_HELD = <Skeleton className="h-(--switch-h) w-(--switch-w) rounded-full" />

/** The profile and ZonTV's settings. Every change applies at once; there is nothing to save. */
export function Settings() {
  const t = useT()
  const language = useLanguage((s) => s.language)
  useDocumentTitle(t.settings.title)
  const { session, signOut } = useSession()
  const { data: me } = useMe()
  const refreshMe = useRefreshMe()
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  // The language switches here at once; a profile that didn't keep it would switch back on the
  // next load, so that is said, as with every other setting.
  const [languageFailed, setLanguageFailed] = useState(false)
  const chooseLanguage = (value: Language) => {
    setLanguageFailed(false)
    saveLanguage(value).catch(() => setLanguageFailed(true))
  }
  const name = me?.Name ?? session?.userName ?? ''
  const server = useServerName().data ?? ''

  const remove = async () => {
    setRemoving(true)
    try {
      await removeAvatar()
      await refreshMe()
    } catch {
      toast.error(t.actions.failed)
    } finally {
      setRemoving(false)
    }
  }

  return (
    <main className={`mx-auto max-w-3xl px-6 ${PAGE_TOP} sm:px-10 ${PAGE_FOOT}`}>
      <Heading level={2} as="h1">
        {t.settings.title}
      </Heading>

      <Section label={t.settings.profile} className={`mt-12 ${SECTION}`}>
        <div className="flex flex-wrap items-center gap-6">
          <Avatar size="xl" name={name} src={avatarUrl(me, 240)} />
          <div className="min-w-0 flex-1">
            <Heading level={4} as="p" className="truncate">
              {name}
            </Heading>
            <p className="mt-1 truncate font-mono text-12 text-muted-foreground">{t.settings.signedInOn(server)}</p>
          </div>
        </div>
        <Setting title={t.settings.picture} description={t.settings.pictureDescription}>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setEditing(true)}>
              {me?.PrimaryImageTag ? t.settings.changePicture : t.settings.addPicture}
            </Button>
            {me?.PrimaryImageTag && (
              <Button variant="ghost" onClick={remove} aria-busy={removing} className="relative">
                <span className={removing ? 'invisible' : undefined}>{t.settings.removePicture}</span>
                {removing && <Spinner label={t.settings.removing} className="absolute" />}
              </Button>
            )}
          </div>
        </Setting>
        <PinSetting />
      </Section>

      <Section label={t.settings.language} className={SECTION}>
        <Field name="language">
          <Fieldset
            render={
              <RadioGroup
                value={language}
                onValueChange={(value) => isProfileLanguage(value) && chooseLanguage(value)}
              />
            }
          >
            <FieldsetLegend className="sr-only">{t.settings.language}</FieldsetLegend>
            {LANGUAGES.map((l) => (
              <FieldItem key={l.value}>
                <FieldLabel>
                  <Radio value={l.value} />
                  <span lang={l.value}>{l.name}</span>
                </FieldLabel>
              </FieldItem>
            ))}
          </Fieldset>
          <FieldDescription className="mt-4 max-w-xl">{t.settings.languageDescription}</FieldDescription>
          {languageFailed && (
            <p role="alert" className="mt-4 text-sm text-destructive">
              {t.settings.saveFailed}
            </p>
          )}
        </Field>
      </Section>

      <Section label={t.settings.playback} className={SECTION}>
        <PlaybackSettings />
      </Section>

      <NotificationSettings />

      <Section label={t.settings.account} last className={SECTION}>
        <Setting title={t.nav.signOut} description={t.settings.signOutDescription}>
          <Button variant="secondary" onClick={() => signOut()}>
            <LogOutIcon />
            {t.nav.signOut}
          </Button>
        </Setting>
        <Devices />
      </Section>

      {/* Which build this is, for "it broke yesterday". */}
      <p className="mt-6 font-mono text-12 text-muted-foreground">{t.settings.build(__ZONTV_COMMIT__)}</p>

      <AvatarEditor open={editing} onOpenChange={setEditing} onSaved={refreshMe} />
    </main>
  )
}

/**
 * Languages, subtitles and autoplay live on the Jellyfin profile, so every Jellyfin app follows
 * them; skipping intros and the subtitle size are ZonTV's own.
 */
function PlaybackSettings() {
  const t = useT()
  const profile = useMe()
  const config = profile.data?.Configuration
  // Until the profile is in (a reload onto this page), or when it couldn't be loaded, its settings
  // aren't known: made-up values in their place could be changed, and nothing would be saved.
  // Loading, a placeholder; failed, nothing under the error above (a placeholder would say it's coming).
  const held = (control: ReactNode, placeholder: ReactNode) => (profile.data ? control : profile.isPending ? placeholder : null)
  const saveConfiguration = useSaveConfiguration()
  const languages = useLanguageList(t.locale).data ?? []
  const skipIntros = usePreferences((p) => p.skipIntros)
  const serverHdr = useDeviceSettings((d) => d.serverHdr)
  const setDevice = useDeviceSettings((d) => d.set)
  const subtitleSize = usePreferences((p) => p.subtitleSize)
  const roomy = useMediaQuery('(min-width: 400px)')
  const [error, setError] = useState<string>()
  const attempt = (work: Promise<unknown>) => {
    setError(undefined)
    work.catch(() => setError(t.settings.saveFailed))
  }

  const languageItems = [{ value: ANY, label: t.settings.asTheTitleHasIt }, ...languages.map((l) => ({ value: l.code, label: l.name }))]
  const modeItems = SUBTITLE_MODES.map((mode) => ({ value: mode, label: t.settings.subtitleModes[mode] }))

  return (
    <>
      {profile.isError && !profile.data && <LoadError error={profile.error} onRetry={() => void profile.refetch()} retrying={profile.isFetching} className="mb-8 py-6" />}
      <Setting title={t.settings.audioLanguage} description={t.settings.audioLanguageDescription} first>
        {held(
          <Choice
            label={t.settings.audioLanguage}
            items={languageItems}
            value={config?.AudioLanguagePreference || ANY}
            onChange={(code) =>
              // A chosen language wins over the file's default track; "as the title has it" is that track.
              attempt(saveConfiguration({ AudioLanguagePreference: code === ANY ? '' : code, PlayDefaultAudioTrack: code === ANY }))
            }
          />,
          SELECT_HELD,
        )}
      </Setting>
      <Setting title={t.settings.subtitleMode} description={t.settings.subtitleModeDescription}>
        {held(
          <Choice
            label={t.settings.subtitleMode}
            items={modeItems}
            value={config?.SubtitleMode ?? SubtitleMode.Default}
            onChange={(mode) => attempt(saveConfiguration({ SubtitleMode: mode }))}
          />,
          SELECT_HELD,
        )}
      </Setting>
      <Setting title={t.settings.subtitleLanguage} description={t.settings.subtitleLanguageDescription}>
        {held(
          <Choice
            label={t.settings.subtitleLanguage}
            items={languageItems}
            value={config?.SubtitleLanguagePreference || ANY}
            onChange={(code) => attempt(saveConfiguration({ SubtitleLanguagePreference: code === ANY ? '' : code }))}
          />,
          SELECT_HELD,
        )}
      </Setting>

      <div className="mt-8">
        <p className="text-15 text-foreground">{t.settings.subtitleSize}</p>
        {/* The four side by side need about 310px: on a smaller phone, a list. */}
        {roomy ? (
          <ToggleGroup
            aria-label={t.settings.subtitleSize}
            value={[subtitleSize]}
            onValueChange={(value) => isSubtitleSize(value[0]) && attempt(savePreference('subtitleSize', value[0]))}
            className="mt-3"
          >
            {SUBTITLE_SIZES.map((size) => (
              <ToggleGroupItem key={size} value={size}>
                {t.settings.subtitleSizes[size]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : (
          <div className="mt-3">
            <Choice
              label={t.settings.subtitleSize}
              items={SUBTITLE_SIZES.map((size) => ({ value: size, label: t.settings.subtitleSizes[size] }))}
              value={subtitleSize}
              onChange={(size) => attempt(savePreference('subtitleSize', size))}
            />
          </div>
        )}
        {/* The player's own subtitle plate, at the chosen size, as large as full screen makes it. */}
        <div aria-hidden className="mt-4 flex min-h-32 items-end justify-center bg-black px-4 pb-4">
          <span
            className="rounded-item bg-background/80 px-2 py-0.5 leading-snug text-foreground"
            style={{ fontSize: `calc(${SUBTITLE_BASE} * ${SUBTITLE_SCALE[subtitleSize]})` }}
          >
            {t.settings.subtitlePreview}
          </span>
        </div>
      </div>

      <Setting title={t.settings.autoplay} description={t.settings.autoplayDescription}>
        {held(
          <Switch
            aria-label={t.settings.autoplay}
            checked={config?.EnableNextEpisodeAutoPlay ?? true}
            onCheckedChange={(checked) => attempt(saveConfiguration({ EnableNextEpisodeAutoPlay: checked }))}
          />,
          SWITCH_HELD,
        )}
      </Setting>
      <Setting title={t.settings.skipIntros} description={t.settings.skipIntrosDescription}>
        <Switch
          aria-label={t.settings.skipIntros}
          checked={skipIntros}
          onCheckedChange={(checked) => attempt(savePreference('skipIntros', checked))}
        />
      </Setting>
      <Setting title={t.settings.serverHdr} description={t.settings.serverHdrDescription}>
        <Switch aria-label={t.settings.serverHdr} checked={serverHdr} onCheckedChange={(checked) => setDevice({ serverHdr: checked })} />
      </Setting>

      <AtHomeSetting />

      <p className="mt-8 max-w-xl text-sm text-muted-foreground">{t.settings.profileNote}</p>
      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  )
}

/** Whether films come over the home network just now; only where the server has an address there. */
function AtHomeSetting() {
  const t = useT()
  const place = useAtHome((s) => s.place)
  if (place === 'off') return null
  return (
    <Setting title={t.settings.atHome} description={t.settings.atHomeDescriptions[place]}>
      {place === 'ask' ? (
        <Button variant="secondary" onClick={() => void lookForHome({ press: true })}>
          {t.settings.atHomeAllow}
        </Button>
      ) : (
        <p role="status" className="text-15 text-foreground">
          {t.settings.atHomePlaces[place]}
        </p>
      )}
    </Setting>
  )
}

/** A choice from a list, for one setting: it answers only with one of its items' values, typed as they are. */
function Choice<V extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string
  items: { value: V; label: string }[]
  value: V
  onChange: (value: V) => void
}) {
  // What the control reports, as the item it is (a select only knows strings).
  const pick = (next: unknown) => {
    const item = items.find((i) => i.value === next)
    if (item) onChange(item.value)
  }
  // Hundreds of languages: on a phone or tablet, the platform's own wheel or sheet.
  const finePointer = useMediaQuery(FINE_POINTER)
  if (!finePointer)
    return (
      <NativeSelect aria-label={label} value={value} onChange={(e) => pick(e.target.value)} wrapperClassName="w-80 max-w-full">
        {items.map((item) => (
          <NativeSelectOption key={item.value} value={item.value}>
            {item.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    )
  return (
    <Select items={items} value={value} onValueChange={pick}>
      <SelectTrigger aria-label={label} className="w-80 max-w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** One setting: what it is and does on the left, its control on the right (stacked when narrow). */
function Setting({
  title,
  description,
  first,
  children,
}: {
  title: string
  description: ReactNode
  /** The first in its section, right under the label. */
  first?: boolean
  children: ReactNode
}) {
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)] items-center gap-x-8 gap-y-3 sm:grid-cols-[minmax(0,1fr)_auto] ${first ? '' : 'mt-8'}`}>
      <div className="min-w-0">
        <p className="text-15 text-foreground">{title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  )
}

/**
 * New episodes on this device, from the ZonTV server: only where it is ZonTV's and the browser can
 * (an iPhone, once ZonTV is on its home screen). Not on the TV, which has no notifications.
 */
function NotificationSettings() {
  const t = useT()
  const push = usePush()
  const [failed, setFailed] = useState(false)
  if (isTv || push.state === 'no-server' || (push.pending && !push.state)) return null
  const state = push.state
  const description =
    state === 'needs-install' ? t.settings.notifyInstall : state === 'blocked' ? t.settings.notifyBlocked : state === 'unsupported' ? t.settings.notifyUnsupported : t.settings.notifyDescription
  return (
    <Section label={t.settings.notifications} className={SECTION}>
      <Setting title={t.settings.notifyEpisodes} description={description} first>
        {(state === 'on' || state === 'off') && (
          <Switch
            aria-label={t.settings.notifyEpisodes}
            checked={state === 'on'}
            onCheckedChange={(checked) => {
              setFailed(false)
              push.set(checked).catch(() => setFailed(true))
            }}
          />
        )}
      </Setting>
      {failed && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {t.settings.saveFailed}
        </p>
      )}
    </Section>
  )
}

/** A PIN for opening this profile on a shared device; an admin's asks for the password anyway. */
function PinSetting() {
  const t = useT()
  const qc = useQueryClient()
  const pin = usePin()
  // Whether it's an admin's (whose PIN is the password) is the profile's: until that is in, neither
  // what it says nor its buttons. A profile that failed to load says so under Playback, with a retry,
  // and this holds no placeholder meanwhile (it would say it's coming).
  const profile = useMe()
  const me = profile.data
  const loading = profile.isPending
  const admin = !!me?.Policy?.IsAdministrator
  // Whether a PIN is there is the PIN query's: until it answers, "Set PIN" could be wrong.
  const known = pin.data !== undefined
  const [choosing, setChoosing] = useState(false)
  // Typed twice before it's kept: a slip in a masked field would lock the profile with a PIN
  // nobody knows. The first entry, while the second is asked for; a mismatch starts again.
  const [first, setFirst] = useState<string>()
  const [mismatch, setMismatch] = useState(false)
  const choose = (open: boolean) => {
    setChoosing(open)
    setFirst(undefined)
    setMismatch(false)
  }
  const entered = (value: string) => {
    if (first === undefined) {
      setFirst(value)
      setMismatch(false)
    } else if (value === first) void save(value)
    else {
      setFirst(undefined)
      setMismatch(true)
    }
  }
  const save = async (value: string | null) => {
    choose(false)
    try {
      await savePin(value)
      toast.success(value ? t.settings.pinSaved : t.settings.pinRemoved)
    } catch {
      toast.error(t.actions.failed)
    }
    qc.invalidateQueries({ queryKey: keys.profilePrefs.all() })
    qc.invalidateQueries({ queryKey: keys.profile() })
  }

  return (
    <Setting
      title={t.settings.pin}
      description={me ? (admin ? t.settings.pinAdmin : t.settings.pinDescription) : loading && <Skeleton shape="text" className="w-64 max-w-full" />}
    >
      {loading && <Skeleton shape="button" />}
      {me && !admin && !known && pin.isPending && <Skeleton shape="button" />}
      {me && !admin && !known && pin.isError && <LoadError error={pin.error} onRetry={() => void pin.refetch()} retrying={pin.isFetching} className="py-6" />}
      {me && !admin && known && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => choose(true)}>
            {pin.data ? t.settings.changePin : t.settings.setPin}
          </Button>
          {pin.data && (
            <Button variant="ghost" onClick={() => save(null)}>
              {t.settings.removePin}
            </Button>
          )}
        </div>
      )}
      <Dialog open={choosing} onOpenChange={choose}>
        <DialogContent size="sm" labels={{ close: t.profiles.close }}>
          <DialogHeader>
            <DialogTitle>{first === undefined ? t.settings.newPin : t.settings.confirmPin}</DialogTitle>
            <DialogDescription>{first === undefined ? t.settings.newPinDescription : t.settings.confirmPinDescription}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-3">
            {/* A new field for each step (its key), empty and focused. */}
            <OtpField
              key={first === undefined ? 'new' : 'again'}
              autoFocus
              length={4}
              size="lg"
              mask
              aria-label={first === undefined ? t.settings.newPin : t.settings.confirmPin}
              onValueComplete={entered}
            />
            {mismatch && (
              <p role="alert" className="text-sm text-destructive">
                {t.settings.pinMismatch}
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Setting>
  )
}

/**
 * Where this profile is signed in (for an admin, everyone), and signing a device out from here:
 * on ZonTV's own accounts only, as Jellyfin keeps its own list.
 */
function Devices() {
  const t = useT()
  const session = useSession((s) => s.session)
  const own = onAccounts(session)
  const admin = !!useMe().data?.Policy?.IsAdministrator
  const devices = useQuery({
    queryKey: ['devices', session?.userId],
    enabled: own,
    queryFn: () => signedInDevices(asker(session?.accessToken)),
  })
  const [ending, setEnding] = useState<string>()
  if (!own) return null
  const end = async (device: SignedInDevice) => {
    setEnding(device.id)
    try {
      await endDevice(asker(session?.accessToken), device.id)
      toast.success(t.settings.deviceEnded(device.name))
    } catch {
      toast.error(t.actions.failed)
    }
    await devices.refetch()
    setEnding(undefined)
  }
  return (
    <div className="mt-8">
      <p className="text-15 text-foreground">{t.settings.devices}</p>
      <p className="mt-1 text-sm text-muted-foreground">{admin ? t.settings.devicesAdmin : t.settings.devicesDescription}</p>
      {devices.isPending && <Skeleton shape="text" className="mt-5 w-64 max-w-full" />}
      {devices.isError && <LoadError error={devices.error} onRetry={() => void devices.refetch()} retrying={devices.isFetching} className="py-6" />}
      <ul className="mt-5 flex flex-col gap-5">
        {devices.data?.map((device) => (
          <li key={device.id} className="flex items-center justify-between gap-6">
            <div className="min-w-0">
              <p className="truncate text-15 text-foreground">{device.name}</p>
              <p className="mt-0.5 truncate text-sm text-muted-foreground">
                {[device.here ? t.settings.thisDevice : t.settings.lastUsed(timeAgo(new Date(device.used).toISOString(), t)), admin && device.profiles.join(', ')].filter(Boolean).join(' · ')}
              </p>
            </div>
            {/* This one signs out above. */}
            {!device.here && (
              <Button variant="secondary" size="sm" loading={ending === device.id} loadingLabel={t.settings.endDevice} aria-label={t.settings.endDeviceNamed(device.name)} onClick={() => void end(device)}>
                {t.settings.endDevice}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
