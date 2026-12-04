/**
 * The shape of an exported card. Story and square export 1080px wide (see
 * useCardExport), giving 1080×1920 and 1080×1080 PNGs; link exports at
 * 1200×630.
 *
 * 'story'  — 9:16, the size Instagram and Snapchat Stories both use.
 * 'square' — 1:1, for feed posts and chats.
 * 'link'   — 1200:630, the picture a shared post's link preview shows when
 *            the post has no photo. Made by the composer, never picked by
 *            hand, so it isn't in FORMAT_OPTIONS.
 */
export type CardFormat = 'story' | 'square' | 'link'

/** 4:5 and 16:9, laid out by RectCard: a small photo beside the exercises. */
export type RectFormat = 'portrait' | 'landscape'

export type ShareFormat = PickableFormat | RectFormat

export const FORMAT_ASPECT: Record<CardFormat | RectFormat, string> = {
  portrait: '4 / 5',
  landscape: '16 / 9',
  story: '9 / 16',
  square: '1 / 1',
  link: '1200 / 630',
}

/** The formats a person chooses between on the share pages. */
export type PickableFormat = Exclude<CardFormat, 'link'>

export const FORMAT_OPTIONS: { value: PickableFormat; label: string }[] = [
  { value: 'story', label: 'Story' },
  { value: 'square', label: 'Square' },
]

/** What you can make of your own workout. */
export const SHARE_FORMAT_OPTIONS: { value: ShareFormat; label: string }[] = [
  { value: 'portrait', label: 'Portrait' },
  { value: 'landscape', label: 'Landscape' },
  ...FORMAT_OPTIONS,
]

export const isRectFormat = (format: ShareFormat): format is RectFormat =>
  format === 'portrait' || format === 'landscape'

export const FORMAT_HINTS: Record<CardFormat | RectFormat, string> = {
  portrait: 'A 4:5 card.',
  landscape: 'A 16:9 card.',
  story: 'Instagram & Snapchat Stories.',
  square: 'Feed posts and chats.',
  link: 'Link previews.',
}

/**
 * Where the card's content may sit, as top/bottom offsets of the frame's
 * HEIGHT (applied as `top`/`bottom` on an absolutely-positioned box — padding
 * percentages would be relative to the width instead).
 *
 * Stories put the profile row and close button over the top ~14% and the
 * reply bar over the bottom ~20%, on both Instagram and Snapchat, so a story
 * card keeps its stats out of those bands. A square card has no overlays.
 */
export const FORMAT_SAFE_AREA: Record<CardFormat, { top: string; bottom: string }> = {
  story: { top: '14%', bottom: '20%' },
  square: { top: '12px', bottom: '12px' },
  link: { top: '12px', bottom: '12px' },
}

/** How many exercise lines fit under the stats before "+ N more". */
export const FORMAT_MAX_LINES: Record<CardFormat, number> = {
  story: 6,
  square: 3,
  link: 2,
}

/** e.g. "swole-push-day-story.png". */
export function cardFileName(name: string, format: CardFormat | RectFormat): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `swole-${slug || 'workout'}-${format}.png`
}
