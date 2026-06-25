/**
 * YAML editor with basic validation + run/stop controls.
 *
 * Uses a plain <textarea> (no heavy code-mirror dependency for MVP). The
 * "run" button is disabled when YAML is empty or LLM config is missing.
 */
import { useMemo } from 'react'

interface Props {
  value: string
  onChange: (v: string) => void
  onRun: () => void
  onStop: () => void
  canRun: boolean
  isRunning: boolean
}

export function YamlEditor({ value, onChange, onRun, onStop, canRun, isRunning }: Props) {
  // Lightweight validation: check for at least a 'tasks:' key. Real validation
  // happens in the main process via parseTestSpec before execution.
  const validationError = useMemo(() => {
    const trimmed = value.trim()
    if (!trimmed) return null
    if (!/^tasks\s*:/m.test(trimmed)) return 'Missing "tasks:" key'
    return null
  }, [value])

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span style={styles.title}>📋 YAML Task</span>
        <div style={styles.buttons}>
          {isRunning ? (
            <button style={{ ...styles.btn, ...styles.btnStop }} onClick={onStop}>
              ■ Stop
            </button>
          ) : (
            <button
              style={{
                ...styles.btn,
                ...styles.btnRun,
                opacity: canRun && !validationError ? 1 : 0.4,
                cursor: canRun && !validationError ? 'pointer' : 'not-allowed',
              }}
              disabled={!canRun || !!validationError}
              onClick={onRun}
            >
              ▶ Run
            </button>
          )}
        </div>
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        style={styles.textarea}
        placeholder="web:\n  url: ...\ntasks:\n  - name: ...\n    flow:\n      - aiTap: ..."
      />
      {validationError && <div style={styles.validationError}>⚠ {validationError}</div>}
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
  buttons: { display: 'flex', gap: '8px' },
  btn: {
    border: 'none',
    borderRadius: '6px',
    padding: '6px 14px',
    fontSize: '13px',
    fontWeight: 600,
    color: '#fff',
    cursor: 'pointer',
  },
  btnRun: { backgroundColor: '#3b82f6' },
  btnStop: { backgroundColor: '#ef4444' },
  textarea: {
    width: '100%',
    minHeight: '180px',
    border: 'none',
    backgroundColor: 'transparent',
    color: '#e5e7eb',
    fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
    fontSize: '13px',
    lineHeight: '1.5',
    padding: '12px',
    resize: 'vertical',
    outline: 'none',
  },
  validationError: {
    padding: '6px 12px',
    fontSize: '12px',
    color: '#fbbf24',
    backgroundColor: 'rgba(251, 191, 36, 0.1)',
    borderTop: '1px solid #2a2d3a',
  },
}
