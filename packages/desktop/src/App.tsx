/**
 * Root component for the desktop app renderer.
 *
 * Layout: YAML editor (top) + progress panel (middle) + report (bottom) +
 * collapsible LLM config. All agent state flows through useDesktopAgent().
 */
import { useEffect, useState } from 'react'

import { ConfigSection } from './ConfigSection'
import { ProgressPanel } from './ProgressPanel'
import { ReportView } from './ReportView'
import { YamlEditor } from './YamlEditor'
import { useDesktopAgent } from './useDesktopAgent'

const DEFAULT_YAML = `web:
  url: https://cn.bing.com/
tasks:
  - name: 搜索今日天气
    flow:
      - aiWaitFor: 必应首页已完全加载
        timeout: 10000
      - aiInput: 搜索输入框
        value: "今日天气"
      - aiTap: 搜索按钮
      - aiAssert: 搜索结果中显示天气相关信息
`

export function App() {
  const agent = useDesktopAgent()
  const [yaml, setYaml] = useState(DEFAULT_YAML)
  const [llmConfig, setLlmConfig] = useState({ baseURL: '', model: '', apiKey: '' })
  const [chromePath, setChromePath] = useState('')
  const [configExpanded, setConfigExpanded] = useState(false)

  // Load saved config on mount
  useEffect(() => {
    void window.electronAPI.getLlmConfig().then((cfg) => {
      if (cfg.baseURL || cfg.model) setLlmConfig(cfg)
    })
    void window.electronAPI.getChromePath().then((path) => {
      if (path) setChromePath(path)
    })
  }, [])

  const handleRun = () => {
    agent.run(yaml, llmConfig)
  }

  const handleSaveConfig = (cfg: typeof llmConfig) => {
    setLlmConfig(cfg)
    void window.electronAPI.setLlmConfig(cfg)
  }

  const handleSaveChromePath = (path: string) => {
    setChromePath(path)
    void window.electronAPI.setChromePath(path)
  }

  const isRunning = agent.status === 'running'
  const canRun = !isRunning && yaml.trim().length > 0 && !!llmConfig.baseURL && !!llmConfig.model

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <span style={styles.logo}>page-agent</span>
        <StatusBadge status={agent.status} />
      </header>

      <YamlEditor
        value={yaml}
        onChange={setYaml}
        onRun={handleRun}
        onStop={agent.stop}
        canRun={canRun}
        isRunning={isRunning}
      />

      <ProgressPanel history={agent.history} activity={agent.activity} />

      {agent.report && <ReportView report={agent.report} />}
      {agent.error && <div style={styles.errorBox}>❌ {agent.error}</div>}

      <ConfigSection
        config={llmConfig}
        onChange={handleSaveConfig}
        chromePath={chromePath}
        onChromePathChange={handleSaveChromePath}
        expanded={configExpanded}
        onToggle={() => setConfigExpanded(!configExpanded)}
      />
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    idle: '#6b7280',
    running: '#3b82f6',
    completed: '#10b981',
    error: '#ef4444',
  }
  const labels: Record<string, string> = {
    idle: 'Idle',
    running: 'Running',
    completed: 'Completed',
    error: 'Error',
  }
  return (
    <span
      style={{
        ...styles.badge,
        backgroundColor: colors[status] ?? '#6b7280',
      }}
    >
      ● {labels[status] ?? status}
    </span>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    padding: '16px',
    height: '100vh',
    overflow: 'auto',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    backgroundColor: '#0f1117',
    color: '#e5e7eb',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexShrink: 0,
  },
  logo: {
    fontSize: '20px',
    fontWeight: 700,
    letterSpacing: '-0.5px',
  },
  badge: {
    fontSize: '12px',
    fontWeight: 600,
    padding: '4px 10px',
    borderRadius: '999px',
    color: '#fff',
  },
  errorBox: {
    padding: '10px 14px',
    borderRadius: '8px',
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    border: '1px solid rgba(239, 68, 68, 0.3)',
    fontSize: '13px',
    flexShrink: 0,
  },
}
