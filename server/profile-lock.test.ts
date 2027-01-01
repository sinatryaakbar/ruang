import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Throttle } from './access.js'
import type { MemorySnapshot } from './memory.js'
import type { CalendarSnapshot, LogsSnapshot, OfficeSnapshot, OfficeStation, TaskBoardSnapshot } from './mission-control.js'
import { PRIVATE_CHILD, PRIVATE_JOB, PRIVATE_TASK, redactCalendar, redactLogs, redactMemory, redactOffice, redactTasks } from './privacy.js'
import { installProfileLock, isHidden, issueUnlock, ProfileLockStore, unlockedAgents, UNLOCK_MS, type Privacy } from './profile-lock.js'

const PIN = '482916'
let dir: string
let base: string
let close: () => void

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ruang-profile-lock-'))
  const app = express()
  const privacyOf = installProfileLock(app, new ProfileLockStore(dir), new Throttle({ free: 5, maxWaitMs: 5 * 60_000, hardLimit: 10, hardWaitMs: 60 * 60_000 }))
  app.get('/api/who', async (request, response) => { const privacy = await privacyOf(request); response.json({ hidden: [...privacy.hidden], all: privacy.all }) })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  close = () => server.close()
})
afterEach(() => close())

const post = (path: string, body: unknown, cookie = '') => fetch(`${base}/api/profile-lock/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ruang-request': '1', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) })
const who = async (cookie = '') => (await (await fetch(`${base}/api/who`, { headers: cookie ? { cookie } : {} })).json()) as { hidden: string[]; all: boolean }
const cookieOf = (response: Response) => response.headers.get('set-cookie')?.split(';')[0] ?? ''

describe('profile lock', () => {
  it('is off by default, then hides the chosen agents and stores only a hash', async () => {
    expect(await (await fetch(`${base}/api/profile-lock`)).json()).toMatchObject({ enabled: false, agents: [], pinLength: 6, unlockMinutes: 15 })
    expect((await post('setup', { pin: '1234', agents: ['coder'] })).status).toBe(400)
    expect((await post('setup', { pin: PIN, agents: ['--evil'] })).status).toBe(400)
    expect((await post('setup', { pin: PIN, agents: ['coder', 'research'] })).status).toBe(200)
    expect(await who()).toEqual({ hidden: ['coder', 'research'], all: false })
    const saved = await readFile(join(dir, 'profile-lock.json'), 'utf8')
    expect(saved).not.toContain(PIN)
    expect((await stat(join(dir, 'profile-lock.json'))).mode & 0o777).toBe(0o600)
    expect((await post('setup', { pin: '111111', agents: [] })).status).toBe(409)
  })

  it('unlocks one agent at a time in this browser, and locks it again', async () => {
    await post('setup', { pin: PIN, agents: ['coder', 'research'] })
    expect((await post('unlock', { agent: 'coder', pin: '000000' })).status).toBe(401)
    expect((await post('unlock', { agent: 'default', pin: PIN })).status).toBe(400)
    const unlocked = await post('unlock', { agent: 'coder', pin: PIN })
    expect(unlocked.status).toBe(200)
    expect(unlocked.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Strict/)
    expect(await unlocked.json()).toMatchObject({ unlocked: ['coder'] })
    const one = cookieOf(unlocked)
    expect((await who(one)).hidden).toEqual(['research'])
    const both = cookieOf(await post('unlock', { agent: 'research', pin: PIN }, one))
    expect((await who(both)).hidden).toEqual([])
    const relocked = cookieOf(await post('lock', { agent: 'coder' }, both))
    expect((await who(relocked)).hidden).toEqual(['coder'])
    expect((await who()).hidden).toEqual(['coder', 'research'])
  })

  it('needs the PIN to change agents or the PIN, and a new PIN ends every unlock', async () => {
    await post('setup', { pin: PIN, agents: ['coder'] })
    expect((await post('update', { pin: '999999', agents: [] })).status).toBe(401)
    expect((await post('update', { pin: PIN, agents: ['coder', 'writer'] })).status).toBe(200)
    expect((await who()).hidden).toEqual(['coder', 'writer'])
    const cookie = cookieOf(await post('unlock', { agent: 'coder', pin: PIN }))
    expect((await who(cookie)).hidden).toEqual(['writer'])
    expect((await post('update', { pin: PIN, newPin: '135790' }, cookie)).status).toBe(200)
    expect((await who(cookie)).hidden).toEqual(['coder', 'writer'])
    expect((await post('disable', { pin: PIN })).status).toBe(401)
    expect((await post('disable', { pin: '135790' })).status).toBe(200)
    expect(await who()).toEqual({ hidden: [], all: false })
  })

  it('slows down guessing and then locks out for an hour', async () => {
    await post('setup', { pin: PIN, agents: ['coder'] })
    for (let attempt = 0; attempt < 5; attempt += 1) expect((await post('unlock', { agent: 'coder', pin: `00000${attempt}` })).status).toBe(401)
    const waiting = await post('unlock', { agent: 'coder', pin: PIN })
    expect(waiting.status).toBe(429)
    expect(await waiting.json()).toMatchObject({ error: expect.stringMatching(/Try again in 1 s/) })
    const throttle = new Throttle({ free: 5, maxWaitMs: 5 * 60_000, hardLimit: 10, hardWaitMs: 60 * 60_000 })
    for (let attempt = 0; attempt < 9; attempt += 1) throttle.fail('ip', 0)
    expect(throttle.waitMs('ip', 0)).toBe(16_000)
    throttle.fail('ip', 0)
    expect(throttle.waitMs('ip', 0)).toBe(60 * 60_000)
  })

  it('rejects cross-site changes and stays locked when the file is damaged', async () => {
    const forged = await fetch(`${base}/api/profile-lock/setup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin: PIN, agents: [] }) })
    expect(forged.status).toBe(403)
    await writeFile(join(dir, 'profile-lock.json'), '{oops')
    expect((await who()).all).toBe(true)
  })

  it('signs unlocks per agent, for 15 minutes', async () => {
    const file = await new ProfileLockStore(dir).setPin(PIN, ['coder', 'research'])
    const now = Date.parse('2026-10-06T00:00:00Z')
    const token = issueUnlock(file, 'coder', now)
    expect(unlockedAgents(file, token, now + 60_000)).toEqual(new Set(['coder']))
    expect(unlockedAgents(file, token, now + UNLOCK_MS + 1)).toEqual(new Set())
    const forged = token.replace(Buffer.from('coder').toString('base64url'), Buffer.from('research').toString('base64url'))
    expect(unlockedAgents(file, forged, now)).toEqual(new Set())
  })
})

