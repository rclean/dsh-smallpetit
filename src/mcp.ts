import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export interface McpCallOptions {
  /** 允许写入（对应 mcp_server.py --allow-write） */
  allowWrite?: boolean
  /** 单次调用超时（毫秒） */
  timeoutMs?: number
}

export function pythonPath(installDir: string): string {
  return join(installDir, 'python', 'python.exe')
}

export function serverPath(installDir: string): string {
  return join(installDir, 'ai', 'mcp_server.py')
}

export function mcpAvailable(installDir: string): boolean {
  return existsSync(pythonPath(installDir)) && existsSync(serverPath(installDir))
}

interface RpcReply {
  id?: number
  result?: any
  error?: { code?: number; message?: string }
}

/**
 * 拉起 smallpetit 自带的 MCP 服务器（stdio、逐行 JSON），调用一个工具后退出。
 * 不常驻，避免插件进程持有子进程；每次调用都是独立短会话。
 */
export async function callMcpTool(
  installDir: string,
  tool: string,
  args: Record<string, unknown> = {},
  options: McpCallOptions = {},
): Promise<any> {
  if (!mcpAvailable(installDir)) {
    throw new Error('没有找到 smallpetit 的 AI 工具（ai/mcp_server.py），请先安装或升级到含 AI 支持的版本。')
  }
  const timeoutMs = options.timeoutMs ?? 20000
  const child = spawn(pythonPath(installDir), [serverPath(installDir), ...(options.allowWrite ? ['--allow-write'] : [])], {
    cwd: installDir,
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  let buffer = ''
  const pending = new Map<number, (reply: RpcReply) => void>()
  const fail = (error: Error) => {
    for (const resolve of pending.values()) resolve({ error: { message: error.message } })
    pending.clear()
  }

  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => {
    buffer += chunk
    let index = buffer.indexOf('\n')
    while (index >= 0) {
      const line = buffer.slice(0, index).trim()
      buffer = buffer.slice(index + 1)
      if (line) {
        try {
          const reply = JSON.parse(line) as RpcReply
          if (typeof reply.id === 'number') {
            const resolve = pending.get(reply.id)
            if (resolve) {
              pending.delete(reply.id)
              resolve(reply)
            }
          }
        } catch {
          // 忽略非 JSON 行
        }
      }
      index = buffer.indexOf('\n')
    }
  })
  child.on('error', fail)
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', () => {})

  let seq = 0
  const send = (payload: Record<string, unknown>) => {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...payload }) + '\n')
  }
  const request = (method: string, params: Record<string, unknown>, needsReply: boolean): Promise<RpcReply> => {
    const id = ++seq
    if (!needsReply) {
      send({ method, params })
      return Promise.resolve({})
    }
    const promise = new Promise<RpcReply>((resolve) => {
      pending.set(id, resolve)
      setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id)
          resolve({ error: { message: 'AI 工具响应超时，请稍后重试。' } })
        }
      }, timeoutMs)
    })
    send({ id, method, params })
    return promise
  }

  try {
    await request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'dsh-smallpetit', version: '0.1.0' },
    }, true)
    send({ method: 'notifications/initialized' })
    const reply = await request('tools/call', { name: tool, arguments: args }, true)
    if (reply.error) throw new Error(reply.error.message || 'AI 工具调用失败')
    const result = reply.result
    const text = Array.isArray(result?.content)
      ? result.content.filter((item: any) => item?.type === 'text').map((item: any) => String(item.text)).join('\n')
      : ''
    if (result?.isError) throw new Error(text || 'AI 工具返回错误')
    try {
      return text ? JSON.parse(text) : result
    } catch {
      return { text }
    }
  } finally {
    try {
      child.stdin.end()
    } catch {}
    setTimeout(() => {
      try {
        child.kill()
      } catch {}
    }, 150).unref?.()
  }
}
