import brokenPencil from './stickers/broken-pencil.svg'
import coffeeCup from './stickers/coffee-cup.svg'
import cryingFace from './stickers/crying-face.svg'
import flame from './stickers/flame.svg'
import flexedArm from './stickers/flexed-arm.svg'
import heart from './stickers/heart.svg'
import medal from './stickers/medal.svg'
import nopeStamp from './stickers/nope-stamp.svg'
import paperPlane from './stickers/paper-plane.svg'
import partyHat from './stickers/party-hat.svg'
import star from './stickers/star.svg'
import trophy from './stickers/trophy.svg'
import type { StickerKind } from './wall'

/**
 * The built-in stickers, in the order of the "Customize" panel. All drawings have the same size, dark
 * outline, and white border. `image` is the address of an SVG file of this site.
 */
export const STICKERS: Record<StickerKind, { name: string; image: string }> = {
  star: { name: 'Star', image: star },
  heart: { name: 'Heart', image: heart },
  flame: { name: 'Flame', image: flame },
  trophy: { name: 'Trophy', image: trophy },
  medal: { name: 'Medal', image: medal },
  'flexed-arm': { name: 'Flexed arm', image: flexedArm },
  'coffee-cup': { name: 'Coffee cup', image: coffeeCup },
  'broken-pencil': { name: 'Broken pencil', image: brokenPencil },
  'paper-plane': { name: 'Paper plane', image: paperPlane },
  'crying-face': { name: 'Crying face', image: cryingFace },
  'party-hat': { name: 'Party hat', image: partyHat },
  'nope-stamp': { name: 'NOPE stamp', image: nopeStamp },
}
