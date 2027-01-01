import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ActivitySnapshot, RuntimeSnapshot, TaskBoardSnapshot } from './mission-control.js'
import {
  CACHE_MS,
  COMMAND_CONCURRENCY,
  COMMAND_QUEUE_LIMIT,
  COMMAND_TIMEOUT_MS,
  CommandError,
  KNOWLEDGE_CACHE_MS,
  PROFILE_CACHE_MS,
  PROFILE_FAILURE_RETRY_MS,
  collectActivity,
  collectCalendar,
  collectKnowledge,
  collectProfiles,
  collectSnapshot,
  collectTaskBoard,
  buildOfficeSnapshot,
  buildOfficeSummary,
  createCommandRunner,
  parseChannelStatus,
  parseGatewayStatus,
  parseProfiles,
  parseSessions,
  parseSkills,
} from './mission-control.js'

describe('Hermes output parsers', () => {
  it('extracts profile, model and gateway state from the profile table', () => {
    expect(parseProfiles(' Profile    Model       Gateway\n ───────\n ◆default  gpt-5.6    running\n  coder  gpt-5.5  stopped\n')).toEqual([
      { name: 'default', model: 'gpt-5.6', gateway: 'Running' }, { name: 'coder', model: 'gpt-5.5', gateway: 'Stopped' },
    ])
  })

  it('normalizes gateway state without returning raw output', () => {
    expect(parseGatewayStatus('Active: active (running) since today')).toBe('Running')
    expect(parseGatewayStatus('service stopped')).toBe('Stopped')
    expect(parseGatewayStatus('unexpected')).toBe('Unknown')
  })

  it('gives explicit stopped states precedence over active wording', () => {
    expect(parseGatewayStatus('Service is not running; last known state: active')).toBe('Stopped')
    expect(parseGatewayStatus('inactive (previously running)')).toBe('Stopped')
  })

  it('makes structured unavailable results when a read fails', async () => {
    const snapshot = await collectSnapshot(async () => { throw new Error('not found') })
    expect(snapshot.profiles).toMatchObject({ availability: 'unavailable', data: [], error: { code: 'COMMAND_FAILED' } })
    expect(snapshot.openCode.data).toBe('Unknown')
  })

  it('treats unrecognized profile output as unavailable', async () => {
    const snapshot = await collectSnapshot(async (_file, args) => {
      if (args.join(' ') === 'profile list') return 'Hermes profile service is starting.'
      if (args.join(' ') === '-p coder gateway status') return 'running'
      return '1.0.0'
    })

    expect(snapshot.profiles).toMatchObject({ availability: 'unavailable', data: [], error: { code: 'COMMAND_FAILED' } })

  })

  it('uses the default profile gateway state without invoking a separate default gateway command', async () => {
    const calls: string[][] = []
    const snapshot = await collectSnapshot(async (file, args) => {
      calls.push([file, ...args])
      if (args.join(' ') === 'profile list') return ' Profile    Model       Gateway\n ───────\n ◆default  gpt-5.6    running\n  coder  gpt-5.5  stopped\n'
      if (args.join(' ') === '-p coder gateway status') return 'running'
      return '1.0.0'
    })

    expect(snapshot.profiles.data.map((profile) => [profile.name, profile.gateway])).toEqual([['default', 'Running'], ['coder', 'Stopped']])
    // Gateway states come from the profile list alone: no per-profile gateway command runs.
    expect(calls.filter((call) => call.includes('gateway'))).toEqual([])
  })
})

