// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Office } from './pages/Office.tsx'
import type { ActivitySnapshot, ChannelSnapshot, OfficeSnapshot } from './types.ts'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true
const at = '2026-12-01T12:00:00.000Z'
const office: OfficeSnapshot = {
  stations: [
    { id: 'default', name: 'default', role: 'Hermes profile', stationType: 'profile', room: 'Workspace', roomPosition: 'assigned-desk', state: 'Working', currentTask: 'Build office', recentActivity: 'Working', activity: 'Kanban: Build office', seat: 1, provenance: 'profile', freshness: at },
    { id: 'child:deleg_a1b2c3d4:0', name: 'Subtask one', role: 'Child agent · default', stationType: 'child', parentProfile: 'default', room: 'Workspace', roomPosition: 'child-desk', state: 'Working', currentTask: 'Subtask one', recentActivity: 'Manifest status: running', activity: 'Working · Subtask one', manifestReportedRunning: true, seat: 1, provenance: 'Hermes manifest', freshness: 'Started 2026-12-01T10:00:00.000Z' },
    { id: 'child:deleg_a1b2c3d4:1', name: 'Subtask one', role: 'Child agent · default', stationType: 'child', parentProfile: 'default', room: 'Workspace', roomPosition: 'child-desk', state: 'Working', currentTask: 'Subtask one', recentActivity: 'Manifest status: running', activity: 'Working · Subtask one', manifestReportedRunning: true, seat: 2, provenance: 'Hermes manifest', freshness: 'Started 2026-12-01T11:00:00.000Z' },
    { id: 'child:deleg_d4c3b2a1:0', name: 'Finished child', role: 'Child agent · default', stationType: 'child', parentProfile: 'default', room: 'Selesai', roomPosition: 'completed-area', state: 'Completed', currentTask: 'Finished child', recentActivity: at, activity: 'Finished · interrupted', completionStatus: 'interrupted', completedAt: at, seat: 1, provenance: 'Hermes terminal log', freshness: at },
    { id: 'child:private:0', name: '🔒 Private child task', role: 'Child agent · 🔒 Private parent', stationType: 'child', parentLabel: '🔒 Private parent', privacy: 'locked', parentLocked: true, room: 'Selesai', roomPosition: 'completed-area', state: 'Completed', currentTask: '🔒 Private', recentActivity: '🔒 Private', activity: '', seat: 2, provenance: '🔒 Private (profile lock)', freshness: '🔒 Private' },
  ],
  summary: { declared: 1, active: 1, idle: 0, offline: 0, unknown: 0, gatewaysReachable: 1, gatewaysDeclared: 1 }, fetchedAt: at,
}
const activity: ActivitySnapshot = { sessions: { availability: 'available', data: [] }, fetchedAt: at }
const channels: ChannelSnapshot = { channels: { availability: 'available', data: [] }, fetchedAt: at }

afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren() })

