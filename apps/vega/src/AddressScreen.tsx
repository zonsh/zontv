import { useEffect, useRef, useState } from 'react'
import { Keyboard, Pressable, Text, TextInput, View } from 'react-native'
import { type Origin, originLabel, readAddress } from './address.ts'
import { findZonTv } from './check.ts'
import { MUTED, styles, WARNING } from './look.ts'
import { Over, Pill } from './parts.tsx'
import { t } from './words.ts'

interface Props {
  before: Origin | undefined
  onFound: (origin: Origin) => void
  /** Back to the page; none on the first start. */
  onCancel?: () => void
}

/** Asks for the server's address, and the server whether it is ZonTV. Kept only where it is. */
export function AddressScreen({ before, onFound, onCancel }: Props) {
  const [typed, setTyped] = useState(before ? originLabel(before) : '')
  const [typing, setTyping] = useState(false)
  const [focused, setFocused] = useState(false)
  const [said, setSaid] = useState<{ text: string; wrong?: boolean }>()
  // Only the answer to the last address asked for counts, and none once the screen is gone.
  const asking = useRef(0)
  useEffect(() => () => void (asking.current = -1), [])
  // Back closes the keyboard and says nothing to the field.
  useEffect(() => {
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false))
    return () => hidden.remove()
  }, [])

  const connect = async () => {
    const mine = ++asking.current
    const origins = readAddress(typed)
    if (typeof origins === 'string') return setSaid({ text: t.bad[origins], wrong: true })
    setSaid({ text: t.looking(originLabel(origins[0]!)) })
    const found = await findZonTv(origins)
    if (asking.current !== mine) return
    if ('zontv' in found) onFound(found.zontv)
    else setSaid({ text: t.not(found.why, originLabel(found.origin), found.status), wrong: true })
  }

  return (
    <Over title={t.title} text={t.lead} top>
      {typing ? (
        <TextInput
          style={[styles.field, styles.fieldFocused, styles.fieldTyping]}
          value={typed}
          onChangeText={setTyped}
          placeholder={t.address}
          placeholderTextColor={MUTED}
          accessibilityLabel={t.address}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          autoFocus
          onBlur={() => setTyping(false)}
          onSubmitEditing={({ nativeEvent }) => {
            setTyping(false)
            // Vega calls this for "Previous" on its keyboard as well, and is about to for Back: both only close it.
            if ((nativeEvent as { submitAction?: string }).submitAction !== 'previous') void connect()
          }}
        />
      ) : (
        // Vega's keyboard opens over the whole screen as soon as a text field has the focus: so the field is a
        // button until it is pressed, and what is asked can be read first.
        <Pressable accessibilityRole="button" accessibilityLabel={t.address} hasTVPreferredFocus onPress={() => setTyping(true)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={[styles.field, focused && styles.fieldFocused]}>
          <Text numberOfLines={1} style={[styles.fieldText, !typed && { color: MUTED }]}>
            {typed || t.address}
          </Text>
        </Pressable>
      )}
      <View style={styles.row}>
        <Pill label={t.connect} onPress={() => void connect()} />
        {onCancel && <Pill label={t.cancel} onPress={onCancel} />}
      </View>
      <Text accessibilityLiveRegion="polite" style={[styles.text, said?.wrong && { color: WARNING }]}>
        {said?.text ?? ''}
      </Text>
    </Over>
  )
}