describe('Hermes MVP source normalizers', () => {
  it('normalizes only configured messaging platform names and a safe session count', () => {
    expect(parseChannelStatus('System status\nMessaging Platforms\n  Telegram: configured\n  Discord: not configured\n\nActive sessions: 1\nPrivate token: do-not-return\n')).toEqual({
      channels: [{ name: 'Telegram', status: 'Configured' }], activeSessions: 1,
    })
  })

  it('accepts checked platform rows without exposing their trailing provider detail', () => {
    expect(parseChannelStatus('◆ Messaging Platforms\n  Telegram      ✓ configured (home: 100000001)\n  Discord       ✗ not configured\n◆ Sessions\n')).toEqual({
      channels: [{ name: 'Telegram', status: 'Configured' }],
    })
  })

  it('rejects unparseable channel status output', async () => {
    await expect((async () => parseChannelStatus('status is healthy'))()).rejects.toThrow('Unrecognized channel output.')
  })

  it('keeps an empty Kanban array available so the UI can show No tasks', async () => {
    const board = await collectTaskBoard(async () => '[]')
    expect(board.tasks).toEqual({ availability: 'available', data: [] })
  })

  it('keeps Hermes no-jobs output available so the UI can show No scheduled jobs', async () => {
    const calendar = await collectCalendar(async () => "No scheduled jobs.\nCreate one with 'hermes cron create ...' or the /cron command in chat.\n")
    expect(calendar.jobs).toEqual({ availability: 'available', data: [] })
  })

  it('treats malformed or unrecognized source output as unavailable', async () => {
    await expect(Promise.all([
      collectTaskBoard(async () => '[{"unexpected": "value"}]'),
      collectCalendar(async () => 'Cron service is starting.'),
      collectActivity(async () => 'No sessions are currently loaded.'),
      collectKnowledge(async () => 'Skills service is starting.'),
    ])).resolves.toEqual([
      expect.objectContaining({ tasks: expect.objectContaining({ availability: 'unavailable', data: [] }) }),
      expect.objectContaining({ jobs: expect.objectContaining({ availability: 'unavailable', data: [] }) }),
      expect.objectContaining({ sessions: expect.objectContaining({ availability: 'unavailable', data: [] }) }),
      expect.objectContaining({ skills: expect.objectContaining({ availability: 'unavailable', data: [] }) }),
    ])
  })

  it('conservatively normalizes session list metadata', async () => {
    const activity = await collectActivity(async () => 'Title                            Preview                                  Last Active   ID\n──────────────────────────────────────────────────────────────────────────────────────────────────────────────\nExample greeting session 01      halo                                     just now      20260101_000000_example01\n')
    expect(activity.sessions).toEqual({
      availability: 'available',
      data: [{ title: 'Example greeting session 01', preview: 'halo', lastActive: 'just now', id: '20260101_000000_example01' }],
    })
  })

  it('accepts a recognized sessions header with no session rows', () => {
    expect(parseSessions('Title                            Preview                                  Last Active   ID\n──────────────────────────────────────────────────────────────────────────────────────────────────────────────\n')).toEqual([])
  })

  it('normalizes only recognizable enabled skill table rows', async () => {
    const knowledge = await collectKnowledge(async () => '                        Installed Skills (enabled only)                         \n┏━━━━━━━━━━━━━━━━━━━━━━━━━┳━━━━━━━━━━━━━━━━━━━━━━┳━━━━━━━━━┳━━━━━━━━━┳━━━━━━━━━┓\n┃ Name                    ┃ Category             ┃ Source  ┃ Trust   ┃ Status  ┃\n┡━━━━━━━━━━━━━━━━━━━━━━━━━╇━━━━━━━━━━━━━━━━━━━━━━╇━━━━━━━━━╇━━━━━━━━━╇━━━━━━━━━┩\n│ maps                    │ productivity         │ builtin │ builtin │ enabled │\n└─────────────────────────┴──────────────────────┴─────────┴─────────┴─────────┘\n0 hub-installed, 1 builtin, 0 local — 1 enabled shown\n')
    expect(knowledge.skills).toEqual({
      availability: 'available',
      data: [{ name: 'maps', category: 'productivity', source: 'builtin', trust: 'builtin', status: 'enabled' }],
    })
  })

  it('accepts a recognized skills schema with no skill rows', () => {
    expect(parseSkills('┏━━━━━━━━━━━━━━━━━━━━━━━━━┳━━━━━━━━━━━━━━━━━━━━━━┳━━━━━━━━━┳━━━━━━━━━┳━━━━━━━━━┓\n┃ Name                    ┃ Category             ┃ Source  ┃ Trust   ┃ Status  ┃\n┡━━━━━━━━━━━━━━━━━━━━━━━━━╇━━━━━━━━━━━━━━━━━━━━━━╇━━━━━━━━━╇━━━━━━━━━╇━━━━━━━━━┩\n└─────────────────────────┴──────────────────────┴─────────┴─────────┴─────────┘\n0 hub-installed, 0 builtin, 0 local — 0 enabled shown\n')).toEqual([])
  })

  it('returns structured unavailable states for every new source', async () => {
    const fail = async () => { throw new Error('not found') }
    await expect(Promise.all([collectTaskBoard(fail), collectCalendar(fail), collectActivity(fail), collectKnowledge(fail)])).resolves.toEqual([
      expect.objectContaining({ tasks: expect.objectContaining({ availability: 'unavailable', data: [] }) }),
      expect.objectContaining({ jobs: expect.objectContaining({ availability: 'unavailable', data: [] }) }),
      expect.objectContaining({ sessions: expect.objectContaining({ availability: 'unavailable', data: [] }) }),
      expect.objectContaining({ skills: expect.objectContaining({ availability: 'unavailable', data: [] }) }),
    ])
  })
})

