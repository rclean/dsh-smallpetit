import { state, findInstallDir } from '../src/win.js'
import { callMcpTool } from '../src/mcp.js'

const info = await state()
console.log('install:', JSON.stringify(info))
if (!info.installed) process.exit(0)
const status = await callMcpTool(info.dir, 'get_setup_status', {})
console.log('setup_status keys:', Object.keys(status).slice(0, 8))
const tasks = await callMcpTool(info.dir, 'list_tasks', {})
const list = Array.isArray(tasks?.tasks) ? tasks.tasks : tasks
console.log('tasks sample:', JSON.stringify(list).slice(0, 300))
