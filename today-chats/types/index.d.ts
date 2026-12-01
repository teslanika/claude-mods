// What the pane knows about one chat, worked out from the session registry and
// the tail of the chat's own transcript.
export type ChatState =
  | 'here' // the chat this pane belongs to
  | 'action' // stopped on a permission prompt or a question dialog
  | 'question' // finished its turn by asking you something
  | 'result' // finished its turn after you last looked
  | 'busy' // working
  | 'seen' // finished, and you have been there since
  | 'closed' // no process: today's chat that was closed

export type Chat = {
  id: string
  title: string
  project: string
  cwd: string
  entrypoint: string
  state: ChatState
  waitingFor: string
  lastActive: number
  seenAt: number
  isLive: boolean
  isStale: boolean
  memoryMb: number // resident memory of the running process, 0 when closed
  canClose: boolean // running, not waiting on you, asked nothing, quiet for 2 h: safe to close
}

declare module 'claude-code' {
  interface PluginState {
    'today-chats': {
      chats: Shaped<Chat[]>
      selfId: string
      isExpanded: boolean
      tab: string
    }
  }
}