describe('Office snapshot', () => {
  const runtime = {
    profiles: { availability: 'available' as const, data: [{ name: 'default', model: 'm', gateway: 'Running' as const }, { name: 'coder', model: 'm', gateway: 'Running' as const }] },
    openCode: { availability: 'available' as const, data: '1.0.0' },
    fetchedAt: '2026-09-27T12:00:00.000Z',
  }

  it('labels the office crew without changing profile or OpenCode IDs', () => {
    const profiles = { ...runtime.profiles, data: [...runtime.profiles.data, { ...runtime.profiles.data[0], name: 'edith' }] }
    const office = buildOfficeSnapshot({ ...runtime, profiles },
      { tasks: { availability: 'available', data: [] }, fetchedAt: runtime.fetchedAt },
      { sessions: { availability: 'available', data: [] }, fetchedAt: runtime.fetchedAt })

    expect(office.stations.map(({ id, name }) => [id, name])).toEqual([
      ['default', 'ULTRON'], ['coder', 'coder'], ['edith', 'EDITH'], ['opencode', 'OpenCode'],
    ])
  })

  it('places the no-work crew in Lounge as server-managed Idle', () => {
    const office = buildOfficeSnapshot(runtime, { tasks: { availability: 'available', data: [] }, fetchedAt: runtime.fetchedAt }, { sessions: { availability: 'available', data: [] }, fetchedAt: runtime.fetchedAt }, { now: runtime.fetchedAt })

    expect(office.stations).toMatchObject([
      { name: 'ULTRON', room: 'Lounge', roomPosition: 'lounge-seat-1', state: 'Idle' },
      { name: 'coder', room: 'Lounge', roomPosition: 'lounge-seat-2', state: 'Idle' },
      { name: 'OpenCode', room: 'Lounge', roomPosition: 'lounge-seat-3', state: 'Idle' },
    ])
    expect(office.stations[2].provenance).toContain('OpenCode version availability is not a state signal')
    expect(office.stations[0].provenance).toContain('Ruang managed-idle placement policy')
    expect(office.summary).toEqual({ declared: 3, active: 0, idle: 3, offline: 0, unknown: 0, gatewaysReachable: 2, gatewaysDeclared: 2 })
  })

  it('uses only station-bound stopped gateways and actor-attributed Kanban tasks for work state', () => {
    const office = buildOfficeSnapshot(runtime, {
      tasks: { availability: 'available', data: [
        { title: 'Unassigned running work', status: 'running' },
        { title: 'Review the office', status: 'review', assignee: 'coder' },
      ] },
      fetchedAt: '2026-09-27T12:00:00.000Z',
    }, { sessions: { availability: 'available', data: [] }, fetchedAt: '2026-09-27T12:00:00.000Z' }, { now: runtime.fetchedAt })

    expect(office.stations).toMatchObject([
      { id: 'default', name: 'ULTRON', role: 'Hermes profile', room: 'Lounge', state: 'Idle', currentTask: 'No attributed task', recentActivity: 'No attributed recent activity' },
      { name: 'coder', room: 'Workspace', state: 'Reviewing', currentTask: 'Review the office', recentActivity: 'No attributed recent activity' },
      { name: 'OpenCode', room: 'Lounge', state: 'Idle', currentTask: 'No attributed task' },
    ])
  })

  it('returns Unknown when a required managed-idle input is unavailable or stale', () => {
    const unavailable = buildOfficeSnapshot(runtime, { tasks: { availability: 'unavailable', data: [] }, fetchedAt: runtime.fetchedAt }, { sessions: { availability: 'available', data: [] }, fetchedAt: runtime.fetchedAt }, { now: runtime.fetchedAt })
    const stale = buildOfficeSnapshot(runtime, { tasks: { availability: 'available', data: [] }, fetchedAt: '2026-09-27T11:58:00.000Z' }, { sessions: { availability: 'available', data: [] }, fetchedAt: runtime.fetchedAt }, { now: runtime.fetchedAt })

    expect(unavailable.stations.map((station) => station.state)).toEqual(['Unknown', 'Unknown', 'Unknown'])
    expect(stale.stations.map((station) => station.state)).toEqual(['Unknown', 'Unknown', 'Unknown'])
  })

  it('maps office states to rooms and keeps unknown agents in a labelled neutral workspace position', () => {
    const office = buildOfficeSnapshot(runtime, { tasks: { availability: 'available', data: [] }, fetchedAt: runtime.fetchedAt }, { sessions: { availability: 'available', data: [] }, fetchedAt: runtime.fetchedAt }, { now: runtime.fetchedAt })
    expect(office.stations).toMatchObject([
      { name: 'ULTRON', room: 'Lounge', roomPosition: 'lounge-seat-1' },
      { name: 'coder', room: 'Lounge', roomPosition: 'lounge-seat-2' },
      { name: 'OpenCode', room: 'Lounge', roomPosition: 'lounge-seat-3' },
    ])
  })

  it('summarizes only declared office states and reports gateway health separately', () => {
    const office = buildOfficeSnapshot(runtime, { tasks: { availability: 'available', data: [] }, fetchedAt: runtime.fetchedAt }, { sessions: { availability: 'available', data: [] }, fetchedAt: runtime.fetchedAt }, { now: runtime.fetchedAt })
    expect(buildOfficeSummary(office.stations, runtime)).toEqual({ declared: 3, active: 0, idle: 3, offline: 0, unknown: 0, gatewaysReachable: 2, gatewaysDeclared: 2 })
  })

  it('does not treat a stopped gateway as Offline (CLI agents need none) and never turns OpenCode version into a work state', () => {
    const office = buildOfficeSnapshot({
      ...runtime,
      profiles: { availability: 'available', data: [{ name: 'default', model: 'm', gateway: 'Stopped' }, { name: 'coder', model: 'm', gateway: 'Running' }] },
    }, {
      tasks: { availability: 'available', data: [{ title: 'Active lead work', status: 'running', assignee: 'default' }] },
      fetchedAt: '2026-09-27T12:00:00.000Z',
    }, { sessions: { availability: 'unavailable', data: [], error: { code: 'COMMAND_FAILED', message: 'Read command was unavailable.' } }, fetchedAt: '2026-09-27T12:00:00.000Z' }, { now: runtime.fetchedAt })

    expect(office.stations[0]).toMatchObject({ name: 'ULTRON', state: 'Working', currentTask: 'Active lead work', recentActivity: 'Not Available' })
    expect(office.stations.some((station) => station.state === 'Offline')).toBe(false)
    expect(office.stations[2]).toMatchObject({ name: 'OpenCode', state: 'Unknown' })
  })

  it('does not turn unassigned work, generic sessions, gateway Running, or a version into active state', () => {
    const office = buildOfficeSnapshot(runtime, {
      tasks: { availability: 'available', data: [{ title: 'Unassigned work', status: 'running' }] }, fetchedAt: runtime.fetchedAt,
    }, {
      sessions: { availability: 'available', data: [{ title: 'Generic session', preview: 'work', lastActive: 'now' }] }, fetchedAt: runtime.fetchedAt,
    }, { now: runtime.fetchedAt })

    expect(office.stations.map((station) => station.state)).toEqual(['Idle', 'Idle', 'Idle'])
  })

  it('uses a fresh explicit overlay before attributed work and expires it', () => {
    const board = { tasks: { availability: 'available' as const, data: [{ title: 'Lead work', status: 'running', assignee: 'default' }] }, fetchedAt: runtime.fetchedAt }
    const activity = { sessions: { availability: 'available' as const, data: [] }, fetchedAt: runtime.fetchedAt }
    const active = buildOfficeSnapshot(runtime, board, activity, { now: runtime.fetchedAt, explicitStates: [{ station: 'default', state: 'Reviewing', expiresAt: '2026-09-27T12:00:10.000Z' }] })
    const expired = buildOfficeSnapshot(runtime, board, activity, { now: '2026-09-27T12:00:20.000Z', explicitStates: [{ station: 'default', state: 'Reviewing', expiresAt: '2026-09-27T12:00:10.000Z' }] })

    expect(active.stations[0].state).toBe('Reviewing')
    expect(expired.stations[0].state).toBe('Working')
  })
})

