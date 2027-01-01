import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const cli = vi.hoisted(() => ({
  calls: [] as string[],
  profileNames: ['default', 'edith'],
  profileFail: false,
}))

vi.mock('node:child_process', () => {
  const custom = Symbol.for('nodejs.util.promisify.custom')
  const table = (names: string[]) => ` Profile    Model       Gateway\n ───────\n${names.map((name) => ` ${name.padEnd(8)} gpt-5.6    running`).join('\n')}\n`
  const run = async (file: string, args: string[]) => {
    cli.calls.push([file, ...args].join(' '))
    if (file === 'hermes' && args.join(' ') === 'profile list') {
      if (cli.profileFail) throw Object.assign(new Error('Command timed out.'), { killed: true })
      return { stdout: table(cli.profileNames), stderr: '' }
    }
    if (file === 'hermes' && args.includes('cron')) return { stdout: 'No scheduled jobs.\n', stderr: '' }
    if (file === 'opencode' && args.join(' ') === '--version') return { stdout: 'opencode 0.14.2\n', stderr: '' }
    return { stdout: '', stderr: '' }
  }
  const execFile = Object.assign(() => { throw new Error('callback form is not expected') }, { [custom]: run })
  return { execFile }
})

const profileCalls = () => cli.calls.filter((call) => call === 'hermes profile list').length
const profileStations = (office: { stations: { id: string; stationType?: string }[] }) => office.stations.filter((station) => station.stationType === 'profile' && station.id !== 'opencode')

describe('fresh=1 manual refresh propagation', () => {
  beforeEach(async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T00:00:00.000Z'))
    cli.calls.length = 0
    cli.profileNames = ['default', 'edith']
    cli.profileFail = false
    process.env.RUANG_HERMES_ROOT = await mkdtemp(join(tmpdir(), 'ruang-fresh-'))
    vi.resetModules()
  })
  afterEach(() => {
    vi.useRealTimers()
    delete process.env.RUANG_HERMES_ROOT
  })

  it('shares one profile read at cold start and one fresh refresh across office, dashboard, runtime and calendar', async () => {
    const mc = await import('./mission-control.js')
    const [office, runtime, calendar, dashboard] = await Promise.all([mc.getOffice(), mc.getSnapshot(), mc.getCalendar(), mc.getDashboard()])
    expect(profileCalls()).toBe(1)
    expect(runtime.profiles.data.map((profile) => profile.name)).toEqual(['default', 'edith'])
    expect(profileStations(office).map((station) => station.id)).toEqual(['default', 'edith'])
    expect(calendar.jobs.availability).toBe('available')
    expect(dashboard.runtime.profiles.stale).toBeFalsy()

    vi.setSystemTime(Date.now() + 3_000)
    cli.profileNames = ['default', 'writer']
    const [freshOffice, freshDashboard] = await Promise.all([
      mc.getOffice(Date.now(), true),
      mc.getDashboard(Date.now(), true),
      mc.getCalendar(Date.now(), true),
      mc.getSnapshot(Date.now(), true),
    ])
    expect(profileCalls()).toBe(2)
    expect(profileStations(freshOffice).map((station) => station.id)).toEqual(['default', 'writer'])
    expect(freshDashboard.runtime.profiles.stale).toBeFalsy()
    expect(freshDashboard.runtime.profiles.data.map((profile) => profile.name)).toEqual(['default', 'writer'])
  })

  it('keeps the existing fresh=1 bypass only for values older than 2 seconds', async () => {
    const mc = await import('./mission-control.js')
    await mc.getSnapshot()
    expect(profileCalls()).toBe(1)

    vi.setSystemTime(Date.now() + 1_000)
    cli.profileNames = ['default', 'writer']
    const tooSoon = await mc.getSnapshot(Date.now(), true)
    expect(profileCalls()).toBe(1)
    expect(tooSoon.profiles.data.map((profile) => profile.name)).toEqual(['default', 'edith'])

    vi.setSystemTime(Date.now() + 2_000)
    const refreshed = await mc.getSnapshot(Date.now(), true)
    expect(profileCalls()).toBe(2)
    expect(refreshed.profiles.data.map((profile) => profile.name)).toEqual(['default', 'writer'])
  })

  it('retries a timed-out profile list on fresh getSnapshot and keeps old identities with Unknown gateways', async () => {
    const mc = await import('./mission-control.js')
    const initial = await mc.getSnapshot()
    expect(initial.profiles.data.map((profile) => [profile.name, profile.gateway])).toEqual([['default', 'Running'], ['edith', 'Running']])
    expect(profileCalls()).toBe(1)

    vi.setSystemTime(Date.now() + 3_000)
    cli.profileFail = true
    const stale = await mc.getSnapshot(Date.now(), true)
    expect(profileCalls()).toBe(2)
    expect(stale.profiles).toMatchObject({ availability: 'available', stale: true })
    expect(stale.profiles.data.map((profile) => profile.name)).toEqual(['default', 'edith'])
    expect(stale.profiles.data.every((profile) => profile.gateway === 'Unknown')).toBe(true)

    vi.setSystemTime(Date.now() + 1_000)
    await mc.getSnapshot(Date.now(), true)
    expect(profileCalls()).toBe(2)

    vi.setSystemTime(Date.now() + 2_500)
    cli.profileFail = false
    cli.profileNames = ['default', 'writer']
    const recovered = await mc.getSnapshot(Date.now(), true)
    expect(profileCalls()).toBe(3)
    expect(recovered.profiles.stale).toBeFalsy()
    expect(recovered.profiles.data.map((profile) => [profile.name, profile.gateway])).toEqual([['default', 'Running'], ['writer', 'Running']])
  })

  it('retries a cold profile failure on fresh getSnapshot', async () => {
    const mc = await import('./mission-control.js')
    cli.profileFail = true
    const cold = await mc.getSnapshot()
    expect(cold.profiles).toMatchObject({ availability: 'unavailable', data: [] })
    expect(profileCalls()).toBe(1)

    vi.setSystemTime(Date.now() + 3_000)
    cli.profileFail = false
    cli.profileNames = ['default']
    const recovered = await mc.getSnapshot(Date.now(), true)
    expect(profileCalls()).toBe(2)
    expect(recovered.profiles.availability).toBe('available')
    expect(recovered.profiles.data.map((profile) => profile.name)).toEqual(['default'])
  })

  it('keeps last-known stations on fresh getOffice when the profile list times out', async () => {
    const mc = await import('./mission-control.js')
    const initial = await mc.getOffice()
    expect(profileStations(initial).map((station) => station.id)).toEqual(['default', 'edith'])
    expect(profileCalls()).toBe(1)

    vi.setSystemTime(Date.now() + 3_000)
    cli.profileFail = true
    const stale = await mc.getOffice(Date.now(), true)
    expect(profileCalls()).toBe(2)
    const stations = profileStations(stale) as { id: string; state: string; stale?: boolean }[]
    expect(stations.map((station) => station.id)).toEqual(['default', 'edith'])
    expect(stations.every((station) => station.stale === true && station.state === 'Unknown')).toBe(true)
    expect(stale.summary.stale).toBe(true)
  })
})
