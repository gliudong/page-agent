import { type TestReport, parseTestSpec } from '@page-agent/core'
import type { AgentStepEvent } from '@page-agent/core'
import type {
  ActionRecorder,
  ExportFormat,
  RecordedEvent,
  TaskCard as TaskCardData,
} from '@page-agent/recorder'
import { Panel, type PanelAgentAdapter, type PanelConfig } from '@page-agent/ui'
import { I18n, type SupportedLanguage } from '@page-agent/ui'

import { createTaskCard } from './TaskCard.js'
import { TaskHistory } from './TaskHistory.js'

import styles from './RecordingPanel.module.css'

/**
 * RecordingPanel configuration
 */
export interface RecordingPanelConfig extends Omit<PanelConfig, 'recorder'> {
  recorder: ActionRecorder
  /** Callback to generate test DSL from natural language */
  onGenerateTestDSL?: (description: string) => Promise<string>
  /** Callback to run test from DSL */
  onRunTest?: (dsl: string) => Promise<TestReport>
}

/**
 * Extended Panel with recording functionality
 *
 * This class extends the base Panel class to add recording UI and logic.
 * All recording functionality is isolated in this extension, keeping the base Panel clean.
 */
export class RecordingPanel extends Panel {
  #recorder: ActionRecorder
  #recordingButton?: HTMLElement
  #eventCounter?: HTMLElement
  #recordingUpdateTimer: ReturnType<typeof setInterval> | null = null
  #i18n: I18n
  #taskHistory: TaskHistory
  #currentOverlay?: HTMLElement

  // Test mode state
  #config: RecordingPanelConfig
  #testModeButton?: HTMLElement
  #testContainer?: HTMLElement
  #dslEditor?: HTMLTextAreaElement
  #runButton?: HTMLButtonElement
  #resultStatus?: HTMLSpanElement
  #runButtonState: 'default' | 'loading' | 'success' | 'error' = 'default'
  #isTestMode = true

  // Settings button
  #settingsButton?: HTMLElement