const officeAt = '2026-12-01T12:00:00.000Z'
const childRuntime: RuntimeSnapshot = { profiles: { availability: 'available', data: [{ name: 'default', model: 'm', gateway: 'Running' }] }, openCode: { availability: 'unavailable', data: 'Unknown' }, fetchedAt: officeAt }
const childBoard: TaskBoardSnapshot = { tasks: { availability: 'available', data: [] }, fetchedAt: officeAt }
const childActivity: ActivitySnapshot = { sessions: { availability: 'available', data: [] }, fetchedAt: officeAt }

describe('office delegation stations', () => {
  it('preserves the parent profile and counts only the profile station in crew metrics', () => {
    const office = buildOfficeSnapshot(childRuntime, childBoard, childActivity, {
      now: officeAt,
      delegationChildren: [{ id: 'child:deleg_abcd1234:0', delegationId: 'deleg_abcd1234', index: 0, goal: 'Research delegation UX', status: 'running', startedAt: officeAt, parentProfile: 'default', provenance: 'Hermes live delegation manifest' }],
    })

    expect(office.stations.map((station) => [station.id, station.stationType, station.room, station.state])).toEqual([
      ['default', 'profile', 'Lounge', 'Idle'],
      ['child:deleg_abcd1234:0', 'child', 'Workspace', 'Working'],
    ])
    expect(office.summary).toMatchObject({ declared: 1, active: 0, idle: 1, gatewaysReachable: 1, gatewaysDeclared: 1 })
    expect(buildOfficeSummary(office.stations, childRuntime).declared).toBe(1)
  })

  it('places terminal outcomes in Selesai without changing profile counts', () => {
    const office = buildOfficeSnapshot(childRuntime, childBoard, childActivity, {
      now: officeAt,
      delegationChildren: [{ id: 'child:deleg_abcd1234:0', delegationId: 'deleg_abcd1234', index: 0, goal: 'Review patch', status: 'interrupted', startedAt: officeAt, completedAt: officeAt, parentProfile: 'default', provenance: 'Hermes per-child terminal log record' }],
    })

    expect(office.stations[1]).toMatchObject({ room: 'Selesai', state: 'Completed', completionStatus: 'interrupted', completedAt: officeAt })
    expect(office.summary).toMatchObject({ declared: 1, active: 0, idle: 1 })
  })

  it('does not invent parent attribution when source data does not identify it', () => {
    const office = buildOfficeSnapshot(childRuntime, childBoard, childActivity, {
      now: officeAt,
      delegationChildren: [{ id: 'child:deleg_abcd1234:0', delegationId: 'deleg_abcd1234', index: 0, goal: 'Unattributed task', status: 'running', startedAt: officeAt, provenance: 'Hermes live delegation manifest' }],
    })

    expect(office.stations[1]).toMatchObject({ parentProfile: undefined, parentLabel: 'Unknown parent' })
  })

  it('assigns unique seats across concurrent delegations with the same child index', () => {
    const office = buildOfficeSnapshot(childRuntime, childBoard, childActivity, {
      now: officeAt,
      delegationChildren: [
        { id: 'child:deleg_first111:0', delegationId: 'deleg_first111', index: 0, goal: 'First child', status: 'running', startedAt: officeAt, parentProfile: 'default', provenance: 'Hermes live delegation manifest' },
        { id: 'child:deleg_second22:0', delegationId: 'deleg_second22', index: 0, goal: 'Second child', status: 'running', startedAt: officeAt, parentProfile: 'default', provenance: 'Hermes live delegation manifest' },
        { id: 'child:deleg_done3333:0', delegationId: 'deleg_done3333', index: 0, goal: 'Done one', status: 'completed', startedAt: officeAt, completedAt: officeAt, parentProfile: 'default', provenance: 'Hermes per-child terminal log record' },
        { id: 'child:deleg_done4444:0', delegationId: 'deleg_done4444', index: 0, goal: 'Done two', status: 'completed', startedAt: officeAt, completedAt: officeAt, parentProfile: 'default', provenance: 'Hermes per-child terminal log record' },
      ],
    })
    const activeSeats = office.stations.filter((station) => station.stationType === 'child' && station.room === 'Workspace').map((station) => station.seat)
    const completedSeats = office.stations.filter((station) => station.stationType === 'child' && station.room === 'Selesai').map((station) => station.seat)
    expect(activeSeats).toEqual([1, 2])
    expect(completedSeats).toEqual([1, 2])
  })

  it('gives child workers unique short labels and keeps delegation goals in details only', () => {
    const longGoal = `Refactor the billing pipeline ${'unbroken-instruction-'.repeat(20)}end`
    const completedGoal = `Summarize the outage ${'another-unbroken-prompt-'.repeat(18)}tail`
    const office = buildOfficeSnapshot(childRuntime, childBoard, childActivity, {
      now: officeAt,
      delegationChildren: [
        { id: 'child:deleg_done3333:0', delegationId: 'deleg_done3333', index: 0, goal: completedGoal, status: 'interrupted', startedAt: '2026-12-01T09:00:00.000Z', completedAt: officeAt, parentProfile: 'default', provenance: 'Hermes per-child terminal log record' },
        { id: 'child:deleg_first111:0', delegationId: 'deleg_first111', index: 0, goal: longGoal, status: 'running', startedAt: '2026-12-01T10:00:00.000Z', parentProfile: 'default', provenance: 'Hermes live delegation manifest' },
        { id: 'child:deleg_second22:0', delegationId: 'deleg_second22', index: 0, goal: longGoal, status: 'running', startedAt: '2026-12-01T10:05:00.000Z', parentProfile: 'default', provenance: 'Hermes live delegation manifest' },
      ],
    })
    const children = office.stations.filter((station) => station.stationType === 'child')

    expect(Object.fromEntries(children.map((station) => [station.id, station.name]))).toEqual({
      'child:deleg_done3333:0': 'Worker 01',
      'child:deleg_first111:0': 'Worker 02',
      'child:deleg_second22:0': 'Worker 03',
    })
    for (const station of children) {
      expect(station.activity).toBe('')
      const outsideDetails = JSON.stringify({ ...station, currentTask: undefined })
      expect(outsideDetails).not.toContain('unbroken-instruction')
      expect(outsideDetails).not.toContain('another-unbroken-prompt')
    }
    expect(children.find((station) => station.id === 'child:deleg_first111:0')?.currentTask).toBe(longGoal)
    expect(children.find((station) => station.id === 'child:deleg_done3333:0')).toMatchObject({ state: 'Completed', completionStatus: 'interrupted', currentTask: completedGoal })
    expect(children.find((station) => station.id === 'child:deleg_second22:0')).toMatchObject({ state: 'Working' })
  })

  it('retains child parentProfile when runtime profiles list is unavailable', async () => {
    const unavailableRuntime: RuntimeSnapshot = { profiles: { availability: 'unavailable', data: [] }, openCode: { availability: 'unavailable', data: 'Unknown' }, fetchedAt: officeAt }
    const office = buildOfficeSnapshot(unavailableRuntime, childBoard, childActivity, {
      now: officeAt,
      delegationChildren: [{ id: 'child:deleg_abcd1234:0', delegationId: 'deleg_abcd1234', index: 0, goal: 'Secret child', status: 'running', startedAt: officeAt, parentProfile: 'coder', provenance: 'Hermes live delegation manifest' }],
    })
    expect(office.stations[0]).toMatchObject({ parentProfile: 'coder', parentLabel: 'coder' })
  })
})

