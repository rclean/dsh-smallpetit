import { execFile, spawn } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { get as httpGet } from 'node:http'
import { get as httpsGet } from 'node:https'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export const APP_EXE = 'SmallPetit.exe'
export const LATEST_URL = 'https://pub-3f8bc2f0671c4427b5e4d658a3f4ee10.r2.dev/updates/latest.json'
export const DEFAULT_DIR = join(process.env.LOCALAPPDATA || join(process.env.USERPROFILE || '.', 'AppData', 'Local'), 'Programs', 'smallpetit')

export interface ReleaseInfo {
  version: string
  url: string
}

export interface InstallState {
  installed: boolean
  dir: string
  version: string
  running: boolean
}

async function regQuery(root: string): Promise<string> {
  const args = ['query', root, '/s', '/f', 'smallpetit', '/t', 'REG_SZ']
  try {
    const { stdout } = await execFileAsync('reg', args, { windowsHide: true, maxBuffer: 4 * 1024 * 1024 })
    return stdout
  } catch {
    return ''
  }
}

/** 从卸载注册表项里找安装目录（NSIS 会写 InstallLocation） */
export async function findInstallDir(): Promise<string> {
  const seen: string[] = []
  for (const root of ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall']) {
    const text = await regQuery(root)
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/InstallLocation\s+REG_SZ\s+(.+)$/i)
      if (match) seen.push(match[1].trim().replace(/^"|"$/g, ''))
    }
  }
  for (const dir of seen) {
    if (dir && existsSync(join(dir, APP_EXE))) return dir
  }
  const candidates = [
    process.env.SMALLPETIT_DIR || '',
    DEFAULT_DIR,
    join(process.env.ProgramFiles || 'C:\\Program Files', 'smallpetit'),
    'D:\\Program\\自己的星布谷地辅助\\smallpetit',
    'D:\\Program\\星布谷地\\smallpetit',
    join(process.env.ProgramData || 'C:\\ProgramData', 'smallpetit'),
  ].filter(Boolean)
  for (const dir of candidates) {
    if (existsSync(join(dir, APP_EXE))) return dir
  }
  return ''
}

export function readVersion(dir: string): string {
  try {
    const raw = readFileSync(join(dir, 'interface.json'), 'utf8').replace(/^\uFEFF/, '')
    return String(JSON.parse(raw).version || '')
  } catch {
    return ''
  }
}

export async function isRunning(): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync('tasklist', ['/FI', `IMAGENAME eq ${APP_EXE}`, '/NH'], { windowsHide: true })
    return stdout.toLowerCase().includes(APP_EXE.toLowerCase())
  } catch {
    return false
  }
}

export async function state(dirHint?: string): Promise<InstallState> {
  const dir = dirHint && existsSync(join(dirHint, APP_EXE)) ? dirHint : await findInstallDir()
  return {
    installed: Boolean(dir),
    dir,
    version: dir ? readVersion(dir) : '',
    running: await isRunning(),
  }
}

export async function fetchRelease(): Promise<ReleaseInfo> {
  const text = await new Promise<string>((resolve, reject) => {
    const getter = LATEST_URL.startsWith('https:') ? httpsGet : httpGet
    const request = getter(LATEST_URL, { headers: { 'User-Agent': 'dsh-smallpetit' } }, (response) => {
      if (!response.statusCode || response.statusCode >= 400) {
        reject(new Error(`更新清单不可用（HTTP ${response.statusCode}）`))
        response.resume()
        return
      }
      let body = ''
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => {
        body += chunk
      })
      response.on('end', () => resolve(body))
    })
    request.on('error', reject)
    request.setTimeout(20000, () => request.destroy(new Error('读取更新清单超时')))
  })
  const payload = JSON.parse(text)
  const platform = payload?.platforms?.['windows-x86_64'] || {}
  const version = String(payload?.version || '')
  const url = String(platform.url || '')
  if (!version || !url) throw new Error('更新清单里没有可用的安装包')
  return { version, url }
}

function download(url: string, target: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const getter = url.startsWith('https:') ? httpsGet : httpGet
    const request = getter(url, { headers: { 'User-Agent': 'dsh-smallpetit' } }, (response) => {
      if (!response.statusCode || response.statusCode >= 400) {
        reject(new Error(`下载失败（HTTP ${response.statusCode}）`))
        response.resume()
        return
      }
      const file = createWriteStream(target)
      response.pipe(file)
      file.on('finish', () => file.close(() => resolve()))
      file.on('error', reject)
    })
    request.on('error', reject)
    request.setTimeout(300000, () => request.destroy(new Error('下载超时')))
  })
}

/** 下载并静默安装到指定目录，返回安装目录 */
export async function installLatest(dirHint?: string): Promise<{ dir: string; version: string }> {
  const release = await fetchRelease()
  const target = dirHint || DEFAULT_DIR
  mkdirSync(target, { recursive: true })
  const exe = join(tmpdir(), `smallpetit_${release.version}_setup.exe`)
  if (!existsSync(exe) || statSync(exe).size < 1024 * 1024) {
    await download(release.url, exe)
  }
  await new Promise<void>((resolve, reject) => {
    const child = spawn(exe, ['/S', `/D=${target}`], { windowsHide: true, stdio: 'ignore' })
    child.on('error', reject)
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`安装程序退出码 ${code}`))))
  })
  const installed = await findInstallDir()
  const dir = existsSync(join(target, APP_EXE)) ? target : installed
  return { dir, version: readVersion(dir) || release.version }
}

export function launch(dir: string): void {
  const exe = join(dir, APP_EXE)
  const child = spawn(exe, [], { cwd: dir, detached: true, stdio: 'ignore', windowsHide: false })
  child.unref()
}
