/**
 * Batch control bar — run all, stop, stopOnError toggle.
 */
interface Props {
  isRunning: boolean
  taskCount: number
  stopOnError: boolean
  onRun: () => void
  onStop: () => void
  onToggleStopOnError: (value: boolean) => void
  canRun: boolean
}

export function BatchControls({
  isRunning,
  taskCount,
  stopOnError,
  onRun,
  onStop,
  onToggleStopOnError,
  canRun,
}: Props) {
  return (
    <div style={styles.container}>
      {!isRunning ? (
        <button
          style={{
            ...styles.btn,
            ...styles.btnRun,
            opacity: canRun ? 1 : 0.4,
            cursor: canRun ? 'pointer' : 'not-allowed',
          }}
          disabled={!canRun}
          onClick={onRun}
        >
          ▶ Run All ({taskCount})
        </button>
      ) : (
        <>
          <button style={{ ...styles.btn, ...styles.btnStop }} onClick={onStop}>
            ■ Stop Batch
          </button>
        </>
      )}
      <label style={styles.checkbox}>
        <input
          type="checkbox"
          checked={stopOnError}
          onChange={(e) => onToggleStopOnError(e.target.checked)}
          disabled={isRunning}
        />
        <span style={styles.checkboxLabel}>Stop on error</span>
      </label>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
    padding: '10px 12px',
    borderRadius: '10px',
    backgroundColor: '#1a1d27',
    border: '1px solid #2a2d3a',
    flexShrink: 0,
  },
  btn: {
    border: 'none',
    borderRadius: '6px',
    padding: '8px 18px',
    fontSize: '13px',
    fontWeight: 600,
    color: '#fff',
    cursor: 'pointer',
  },
  btnRun: { backgroundColor: '#10b981' },
  btnStop: { backgroundColor: '#ef4444' },
  checkbox: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    cursor: 'pointer',
    userSelect: 'none',
  },
  checkboxLabel: { fontSize: '13px', color: '#9ca3af' },
}