describe('calendar across profiles', () => {
  const profileList = `\n Profile          Model                        Gateway      Alias        Distribution\n ───────────────    ───────────────────────────    ───────────    ───────────    ────────────────────\n ◆default         anthropic/claude-sonnet-4    running      —            —\n  coder    openai/gpt-5.5               running      le           —\n  research        —                            stopped      —            —\n`
  const cron = (id: string, name: string) => `  ${id} [active]\n    Name:      ${name}\n    Schedule:  0 8 * * *\n    Repeat:    ∞\n    Next run:  2026-09-28T08:00:00+07:00\n`

  it('reads every profile with -p and tags each job with its profile', async () => {
    const calls: string[][] = []
    const calendar = await collectCalendar(async (_file, args) => {
      calls.push(args)
      if (args.join(' ') === 'profile list') return profileList
      if (args[1] === 'default') return cron('a1b2c3d4', 'Morning brief')
      if (args[1] === 'coder') return cron('b2c3d4e5', 'Nightly review')
      return 'No scheduled jobs.\n'
    })
    expect(calls).toContainEqual(['-p', 'coder', 'cron', 'list', '--all'])
    expect(calendar.jobs.availability).toBe('available')
    expect(calendar.jobs.data.map((job) => [job.agent, job.name])).toEqual([['default', 'Morning brief'], ['coder', 'Nightly review']])
    expect(calendar.failedProfiles).toBeUndefined()
  })

  it('keeps the other profiles when one cron list fails, and names the failed one', async () => {
    const calendar = await collectCalendar(async (_file, args) => {
      if (args.join(' ') === 'profile list') return profileList
      if (args[1] === 'research') throw new Error('boom')
      return cron('a1b2c3d4', `Job of ${args[1]}`)
    })
    expect(calendar.jobs.data).toHaveLength(2)
    expect(calendar.failedProfiles).toEqual(['research'])
  })

  it('never passes an option-like profile name to hermes', async () => {
    const calls: string[][] = []
    await collectCalendar(async (_file, args) => {
      calls.push(args)
      if (args.join(' ') === 'profile list') return profileList.replace('research        ', '--evil          ')
      return 'No scheduled jobs.\n'
    })
    expect(calls.flat()).not.toContain('--evil')
  })
})

