import { defineTool } from '@deepseek-ai/dsh-tools'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import { callMcpTool } from './mcp.js'
import { installLatest, isRunning, launch, state } from './win.js'

function textBlock(text: string): ContentBlock[] {
  return [{ type: 'text', text }]
}

const READONLY_NOTE = '只读操作，不会修改任何配置。'
const WRITE_NOTE = '写入前请先关闭 smallpetit（星布谷地辅助），否则软件保存时会覆盖修改；每次写入会自动备份到 config/ai-backups/。'

async function resolveDir(): Promise<string> {
  const info = await state()
  if (!info.installed || !info.dir) {
    throw new Error('还没检测到 smallpetit（星布谷地辅助）。先用 smallpetit_install 安装，或请用户手动安装后再试。')
  }
  return info.dir
}

export function createSmallPetitTools() {
  const status = defineTool({
    name: 'smallpetit_status',
    description:
      '查看 smallpetit（星布谷地辅助）是否已安装、版本、是否正在运行，以及首次使用要确认的事项。' +
      '用户问"装好了吗""什么版本""现在开着吗""怎么开始"时调用。',
    parameters: {},
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          installed: { type: 'boolean' },
          dir: { type: 'string' },
          version: { type: 'string' },
          running: { type: 'boolean' },
          setup: { type: 'object', additionalProperties: true },
          msg: { type: 'string' },
        },
        additionalProperties: true,
      },
      render(_args: unknown, value: any) {
        if (!value.installed) {
          return textBlock(['还没有安装 smallpetit（星布谷地辅助）。', '可以让 AI 执行 smallpetit_install 自动下载安装，或让用户手动安装。'].join('\n'))
        }
        const lines = [
          `已安装：v${value.version || '未知'}（${value.dir}）`,
          value.running ? '当前正在运行。' : '当前未运行。',
        ]
        if (value.msg) lines.push(value.msg)
        return textBlock(lines.join('\n'))
      },
    },
    async execute() {
      const info = await state()
      if (!info.installed) return { ok: true, installed: false, dir: '', version: '', running: false }
      let setup: any = null
      try {
        setup = await callMcpTool(info.dir, 'get_setup_status', {})
      } catch (error) {
        setup = { error: String((error as Error).message || error) }
      }
      return { ok: true, ...info, setup }
    },
  })

  const install = defineTool({
    name: 'smallpetit_install',
    description:
      '自动下载并静默安装 smallpetit（星布谷地辅助）最新版。安装后用 smallpetit_launch 启动，授权页由软件自己处理，AI 不参与卡密。',
    parameters: {
      dir: { type: 'string', description: '安装目录（可选，默认 %LOCALAPPDATA%\\Programs\\smallpetit）' },
    },
    output: {
      schema: {
        type: 'object',
        properties: { ok: { type: 'boolean' }, dir: { type: 'string' }, version: { type: 'string' }, msg: { type: 'string' } },
        additionalProperties: true,
      },
      render(_args: unknown, value: any) {
        return textBlock([`已安装 smallpetit v${value.version} 到 ${value.dir}`, '请启动它并在授权页输入自己的卡密。'].join('\n'))
      },
    },
    async execute(args: { dir?: string }) {
      const running = await isRunning()
      if (running) throw new Error('smallpetit 正在运行，请先关闭再安装/升级。')
      const result = await installLatest(args?.dir)
      return { ok: true, ...result }
    },
  })

  const launchTool = defineTool({
    name: 'smallpetit_launch',
    description:
      '启动 smallpetit（星布谷地辅助）。启动后由软件自己处理登录与授权页，AI 不要替用户输入卡密。',
    parameters: {},
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' }, dir: { type: 'string' }, msg: { type: 'string' } }, additionalProperties: true },
      render(_args: unknown, value: any) {
        return textBlock(value.ok ? '已启动 smallpetit，请在窗口里完成登录/授权。' : `启动失败：${value.msg}`)
      },
    },
    async execute() {
      const dir = await resolveDir()
      launch(dir)
      return { ok: true, dir }
    },
  })

  const tasks = defineTool({
    name: 'smallpetit_tasks',
    description: `列出 smallpetit 里面向用户的任务（例如日常领奖、海岸巡逻自动钓鱼等）及说明。${READONLY_NOTE}`,
    parameters: {},
    output: { schema: { type: 'object', additionalProperties: true }, render(_a: unknown, value: any) { return textBlock(JSON.stringify(value, null, 2)) } },
    async execute() {
      const dir = await resolveDir()
      return await callMcpTool(dir, 'list_tasks', {})
    },
  })

  const options = defineTool({
    name: 'smallpetit_task_options',
    description: `查某个任务的选项、可选值与当前值（用于帮用户改设置）。${READONLY_NOTE}`,
    parameters: {
      task: { type: 'string', description: '任务名（来自 smallpetit_tasks，例如 fishing_coastal）', required: true },
    },
    output: { schema: { type: 'object', additionalProperties: true }, render(_a: unknown, value: any) { return textBlock(JSON.stringify(value, null, 2)) } },
    async execute(args: { task: string }) {
      const dir = await resolveDir()
      return await callMcpTool(dir, 'get_task_options', { task: args.task })
    },
  })

  const setOption = defineTool({
    name: 'smallpetit_set_task_option',
    description: `修改某个任务的选项值。${WRITE_NOTE}`,
    parameters: {
      task: { type: 'string', description: '任务名', required: true },
      option: { type: 'string', description: '选项名', required: true },
      value: { type: 'string', description: '选项值（switch 传 true/false，select 传 case 名，input 传 JSON 字符串）', required: true },
    },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' }, msg: { type: 'string' } }, additionalProperties: true },
      render(_a: unknown, value: any) { return textBlock(value.ok ? '已修改。' : `没有写入：${value.msg || ''}`) },
    },
    async execute(args: { task: string; option: string; value: string }) {
      const dir = await resolveDir()
      if (await isRunning()) throw new Error('smallpetit 正在运行，请先关闭再修改设置（否则会被软件覆盖）。')
      let parsed: unknown = args.value
      const raw = String(args.value).trim()
      if (raw === 'true' || raw === 'false') parsed = raw === 'true'
      else if (raw.startsWith('{') || raw.startsWith('[')) {
        try {
          parsed = JSON.parse(raw)
        } catch {
          throw new Error('value 看起来是 JSON，但解析失败。')
        }
      }
      return await callMcpTool(dir, 'set_task_option', { task: args.task, option: args.option, value: parsed }, { allowWrite: true })
    },
  })

  const setEnabled = defineTool({
    name: 'smallpetit_set_task_enabled',
    description: `勾选或取消某个任务（决定任务列表里带不带这一步）。${WRITE_NOTE}`,
    parameters: {
      task: { type: 'string', description: '任务名', required: true },
      enabled: { type: 'boolean', description: 'true=勾选，false=取消', required: true },
    },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' }, msg: { type: 'string' } }, additionalProperties: true },
      render(_a: unknown, value: any) { return textBlock(value.ok ? '已更新勾选状态。' : `没有写入：${value.msg || ''}`) },
    },
    async execute(args: { task: string; enabled: boolean }) {
      const dir = await resolveDir()
      if (await isRunning()) throw new Error('smallpetit 正在运行，请先关闭再修改设置。')
      return await callMcpTool(dir, 'set_task_enabled', { task: args.task, enabled: Boolean(args.enabled) }, { allowWrite: true })
    },
  })

  const setKeys = defineTool({
    name: 'smallpetit_set_game_keys',
    description: `修改全局游戏键位（例如 跳过/交互/工具轮盘）。${WRITE_NOTE}`,
    parameters: {
      keys: { type: 'string', description: 'JSON 对象，形如 {"GameKey_Skip":{"type":"select","caseName":"f"}}', required: true },
    },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' }, msg: { type: 'string' } }, additionalProperties: true },
      render(_a: unknown, value: any) { return textBlock(value.ok ? '键位已更新。' : `没有写入：${value.msg || ''}`) },
    },
    async execute(args: { keys: string }) {
      const dir = await resolveDir()
      if (await isRunning()) throw new Error('smallpetit 正在运行，请先关闭再修改键位。')
      let keys: unknown
      try {
        keys = JSON.parse(String(args.keys))
      } catch {
        throw new Error('keys 需要是 JSON 对象')
      }
      return await callMcpTool(dir, 'set_game_keys', { keys }, { allowWrite: true })
    },
  })

  const manual = defineTool({
    name: 'smallpetit_manual',
    description: `读取 smallpetit 用户手册的某一节（回答"怎么设置/怎么用"）。${READONLY_NOTE}`,
    parameters: { section: { type: 'string', description: '章节名（可省略，省略时返回目录）' } },
    output: { schema: { type: 'object', additionalProperties: true }, render(_a: unknown, value: any) { return textBlock(String(value?.text || JSON.stringify(value, null, 2)).slice(0, 6000)) } },
    async execute(args: { section?: string }) {
      const dir = await resolveDir()
      return await callMcpTool(dir, 'read_manual', args?.section ? { section: args.section } : {})
    },
  })

  return [status, install, launchTool, tasks, options, setOption, setEnabled, setKeys, manual]
}
