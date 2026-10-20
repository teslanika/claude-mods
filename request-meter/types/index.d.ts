declare module 'claude-code' {
  interface PluginState {
    'request-meter': {
      n: number
      prompt: string
      agents: { input: number; cacheRead: number; cacheWrite: number; output: number }
      tools: { calls: number; opened: number; seen: number; byTool: Record<string, number> }
      toolTotals: { calls: number; opened: number; seen: number; byTool: Record<string, number> }
      totals: { seconds: number; input: number; cacheRead: number; cacheWrite: number; output: number }
    }
  }
}