describe('command runner bounds', () => {
  afterEach(() => { vi.useRealTimers() })

  it('uses the approved timeout, concurrency and cache windows', () => {
    expect(COMMAND_TIMEOUT_MS).toBe(20_000)
    expect(COMMAND_CONCURRENCY).toBe(2)
    expect(COMMAND_QUEUE_LIMIT).toBeGreaterThan(0)
    expect(PROFILE_CACHE_MS).toBeGreaterThan(CACHE_MS)
    expect(KNOWLEDGE_CACHE_MS).toBeGreaterThan(CACHE_MS)
    expect(PROFILE_FAILURE_RETRY_MS).toBeLessThanOrEqual(8_000)
  })

  it('runs at most two commands at once and starts queued commands in FIFO order', async () => {
    const started: string[] = []
    const releases = new Map<string, () => void>()
    const runner = createCommandRunner((_file, args) => new Promise((resolve) => {
      started.push(args[0])
      releases.set(args[0], () => resolve({ stdout: args[0] }))
    }), { timeoutMs: 60_000 })

    const calls = ['a', 'b', 'c', 'd'].map((name) => runner('hermes', [name]))
    expect(started).toEqual(['a', 'b'])
    releases.get('b')!()
    await calls[1]
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(started).toEqual(['a', 'b', 'c'])
    releases.get('a')!()
    releases.get('c')!()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(started).toEqual(['a', 'b', 'c', 'd'])
    releases.get('d')!()
    await Promise.all(calls)
    expect(started).toEqual(['a', 'b', 'c', 'd'])
  })

  it('rejects new work when the bounded queue is full instead of piling up', async () => {
    const releases = new Map<string, () => void>()
    const runner = createCommandRunner((_file, args) => new Promise((resolve) => {
      releases.set(args[0], () => resolve({ stdout: args[0] }))
    }), { timeoutMs: 60_000, concurrency: 2, queueLimit: 1 })

    const calls = ['a', 'b', 'c'].map((name) => runner('hermes', [name]))
    const overflow = runner('hermes', ['d'])
    await expect(overflow).rejects.toMatchObject({ code: 'COMMAND_FAILED', message: 'Read queue is full.' })
    releases.get('a')!()
    releases.get('b')!()
    await new Promise((resolve) => setTimeout(resolve, 0))
    releases.get('c')!()
    await Promise.all(calls)
  })

  it('times out a command 20s after it starts, not while it waits in the queue', async () => {
    vi.useFakeTimers()
    const started: string[] = []
    const runner = createCommandRunner((_file, args) => {
      started.push(args[0])
      return new Promise(() => undefined)
    })
    const first = runner('hermes', ['block-1'])
    const second = runner('hermes', ['block-2'])
    const third = runner('hermes', ['target'])
    first.catch(() => undefined)
    second.catch(() => undefined)
    expect(started).toEqual(['block-1', 'block-2'])

    await vi.advanceTimersByTimeAsync(19_000)
    expect(started).toEqual(['block-1', 'block-2'])
    await vi.advanceTimersByTimeAsync(1_000)
    await expect(first).rejects.toMatchObject({ code: 'TIMEOUT' })
    await expect(second).rejects.toMatchObject({ code: 'TIMEOUT' })
    expect(started).toEqual(['block-1', 'block-2', 'target'])

    await vi.advanceTimersByTimeAsync(19_000)
    let settled = false
    third.then(() => { settled = true }, () => { settled = true })
    await Promise.resolve()
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1_000)
    await expect(third).rejects.toMatchObject({ code: 'TIMEOUT' })
  })
})

