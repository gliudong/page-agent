import {
  type AgentConfig,
  PageAgentCore,
  type TestReport,
  assert,
  historyToReport,
  parseTestSpec,
  query,
  testSpecToPrompt,
  wait_for_condition,
} from '@page-agent/core'
import { PageController, type PageControllerConfig } from '@page-agent/page-controller'
import {
  ActionRecorder,
  type ExportFormat,
  type RecordedEvent,
  type ReplayConfig,
  type ReplayResult,
} from '@page-agent/recorder'
import { type PanelConfig } from '@page-agent/ui'

import { RecordingPanel } from './RecordingPanel'

export * from '@page-agent/core'
export { RecordingPanel } from './RecordingPanel'

export type PageAgentConfig = AgentConfig & PageControllerConfig & Omit<PanelConfig, 'language'>

export class PageAgent extends PageAgentCore {
  panel: RecordingPanel
  recorder: ActionRecorder

  constructor(config: PageAgentConfig) {
    const pageController = new PageController({
      ...config,
      enableMask: config.enableMask ?? true,
    })

    super({ ...config, pageController })

    // Initialize recorder
    this.recorder = new ActionRecorder({
      pageController,
    })

    this.panel = new RecordingPanel(this, {
      language: config.language,
      recorder: this.recorder,
      promptForNextTask: config.promptForNextTask,
      onGenerateTestDSL: (desc) => this.generateTestDSL(desc),
      onRunTest: (dsl) => this.runTest(dsl),
    })
  }

  /**
   * Start recording user interactions
   */
  startRecording(): void {
    this.recorder.start()
  }

  /**
   * Stop recording and return captured events
   */
  stopRecording(): RecordedEvent[] {
    return this.recorder.stop()
  }

  /**
   * Export recording in specified format
   */
  exportRecording(format: ExportFormat): string {
    return this.recorder.export(format)
  }

  /**
   * Get recording status
   */
  getRecordingStatus(): { isRecording: boolean; eventCount: number } {
    return this.recorder.getStatus()
  }

  /**
   * Get all recorded events
   */
  getRecordedEvents(): RecordedEvent[] {
    return this.recorder.getEvents()
  }

  /**
   * Clear all recorded events
   */
  clearRecording(): void {
    this.recorder.clear()
  }

  /**
   * Get the recognized intent of the recording
   */
  getRecordingIntent() {
    return this.recorder.getIntent()
  }

  /**
   * Replay recorded events
   * @param events - Optional events to replay (uses current recording if not provided)
   * @param config - Optional replay configuration
   */
  async replayRecording(events?: RecordedEvent[], config?: ReplayConfig): Promise<ReplayResult> {
    return await this.recorder.replay(events, config)
  }

  /**
   * Load events from a JSON file and replay them
   * @param filePath - Path to the recording file
   * @param config - Optional replay configuration
   */
  async replayRecordingFile(filePath: string, config?: ReplayConfig): Promise<ReplayResult> {
    return await this.recorder.replayFile(filePath, config)
  }

  // ========== Testing API ==========

  async generateTestDSL(description: string): Promise<string> {
    const pageState = await this.pageController.getBrowserState()
    const url = pageState.url

    return `web:
  url: ${url}

tasks:
  - name: ${description.slice(0, 50)}
    flow:
      - ai: ${description}
      - sleep: 2000
      - aiAssert: The action completed successfully
`
  }

  async runTest(dsl: string): Promise<TestReport> {
    const parseResult = parseTestSpec(dsl)
    if (!parseResult.success || !parseResult.spec) {
      throw new Error(`Invalid test DSL: ${parseResult.errors?.join(', ')}`)
    }
    const spec = parseResult.spec

    // Register testing tools
    this.tools.set('assert', assert)
    this.tools.set('query', query)
    this.tools.set('wait_for_condition', wait_for_condition)

    try {
      // Convert DSL to agent prompt
      const prompt = testSpecToPrompt(spec)

      // Execute using agent loop
      const result = await this.execute(prompt)

      // Convert history to test report
      return historyToReport(result.history, spec)
    } finally {
      // Clean up testing tools
      this.tools.delete('assert')
      this.tools.delete('query')
      this.tools.delete('wait_for_condition')
    }
  }

  saveTestSpec(name: string, dsl: string): void {
    const key = 'page-agent-test-specs'
    const saved = JSON.parse(localStorage.getItem(key) || '[]')
    saved.push({ name, dsl })
    localStorage.setItem(key, JSON.stringify(saved))
  }

  loadTestSpecs(): { name: string; dsl: string }[] {
    try {
      return JSON.parse(localStorage.getItem('page-agent-test-specs') || '[]')
    } catch {
      return []
    }
  }
}