  constructor(agent: PanelAgentAdapter, config: RecordingPanelConfig) {
    // Call parent constructor (without recorder)
    super(agent, {
      language: config.language,
      promptForNextTask: config.promptForNextTask,
    })

    // Save agent reference for test progress monitoring
    this.#recorder = config.recorder
    this.#config = config
    this.#i18n = new I18n(config.language ?? 'zh-CN')

    // Initialize task history
    this.#taskHistory = new TaskHistory({
      onReplay: (task) => this.#handleReplay(task),
      onExport: (task) => this.#handleExport(task),
      onEdit: (task) => this.#handleEdit(task),
    })

    // Setup recording UI
    this.#setupRecordingUI()
    // this.#setupTestModeUI()
    this.#setupSettingsUI()

    // Initialize test mode as active (default)
    this.#showTestPanel()
    if (this.#testModeButton) {
      this.#testModeButton.style.color = 'rgb(59, 130, 246)' // Set active button color
    }
  }

  // ========== Recording functionality ==========

  /**
   * Setup recording UI elements
   */
  #setupRecordingUI(): void {
    // Find controls section in the parent Panel's DOM
    // Panel wrapper structure (from Panel.ts createWrapper):
    //   [0] background
    //   [1] historySectionWrapper
    //   [2] header > statusSection + controls
    //   [3] inputSectionWrapper

    const header = this.wrapper.children[2] as HTMLElement
    if (!header) {
      console.warn('[RecordingPanel] Header not found at expected position')
      return
    }

    // Controls is the second child of header (after statusSection)
    const controls = header.children[1] as HTMLElement
    if (!controls) {
      console.warn('[RecordingPanel] Controls not found at expected position')
      return
    }

    // Verify this is the controls section by checking for buttons
    const buttons = controls.querySelectorAll('button')
    if (buttons.length < 2) {
      console.warn('[RecordingPanel] Controls section does not contain expected buttons')
      return
    }

    // Create recording button with base control button class
    this.#recordingButton = document.createElement('button')
    // Extract base button class from existing buttons (e.g., expandButton)
    const existingButton = buttons[0]!
    const baseButtonClass =
      Array.from(existingButton.classList).find(
        (c) => c.includes('controlButton') || c.includes('expandButton') || c.includes('stopButton')
      ) || existingButton.className

    this.#recordingButton.className = `${baseButtonClass} ${styles.recordingButton}`
    this.#recordingButton.title = this.#i18n.t('ui.panel.startRecording')
    this.#recordingButton.innerHTML = '●'
    this.#recordingButton.setAttribute('data-page-agent-ignore', 'true')
    this.#recordingButton.setAttribute('data-browser-use-ignore', 'true')

    // Create event counter
    this.#eventCounter = document.createElement('span')
    this.#eventCounter.className = styles.eventCounter
    this.#eventCounter.textContent = ''
    this.#eventCounter.setAttribute('data-page-agent-ignore', 'true')
    this.#eventCounter.setAttribute('data-browser-use-ignore', 'true')

    // Insert recording button at the beginning of controls
    controls.insertBefore(this.#recordingButton, controls.firstChild)

    // Add event counter after the button
    controls.insertBefore(this.#eventCounter, this.#recordingButton.nextSibling)

    console.log('[RecordingPanel] Recording button added successfully')

    // Setup click handler
    this.#recordingButton.addEventListener('click', (e) => {
      e.stopPropagation()
      this.#toggleRecording()
    })
  }

  /**
   * Toggle recording state
   */
  #toggleRecording(): void {
    const status = this.#recorder.getStatus()

    if (status.isRecording) {
      // Stop recording
      const events = this.#recorder.stop()
      this.#updateRecordingUI(false)

      // Process and show task card
      if (events.length > 0) {
        this.#processRecording(events)
      }
    } else {
      // Start recording
      this.#recorder.start()
      this.#updateRecordingUI(true)
    }
  }

  /**
   * Update recording UI state
   */

  // ========== Test Mode ==========

  /**
   * Setup test mode toggle button in header controls
   */
  // #setupTestModeUI(): void {
  //   const header = this.wrapper.children[2] as HTMLElement
  //   if (!header) return
  //   const controls = header.children[1] as HTMLElement
  //   if (!controls) return

  //   const buttons = controls.querySelectorAll('button')
  //   if (buttons.length < 1) return
  //   const existingButton = buttons[0]!
  //   const baseClass =
  //     Array.from(existingButton.classList).find(
  //       (c) => c.includes('controlButton') || c.includes('expandButton')
  //     ) || existingButton.className

  //   this.#testModeButton = document.createElement('button')
  //   this.#testModeButton.className = baseClass
  //   this.#testModeButton.textContent = 'T'
  //   this.#testModeButton.title = 'Toggle test mode'
  //   this.#testModeButton.setAttribute('data-page-agent-ignore', 'true')
  //   this.#testModeButton.setAttribute('data-browser-use-ignore', 'true')
  //   this.#testModeButton.style.fontWeight = 'bold'
  //   this.#testModeButton.addEventListener('click', (e) => {
  //     e.stopPropagation()
  //     this.#toggleTestMode()
  //   })

  //   controls.insertBefore(this.#testModeButton, controls.firstChild)
  // }

  /**
   * Toggle between automation and test mode
   */
  // #toggleTestMode(): void {
  //   this.#isTestMode = !this.#isTestMode

  //   if (this.#isTestMode) {
  //     this.#testModeButton!.style.color = 'rgb(59, 130, 246)'
  //     this.#showTestPanel()
  //   } else {
  //     this.#testModeButton!.style.color = ''
  //     this.#hideTestPanel()
  //   }
  // }

  /**
   * Show test panel by injecting DSL editor into the panel
   */
  #showTestPanel(): void {
    if (this.#testContainer) return // Already shown

    const historyWrapper = this.wrapper.children[1] as HTMLElement
    const inputSection = this.wrapper.children[3] as HTMLElement

    // Only hide input section in test mode, keep history visible
    if (inputSection) inputSection.style.display = 'none'
    // Note: historyWrapper is kept visible to show execution history during testing

    const container = document.createElement('div')
    container.setAttribute('data-page-agent-ignore', 'true')
    container.setAttribute('data-browser-use-ignore', 'true')
    container.style.cssText =
      'padding: 8px 12px; display: flex; flex-direction: column; gap: 6px; flex: 1; overflow-y: auto;'

    // DSL editor
    const editorLabel = document.createElement('div')
    editorLabel.textContent = 'Test DSL (YAML)'
    editorLabel.style.cssText =
      'color: rgba(255,255,255,0.5); font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px;'
    container.appendChild(editorLabel)

    this.#dslEditor = document.createElement('textarea')
    this.#dslEditor.setAttribute('data-page-agent-ignore', 'true')
    this.#dslEditor.className = styles.dslEditor
    this.#dslEditor.placeholder =
      'web:\n  url: https://example.com\ntasks:\n  - name: My test\n    flow:\n      - ai: do something\n      - aiAssert: result should be X'
    container.appendChild(this.#dslEditor)

    // Add placeholder styling for better readability
    const placeholderStyle = document.createElement('style')
    placeholderStyle.textContent = `
      [data-page-agent-ignore="true"]::placeholder {
        color: rgba(255, 255, 255, 0.4) !important;
      }
    `
    document.head.appendChild(placeholderStyle)

    // Buttons
    const btnRow = document.createElement('div')
    btnRow.style.cssText = 'display: flex; gap: 8px; align-items: center; min-height: 32px;'
    btnRow.appendChild(this.#createRunButton())
    // btnRow.appendChild(this.#createTestBtn('Save', () => this.#handleTestSave(), 'secondary'))
    // btnRow.appendChild(this.#createTestBtn('Export', () => this.#handleTestExport(), 'secondary'))

    // Result status indicator
    this.#resultStatus = document.createElement('span')
    this.#resultStatus.className = styles.resultStatus
    btnRow.appendChild(this.#resultStatus)

    container.appendChild(btnRow)

    this.#testContainer = container
    this.wrapper.insertBefore(container, inputSection)
  }

  /**
   * Hide test panel and restore normal panel UI
   */
  #hideTestPanel(): void {
    if (this.#testContainer) {
      this.#testContainer.remove()
      this.#testContainer = undefined
    }

    const historyWrapper = this.wrapper.children[1] as HTMLElement
    const inputSection = this.wrapper.children[3] as HTMLElement
    if (historyWrapper) historyWrapper.style.display = ''
    if (inputSection) inputSection.style.display = ''
  }

  #createRunButton(): HTMLButtonElement {
    const btn = document.createElement('button')
    btn.setAttribute('data-page-agent-ignore', 'true')
    btn.className = `${styles.testButton} ${styles.testButtonPrimary}`
    btn.innerHTML = '<span style="font-size:12px;line-height:1">\u25b6</span><span> Run</span>'
    btn.title = 'Run (\u6267\u884c\u6d4b\u8bd5)'
    btn.addEventListener('click', (e) => {
      e.stopPropagation()
      this.#handleTestRun()
    })
    this.#runButton = btn
    return btn
  }

  #setRunButtonState(state: 'default' | 'loading' | 'success' | 'error'): void {
    if (!this.#runButton || !this.#resultStatus) return

    // Remove all state classes
    this.#runButton.classList.remove(
      styles.testButtonLoading,
      styles.testButtonSuccess,
      styles.testButtonError
    )

    this.#runButtonState = state

    switch (state) {
      case 'default':
        this.#runButton.disabled = false
        this.#runButton.innerHTML =
          '<span style="font-size:12px;line-height:1">\u25b6</span><span> Run</span>'
        this.#runButton.title = 'Run (\u6267\u884c\u6d4b\u8bd5)'
        this.#resultStatus.className = styles.resultStatus
        this.#resultStatus.textContent = ''
        break

      case 'loading':
        this.#runButton.disabled = true
        this.#runButton.classList.add(styles.testButtonLoading)
        this.#runButton.innerHTML =
          '<span style="font-size:12px;line-height:1">\u25c9</span><span> Running\u2026</span>'
        this.#runButton.title = 'Running\u2026'
        this.#resultStatus.className = `${styles.resultStatus} ${styles.resultStatusRunning}`
        this.#resultStatus.innerHTML = '<span style="font-size:11px">\u25c9</span> Running\u2026'
        break

      case 'success':
        this.#runButton.disabled = true
        this.#runButton.classList.add(styles.testButtonSuccess)
        this.#runButton.innerHTML =
          '<span style="font-size:12px;line-height:1;font-weight:700">\u2713</span><span> Done</span>'
        this.#runButton.title = 'Success'
        this.#resultStatus.className = `${styles.resultStatus} ${styles.resultStatusSuccess}`
        this.#resultStatus.innerHTML = '<span style="font-size:11px">\u2713</span> All tasks passed'
        break

      case 'error':
        this.#runButton.disabled = true
        this.#runButton.classList.add(styles.testButtonError)
        this.#runButton.innerHTML =
          '<span style="font-size:12px;line-height:1;font-weight:700">\u2715</span><span> Failed</span>'
        this.#runButton.title = 'Failed'
        this.#resultStatus.className = `${styles.resultStatus} ${styles.resultStatusError}`
        this.#resultStatus.innerHTML = '<span style="font-size:11px">\u2715</span> Task failed'
        break
    }
  }

  // #createTestBtn(
  //   text: string,
  //   onClick: () => void,
  //   variant: 'primary' | 'secondary' = 'secondary'
  // ): HTMLButtonElement {
  //   const btn = document.createElement('button')
  //   btn.setAttribute('data-page-agent-ignore', 'true')

  //   if (variant === 'secondary') {
  //     btn.className = `${styles.testButton} ${styles.testButtonSecondary}`
  //     btn.textContent = text
  //   } else {
  //     btn.className = `${styles.testButton} ${styles.testButtonPrimary}`
  //     btn.textContent = text
  //   }

  //   btn.addEventListener('click', (e) => {
  //     e.stopPropagation()
  //     onClick()
  //   })
  //   return btn
  // }

  async #handleTestRun(): Promise<void> {
    if (!this.#dslEditor || !this.#config.onRunTest || !this.#runButton) return
    if (this.#runButtonState !== 'default') return
    const dsl = this.#dslEditor.value.trim()
    if (!dsl) return

    const parsed = parseTestSpec(dsl)
    if (!parsed.success) {
      console.error('Parse error:', parsed.errors)
      this.#setRunButtonState('error')
      if (this.#resultStatus) {
        this.#resultStatus.textContent = '\u2715 YAML parse error'
      }
      return
    }

    this.#setRunButtonState('loading')

    try {
      await this.#config.onRunTest(dsl)
      this.#setRunButtonState('success')
    } catch (error) {
      console.error('Test failed:', error)
      this.#setRunButtonState('error')
      if (this.#resultStatus) {
        this.#resultStatus.textContent = `\u2715 ${error instanceof Error ? error.message : 'Test failed'}`
      }
    }

    // Auto-reset after 2 seconds
    setTimeout(() => {
      this.#setRunButtonState('default')
    }, 2000)
  }

  // #handleTestSave(): void {
  //   if (!this.#dslEditor) return
  //   const dsl = this.#dslEditor.value.trim()
  //   if (!dsl) return
  //   const parsed = parseTestSpec(dsl)
  //   if (!parsed.success || !parsed.spec) return
  //   const name = parsed.spec.tasks.map((t) => t.name).join(' / ') || 'Untitled'
  //   const saved = JSON.parse(localStorage.getItem('page-agent-test-specs') || '[]')
  //   saved.push({ name, dsl })
  //   localStorage.setItem('page-agent-test-specs', JSON.stringify(saved))
  //   console.log('Saved:', name)
  //   // Brief visual feedback on save
  //   if (this.#resultStatus) {
  //     this.#resultStatus.className = `${styles.resultStatus} ${styles.resultStatusSuccess}`
  //     this.#resultStatus.innerHTML = '<span style="font-size:11px">\u2713</span> Saved'
  //     setTimeout(() => {
  //       if (this.#resultStatus) {
  //         this.#resultStatus.className = styles.resultStatus
  //         this.#resultStatus.textContent = ''
  //       }
  //     }, 1500)
  //   }
  // }

  // #handleTestExport(): void {
  //   console.log('Export functionality disabled: test result display removed')
  // }

  #updateRecordingUI(isRecording: boolean): void {
    if (!this.#recordingButton) return

    if (isRecording) {
      this.#recordingButton.title = this.#i18n.t('ui.panel.stopRecording')
      this.#recordingButton.classList.add(styles.recording)
      this.#startRecordingUpdateLoop()
    } else {
      this.#recordingButton.title = this.#i18n.t('ui.panel.startRecording')
      this.#recordingButton.classList.remove(styles.recording)
      this.#stopRecordingUpdateLoop()
      if (this.#eventCounter) {
        this.#eventCounter.textContent = ''
      }
    }
  }

  /**
   * Start periodic update of event counter
   */
  #startRecordingUpdateLoop(): void {
    this.#stopRecordingUpdateLoop()
    this.#recordingUpdateTimer = setInterval(() => {
      if (this.#eventCounter) {
        const status = this.#recorder.getStatus()
        this.#eventCounter.textContent = status.eventCount > 0 ? `${status.eventCount}` : ''
      }
    }, 500)
  }

  /**
   * Stop periodic update of event counter
   */
  #stopRecordingUpdateLoop(): void {
    if (this.#recordingUpdateTimer) {
      clearInterval(this.#recordingUpdateTimer)
      this.#recordingUpdateTimer = null
    }
  }

  /**
   * Process recording and create task card
   */
  async #processRecording(events: RecordedEvent[]): Promise<void> {
    // Show loading state
    this.#showLoadingState('AI分析中...')

    try {
      // Analyze intent (will use AI if available, otherwise fallback to keyword)
      const taskData = await this.#analyzeIntent(events)

      // Add to task history
      this.#taskHistory.addTask(taskData)

      // Show task card
      this.#showTaskCard(taskData)
    } catch (error) {
      console.error('[RecordingPanel] Failed to process recording:', error)
      // Fallback to export dialog
      this.#showExportDialog(events)
    }
  }

  /**
   * Analyze intent from recorded events
   */
  async #analyzeIntent(events: RecordedEvent[]): Promise<TaskCardData> {
    // For now, use basic intent recognition
    // TODO: Integrate AIIntentRecognizer when LLM client is available
    const { IntentRecognizer } = await import('@page-agent/recorder')
    const recognizer = new IntentRecognizer()
    const intent = recognizer.analyzeEvents(events)

    // Extract parameters
    const { TaskParameterExtractor } = await import('@page-agent/recorder')
    const paramExtractor = new TaskParameterExtractor()
    const parameters = paramExtractor.extractParameters(events, intent)

    // Generate task name
    const taskName = await this.#generateTaskName(events, intent)

    // Estimate duration
    const estimatedDuration = this.#estimateDuration(events)

    return {
      id: TaskHistory.generateId(),
      name: taskName,
      intent: {
        ...intent,
        parameters,
        description: intent.context.semanticContext || '',
        taskName,
      },
      events,
      createdAt: Date.now(),
      eventCount: events.length,
      estimatedDuration,
    }
  }

  /**
   * Generate task name from events and intent
   */
  async #generateTaskName(events: RecordedEvent[], intent: any): Promise<string> {
    // Simple mapping for now
    const actionNames: Record<string, string> = {
      login: '登录系统',
      search: '搜索内容',
      fill_form: '填写表单',
      navigate: '浏览页面',
      data_entry: '录入数据',
      batch_operation: '批量操作',
      verification: '验证操作',
      download: '下载文件',
      upload: '上传文件',
      other: '录制的操作',
    }

    const baseName = actionNames[intent.action] || '录制的操作'

    // Try to extract context from first click event
    for (const event of events) {
      if (event.type === 'click' && event.elementInfo?.textContent) {
        const text = event.elementInfo.textContent.trim()
        if (text && text.length < 30) {
          return `${baseName}: ${text}`
        }
      }
    }

    return baseName
  }

  /**
   * Estimate duration from events
   */
  #estimateDuration(events: RecordedEvent[]): number {
    if (events.length < 2) return 1000

    const firstEvent = events[0]!
    const lastEvent = events[events.length - 1]!
    return lastEvent.timestamp - firstEvent.timestamp
  }

  /**
   * Show loading state
   */
  #showLoadingState(message: string): void {
    // Remove existing overlay
    this.#currentOverlay?.remove()

    const overlay = document.createElement('div')
    overlay.className = styles.exportOverlay

    const content = document.createElement('div')
    content.className = styles.loadingContent
    content.innerHTML = `
      <div class="${styles.loadingSpinner}"></div>
      <p>${message}</p>
    `

    overlay.appendChild(content)
    document.body.appendChild(overlay)
    this.#currentOverlay = overlay
  }

  /**
   * Show task card
   */
  #showTaskCard(task: TaskCardData): void {
    // Remove existing overlay
    this.#currentOverlay?.remove()

    const overlay = document.createElement('div')
    overlay.className = styles.exportOverlay

    // Create task card
    const cardElement = createTaskCard(task, {
      onReplay: (t) => {
        overlay.remove()
        this.#handleReplay(t)
      },
      onExport: (t) => {
        overlay.remove()
        this.#handleExport(t)
      },
      onEdit: (t) => {
        overlay.remove()
        this.#handleEdit(t)
      },
    })

    // Wrap in dialog
    const dialog = document.createElement('div')
    dialog.className = styles.taskCardDialog
    dialog.appendChild(cardElement)

    overlay.appendChild(dialog)
    document.body.appendChild(overlay)
    this.#currentOverlay = overlay

    // Close on overlay click
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        overlay.remove()
      }
    })
  }

  /**
   * Handle replay action
   */
  #handleReplay(task: TaskCardData): void {
    console.log('[RecordingPanel] Replay task:', task.name)
    // TODO: Implement replay functionality
    alert(`重放功能即将推出: ${task.name}`)
  }

  /**
   * Handle export action
   */
  #handleExport(task: TaskCardData): void {
    this.#downloadRecording(task.events, 'json')
  }

  /**
   * Handle edit action
   */
  #handleEdit(task: TaskCardData): void {
    console.log('[RecordingPanel] Edit task:', task.name)
    // TODO: Implement edit functionality
    alert(`编辑功能即将推出: ${task.name}`)
  }

  /**
   * Show export dialog for recorded events
   */
  #showExportDialog(events: RecordedEvent[]): Promise<void> {
    return new Promise((resolve) => {
      // Create modal overlay
      const overlay = document.createElement('div')
      overlay.className = styles.exportOverlay

      // Create dialog
      const dialog = document.createElement('div')
      dialog.className = styles.exportDialog

      // Header
      const header = document.createElement('div')
      header.className = styles.exportDialogHeader
      header.innerHTML = `
        <h3>${this.#i18n.t('ui.panel.exportRecording')}</h3>
        <button class="${styles.closeButton}">×</button>
      `
      dialog.appendChild(header)

      // Content
      const content = document.createElement('div')
      content.className = styles.exportDialogContent
      content.innerHTML = `
        <p>${this.#i18n.t('ui.panel.recordedEvents', { count: events.length })}</p>
        <div class="${styles.exportOptions}">
          <button data-format="json" class="${styles.exportOptionButton}">
            <div class="${styles.exportOptionIcon}">{}</div>
            <div class="${styles.exportOptionLabel}">JSON</div>
          </button>
          <button data-format="markdown" class="${styles.exportOptionButton}">
            <div class="${styles.exportOptionIcon}">M↓</div>
            <div class="${styles.exportOptionLabel}">Markdown</div>
          </button>
          <button data-format="playwright" class="${styles.exportOptionButton}">
            <div class="${styles.exportOptionIcon}">🎭</div>
            <div class="${styles.exportOptionLabel}">Playwright</div>
          </button>
        </div>
      `
      dialog.appendChild(content)

      overlay.appendChild(dialog)
      document.body.appendChild(overlay)

      // Close button handler
      const closeBtn = header.querySelector(`.${styles.closeButton}`)!
      const closeDialog = () => {
        overlay.remove()
        resolve()
      }
      closeBtn.addEventListener('click', closeDialog)

      // Export option handlers
      const exportButtons = content.querySelectorAll(`.${styles.exportOptionButton}`)
      exportButtons.forEach((button) => {
        button.addEventListener('click', () => {
          const format = button.getAttribute('data-format') as ExportFormat
          this.#downloadRecording(events, format)
          closeDialog()
        })
      })

      // Close on overlay click
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          closeDialog()
        }
      })
    })
  }

  /**
   * Download recording as file
   */
  #downloadRecording(events: RecordedEvent[], format: ExportFormat): void {
    let content: string
    let filename: string
    let mimeType: string

    switch (format) {
      case 'json':
        content = this.#recorder.export('json', events)
        filename = `recording-${Date.now()}.json`
        mimeType = 'application/json'
        break
      case 'markdown':
        content = this.#recorder.export('markdown', events)
        filename = `recording-${Date.now()}.md`
        mimeType = 'text/markdown'
        break
      case 'playwright':
        content = this.#recorder.export('playwright', events)
        filename = `test-${Date.now()}.spec.ts`
        mimeType = 'text/typescript'
        break
      default:
        return
    }

    // Create download link
    const blob = new Blob([content], { type: mimeType })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  // ========== Settings functionality ==========

  /**
   * Setup settings button in header controls
   */
  #setupSettingsUI(): void {
    const header = this.wrapper.children[2] as HTMLElement
    if (!header) return
    const controls = header.children[1] as HTMLElement
    if (!controls) return

    const buttons = controls.querySelectorAll('button')
    if (buttons.length < 1) return
    const existingButton = buttons[0]!
    const baseClass =
      Array.from(existingButton.classList).find(
        (c) => c.includes('controlButton') || c.includes('expandButton')
      ) || existingButton.className

    this.#settingsButton = document.createElement('button')
    this.#settingsButton.className = baseClass
    this.#settingsButton.innerHTML = '⚙'
    this.#settingsButton.title = 'Settings'
    this.#settingsButton.setAttribute('data-page-agent-ignore', 'true')
    this.#settingsButton.setAttribute('data-browser-use-ignore', 'true')
    this.#settingsButton.style.fontSize = '16px'
    this.#settingsButton.addEventListener('click', (e) => {
      e.stopPropagation()
      this.#showSettingsDialog()
    })

    controls.insertBefore(this.#settingsButton, controls.firstChild)
  }

  /**
   * Show settings dialog
   */
  #showSettingsDialog(): void {
    this.#currentOverlay?.remove()

    const overlay = document.createElement('div')
    overlay.className = styles.settingsOverlay || styles.exportOverlay

    const dialog = document.createElement('div')
    dialog.className = styles.settingsDialog || styles.exportDialog

    const header = document.createElement('div')
    header.className = styles.settingsDialogHeader || styles.exportDialogHeader
    header.innerHTML = `
        <h3>Settings</h3>
        <button class="${styles.closeButton}">×</button>
      `
    dialog.appendChild(header)

    const content = document.createElement('div')
    content.className = styles.settingsDialogContent || styles.exportDialogContent

    const currentConfig = this.#loadConfigFromStorage()

    content.innerHTML = `
        <div class="${styles.settingsField}">
          <label class="${styles.settingsLabel}">Model</label>
          <input type="text" class="${styles.settingsInput}" id="settings-model"
            value="${this.#escapeHtml(currentConfig?.model || '')}"
            placeholder="deepseek-v4-flash" />
        </div>
        <div class="${styles.settingsField}">
          <label class="${styles.settingsLabel}">API Base URL</label>
          <input type="text" class="${styles.settingsInput}" id="settings-baseurl"
            value="${this.#escapeHtml(currentConfig?.baseURL || '')}"
            placeholder="https://api.deepseek.com" />
        </div>
        <div class="${styles.settingsField}">
          <label class="${styles.settingsLabel}">API Key (optional)</label>
          <input type="password" class="${styles.settingsInput}" id="settings-apikey"
            value="${this.#escapeHtml(currentConfig?.apiKey || '')}"
            placeholder="••••••••" />
        </div>
      `

    const buttonRow = document.createElement('div')
    buttonRow.style.cssText = 'display: flex; gap: 8px; justify-content: flex-end; padding: 20px;'
    buttonRow.innerHTML = `
        <button id="settings-cancel" class="${styles.btnSecondary}">Cancel</button>
        <button id="settings-save" class="${styles.btnPrimary}">Save</button>
      `
    dialog.appendChild(content)
    dialog.appendChild(buttonRow)

    overlay.appendChild(dialog)
    document.body.appendChild(overlay)
    this.#currentOverlay = overlay

    const closeBtn = header.querySelector(`.${styles.closeButton}`)!
    const closeDialog = () => {
      overlay.remove()
    }
    closeBtn.addEventListener('click', closeDialog)

    const cancelBtn = buttonRow.querySelector('#settings-cancel')!
    cancelBtn.addEventListener('click', closeDialog)

    const saveBtn = buttonRow.querySelector('#settings-save')!
    saveBtn.addEventListener('click', () => {
      const model = (document.getElementById('settings-model') as HTMLInputElement).value.trim()
      const baseURL = (document.getElementById('settings-baseurl') as HTMLInputElement).value.trim()
      const apiKey = (document.getElementById('settings-apikey') as HTMLInputElement).value.trim()

      if (!model || !baseURL) {
        alert('Please fill in Model and Base URL')
        return
      }

      this.#saveConfigToStorage({ model, baseURL, apiKey })
      closeDialog()
      console.log('Settings saved:', { model, baseURL, apiKey: '••••' })
    })

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        closeDialog()
      }
    })
  }

  /**
   * Load config from localStorage
   */
  #loadConfigFromStorage(): { model: string; baseURL: string; apiKey: string } | null {
    try {
      const saved = localStorage.getItem('page-agent-demo-llm-config')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  }

  /**
   * Save config to localStorage
   */
  #saveConfigToStorage(config: { model: string; baseURL: string; apiKey: string }): void {
    localStorage.setItem('page-agent-demo-llm-config', JSON.stringify(config))
  }

  #escapeHtml(str: string): string {
    const d = document.createElement('div')
    d.textContent = str
    return d.innerHTML
  }

  /**
   * Dispose panel and clean up event listeners
   */
  override dispose(): void {
    // Clean up recording
    this.#stopRecordingUpdateLoop()

    // Clean up overlay
    this.#currentOverlay?.remove()

    // Clean up test mode
    if (this.#isTestMode) this.#hideTestPanel()

    // Call parent dispose
    super.dispose()
  }
}
