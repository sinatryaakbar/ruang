import { mkdtemp, mkdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { collectDelegationChildren } from './delegations.js'

const NOW = new Date('2026-12-01T12:00:00Z')
let root: string

async function setup() {
  root = await mkdtemp(join(tmpdir(), 'ruang-delegations-'))
  return root
}

async function writeDelegation(base: string, delegationId: string, tasks: unknown[], options: { started?: string; completed?: string } = {}) {
  const profileHome = base !== root ? join(base, 'profiles/reviewer') : base
  const directory = join(profileHome, 'cache/delegation/live', delegationId)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'manifest.json'), JSON.stringify({
    delegation_id: delegationId,
    started: options.started ?? '2026-12-01 10:00:00',
    task_count: tasks.length,
    ...(options.completed ? { completed: options.completed } : {}),
    tasks: tasks.map((task, index) => ({ ...(task as object), log: (task as { log?: string }).log ?? join(directory, `task-${index}.log`) })),
  }))
  return directory
}

async function writeEndLog(directory: string, index: number, line: string, mtime: Date) {
  const path = join(directory, `task-${index}.log`)
  await writeFile(path, `(append-only)\n${line}\n`)
  await utimes(path, mtime, mtime)
  return path
}

afterEach(async () => { if (root) await rm(root, { recursive: true, force: true }) })

