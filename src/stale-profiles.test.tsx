import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { Agents } from './pages/Agents.tsx'
import { OfficeDetail } from './pages/Office.tsx'
import { Stats } from './pages/Stats.tsx'
import type { DashboardSnapshot, OfficeStation, RuntimeSnapshot } from './types.ts'

const at = '2027-01-01T00:01:00.000Z'
const staleRuntime: RuntimeSnapshot = {
  profiles: {
    availability: 'available',
    stale: true,
    staleSince: '2027-01-01T00:00:00.000Z',
    error: { code: 'TIMEOUT', message: 'Read timed out.' },
    data: [{ name: 'default', model: 'gpt-5.6', gateway: 'Running' }, { name: 'edith', model: 'gpt-5.5', gateway: 'Stopped' }],
  },
  openCode: { availability: 'unavailable', data: 'Unknown' },
  fetchedAt: at,
}

describe('stale Hermes profiles in the UI', () => {
  it('keeps last-known agents listed and shows an explicit Stale indicator', () => {
    const markup = renderToStaticMarkup(<Agents runtime={staleRuntime}/>)
    expect(markup).toContain('default')
    expect(markup).toContain('edith')
    expect(markup).toMatch(/Stale/)
    expect(markup).not.toContain('Gateway is running')
  })

  it('does not present stale gateway liveness as current on the Stats runtime card', () => {
    const dashboard: DashboardSnapshot = {
      runtime: staleRuntime,
      tasks: { availability: 'available', total: 0, byStatus: {}, assigned: 0 },
      calendar: { availability: 'available', total: 0, active: 0, paused: 0 },
      activity: { availability: 'available', total: 0 },
      knowledge: { availability: 'available', total: 0, byCategory: {} },
      channels: { availability: 'available', total: 0, connected: 0 },
      office: { declared: 2, active: 0, idle: 0, offline: 0, unknown: 2, gatewaysReachable: 0, gatewaysDeclared: 0, stale: true },
      commands: { total: 0, failed: 0, averageMs: 0 },
      fetchedAt: at,
    }
    const markup = renderToStaticMarkup(<Stats dashboard={dashboard}/>)
    expect(markup).toMatch(/Stale/)
    expect(markup).not.toContain('2 of 2')
    expect(markup).toContain('Unknown')
  })

  it('marks a stale profile station visibly while its state stays Unknown', () => {
    const station: OfficeStation = {
      id: 'default', name: 'ULTRON', role: 'Hermes profile', stationType: 'profile', room: 'Workspace', roomPosition: 'neutral-presence',
      state: 'Unknown', stale: true, currentTask: 'Not Available', recentActivity: 'Not Available', activity: '', seat: 1,
      provenance: 'Gateway Unknown (hermes profile list stale, last known 2027-01-01T00:00:00.000Z); explicit state records: none',
      freshness: 'Runtime 2027-01-01T00:01:00.000Z',
    }
    const markup = renderToStaticMarkup(<OfficeDetail station={station} onClose={vi.fn()}/>)
    expect(markup).toMatch(/Stale/)
    expect(markup).toContain('Unknown')
    expect(markup).not.toContain('Gateway Running')
  })
})
