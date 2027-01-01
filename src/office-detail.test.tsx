import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { OfficeDetail } from './pages/Office.tsx'
import type { OfficeStation } from './types.ts'

describe('OfficeDetail', () => {
  it('renders a labelled in-page dialog with station metadata, evidence, and a close control', () => {
    const station: OfficeStation = {
      id: 'coder', name: 'coder', role: 'Hermes profile', room: 'Workspace', roomPosition: 'review-desk',
      state: 'Reviewing', currentTask: 'Review office behavior', recentActivity: 'No attributed recent activity',
      activity: 'Reviewing: Review office behavior', seat: 2, provenance: 'Gateway Running; explicit state records: none; Kanban: available; activity: available',
      freshness: 'Runtime 2026-09-27T12:00:00.000Z; Kanban 2026-09-27T12:00:00.000Z; activity 2026-09-27T12:00:00.000Z',
    }

    const markup = renderToStaticMarkup(<OfficeDetail station={station} onClose={vi.fn()}/>)

    expect(markup).toContain('role="dialog"')
    expect(markup).toContain('aria-modal="true"')
    expect(markup).toContain('aria-label="Close coder details"')
    expect(markup).toContain('Hermes profile')
    expect(markup).toContain('Current room')
    expect(markup).toContain('Workspace')
    expect(markup).toContain('Review office behavior')
    expect(markup).toContain('No attributed recent activity')
    expect(markup).toContain('Gateway Running')
    expect(markup).toContain('Runtime 2026-09-27T12:00:00.000Z')
  })
})

describe('Child office details', () => {
  it('does not render parent actions when child parent profile is unknown', () => {
    const station: OfficeStation = {
      id: 'child:deleg_unknown1:0', name: 'Unattributed child task', role: 'Child agent · Unknown parent', stationType: 'child', parentLabel: 'Unknown parent',
      room: 'Workspace', roomPosition: 'child-desk', state: 'Working', currentTask: 'Unattributed child task', recentActivity: 'Manifest status: running',
      activity: 'Working · Unattributed child task', manifestReportedRunning: true, seat: 1, provenance: 'Hermes live delegation manifest', freshness: 'Started now',
    }
    const markup = renderToStaticMarkup(<OfficeDetail station={station} onClose={vi.fn()}/> )

    expect(markup).toContain('Unknown parent')
    expect(markup).not.toContain('Folder')
    expect(markup).not.toContain('Memory')
    expect(markup).not.toContain('Tokens (7 days)')
  })

  it('shows child completion metadata without profile-only tabs or token usage', () => {
    const station: OfficeStation = {
      id: 'child:deleg_abcd1234:0', name: 'Review office implementation', role: 'Child agent · default', stationType: 'child', parentProfile: 'default',
      room: 'Selesai', roomPosition: 'completed-area', state: 'Completed', currentTask: 'Review office implementation', recentActivity: '2026-12-01T10:00:00.000Z',
      activity: 'Finished · completed', completionStatus: 'completed', completedAt: '2026-12-01T10:00:00.000Z', delegationId: 'deleg_abcd1234', delegationIndex: 0,
      seat: 1, provenance: 'Hermes per-child terminal log record', freshness: 'Started 2026-12-01T09:00:00.000Z; completed 2026-12-01T10:00:00.000Z',
    }
    const markup = renderToStaticMarkup(<OfficeDetail station={station} onClose={vi.fn()}/> )

    expect(markup).toContain('Review office implementation')
    expect(markup).toContain('Parent profile')
    expect(markup).toContain('default')
    expect(markup).toContain('completed')
    expect(markup).not.toContain('Folder')
    expect(markup).not.toContain('Memory')
    expect(markup).not.toContain('Tokens (7 days)')
  })

  it('explains locked child parent unlock without referring to removed child Folder/Memory tabs', () => {
    const station: OfficeStation = {
      id: 'child:private:0', name: '🔒 Private child task', role: 'Child agent · 🔒 Private parent', stationType: 'child',
      parentLabel: '🔒 Private parent', privacy: 'locked', room: 'Workspace', roomPosition: 'child-desk',
      state: 'Working', currentTask: '🔒 Private', recentActivity: '🔒 Private', activity: '🔒 Private child activity',
      seat: 1, provenance: '🔒 Private (profile lock)', freshness: 'Started now',
    }
    const markup = renderToStaticMarkup(<OfficeDetail station={station} onClose={vi.fn()}/>)
    expect(markup).toContain('Unlock the parent agent')
    expect(markup).not.toContain('Open the Folder or Memory tab to enter the PIN.')
    expect(markup).not.toContain('role="tablist"')

    const notice = markup.match(/<p class="file-notice">([\s\S]*?)<\/p>/)?.[1]
    const title = markup.match(/<h2 id="office-detail-title">([\s\S]*?)<\/h2>/)?.[1]
    expect(notice).toContain('belongs to a locked parent profile')
    expect(notice?.match(/🔒/g) ?? []).toHaveLength(1)
    expect(notice).not.toContain('🔒 🔒')
    expect(title).toBe(station.name)
    expect(markup).toContain('<span class="badge muted">🔒 Locked</span>')
    expect(notice).not.toContain('Private parent')
    expect(notice).not.toContain('Workspace')
    expect(notice).not.toContain('child-desk')
    expect(notice).not.toContain('Working')
    expect(notice).not.toContain('Private child activity')
    expect(notice).not.toContain('Started now')
  })
})

describe('Office characters', () => {
  it('renders CSS pixel character anatomy without printing avatar tokens', () => {
    const station: OfficeStation = {
      id: 'default', name: 'default', role: 'Hermes profile', room: 'Lounge', roomPosition: 'lounge-seat-1',
      state: 'Idle', currentTask: 'No attributed task', recentActivity: 'No attributed recent activity',
      activity: 'On a break', seat: 1, provenance: 'Ruang managed-idle placement policy', freshness: 'Runtime current',
    }

    const markup = renderToStaticMarkup(<OfficeDetail station={station} onClose={vi.fn()}/>)

    expect(markup).toContain('pixel-character')
    expect(markup).toContain('character-head')
    expect(markup).not.toContain('>LA<')
    expect(markup).not.toContain('>LE<')
    expect(markup).not.toContain('>OC<')
  })
})
