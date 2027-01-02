import { open, readdir, readFile, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { hermesRoot } from './folders.js'

const RUNNING_RETENTION_MS = 24 * 60 * 60 * 1000
const TERMINAL_RETENTION_MS = 6 * 60 * 60 * 1000
const MAX_MANIFEST_BYTES = 1_000_000
const LOG_TAIL_READ_BYTES = 64 * 1024
const MAX_DELEGATIONS = 256
const MAX_TASKS_PER_DELEGATION = 64
const PROFILE_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/
const TASK_STATUSES = new Set(['running', 'completed', 'failed', 'error', 'interrupted', 'timeout', 'stalled', 'unknown'])

export interface DelegationChild {
  id: string
  delegationId: string
  index: number
  goal: string
  status: string
  startedAt: string
  completedAt?: string
  parentProfile?: string
  provenance: string
}

interface ManifestTask { index: number; goal: string; status: string; log?: string }
interface Manifest { delegation_id?: string; started?: string; completed?: string; tasks?: ManifestTask[]; parent_profile?: string }

function insidePath(base: string, target: string): boolean {
  const path = relative(base, target)
  return path === '' || (!path.startsWith(`..${sep}`) && path !== '..' && !isAbsolute(path))
}

function parseTimestamp(raw: string): number {
  const trimmed = raw.trim()
  if (!trimmed) return Number.NaN
  return Date.parse(trimmed.replace(' ', 'T'))
}

function parseManifest(value: unknown): Manifest | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const raw = value as Record<string, unknown>
  if (!Array.isArray(raw.tasks)) return undefined
  const tasks = raw.tasks.slice(0, MAX_TASKS_PER_DELEGATION).flatMap((value): ManifestTask[] => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return []
    const task = value as Record<string, unknown>
    const status = typeof task.status === 'string' ? task.status.toLowerCase() : ''
    if (!Number.isInteger(task.index) || Number(task.index) < 0 || typeof task.goal !== 'string' || !TASK_STATUSES.has(status)) return []
    const log = typeof task.log === 'string' ? task.log : undefined
    return [{ index: Number(task.index), goal: task.goal.slice(0, 500), status, ...(log ? { log } : {}) }]
  })
  return {
    ...(typeof raw.delegation_id === 'string' ? { delegation_id: raw.delegation_id } : {}),
    ...(typeof raw.started === 'string' ? { started: raw.started } : {}),
    ...(typeof raw.completed === 'string' ? { completed: raw.completed } : {}),
    ...(typeof raw.parent_profile === 'string' ? { parent_profile: raw.parent_profile } : {}),
    tasks,
  }
}

function parseClock(value: string, startedAt: string, now: number, writtenAt: number): number | undefined {
  const clock = value.match(/^(\d{2}):(\d{2}):(\d{2})$/)
  if (!clock) return undefined
  const start = parseTimestamp(startedAt)
  if (!Number.isFinite(start)) return undefined
  const [hours, minutes, seconds] = clock.slice(1).map(Number)
  if (hours > 23 || minutes > 59 || seconds > 59) return undefined
  const written = new Date(writtenAt)
  const candidates = [-1, 0, 1].map((offset) => new Date(written.getFullYear(), written.getMonth(), written.getDate() + offset, hours, minutes, seconds).getTime())
  return candidates.filter((time) => time >= start - 60_000 && time <= now + 60_000 && Math.abs(time - writtenAt) <= 6 * 60 * 60 * 1000).sort((a, b) => Math.abs(a - writtenAt) - Math.abs(b - writtenAt))[0]
}

async function readTail(path: string, size: number): Promise<string> {
  if (size <= LOG_TAIL_READ_BYTES) return readFile(path, 'utf8')
  const handle = await open(path, 'r')
  try {
    const start = size - LOG_TAIL_READ_BYTES
    const buffer = Buffer.alloc(LOG_TAIL_READ_BYTES)
    const { bytesRead } = await handle.read(buffer, 0, LOG_TAIL_READ_BYTES, start)
    return buffer.subarray(0, bytesRead).toString('utf8')
  } finally {
    await handle.close()
  }
}

async function logMtime(logPath: string | undefined, delegationPath: string): Promise<number | undefined> {
  if (!logPath || !isAbsolute(logPath)) return undefined
  try {
    const resolvedLog = await realpath(logPath)
    const resolvedBase = await realpath(delegationPath)
    if (!insidePath(resolvedBase, resolvedLog)) return undefined
    const info = await stat(resolvedLog)
    return info.isFile() ? info.mtimeMs : undefined
  } catch { return undefined }
}

async function terminalRecord(logPath: string, delegationPath: string, startedAt: string, now: number): Promise<{ status: string; completedAt: string } | undefined> {
  try {
    const resolvedLog = await realpath(logPath)
    const resolvedBase = await realpath(delegationPath)
    if (!insidePath(resolvedBase, resolvedLog)) return undefined
    const info = await stat(resolvedLog)
    if (!info.isFile()) return undefined
    const content = await readTail(resolvedLog, info.size)
    const tail = content.split(/\r?\n/).slice(-80)
    const terminal = tail.map((line) => line.match(/^(\d{2}:\d{2}:\d{2}) final\s+\| end status=([A-Za-z_-]+)(?:\s|$)/)).filter((match): match is RegExpMatchArray => Boolean(match)).at(-1)
    if (!terminal) return undefined
    const time = parseClock(terminal[1], startedAt, now, info.mtimeMs)
    if (time === undefined) return undefined
    return { status: terminal[2].toLowerCase(), completedAt: new Date(time).toISOString() }
  } catch { return undefined }
}

