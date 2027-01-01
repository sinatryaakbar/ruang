import type { MemorySnapshot } from './memory.js'
import type { ActivitySnapshot, CalendarSnapshot, DashboardSnapshot, LogsSnapshot, OfficeSnapshot, TaskBoardSnapshot, UsageSnapshot } from './mission-control.js'
import { isHidden, type Privacy } from './profile-lock.js'

// Withholds the private data of locked agents (see profile-lock.ts) from each snapshot, per
// request. The snapshots themselves are cached and shared, so these return redacted copies.
// Sessions, logs and the latest session come from the active Hermes profile, `default`.

export const PRIVATE_TASK = '🔒 Private task'
export const PRIVATE_JOB = '🔒 Private job'
export const PRIVATE_SESSION = '🔒 Private session'
export const PRIVATE_CHILD = '🔒 Private child task'
const DEFAULT_AGENT = 'default'

const quiet = (privacy: Privacy) => !privacy.all && privacy.hidden.size === 0

export function redactOffice(office: OfficeSnapshot, privacy: Privacy): OfficeSnapshot {
  if (quiet(privacy) && privacy.locked.size === 0) return office
  let privateChildIndex = 0
  let activeSeat = 0
  let completedSeat = 0
  return {
    ...office,
    stations: office.stations.map((station) => {
      // Fail closed for child stations without an identified parent while any lock is hidden.
      const hidden = station.stationType === 'child'
        ? (station.parentProfile ? isHidden(privacy, station.parentProfile) : privacy.all || privacy.hidden.size > 0)
        : isHidden(privacy, station.id)
      if (!hidden) {
        if (station.stationType === 'child') {
          const seat = station.room === 'Selesai' ? ++completedSeat : ++activeSeat
          return { ...station, seat }
        }
        return privacy.locked.has(station.id) ? { ...station, privacy: 'unlocked' as const } : station
      }
      const busy = station.state !== 'Idle' && station.state !== 'Offline' && station.state !== 'Unknown' && station.state !== 'Completed'
      // A parent's profile station stays visible; its child identity, goal and linkage are private.
      if (station.stationType === 'child') {
        const redactedRoom = station.room === 'Selesai' ? 'Selesai' : 'Workspace'
        return {
          ...station,
          id: `child:private:${privateChildIndex++}`,
          name: PRIVATE_CHILD,
          role: 'Child agent · 🔒 Private parent',
          parentProfile: undefined,
          parentLabel: '🔒 Private parent',
          privacy: 'locked' as const,
          currentTask: '🔒 Private',
          recentActivity: '🔒 Private',
          provenance: '🔒 Private (profile lock)',
          activity: busy ? '🔒 Private child activity' : '',
          freshness: '🔒 Private',
          delegationId: undefined,
          delegationIndex: undefined,
          completedAt: undefined,
          completionStatus: undefined,
          goal: undefined,
          manifestReportedRunning: undefined,
          parentLocked: true,
          room: redactedRoom,
          roomPosition: redactedRoom === 'Selesai' ? 'completed-area' : 'child-desk',
          state: redactedRoom === 'Selesai' ? 'Completed' : 'Working',
          seat: redactedRoom === 'Selesai' ? ++completedSeat : ++activeSeat,
        }
      }
      // Provenance names the kind of live activity (chat, cron, tools…), so it is withheld too.
      return { ...station, privacy: 'locked' as const, currentTask: '🔒 Private', recentActivity: '🔒 Private', provenance: '🔒 Private (profile lock)', activity: busy && station.activity ? `🔒 ${station.state}` : station.state === 'Idle' ? 'On a break' : '' }
    }),
  }
}

export function redactTasks(board: TaskBoardSnapshot, privacy: Privacy): TaskBoardSnapshot {
  if (quiet(privacy)) return board
  return { ...board, tasks: { ...board.tasks, data: board.tasks.data.map((task) => isHidden(privacy, task.assignee) ? { ...task, title: PRIVATE_TASK, private: true } : task) } }
}

export function redactCalendar(calendar: CalendarSnapshot, privacy: Privacy): CalendarSnapshot {
  if (quiet(privacy)) return calendar
  return { ...calendar, jobs: { ...calendar.jobs, data: calendar.jobs.data.map((job) => isHidden(privacy, job.agent ?? DEFAULT_AGENT) ? { ...job, name: PRIVATE_JOB, private: true } : job) } }
}

export function redactActivity(activity: ActivitySnapshot, privacy: Privacy): ActivitySnapshot {
  if (!isHidden(privacy, DEFAULT_AGENT)) return activity
  return { ...activity, sessions: { ...activity.sessions, data: activity.sessions.data.map((session) => ({ ...session, title: PRIVATE_SESSION, preview: '', workspace: undefined })) } }
}

export function redactDashboard(dashboard: DashboardSnapshot, privacy: Privacy): DashboardSnapshot {
  if (!isHidden(privacy, DEFAULT_AGENT) || !dashboard.activity.latest) return dashboard
  return { ...dashboard, activity: { ...dashboard.activity, latest: { ...dashboard.activity.latest, title: PRIVATE_SESSION, preview: '', workspace: undefined } } }
}

export function redactLogs(logs: LogsSnapshot, privacy: Privacy): LogsSnapshot {
  if (!isHidden(privacy, DEFAULT_AGENT)) return logs
  return { ...logs, files: logs.files.map((file) => ({ ...file, source: { availability: 'unavailable', data: [], error: { code: 'LOCKED', message: '🔒 These are the logs of the locked default agent. Unlock it to read them.' } } })) }
}

export function redactUsage(usage: UsageSnapshot, privacy: Privacy): UsageSnapshot {
  if (quiet(privacy)) return usage
  return { ...usage, agents: usage.agents.map((agent) => isHidden(privacy, agent.agent) && agent.usage ? { ...agent, usage: { ...agent.usage, topSession: undefined } } : agent) }
}

export function redactMemory(memory: MemorySnapshot, privacy: Privacy): MemorySnapshot {
  if (quiet(privacy)) return memory
  return { ...memory, agents: memory.agents.map((agent) => isHidden(privacy, agent.profile) ? { profile: agent.profile, label: agent.label, path: agent.path, kind: agent.kind, available: false, reason: '🔒 Locked', locked: true, contextFiles: [] } : agent) }
}
