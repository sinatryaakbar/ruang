import { describe, expect, it } from 'vitest'
import type { ActivitySnapshot, RuntimeSnapshot, TaskBoardSnapshot } from './mission-control.js'
import {
  collectActivity,
  collectCalendar,
  collectKnowledge,
  collectSnapshot,
  collectTaskBoard,
  buildOfficeSnapshot,
  buildOfficeSummary,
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
