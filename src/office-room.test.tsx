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
})
