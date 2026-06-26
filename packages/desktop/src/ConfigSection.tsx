/**
 * LLM configuration section — collapsible form for base URL, model, API key.
 *
 * Values are persisted to electron-store on change via the preload bridge.
 */
import { useState } from 'react'

interface LlmConfig {
  baseURL: string
  model: string
  apiKey: string
}

interface Props {
  config: LlmConfig
  onChange: (cfg: LlmConfig) => void
  chromePath: string
  onChromePathChange: (path: string) => void
  expanded: boolean
  onToggle: () => void
}

export function ConfigSection({
  config,
  onChange,
  chromePath,
  onChromePathChange,
  expanded,
  onToggle,
}: Props) {
  const [local, setLocal] = useState(config)
  const [localChromePath, setLocalChromePath] = useState(chromePath)

  // Sync when parent config changes (e.g. loaded from store on mount)
  if (local.baseURL !== config.baseURL && !expanded) {
    setLocal(config)
  }
  if (localChromePath !== chromePath && !expanded) {
    setLocalChromePath(chromePath)
  }

  const update = (field: keyof LlmConfig, value: string) => {
    const next = { ...local, [field]: value }
    setLocal(next)
  }

  const handleSave = () => {
    onChange(local)
    onChromePathChange(localChromePath)
  }

  return (
    <div style={styles.container}>
      <button style={styles.header} onClick={onToggle}>
        <span style={styles.title}>⚙ LLM Config</span>
        <span style={styles.caret}>{expanded ? '▼' : '▶'}</span>
      </button>
      {expanded && (
        <div style={styles.body}>
          <Field
            label="Base URL"
            value={local.baseURL}
            onChange={(v) => update('baseURL', v)}
            placeholder="https://api.deepseek.com"
          />
          <Field
            label="Model"
            value={local.model}
            onChange={(v) => update('model', v)}
            placeholder="deepseek-v4-flash"
          />
          <Field
            label="API Key"
            value={local.apiKey}
            onChange={(v) => update('apiKey', v)}
            placeholder="sk-..."
            type="password"
          />
          <Field
            label="Chrome Path (optional)"
            value={localChromePath}
            onChange={(v) => setLocalChromePath(v)}
            placeholder="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
          />
          <button style={styles.saveBtn} onClick={handleSave}>
            Save
          </button>
          {!config.baseURL && (
            <div style={styles.hint}>⚠ Base URL and Model are required to run tasks.</div>
          )}
        </div>
      )}
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
}) {
  return (
    <label style={styles.field}>
      <span style={styles.fieldLabel}>{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        style={styles.input}
        autoComplete="off"
      />
    </label>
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
    width: '100%',
    padding: '8px 12px',
    border: 'none',
    backgroundColor: 'transparent',
    color: '#9ca3af',
    cursor: 'pointer',
    fontSize: '13px',
    fontWeight: 600,
  },
  title: {},
  caret: { fontSize: '10px' },
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    padding: '12px',
    borderTop: '1px solid #2a2d3a',
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  fieldLabel: { fontSize: '12px', color: '#6b7280', fontWeight: 500 },
  input: {
    padding: '6px 10px',
    borderRadius: '6px',
    border: '1px solid #2a2d3a',
    backgroundColor: '#0f1117',
    color: '#e5e7eb',
    fontSize: '13px',
    fontFamily: 'ui-monospace, monospace',
    outline: 'none',
  },
  saveBtn: {
    alignSelf: 'flex-start',
    padding: '6px 16px',
    borderRadius: '6px',
    border: 'none',
    backgroundColor: '#3b82f6',
    color: '#fff',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  hint: {
    fontSize: '12px',
    color: '#fbbf24',
  },
}
