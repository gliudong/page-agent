/**
 * Report view — renders the final TestReport after a run completes.
 *
 * Shows the summary (total/passed/failed) and each task's steps with
 * ✓/✗ status icons + error messages for failures.
 */
interface TestReport {
  summary?: { total: number; passed: number; failed: number }
  tasks?: {
    name: string
    status: string
    steps?: {
      type?: string
      status: string
      instruction?: string
      error?: string
    }[]
  }[]
}

interface Props {
  report: TestReport
}

export function ReportView({ report }: Props) {
  const s = report.summary ?? { total: 0, passed: 0, failed: 0 }
  const allPassed = s.failed === 0

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span style={styles.title}>{allPassed ? '✅ Report' : '⚠ Report'}</span>
        <span style={styles.summary}>
          Total: {s.total} · Passed: {s.passed} · Failed: {s.failed}
        </span>
      </div>
      {(report.tasks ?? []).map((task, i) => (
        <div key={i} style={styles.task}>
          <div style={styles.taskName}>{task.name}</div>
          {(task.steps ?? []).map((step, j) => (
            <div key={j} style={styles.step}>
              <span style={styles.stepIcon}>
                {step.status === 'passed' ? '✓' : step.status === 'failed' ? '✗' : '·'}
              </span>
              <span style={styles.stepType}>[{step.type ?? '?'}]</span>
              <span style={styles.stepInstruction}>{step.instruction ?? ''}</span>
              {step.error && <span style={styles.stepError}>— {step.error}</span>}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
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
    padding: '8px 12px',
    borderBottom: '1px solid #2a2d3a',
  },
  title: { fontSize: '13px', fontWeight: 600, color: '#9ca3af' },
  summary: { fontSize: '12px', color: '#6b7280' },
  task: { padding: '10px 12px', borderBottom: '1px solid #1e2130' },
  taskName: { fontSize: '14px', fontWeight: 600, marginBottom: '6px', color: '#e5e7eb' },
  step: {
    display: 'flex',
    gap: '6px',
    alignItems: 'baseline',
    padding: '3px 0',
    fontSize: '13px',
  },
  stepIcon: { width: '16px', flexShrink: 0, fontWeight: 700 },
  stepType: {
    fontFamily: 'ui-monospace, monospace',
    fontSize: '11px',
    color: '#6b7280',
    flexShrink: 0,
  },
  stepInstruction: { color: '#d1d5db', flex: 1 },
  stepError: { color: '#f87171', fontSize: '12px' },
}
