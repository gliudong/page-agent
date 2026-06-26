/**
 * Progress panel — renders the agent's live history + current activity.
 *
 * Each history event is rendered as a card with an icon based on its type:
 *   step/reflection → 🧠, observation → 👀, action/tool → ⚡, error → ❌, done → ✅
 * The current "activity" (thinking/executing) shows a pulsing indicator.
 */
import { useEffect, useRef } from 'react'

interface HistoryEvent {
  type: string
  stepIndex?: number
  reflection?: {
    evaluation_previous_goal?: string
    memory?: string
    next_goal?: string
  }
  action?: { name?: string; input?: unknown }
  content?: string
  message?: string
}

interface ActivityEvent {
  type: string
  tool?: string
  input?: unknown
}

interface Props {
  history: HistoryEvent[]
  activity: ActivityEvent | null
}

export function ProgressPanel({ history, activity }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)

  // Auto-scroll to bottom when new events arrive
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [history, activity])

  if (history.length === 0 && !activity) return null

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span style={styles.title}>📊 Progress</span>
        <span style={styles.stepCount}>
          {history.filter((e) => e.type === 'step').length} steps
        </span>
      </div>
      <div ref={scrollRef} style={styles.scrollArea}>
        {history.map((event, i) => (
          <EventCard key={i} event={event} />
        ))}
        {activity && <ActivityCard activity={activity} />}
      </div>
    </div>
  )
}

function EventCard({ event }: { event: HistoryEvent }) {
  const { icon, label, detail } = formatEvent(event)
  return (
    <div style={styles.event}>
      <span style={styles.eventIcon}>{icon}</span>
      <div style={styles.eventBody}>
        <span style={styles.eventLabel}>{label}</span>
        {detail && <span style={styles.eventDetail}>{detail}</span>}
      </div>
    </div>
  )
}

function ActivityCard({ activity }: { activity: ActivityEvent }) {
  return (
    <div style={{ ...styles.event, opacity: 0.7 }}>
      <span style={{ ...styles.eventIcon, animation: 'pulse 1.5s infinite' }}>⏳</span>
      <div style={styles.eventBody}>
        <span style={styles.eventLabel}>
          {activity.type === 'thinking' ? 'Thinking...' : `Executing ${activity.tool ?? ''}`}
        </span>
      </div>
    </div>
  )
}

function formatEvent(event: HistoryEvent): { icon: string; label: string; detail?: string } {
  switch (event.type) {
    case 'step':
      return {
        icon: '🧠',
        label: `Step ${event.stepIndex ?? '?'}`,
        detail: formatReflection(event.reflection),
      }
    case 'reflection':
      return { icon: '🧠', label: 'Reflection', detail: formatReflection(event.reflection) }
    case 'observation':
      return { icon: '👀', label: 'Observation', detail: truncate(event.content) }
    case 'action':
      return {
        icon: '⚡',
        label: `Action: ${event.action?.name ?? 'unknown'}`,
        detail: safeStringify(event.action?.input),
      }
    case 'error':
      return { icon: '❌', label: 'Error', detail: event.message }
    case 'done':
      return { icon: '✅', label: 'Done', detail: event.content }
    default:
      return { icon: '·', label: event.type, detail: event.content ?? event.message }
  }
}

/** Serialize the reflection object (evaluation/memory/goal) to a readable string. */
function formatReflection(r?: HistoryEvent['reflection']): string | undefined {
  if (!r) return undefined
  const parts: string[] = []
  if (r.evaluation_previous_goal) parts.push(`✅ ${r.evaluation_previous_goal}`)
  if (r.memory) parts.push(`💾 ${r.memory}`)
  if (r.next_goal) parts.push(`🎯 ${r.next_goal}`)
  return parts.length > 0 ? parts.join('\n') : undefined
}

/** JSON.stringify that tolerates unknown types (never throws). */
function safeStringify(v: unknown): string {
  try {
    return typeof v === 'string' ? v : JSON.stringify(v ?? '')
  } catch {
    return String(v)
  }
}

function truncate(s?: string, max = 200): string | undefined {
  if (!s) return undefined
  return s.length > max ? s.slice(0, max) + '...' : s
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    flex: 1,
    minHeight: '120px',
    borderRadius: '10px',
    backgroundColor: '#1a1d27',
    border: '1px solid #2a2d3a',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 12px',
    borderBottom: '1px solid #2a2d3a',
    flexShrink: 0,
  },
  title: { fontSize: '13px', fontWeight: 600, color: '#9ca3af' },
  stepCount: { fontSize: '11px', color: '#6b7280' },
  scrollArea: {
    flex: 1,
    overflow: 'auto',
    padding: '8px 12px',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  event: {
    display: 'flex',
    gap: '8px',
    padding: '4px 0',
    alignItems: 'flex-start',
  },
  eventIcon: { fontSize: '14px', flexShrink: 0, lineHeight: '20px' },
  eventBody: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 },
  eventLabel: { fontSize: '13px', fontWeight: 500, color: '#e5e7eb' },
  eventDetail: {
    fontSize: '12px',
    color: '#9ca3af',
    fontFamily: 'ui-monospace, monospace',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  },
}
