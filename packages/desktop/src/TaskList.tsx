/**
 * Task list sidebar — shows saved tasks with live status during batch runs.
 *
 * Each row displays: status icon + name + step count. Click to select for
 * detail view. Add/delete buttons for CRUD.
 */
import { useState } from 'react'

interface SavedTask {
  id: string
  name: string
  yaml: string
  createdAt: string
}

type TaskStatus = 'idle' | 'pending' | 'running' | 'passed' | 'failed' | 'error' | 'aborted'

interface TaskState {
  status: TaskStatus
  history: unknown[]
  activity: unknown
  report: unknown
  error: string | null
}

interface Props {
  tasks: SavedTask[]
  taskStates: Record<string, TaskState>
  selectedId: string | null
  isRunning: boolean
  onSelect: (id: string) => void
  onAdd: () => void
  onDelete: (id: string) => void
}

export function TaskList({
  tasks,
  taskStates,
  selectedId,
  isRunning,
  onSelect,
  onAdd,
  onDelete,
}: Props) {
  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span style={styles.title}>Tasks ({tasks.length})</span>
        {!isRunning && (
          <button style={styles.addBtn} onClick={onAdd} title="Add task">
            +
          </button>
        )}
      </div>
      <div style={styles.list}>
        {tasks.length === 0 && <div style={styles.empty}>No tasks yet. Click + to add one.</div>}
        {tasks.map((task) => {
          const state = taskStates[task.id]
          const status = state?.status ?? 'idle'
          const stepCount = state?.history?.filter((e: any) => e.type === 'step').length ?? 0
          return (
            <TaskRow
              key={task.id}
              task={task}
              status={status}
              stepCount={stepCount}
              isSelected={selectedId === task.id}
              isRunning={isRunning}
              onSelect={() => onSelect(task.id)}
              onDelete={() => onDelete(task.id)}
            />
          )
        })}
      </div>
    </div>
  )
}

function TaskRow({
  task,
  status,
  stepCount,
  isSelected,
  isRunning,
  onSelect,
  onDelete,
}: {
  task: SavedTask
  status: TaskStatus
  stepCount: number
  isSelected: boolean
  isRunning: boolean
  onSelect: () => void
  onDelete: () => void
}) {
  const [hover, setHover] = useState(false)

  return (
    <div
      style={{
        ...styles.row,
        ...(isSelected && styles.rowSelected),
        ...(hover && !isSelected && styles.rowHover),
      }}
      onClick={onSelect}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <span style={styles.statusIcon}>{statusIcon(status)}</span>
      <div style={styles.rowBody}>
        <span style={styles.taskName}>{task.name}</span>
        {status === 'running' && stepCount > 0 && (
          <span style={styles.stepInfo}>Step {stepCount}</span>
        )}
        {status === 'failed' && <span style={styles.failedInfo}>Failed</span>}
        {status === 'error' && <span style={styles.errorInfo}>Error</span>}
        {status === 'passed' && <span style={styles.passedInfo}>✓ Passed</span>}
      </div>
      {!isRunning && (
        <button
          style={styles.deleteBtn}
          onClick={(e) => {
            e.stopPropagation()
            onDelete()
          }}
          title="Delete task"
        >
          ×
        </button>
      )}
    </div>
  )
}

function statusIcon(status: TaskStatus): string {
  switch (status) {
    case 'running':
      return '▶'
    case 'passed':
      return '✓'
    case 'failed':
      return '✗'
    case 'error':
      return '❌'
    case 'aborted':
      return '■'
    case 'pending':
      return '○'
    default:
      return '·'
  }
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    width: '260px',
    flexShrink: 0,
    borderRadius: '10px',
    backgroundColor: '#1a1d27',
    border: '1px solid #2a2d3a',
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '10px 12px',
    borderBottom: '1px solid #2a2d3a',
    flexShrink: 0,
  },
  title: { fontSize: '13px', fontWeight: 600, color: '#9ca3af' },
  addBtn: {
    border: 'none',
    backgroundColor: '#2a2d3a',
    color: '#e5e7eb',
    width: '24px',
    height: '24px',
    borderRadius: '6px',
    fontSize: '16px',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    flex: 1,
    overflow: 'auto',
    padding: '4px',
  },
  empty: {
    padding: '20px 12px',
    fontSize: '13px',
    color: '#6b7280',
    textAlign: 'center',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '8px 10px',
    borderRadius: '8px',
    cursor: 'pointer',
    position: 'relative',
  },
  rowSelected: {
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
  },
  rowHover: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  statusIcon: { fontSize: '14px', width: '16px', textAlign: 'center', flexShrink: 0 },
  rowBody: { display: 'flex', flexDirection: 'column', gap: '2px', flex: 1, minWidth: 0 },
  taskName: {
    fontSize: '13px',
    color: '#e5e7eb',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  stepInfo: { fontSize: '11px', color: '#3b82f6' },
  failedInfo: { fontSize: '11px', color: '#ef4444' },
  errorInfo: { fontSize: '11px', color: '#f87171' },
  passedInfo: { fontSize: '11px', color: '#10b981' },
  deleteBtn: {
    border: 'none',
    backgroundColor: 'transparent',
    color: '#6b7280',
    fontSize: '16px',
    cursor: 'pointer',
    padding: '0 4px',
    opacity: 0.5,
  },
}