describe('private data of locked agents', () => {
  const privacy: Privacy = { hidden: new Set(['coder', 'default']), locked: new Set(['coder', 'default', 'writer']), all: false }
  const station = (id: string, extra: Partial<OfficeStation> = {}): OfficeStation => ({ id, name: id, role: 'Hermes profile', room: 'Workspace', roomPosition: 'assigned-desk', state: 'Working', currentTask: 'Secret plan', recentActivity: 'Replying to a chat', activity: 'Kanban: Secret plan', seat: 1, provenance: 'live activity (hermes -p coder logs/sessions, last 3m): chat', freshness: '', ...extra })

  it('keeps locked agents in the office without their task or activity', () => {
    const office: OfficeSnapshot = { stations: [station('coder'), station('writer'), station('research')], summary: { declared: 3, active: 3, idle: 0, offline: 0, unknown: 0, gatewaysReachable: 0, gatewaysDeclared: 0 }, fetchedAt: '' }
    const [coder, writer, research] = redactOffice(office, privacy).stations
    expect(coder).toMatchObject({ id: 'coder', state: 'Working', privacy: 'locked', currentTask: '🔒 Private', activity: '🔒 Working' })
    expect(JSON.stringify(coder)).not.toContain('Secret plan')
    expect(coder.provenance).toBe('🔒 Private (profile lock)')
    expect(writer).toMatchObject({ privacy: 'unlocked', currentTask: 'Secret plan' })
    expect(research.privacy).toBeUndefined()
  })

  it('keeps stale profile stations redacted while the profile list is stale', () => {
    const office: OfficeSnapshot = {
      stations: [station('coder', {
        state: 'Unknown', stale: true, currentTask: 'Not Available', recentActivity: 'Not Available', activity: '',
        provenance: 'Gateway Unknown (hermes profile list stale, last known 2026-12-01T11:59:00.000Z); explicit state records: none',
      })],
      summary: { declared: 1, active: 0, idle: 0, offline: 0, unknown: 1, gatewaysReachable: 0, gatewaysDeclared: 0, stale: true },
      fetchedAt: '',
    }
    const [coder] = redactOffice(office, privacy).stations
    expect(coder).toMatchObject({ id: 'coder', state: 'Unknown', stale: true, privacy: 'locked', currentTask: '🔒 Private', recentActivity: '🔒 Private', provenance: '🔒 Private (profile lock)' })
    expect(coder.activity).toBe('')
    expect(JSON.stringify(coder)).not.toContain('last known')
  })

  it('redacts each child goal, timing, outcome, and parent linkage when its parent profile is locked or unattributed while locks exist', () => {
    const parent = station('coder', { stationType: 'profile' })
    const child = station('child:deleg_secret:0', {
      stationType: 'child', parentProfile: 'coder', parentLabel: 'coder', delegationId: 'deleg_secret', delegationIndex: 0,
      name: 'Secret child goal', currentTask: 'Secret child goal', activity: 'Working · Secret child goal', role: 'Child agent · coder',
      manifestReportedRunning: true, freshness: 'Started 2026-12-01T10:00:00.000Z', goal: 'Secret child goal',
    })
    const completedChild = station('child:deleg_secret:1', {
      stationType: 'child', parentProfile: 'coder', parentLabel: 'coder', delegationId: 'deleg_secret', delegationIndex: 1,
      room: 'Selesai', roomPosition: 'completed-area', state: 'Completed',
      name: 'Secret completed goal', currentTask: 'Secret completed goal', activity: 'Finished · failed',
      role: 'Child agent · coder', completionStatus: 'failed', completedAt: '2026-12-01T11:30:00.000Z',
      freshness: 'Started 2026-12-01T10:00:00.000Z; completed 2026-12-01T11:30:00.000Z',
    })
    const unknownChild = station('child:deleg_unknown:0', {
      stationType: 'child', parentProfile: undefined, parentLabel: 'Unknown parent', delegationId: 'deleg_unknown', delegationIndex: 0,
      room: 'Selesai', roomPosition: 'completed-area', state: 'Completed',
      name: 'Unknown parent secret', currentTask: 'Unknown parent secret', activity: 'Finished · interrupted',
      role: 'Child agent · Unknown parent', completionStatus: 'interrupted', completedAt: '2026-12-01T11:45:00.000Z',
      freshness: 'Started 2026-12-01T10:00:00.000Z; completed 2026-12-01T11:45:00.000Z',
    })
    const office: OfficeSnapshot = { stations: [parent, child, completedChild, unknownChild, station('writer')], summary: { declared: 2, active: 1, idle: 1, offline: 0, unknown: 0, gatewaysReachable: 0, gatewaysDeclared: 0 }, fetchedAt: '' }
    const [lockedParent, lockedChild, lockedCompletedChild, redactedUnknownChild, writer] = redactOffice(office, privacy).stations

    expect(lockedParent).toMatchObject({ id: 'coder', stationType: 'profile', privacy: 'locked' })
    expect(lockedChild).toMatchObject({ stationType: 'child', privacy: 'locked', name: PRIVATE_CHILD, parentLabel: '🔒 Private parent', currentTask: '🔒 Private', freshness: '🔒 Private', parentLocked: true })
    expect(JSON.stringify(lockedChild)).not.toContain('Secret child goal')
    expect(JSON.stringify(lockedChild)).not.toContain('deleg_secret')
    expect(JSON.stringify(lockedChild)).not.toContain('coder')
    expect(JSON.stringify(lockedChild)).not.toContain('2026-12-01T10:00:00.000Z')
    expect(lockedChild.manifestReportedRunning).toBeUndefined()
    expect(lockedChild.id).toBe('child:private:0')

    expect(lockedCompletedChild).toMatchObject({ id: 'child:private:1', stationType: 'child', privacy: 'locked', name: PRIVATE_CHILD, currentTask: '🔒 Private', freshness: '🔒 Private' })
    expect(lockedCompletedChild.completedAt).toBeUndefined()
    expect(lockedCompletedChild.completionStatus).toBeUndefined()
    expect(JSON.stringify(lockedCompletedChild)).not.toContain('2026-12-01T11:30:00.000Z')
    expect(JSON.stringify(lockedCompletedChild)).not.toContain('failed')

    expect(redactedUnknownChild).toMatchObject({ id: 'child:private:2', stationType: 'child', privacy: 'locked', name: PRIVATE_CHILD, currentTask: '🔒 Private', freshness: '🔒 Private' })
    expect(redactedUnknownChild.completedAt).toBeUndefined()
    expect(redactedUnknownChild.completionStatus).toBeUndefined()
    expect(JSON.stringify(redactedUnknownChild)).not.toContain('Unknown parent secret')
    expect(JSON.stringify(redactedUnknownChild)).not.toContain('interrupted')
    expect(JSON.stringify(redactedUnknownChild)).not.toContain('2026-12-01T11:45:00.000Z')
    expect(writer.currentTask).toBe('Secret plan')
    expect(isHidden({ hidden: new Set(), locked: new Set(), all: true }, undefined)).toBe(true)
  })

  it('places locked child stations without leaking parent attribution, completionStatus, goal, or timing in 3D or 2D views', () => {
    const office: OfficeSnapshot = {
      stations: [
        station('coder', { stationType: 'profile' }),
        station('child:deleg_z:0', {
          stationType: 'child', parentProfile: 'coder', parentLabel: 'coder',
          room: 'Selesai', roomPosition: 'completed-area', state: 'Completed',
          name: 'Confidential report', currentTask: 'Confidential report', activity: 'Finished · failed',
          completionStatus: 'failed', completedAt: '2026-12-01T11:11:11.000Z', freshness: 'Started 2026-12-01T10:00:00.000Z',
        }),
      ],
      summary: { declared: 1, active: 1, idle: 0, offline: 0, unknown: 0, gatewaysReachable: 0, gatewaysDeclared: 0 },
      fetchedAt: '',
    }
    const redacted = redactOffice(office, privacy)
    const redactedChild = redacted.stations[1]
    expect(redactedChild.completedAt).toBeUndefined()
    expect(redactedChild.completionStatus).toBeUndefined()
    expect(redactedChild.parentLocked).toBe(true)
    expect(redactedChild.parentProfile).toBeUndefined()
    expect(JSON.stringify(redactedChild)).not.toContain('Confidential report')
    expect(JSON.stringify(redactedChild)).not.toContain('2026-12-01T11:11:11.000Z')
    expect(JSON.stringify(redactedChild)).not.toContain('failed')
    expect(JSON.stringify(redactedChild)).not.toContain('coder')
  })

  it('assigns unique seats per room across mixed locked and unlocked child pairs while redacting locked metadata', () => {
    const office: OfficeSnapshot = {
      stations: [
        station('coder', { stationType: 'profile' }),
        station('writer', { stationType: 'profile' }),
        station('child:deleg_open:0', {
          stationType: 'child', parentProfile: 'writer', parentLabel: 'writer', delegationId: 'deleg_open', delegationIndex: 0,
          room: 'Workspace', roomPosition: 'child-desk', state: 'Working', seat: 1,
          name: 'Open active goal', currentTask: 'Open active goal', activity: 'Working · Open active goal',
          role: 'Child agent · writer', manifestReportedRunning: true, freshness: 'Started 2026-12-01T09:00:00.000Z', goal: 'Open active goal',
        }),
        station('child:deleg_secret:0', {
          stationType: 'child', parentProfile: 'coder', parentLabel: 'coder', delegationId: 'deleg_secret', delegationIndex: 0,
          room: 'Workspace', roomPosition: 'child-desk', state: 'Working', seat: 1,
          name: 'Secret active goal', currentTask: 'Secret active goal', activity: 'Working · Secret active goal',
          role: 'Child agent · coder', manifestReportedRunning: true, freshness: 'Started 2026-12-01T10:00:00.000Z', goal: 'Secret active goal',
        }),
        station('child:deleg_secret:1', {
          stationType: 'child', parentProfile: 'coder', parentLabel: 'coder', delegationId: 'deleg_secret', delegationIndex: 1,
          room: 'Selesai', roomPosition: 'completed-area', state: 'Completed', seat: 1,
          name: 'Secret done goal', currentTask: 'Secret done goal', activity: 'Finished · failed',
          role: 'Child agent · coder', completionStatus: 'failed', completedAt: '2026-12-01T11:30:00.000Z',
          freshness: 'Started 2026-12-01T10:00:00.000Z; completed 2026-12-01T11:30:00.000Z', goal: 'Secret done goal',
        }),
        station('child:deleg_open:1', {
          stationType: 'child', parentProfile: 'writer', parentLabel: 'writer', delegationId: 'deleg_open', delegationIndex: 1,
          room: 'Selesai', roomPosition: 'completed-area', state: 'Completed', seat: 1,
          name: 'Open done goal', currentTask: 'Open done goal', activity: 'Finished · completed',
          role: 'Child agent · writer', completionStatus: 'completed', completedAt: '2026-12-01T11:35:00.000Z',
          freshness: 'Started 2026-12-01T09:00:00.000Z; completed 2026-12-01T11:35:00.000Z', goal: 'Open done goal',
        }),
      ],
      summary: { declared: 2, active: 2, idle: 0, offline: 0, unknown: 0, gatewaysReachable: 0, gatewaysDeclared: 0 },
      fetchedAt: '',
    }
    const children = redactOffice(office, privacy).stations.filter((s) => s.stationType === 'child')
    const [openActive, lockedActive, lockedDone, openDone] = children
    const activeSeats = children.filter((s) => s.room === 'Workspace').map((s) => s.seat)
    const completedSeats = children.filter((s) => s.room === 'Selesai').map((s) => s.seat)

    expect(activeSeats).toEqual([1, 2])
    expect(new Set(activeSeats).size).toBe(2)
    expect(completedSeats).toEqual([1, 2])
    expect(new Set(completedSeats).size).toBe(2)

    expect(openActive).toMatchObject({ id: 'child:deleg_open:0', name: 'Open active goal', parentProfile: 'writer', seat: 1 })
    expect(openDone).toMatchObject({ id: 'child:deleg_open:1', name: 'Open done goal', parentProfile: 'writer', seat: 2 })

    expect(lockedActive).toMatchObject({ id: 'child:private:0', name: PRIVATE_CHILD, parentLabel: '🔒 Private parent', currentTask: '🔒 Private', freshness: '🔒 Private', parentLocked: true, privacy: 'locked', seat: 2 })
    expect(lockedActive.parentProfile).toBeUndefined()
    expect(lockedActive.delegationId).toBeUndefined()
    expect(lockedActive.goal).toBeUndefined()
    expect(JSON.stringify(lockedActive)).not.toContain('Secret active goal')
    expect(JSON.stringify(lockedActive)).not.toContain('deleg_secret')
    expect(JSON.stringify(lockedActive)).not.toContain('coder')
    expect(JSON.stringify(lockedActive)).not.toContain('2026-12-01T10:00:00.000Z')

    expect(lockedDone).toMatchObject({ id: 'child:private:1', name: PRIVATE_CHILD, parentLabel: '🔒 Private parent', currentTask: '🔒 Private', freshness: '🔒 Private', parentLocked: true, privacy: 'locked', seat: 1 })
    expect(lockedDone.parentProfile).toBeUndefined()
    expect(lockedDone.delegationId).toBeUndefined()
    expect(lockedDone.goal).toBeUndefined()
    expect(lockedDone.completedAt).toBeUndefined()
    expect(lockedDone.completionStatus).toBeUndefined()
    expect(JSON.stringify(lockedDone)).not.toContain('Secret done goal')
    expect(JSON.stringify(lockedDone)).not.toContain('deleg_secret')
    expect(JSON.stringify(lockedDone)).not.toContain('coder')
    expect(JSON.stringify(lockedDone)).not.toContain('2026-12-01T11:30:00.000Z')
    expect(JSON.stringify(lockedDone)).not.toContain('failed')
  })

  it('withholds task titles, cron job names, memory and the default agent logs', () => {
    const board: TaskBoardSnapshot = { tasks: { availability: 'available', data: [{ id: 't_1', title: 'Secret plan', status: 'running', assignee: 'Coder' }, { id: 't_2', title: 'Open plan', status: 'todo', assignee: 'research' }] }, fetchedAt: '' }
    expect(redactTasks(board, privacy).tasks.data.map((task) => task.title)).toEqual([PRIVATE_TASK, 'Open plan'])
    const calendar: CalendarSnapshot = { jobs: { availability: 'available', data: [{ name: 'Secret digest', schedule: '0 8 * * *', agent: 'coder' }, { name: 'Morning brief', schedule: '0 9 * * *', agent: 'research' }] }, fetchedAt: '' }
    const jobs = redactCalendar(calendar, privacy).jobs.data
    expect(jobs.map((job) => job.name)).toEqual([PRIVATE_JOB, 'Morning brief'])
    expect(jobs[0].schedule).toBe('0 8 * * *')
    const memory: MemorySnapshot = { agents: [{ profile: 'coder', label: 'coder', path: '~/.hermes/profiles/coder', kind: 'hermes', available: true, soul: { name: 'SOUL.md', path: 'SOUL.md', content: 'secret soul' } as never, contextFiles: [] }], fetchedAt: '' }
    const locked = redactMemory(memory, privacy).agents[0]
    expect(locked).toMatchObject({ locked: true, available: false })
    expect(JSON.stringify(locked)).not.toContain('secret soul')
    const logs: LogsSnapshot = { files: [{ name: 'agent', label: 'Agent', source: { availability: 'available', data: [{ text: 'secret line', level: 'INFO' }] } }], fetchedAt: '' }
    expect(JSON.stringify(redactLogs(logs, privacy))).not.toContain('secret line')
    expect(isHidden(privacy, 'CODER')).toBe(true)
    expect(isHidden({ hidden: new Set(['opencode']), locked: new Set(['opencode']), all: false }, 'open-code')).toBe(true)
  })
})
