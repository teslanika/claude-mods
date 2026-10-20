declare module 'claude-code' {
  interface PluginState {
    dog: { data: DogData }
  }
}

export interface DogData {
  /** Dog position as a fraction of the band, 0..1. 0 is the right edge (start), 1 the left. */
  pos: number
  /** Index of the current phrase in the list. */
  phrase: number
  /** What the dog is saying: 'phrase' is a joke, 'boom' is about the explosion, '' is silent. */
  saying: '' | 'phrase' | 'boom'
  /** When it started talking, epoch ms; 0 means never yet. */
  saidAt: number
  /** What lies on the band: position as a fraction and what it is. */
  items: DogItem[]
  /** When it exploded, epoch ms; 0 means intact. While non-zero, a crater lies there. */
  boomAt: number
  /** Index of the failure phrase. */
  boomPhrase: number
}

export interface DogItem {
  /** Position as a fraction of the band, same system as pos. */
  at: number
  /** What it is: fruit or bomb. */
  kind: 'fruit' | 'bomb'
  /** Which glyph to show. */
  glyph: string
}