describe('Hermes delegation live reader', () => {
  const offset = new Date(2026, 11, 1, 12, 0, 0).getTimezoneOffset() * 60_000
  const localWallClock = (isoUtc: string) => {
    const d = new Date(Date.parse(isoUtc))
    const pad = (n: number) => String(n).padStart(2, '0')
    return {
      stamp: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
      clock: `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
    }
  }

  it('keeps child status and terminal time independent within a batch', async () => {
    const base = await setup()
    const started = localWallClock('2026-12-01T10:00:00Z').stamp
    const ended = localWallClock('2026-12-01T11:45:00Z')
    const directory = await writeDelegation(base, 'deleg_abc12345', [
      { index: 0, goal: 'Do the first task', status: 'running' },
      { index: 1, goal: 'Do the second task', status: 'completed' },
    ], { started })
    await writeEndLog(directory, 1, `${ended.clock} final    | end status=completed exit_reason=completed`, new Date('2026-12-01T11:45:01Z'))

    const children = await collectDelegationChildren(base, NOW.getTime())

    expect(children.map(({ index, status, completedAt, parentProfile }) => ({ index, status, completedAt, parentProfile }))).toEqual([
      { index: 0, status: 'running', completedAt: undefined, parentProfile: 'default' },
      { index: 1, status: 'completed', completedAt: '2026-12-01T11:45:00.000Z', parentProfile: 'default' },
    ])
    void offset
  })

  it('keeps terminal children only through the preceding 6 hours using each log timestamp', async () => {
    const base = await setup()
    const recentStart = localWallClock('2026-12-01T04:00:00Z').stamp
    const recentEnd = localWallClock('2026-12-01T06:30:00Z')
    const oldStart = localWallClock('2026-12-01T04:00:00Z').stamp
    const oldEnd = localWallClock('2026-12-01T05:59:59Z')
    const recent = await writeDelegation(base, 'deleg_recent1', [{ index: 0, goal: 'Recent', status: 'completed' }], { started: recentStart, completed: '2026-12-01 06:30:00' })
    const old = await writeDelegation(base, 'deleg_old1234', [{ index: 0, goal: 'Old', status: 'completed' }], { started: oldStart, completed: '2026-12-01 05:59:59' })
    await writeEndLog(recent, 0, `${recentEnd.clock} final    | end status=completed exit_reason=completed`, new Date('2026-12-01T06:30:01Z'))
    await writeEndLog(old, 0, `${oldEnd.clock} final    | end status=completed exit_reason=completed`, new Date('2026-12-01T06:00:00Z'))

    const children = await collectDelegationChildren(base, NOW.getTime())

    expect(children.map((child) => child.goal)).toEqual(['Recent'])
  })

  it('keeps a terminal child at exactly 6 hours and excludes one 1 second beyond', async () => {
    const base = await setup()
    const started = localWallClock('2026-12-01T04:00:00Z').stamp
    const atBoundary = await writeDelegation(base, 'deleg_bound6h', [{ index: 0, goal: 'Exactly six hours', status: 'completed' }], { started })
    const beyond = await writeDelegation(base, 'deleg_beyond6', [{ index: 0, goal: 'Six hours one second', status: 'completed' }], { started })
    const atBoundaryEnd = localWallClock('2026-12-01T06:00:00Z')
    const beyondEnd = localWallClock('2026-12-01T05:59:59Z')
    await writeEndLog(atBoundary, 0, `${atBoundaryEnd.clock} final    | end status=completed exit_reason=completed`, new Date('2026-12-01T06:00:01Z'))
    await writeEndLog(beyond, 0, `${beyondEnd.clock} final    | end status=completed exit_reason=completed`, new Date('2026-12-01T06:00:00Z'))

    const children = await collectDelegationChildren(base, NOW.getTime())

    expect(children.map((child) => child.goal)).toEqual(['Exactly six hours'])
    expect(children[0]?.completedAt).toBe('2026-12-01T06:00:00.000Z')
  })

  it('keeps every non-running terminal status within 6 hours and drops those older', async () => {
    const base = await setup()
    const started = localWallClock('2026-12-01T04:00:00Z').stamp
    const recentEnd = localWallClock('2026-12-01T07:00:00Z')
    const statuses = ['completed', 'interrupted', 'failed', 'error', 'timeout', 'stalled', 'unknown']
    const directory = await writeDelegation(base, 'deleg_statuses', [
      ...statuses.map((status, index) => ({ index, goal: `Recent ${status}`, status })),
      { index: statuses.length, goal: 'Old failed', status: 'failed' },
    ], { started })
    for (const [index, status] of statuses.entries()) {
      await writeEndLog(directory, index, `${recentEnd.clock} final    | end status=${status} exit_reason=${status}`, new Date('2026-12-01T07:00:01Z'))
    }
    const oldEnd = localWallClock('2026-12-01T04:59:59Z')
    await writeEndLog(directory, statuses.length, `${oldEnd.clock} final    | end status=failed exit_reason=failed`, new Date('2026-12-01T05:00:00Z'))

    const children = await collectDelegationChildren(base, NOW.getTime())

    expect(children.map((child) => child.goal)).toEqual(statuses.map((status) => `Recent ${status}`))
    expect(children.map((child) => child.status)).toEqual(statuses)
  })

  it('anchors terminal retention on completedAt even when the log was written more recently', async () => {
    const base = await setup()
    const started = localWallClock('2026-12-01T04:00:00Z').stamp
    const older = await writeDelegation(base, 'deleg_oldlog11', [{ index: 0, goal: 'Touched log older finish', status: 'completed' }], { started })
    const recent = await writeDelegation(base, 'deleg_recent11', [{ index: 0, goal: 'Recent finish', status: 'completed' }], { started })
    const olderEnd = localWallClock('2026-12-01T05:00:00Z')
    const recentEnd = localWallClock('2026-12-01T11:00:00Z')
    await writeEndLog(older, 0, `${olderEnd.clock} final    | end status=completed exit_reason=completed`, new Date('2026-12-01T10:00:00Z'))
    await writeEndLog(recent, 0, `${recentEnd.clock} final    | end status=completed exit_reason=completed`, new Date('2026-12-01T11:00:01Z'))

    const children = await collectDelegationChildren(base, NOW.getTime())

    expect(children.map((child) => child.goal)).toEqual(['Recent finish'])
  })

  it('keeps running children for 24 hours from their last log activity regardless of start time', async () => {
    const base = await setup()
    const started = localWallClock('2026-11-29T05:00:00Z').stamp
    const active = await writeDelegation(base, 'deleg_active1', [{ index: 0, goal: 'Active long runner', status: 'running' }], { started })
    const stale = await writeDelegation(base, 'deleg_stale1x', [{ index: 0, goal: 'Stale long runner', status: 'running' }], { started })
    await writeFile(join(active, 'task-0.log'), '(append-only)\nstill working\n')
    await writeFile(join(stale, 'task-0.log'), '(append-only)\nstill working\n')
    await utimes(join(active, 'task-0.log'), new Date('2026-11-30T12:00:00Z'), new Date('2026-11-30T12:00:00Z'))
    await utimes(join(stale, 'task-0.log'), new Date('2026-11-30T11:59:59Z'), new Date('2026-11-30T11:59:59Z'))

    const children = await collectDelegationChildren(base, NOW.getTime())

    expect(children.map((child) => child.goal)).toEqual(['Active long runner'])
  })

  it('excludes terminal entries whose logs are missing, malformed, or point outside the delegation directory', async () => {
    const base = await setup()
    const directory = await writeDelegation(base, 'deleg_unsafe1', [
      { index: 0, goal: 'No log', status: 'completed' },
      { index: 1, goal: 'Malformed log', status: 'failed' },
      { index: 2, goal: 'External log', status: 'completed', log: join(base, 'outside.log') },
    ])
    await writeFile(join(directory, 'task-1.log'), 'not a terminal record')
    await writeFile(join(base, 'outside.log'), '12:00:00 final | end status=completed')
    await utimes(join(directory, 'task-1.log'), NOW, NOW)
    await utimes(join(base, 'outside.log'), NOW, NOW)

    expect(await collectDelegationChildren(base, NOW.getTime())).toEqual([])
  })

  it('skips malformed manifests and still reads valid sibling manifests', async () => {
    const base = await setup()
    const bad = join(base, 'cache/delegation/live/deleg_bad1234')
    await mkdir(bad, { recursive: true })
    await writeFile(join(bad, 'manifest.json'), '{ invalid')
    await writeDelegation(base, 'deleg_good12', [{ index: 0, goal: 'Active', status: 'running' }])

    const children = await collectDelegationChildren(base, NOW.getTime())

    expect(children.map((child) => child.goal)).toEqual(['Active'])
  })

  it('reads children under named profile homes and records the parent profile', async () => {
    const base = await setup()
    const profileHome = join(base, 'profiles/reviewer')
    const directory = join(profileHome, 'cache/delegation/live/deleg_review1')
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'manifest.json'), JSON.stringify({ delegation_id: 'deleg_review1', started: '2026-12-01 10:00:00', tasks: [{ index: 0, goal: 'Review', status: 'running' }] }))

    const children = await collectDelegationChildren(base, NOW.getTime())

    expect(children[0]).toMatchObject({ goal: 'Review', parentProfile: 'reviewer' })
  })

  it('bounds malformed or oversized manifest tasks instead of returning unbounded station data', async () => {
    const base = await setup()
    const tasks = Array.from({ length: 100 }, (_, index) => ({ index, goal: `Task ${index}`, status: 'running' }))
    await writeDelegation(base, 'deleg_many123', tasks)

    const children = await collectDelegationChildren(base, NOW.getTime())

    expect(children).toHaveLength(64)
    expect(children.at(-1)?.goal).toBe('Task 63')
  })

  it('resolves a terminal log clock time to the nearest calendar day around midnight', async () => {
    const base = await setup()
    const started = localWallClock('2026-11-30T23:59:00Z').stamp
    const ended = localWallClock('2026-12-01T00:02:00Z')
    const directory = await writeDelegation(base, 'deleg_midnight', [{ index: 0, goal: 'Night work', status: 'interrupted' }], { started })
    await writeEndLog(directory, 0, `${ended.clock} final    | end status=interrupted exit_reason=interrupted`, new Date('2026-12-01T00:02:01Z'))

    const children = await collectDelegationChildren(base, Date.parse('2026-12-01T03:00:00Z'))

    expect(children[0]?.completedAt).toBe('2026-12-01T00:02:00.000Z')
  })

  it('accepts error status, reads tail of oversized logs, and keeps default scan working if profiles is an outside symlink', async () => {
    const base = await setup()
    const outside = await mkdtemp(join(tmpdir(), 'ruang-outside-'))
    try {
      const { symlink } = await import('node:fs/promises')
      await symlink(outside, join(base, 'profiles'))
      const directory = await writeDelegation(base, 'deleg_biglog1', [{ index: 0, goal: 'Large error task', status: 'error' }], { started: localWallClock('2026-12-01T10:00:00Z').stamp })
      const logPath = join(directory, 'task-0.log')
      const padding = `${'x'.repeat(200)}\n`.repeat(1500) // > 300 KB
      const ended = localWallClock('2026-12-01T11:30:00Z')
      await writeFile(logPath, `${padding}${ended.clock} final    | end status=error exit_reason=error\n`)
      await utimes(logPath, new Date('2026-12-01T11:30:01Z'), new Date('2026-12-01T11:30:01Z'))

      const children = await collectDelegationChildren(base, NOW.getTime())

      expect(children).toHaveLength(1)
      expect(children[0]).toMatchObject({ goal: 'Large error task', status: 'error', completedAt: '2026-12-01T11:30:00.000Z', parentProfile: 'default' })
    } finally {
      await rm(outside, { recursive: true, force: true })
    }
  })

  it('excludes stale running manifests older than 24h without recent log activity and keeps fresh running tasks', async () => {
    const base = await setup()
    const staleDir = await writeDelegation(base, 'deleg_stale11', [{ index: 0, goal: 'Crashed stale task', status: 'running' }], { started: localWallClock('2026-11-29T10:00:00Z').stamp })
    await utimes(join(staleDir, 'manifest.json'), new Date('2026-11-29T10:00:00Z'), new Date('2026-11-29T10:00:00Z'))
    await writeDelegation(base, 'deleg_fresh11', [{ index: 0, goal: 'Fresh running task', status: 'running' }], { started: localWallClock('2026-12-01T11:30:00Z').stamp })

    const children = await collectDelegationChildren(base, NOW.getTime())

    expect(children.map((child) => child.goal)).toEqual(['Fresh running task'])
  })

  it('prefers newest delegations across default and profile roots when over the scan limit and handles symlinked root', async () => {
    const realRoot = await setup()
    const linkParent = await mkdtemp(join(tmpdir(), 'ruang-link-'))
    const { symlink } = await import('node:fs/promises')
    const symlinkedRoot = join(linkParent, 'hermes-link')
    await symlink(realRoot, symlinkedRoot)
    try {
      await writeDelegation(realRoot, 'deleg_running1', [{ index: 0, goal: 'Newest active task', status: 'running' }], { started: localWallClock('2026-12-01T11:55:00Z').stamp })
      const children = await collectDelegationChildren(symlinkedRoot, NOW.getTime())
      expect(children[0]).toMatchObject({ goal: 'Newest active task', parentProfile: 'default' })
    } finally {
      await rm(linkParent, { recursive: true, force: true })
    }
  })
})
