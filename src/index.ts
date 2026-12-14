import type { Context } from '@deepseek-ai/cordis'
import { createSmallPetitTools } from './tools.js'

export const name = 'dsh-smallpetit'
export const inject = ['tools']

export function apply(ctx: Context) {
  const tools = (ctx as any).get?.('tools') as { register(tool: unknown): () => void } | undefined
  if (!tools) return
  const disposers: Array<() => void> = []
  for (const tool of createSmallPetitTools()) {
    disposers.push(tools.register(tool))
  }
  ctx.on('dispose' as any, () => {
    for (const dispose of disposers.splice(0)) {
      try {
        dispose()
      } catch {}
    }
  })
}