describe('shared profile source', () => {
  afterEach(() => { vi.useRealTimers() })
  const table = (names: string[]) => ` Profile    Model       Gateway\n ───────\n${names.map((name) => ` ${name.padEnd(8)} gpt-5.6    running`).join('\n')}\n`

  it('shares one profile list across runtime and calendar, including concurrent cold starts', async () => {
    let profileCalls = 0
    let release!: () => void
    const wait = new Promise<void>((resolve) => { release = resolve })
    const run = async (file: string, args: string[]) => {
      if (args.join(' ') === 'profile list') {
        profileCalls += 1
        await wait
        return table(['default', 'edith'])
      }
      if (file === 'opencode') return 'opencode 0.14.2'
      return 'No scheduled jobs.\n'
    }

    const snapshot = collectSnapshot(run)
    const calendar = collectCalendar(run)
    release()
    const [runtime, jobs] = await Promise.all([snapshot, calendar])

    expect(profileCalls).toBe(1)
    expect(runtime.profiles.data.map((profile) => profile.name)).toEqual(['default', 'edith'])
    expect(jobs.jobs.availability).toBe('available')
    expect(runtime.profiles.stale).toBeFalsy()
  })

  it('keeps last-known-good profiles as stale on timeout, then replaces them on recovery', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T00:00:00.000Z'))
    let mode: 'good' | 'timeout' | 'recovered' = 'good'
    let profileCalls = 0
    const run = async (file: string, args: string[]) => {
      if (args.join(' ') === 'profile list') {
        profileCalls += 1
        if (mode === 'timeout') throw new CommandError('Read timed out.', 'TIMEOUT')
        return table(mode === 'good' ? ['default', 'edith'] : ['default', 'writer'])
      }
      if (file === 'opencode') return '0.14.2'
      return 'No scheduled jobs.\n'
    }

    const initial = await collectSnapshot(run)
    expect(initial.profiles.availability).toBe('available')
    expect(initial.profiles.data.map((profile) => profile.name)).toEqual(['default', 'edith'])
    await collectSnapshot(run)
    expect(profileCalls).toBe(1)

    mode = 'timeout'
    vi.setSystemTime(Date.parse('2027-01-01T00:01:01.000Z'))
    const stale = await collectSnapshot(run)
    expect(stale.profiles).toMatchObject({ availability: 'available', stale: true, staleSince: '2027-01-01T00:00:00.000Z', error: { code: 'TIMEOUT' } })
    expect(stale.profiles.data.map((profile) => profile.name)).toEqual(['default', 'edith'])
    expect(profileCalls).toBe(2)

    vi.setSystemTime(Date.parse('2027-01-01T00:01:03.000Z'))
    const stillStale = await collectSnapshot(run)
    expect(stillStale.profiles.stale).toBe(true)
    expect(profileCalls).toBe(2)

    mode = 'recovered'
    vi.setSystemTime(Date.parse('2027-01-01T00:01:10.000Z'))
    const recovered = await collectSnapshot(run)
    expect(recovered.profiles.availability).toBe('available')
    expect(recovered.profiles.stale).toBeFalsy()
    expect(recovered.profiles.data.map((profile) => profile.name)).toEqual(['default', 'writer'])
    expect(profileCalls).toBe(3)
  })

  it('allows a manual refresh to recover a stale profile list without waiting for the retry window', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T00:00:00.000Z'))
    let fail = false
    let profileCalls = 0
    const run = async (file: string, args: string[]) => {
      if (args.join(' ') === 'profile list') {
        profileCalls += 1
        if (fail) throw new CommandError('Read timed out.', 'TIMEOUT')
        return table(['default', 'edith'])
      }
      if (file === 'opencode') return '0.14.2'
      return 'No scheduled jobs.\n'
    }

    const initial = await collectSnapshot(run)
    expect(initial.profiles.data.map((profile) => profile.name)).toEqual(['default', 'edith'])
    fail = true
    vi.setSystemTime(Date.parse('2027-01-01T00:01:01.000Z'))
    const stale = await collectSnapshot(run)
    expect(stale.profiles.stale).toBe(true)
    expect(profileCalls).toBe(2)

    fail = false
    const refreshed = await collectProfiles(run, Date.now() + 8_000)
    expect(refreshed.availability).toBe('available')
    expect(refreshed.stale).toBeFalsy()
    expect(profileCalls).toBe(3)
  })

  it('does not invent profiles on a cold timeout and recovers on a later attempt', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T00:00:00.000Z'))
    let fail = true
    let profileCalls = 0
    const run = async (file: string, args: string[]) => {
      if (args.join(' ') === 'profile list') {
        profileCalls += 1
        if (fail) throw new CommandError('Read timed out.', 'TIMEOUT')
        return table(['default'])
      }
      if (file === 'opencode') return '0.14.2'
      throw new Error('unexpected command')
    }

    const cold = await collectSnapshot(run)
    expect(cold.profiles).toMatchObject({ availability: 'unavailable', data: [], error: { code: 'TIMEOUT' } })
    expect(cold.profiles.stale).toBeFalsy()
    await collectSnapshot(run)
    expect(profileCalls).toBe(1)

    fail = false
    vi.setSystemTime(Date.parse('2027-01-01T00:00:10.000Z'))
    const recovered = await collectSnapshot(run)
    expect(recovered.profiles.availability).toBe('available')
    expect(recovered.profiles.data.map((profile) => profile.name)).toEqual(['default'])
    expect(profileCalls).toBe(2)
  })
})