describe('child work in the 2D office', () => {
  it('keeps profile desks independent, shows completionStatus in Selesai, and keeps locked child cards redacted', async () => {
    vi.stubGlobal('fetch', vi.fn((path: string) => Promise.resolve(new Response(JSON.stringify(path === '/api/office' ? office : path === '/api/activity' ? activity : channels)))))
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    await act(async () => { root.render(<Office/>); await Promise.resolve() })

    expect(host.querySelectorAll('.pixel-room.workspace .flow-desk-cell')).toHaveLength(1)
    expect(host.querySelectorAll('.pixel-room.workspace .child-workers .pixel-station')).toHaveLength(2)
    expect(host.querySelectorAll('.pixel-room.workspace .pixel-station-name')).toHaveLength(3)
    const completedTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((button) => button.textContent?.includes('Selesai'))!
    await act(async () => { completedTab.click() })
    expect(host.querySelector('.pixel-room.completed-room .completed-workers')).not.toBeNull()
    const completedBadges = [...host.querySelectorAll('.pixel-room.completed-room .completed-workers .badge')].map((node) => node.textContent)
    expect(completedBadges).toEqual(['interrupted', 'Completed'])
    expect(host.querySelector('.pixel-room.completed-room .completed-workers .pixel-station-name')?.textContent).toBe('Finished child')
    expect(host.querySelectorAll('.pixel-room.completed-room .completed-workers .pixel-station-name')[1]?.textContent).toBe('🔒 Private child task')
    expect(host.textContent).not.toContain('Confidential')
    const workspaceTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((button) => button.textContent?.includes('Workspace'))!
    await act(async () => { workspaceTab.click() })
    const childButtons = [...host.querySelectorAll<HTMLButtonElement>('.child-workers .pixel-station')]
    await act(async () => { childButtons[1].click() })
    expect(host.querySelector('#office-detail-title')?.textContent).toBe('Subtask one')
    expect(host.querySelector('.office-detail-grid')?.textContent).toContain('2026-12-01T11:00:00.000Z')
    await act(async () => { root.unmount() })
  })

  it('keeps child instructions out of 2D labels, speech, titles and the crew list', async () => {
    const goal = `Refactor internal workflow ${'unbroken-instruction-'.repeat(30)}end`
    const snapshot: OfficeSnapshot = {
      stations: [
        { id: 'default', name: 'default', role: 'Hermes profile', stationType: 'profile', room: 'Workspace', roomPosition: 'assigned-desk', state: 'Working', currentTask: 'Build office', recentActivity: 'Working', activity: 'Kanban: Build office', seat: 1, provenance: 'profile', freshness: at },
        { id: 'child:deleg_a1b2c3d4:0', name: 'Worker 01', role: 'Child agent · default', stationType: 'child', parentProfile: 'default', room: 'Workspace', roomPosition: 'child-desk', state: 'Working', currentTask: goal, recentActivity: 'Manifest status: running', activity: '', manifestReportedRunning: true, seat: 1, provenance: 'Hermes manifest', freshness: 'Started 2026-12-01T10:00:00.000Z' },
      ],
      summary: { declared: 1, active: 1, idle: 0, offline: 0, unknown: 0, gatewaysReachable: 1, gatewaysDeclared: 1 }, fetchedAt: at,
    }
    vi.stubGlobal('fetch', vi.fn((path: string) => Promise.resolve(new Response(JSON.stringify(path === '/api/office' ? snapshot : path === '/api/activity' ? activity : channels)))))
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    await act(async () => { root.render(<Office/>); await Promise.resolve() })

    const station = host.querySelector<HTMLButtonElement>('.child-workers .pixel-station')!
    expect(station.textContent).toContain('Worker 01')
    expect(station.textContent).not.toContain(goal)
    expect(station.getAttribute('aria-label')).not.toContain(goal)
    expect(station.getAttribute('title')).not.toContain(goal)
    expect(station.querySelector('.speech')).toBeNull()

    const panelButton = [...host.querySelectorAll<HTMLButtonElement>('.panel-toggle')].find((button) => button.textContent?.includes('Panel'))!
    await act(async () => { panelButton.click() })
    const crewRow = host.querySelector<HTMLElement>('.crew-row.child-row')!
    expect(crewRow.textContent).toContain('Worker 01')
    expect(crewRow.textContent).not.toContain(goal)
    expect(crewRow.getAttribute('aria-label')).not.toContain(goal)

    await act(async () => { station.click() })
    expect(host.querySelector('#office-detail-title')?.textContent).toBe('Worker 01')
    expect(host.querySelector('.office-detail-grid')?.textContent).toContain(goal)
    await act(async () => { root.unmount() })
  })

  it('shows a visible Stale indicator on a stale profile station without stale activity', async () => {
    const staleOffice: OfficeSnapshot = {
      stations: [
        { id: 'default', name: 'ULTRON', role: 'Hermes profile', stationType: 'profile', room: 'Workspace', roomPosition: 'neutral-presence', state: 'Unknown', stale: true, currentTask: 'Not Available', recentActivity: 'Not Available', activity: '', seat: 1, provenance: 'Gateway Unknown (hermes profile list stale)', freshness: at },
      ],
      summary: { declared: 1, active: 0, idle: 0, offline: 0, unknown: 1, gatewaysReachable: 0, gatewaysDeclared: 0, stale: true },
      fetchedAt: at,
    }
    vi.stubGlobal('fetch', vi.fn((path: string) => Promise.resolve(new Response(JSON.stringify(path === '/api/office' ? staleOffice : path === '/api/activity' ? activity : channels)))))
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    await act(async () => { root.render(<Office/>); await Promise.resolve() })

    const station = host.querySelector<HTMLButtonElement>('.pixel-room.workspace .pixel-station')!
    expect(station.textContent).toContain('Stale')
    expect(station.textContent).toContain('Unknown')
    expect(station.textContent).not.toContain('Not Available')
    expect(station.getAttribute('aria-label')).toContain('Stale')
    expect(host.querySelector('.office-hud')?.textContent).toContain('Stale')
    await act(async () => { root.unmount() })
  })
})