function profileForDirectory(path: string, root: string): string | undefined {
  const resolvedRoot = resolve(root)
  const resolvedPath = resolve(path)
  if (!insidePath(resolvedRoot, resolvedPath)) return undefined
  const relativePath = relative(resolvedRoot, resolvedPath).split(sep)
  if (relativePath.length === 4 && relativePath[0] === 'profiles' && PROFILE_NAME.test(relativePath[1]) && relativePath[2] === 'cache' && relativePath[3] === 'delegation') return relativePath[1]
  return relativePath.length === 2 && relativePath[0] === 'cache' && relativePath[1] === 'delegation' ? 'default' : undefined
}

async function readManifest(path: string, now: number, scanRoot: string): Promise<DelegationChild[]> {
  try {
    const info = await stat(path)
    if (!info.isFile() || info.size > MAX_MANIFEST_BYTES) return []
    const directory = dirname(path)
    const baseName = basename(directory)
    if (!/^deleg_[A-Za-z0-9_-]{4,64}$/.test(baseName)) return []
    const realManifest = await realpath(path)
    const realDirectory = await realpath(directory)
    if (!insidePath(realDirectory, realManifest)) return []
    const manifest = parseManifest(JSON.parse(await readFile(path, 'utf8')))
    if (!manifest) return []
    const delegationId = manifest.delegation_id && /^deleg_[A-Za-z0-9_-]{4,64}$/.test(manifest.delegation_id) ? manifest.delegation_id : baseName
    const startRaw = manifest.started ?? ''
    const startTime = parseTimestamp(startRaw)
    const startedAt = Number.isFinite(startTime) ? new Date(startTime).toISOString() : new Date(info.birthtimeMs || info.mtimeMs).toISOString()
    const parentProfile = manifest.parent_profile && PROFILE_NAME.test(manifest.parent_profile) ? manifest.parent_profile : profileForDirectory(dirname(dirname(directory)), scanRoot)
    const output: DelegationChild[] = []
    for (const task of manifest.tasks ?? []) {
      if (task.status === 'running') {
        // Stale running manifests older than 24h without recent log writes are excluded as likely crashed/abandoned.
        const activeMtime = await logMtime(task.log, directory)
        const activityTime = activeMtime ?? (Number.isFinite(startTime) ? startTime : info.mtimeMs)
        if (Number.isFinite(activityTime) && now - activityTime > RUNNING_RETENTION_MS) continue
        output.push({ id: `child:${delegationId}:${task.index}`, delegationId, index: task.index, goal: task.goal, status: 'running', startedAt, ...(parentProfile ? { parentProfile } : {}), provenance: 'Hermes live delegation manifest' })
        continue
      }
      if (!task.log || !isAbsolute(task.log)) continue
      const terminal = await terminalRecord(task.log, directory, startedAt, now)
      if (!terminal || now - Date.parse(terminal.completedAt) > TERMINAL_RETENTION_MS || Date.parse(terminal.completedAt) > now + 60_000) continue
      output.push({ id: `child:${delegationId}:${task.index}`, delegationId, index: task.index, goal: task.goal, status: terminal.status, startedAt, completedAt: terminal.completedAt, ...(parentProfile ? { parentProfile } : {}), provenance: 'Hermes per-child terminal log record' })
    }
    return output
  } catch { return [] }
}

export async function collectDelegationChildren(root = join(homedir(), '.hermes'), now = Date.now()): Promise<DelegationChild[]> {
  const rootReal = await realpath(root).catch(() => resolve(root))
  const roots = [join(rootReal, 'cache/delegation/live')]
  try {
    const profilesPath = join(rootReal, 'profiles')
    const profilesReal = await realpath(profilesPath)
    if (insidePath(rootReal, profilesReal)) {
      const profiles = await readdir(profilesReal, { withFileTypes: true })
      for (const profile of profiles) {
        if (!profile.isDirectory() || !PROFILE_NAME.test(profile.name)) continue
        roots.push(join(profilesReal, profile.name, 'cache/delegation/live'))
      }
    }
  } catch { /* profile homes may not exist */ }
  const candidates: { manifestPath: string; mtime: number }[] = []
  for (const liveRoot of roots) {
    let liveReal: string
    try {
      liveReal = await realpath(liveRoot)
      if (!insidePath(rootReal, liveReal)) continue
    } catch { continue }
    let entries
    try { entries = await readdir(liveReal, { withFileTypes: true }) } catch { continue }
    const rootCandidates = await Promise.all(
      entries
        .filter((entry) => entry.isDirectory() && /^deleg_[A-Za-z0-9_-]{4,64}$/.test(entry.name))
        .map(async (entry) => {
          const manifestPath = join(liveReal, entry.name, 'manifest.json')
          const mtime = await stat(manifestPath).then((info) => info.mtimeMs, () => 0)
          return { manifestPath, mtime }
        }),
    )
    candidates.push(...rootCandidates)
  }
  candidates.sort((a, b) => b.mtime - a.mtime)
  const results: DelegationChild[] = []
  for (const candidate of candidates.slice(0, MAX_DELEGATIONS)) {
    results.push(...await readManifest(candidate.manifestPath, now, rootReal))
  }
  return results
}

export function collectDefaultDelegationChildren(): Promise<DelegationChild[]> {
  return collectDelegationChildren(hermesRoot())
}
