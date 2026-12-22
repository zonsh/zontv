import { userImageUrl, type Profile } from '@zontv/core'
import { Image } from 'expo-image'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { createApi, useSession } from '../lib/session'
import { Txt } from './Txt'

/** The pictures the server said it hasn't got, so each isn't asked for again wherever it shows. */
const none = new Set<string>()

/** A profile's picture over its first letter, which shows where there's none. The current profile's when none is given. */
export function Face({ profile, size, ring }: { profile?: Pick<Profile, 'userId' | 'userName'>; size: number; ring?: string }) {
  const current = useSession((s) => s.session)
  const server = useSession((s) => s.server?.remote)
  const who = profile ?? current
  const [, setFailed] = useState(0)
  const uri = server && who ? userImageUrl(createApi(server), { Id: who.userId }, { maxWidth: size > 60 ? 480 : 160 }) : undefined
  return (
    <View style={[styles.face, { width: size, height: size, borderRadius: size / 2 }]}>
      <Txt allowFontScaling={false} style={{ fontFamily: 'LichtSerif-Light', fontSize: size * 0.46, lineHeight: size * 0.6 }}>
        {who?.userName.slice(0, 1).toUpperCase()}
      </Txt>
      {!!uri && !none.has(uri) && (
        <Image
          source={uri}
          contentFit="cover"
          transition={150}
          onError={() => {
            none.add(uri)
            setFailed((n) => n + 1)
          }}
          style={StyleSheet.absoluteFill}
        />
      )}
      {!!ring && <View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, borderWidth: 1.5, borderColor: ring }]} />}
    </View>
  )
}

const styles = StyleSheet.create({ face: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#3a3a3e' } })
