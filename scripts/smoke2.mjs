import { state } from '../src/win.js'
import { callMcpTool } from '../src/mcp.js'
const info = await state()
if (!info.installed) { console.log('not installed'); process.exit(0) }
const opts = await callMcpTool(info.dir, 'get_task_options', { task: 'fishing_coastal' })
console.log('options:', JSON.stringify(opts).slice(0, 500))
