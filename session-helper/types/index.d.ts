export type CacheKeeperData = {
  lastAt: number | null
  ctx: number | null
  leftMin: number | null
  isWorking: boolean
  isHidden: boolean
  busy: 'warm' | 'compact' | null
  toastedFor: number | null
  autoUntil: number | null
  autoHours: number | null
  recap: string | null
  isRecapping: boolean
  btwFor?: string | null
}

declare module 'claude-code' {
  interface PluginState {
    'session-helper': {
      data: CacheKeeperData
    }
  }
}