describe('stale profile office state', () => {
  const fetchedAt = '2026-09-27T12:00:00.000Z'

  it('forces stale Hermes profiles to Unknown without stale tasks or gateway liveness', () => {
    const staleRuntime: RuntimeSnapshot = {
      profiles: { availability: 'available', data: [{ name: 'default', model: 'm', gateway: 'Running' }, { name: 'edith', model: 'm', gateway: 'Running' }], stale: true, staleSince: '2026-09-27T11:59:00.000Z' },
      openCode: { availability: 'unavailable', data: 'Unknown' },
      fetchedAt,
    }
    const office = buildOfficeSnapshot(staleRuntime, {
      tasks: { availability: 'available', data: [{ title: 'Stale task', status: 'running', assignee: 'default' }] },
      fetchedAt,
    }, { sessions: { availability: 'available', data: [] }, fetchedAt }, {
      now: fetchedAt,
      explicitStates: [{ station: 'default', state: 'Reviewing', expiresAt: '2026-09-27T12:00:10.000Z' }],
      agentActivity: { agents: [{ profile: 'default', availability: 'available', active: true, kind: 'chat', label: 'Replying to a chat', mentionsOpenCode: false }], fetchedAt },
    })

    expect(office.stations.map((station) => ({ id: station.id, state: station.state, activity: station.activity, currentTask: station.currentTask, recentActivity: station.recentActivity, stale: station.stale, seat: station.seat }))).toEqual([
      { id: 'default', state: 'Unknown', activity: '', currentTask: 'Not Available', recentActivity: 'Not Available', stale: true, seat: 1 },
      { id: 'edith', state: 'Unknown', activity: '', currentTask: 'Not Available', recentActivity: 'Not Available', stale: true, seat: 2 },
    ])
    expect(office.stations[0].provenance).toContain('profile list stale')
    expect(office.stations[0].provenance).not.toContain('Gateway Running')
    expect(office.summary).toMatchObject({ declared: 2, active: 0, unknown: 2, gatewaysReachable: 0, gatewaysDeclared: 0, stale: true })
    expect(JSON.stringify(office.stations)).not.toContain('Stale task')
  })

  it('does not invent profile stations when the cold profile list failed', () => {
    const unavailable: RuntimeSnapshot = { profiles: { availability: 'unavailable', data: [] }, openCode: { availability: 'unavailable', data: 'Unknown' }, fetchedAt }
    const office = buildOfficeSnapshot(unavailable, { tasks: { availability: 'available', data: [] }, fetchedAt }, { sessions: { availability: 'available', data: [] }, fetchedAt }, { now: fetchedAt })
    expect(office.stations.filter((station) => station.stationType === 'profile')).toEqual([])
    expect(office.summary.declared).toBe(0)
    expect(office.summary.stale).toBeUndefined()
  })
})
