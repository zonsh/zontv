import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { displayTitle, HERO_MAX_WIDTH } from '@zontv/core'
import { Image } from 'expo-image'
import { useState } from 'react'
import { PixelRatio, StyleSheet, View } from 'react-native'
import { artwork } from '../lib/library'
import { fonts } from '../theme'
import { Txt } from './Txt'

/** The logos the server listed but couldn't send, so each isn't tried again wherever it shows. */
const unsent = new Set<string>()

/** A title's logo, else its name in the headline face. */
export function TitleName({ item, width, height, align = 'center' }: { item: BaseItemDto; width: number; height: number; align?: 'center' | 'left' }) {
  const logo = artwork(item, 'logo', width)
  const [, setFailed] = useState<string>()
  const name = displayTitle(item)
  if (!logo || unsent.has(logo.uri))
    return (
      <Txt variant="display" numberOfLines={3} style={{ maxWidth: width * 1.25, textAlign: align }}>
        {name}
      </Txt>
    )
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={name} style={{ width, height }}>
      <Image
        source={logo.uri}
        contentFit="contain"
        contentPosition={align === 'left' ? 'bottom left' : 'bottom center'}
        transition={200}
        onError={() => {
          unsent.add(logo.uri)
          setFailed(logo.uri)
        }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  )
}

/** A title's wide art filling its parent; its poster, or nothing, where there's none. */
export function Art({ item, width }: { item: BaseItemDto; width: number }) {
  // No wider than core's HERO_MAX_WIDTH, as the web's: a phone at full density would otherwise ask
  // for nearly 3000 pixels, over mobile data as often as not.
  const asked = Math.min(width, HERO_MAX_WIDTH / PixelRatio.get())
  const image = artwork(item, 'backdrop', asked) ?? artwork(item, 'landscape', asked)
  if (!image) return null
  return <Image source={image.uri} placeholder={image.blurhash ? { blurhash: image.blurhash } : undefined} placeholderContentFit="cover" contentFit="cover" transition={300} style={StyleSheet.absoluteFill} />
}

/** A card's picture, with the title written where there's none or it doesn't come. */
export function Cover({ item, shape, width }: { item: BaseItemDto; shape: 'poster' | 'landscape'; width: number }) {
  const image = artwork(item, shape, width)
  const [failed, setFailed] = useState<string>()
  if (!image || failed === image.uri)
    return (
      <View style={styles.none}>
        <Txt numberOfLines={3} allowFontScaling={false} style={{ fontFamily: fonts.heading, fontSize: Math.max(15, width * 0.12), lineHeight: Math.max(19, width * 0.15) }}>
          {displayTitle(item)}
        </Txt>
      </View>
    )
  return (
    <Image
      source={image.uri}
      placeholder={image.blurhash ? { blurhash: image.blurhash } : undefined}
      placeholderContentFit="cover"
      contentFit="cover"
      transition={180}
      recyclingKey={item.Id}
      onError={() => setFailed(image.uri)}
      style={StyleSheet.absoluteFill}
    />
  )
}

const styles = StyleSheet.create({ none: { flex: 1, justifyContent: 'flex-end', padding: 12 } })
