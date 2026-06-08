import { type TestReport, parseTestSpec } from '@page-agent/core'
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
	#testResultContainer?: HTMLElement
	#isTestMode = false

	#currentTestReport?: TestReport

	constructor(agent: PanelAgentAdapter, config: RecordingPanelConfig) {
		// Call parent constructor (without recorder)
		super(agent, {
			language: config.language,
			promptForNextTask: config.promptForNextTask,
		})

		this.#config = config
		this.#recorder = config.recorder
		this.#i18n = new I18n(config.language ?? 'zh-CN')

		// Initialize task history
		this.#taskHistory = new TaskHistory({
			onReplay: (task) => this.#handleReplay(task),
			onExport: (task) => this.#handleExport(task),
			onEdit: (task) => this.#handleEdit(task),
		})

		// Setup recording UI
		this.#setupRecordingUI()
		this.#setupTestModeUI()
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
	#setupTestModeUI(): void {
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

		this.#testModeButton = document.createElement('button')
		this.#testModeButton.className = baseClass
		this.#testModeButton.textContent = 'T'
		this.#testModeButton.title = 'Toggle test mode'
		this.#testModeButton.setAttribute('data-page-agent-ignore', 'true')
		this.#testModeButton.setAttribute('data-browser-use-ignore', 'true')
		this.#testModeButton.style.fontWeight = 'bold'
		this.#testModeButton.addEventListener('click', (e) => {
			e.stopPropagation()
			this.#toggleTestMode()
		})

		controls.insertBefore(this.#testModeButton, controls.firstChild)
	}

	/**
	 * Toggle between automation and test mode
	 */
	#toggleTestMode(): void {
		this.#isTestMode = !this.#isTestMode

		if (this.#isTestMode) {
			this.#testModeButton!.style.color = 'rgb(59, 130, 246)'
			this.#showTestPanel()
		} else {
			this.#testModeButton!.style.color = ''
			this.#hideTestPanel()
		}
	}

	/**
	 * Show test panel by injecting DSL editor into the panel
	 */
	#showTestPanel(): void {
		if (this.#testContainer) return // Already shown

		const historyWrapper = this.wrapper.children[1] as HTMLElement
		const inputSection = this.wrapper.children[3] as HTMLElement

		// Hide history and input in test mode
		if (historyWrapper) historyWrapper.style.display = 'none'
		if (inputSection) inputSection.style.display = 'none'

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
		this.#dslEditor.placeholder =
			'web:\n  url: https://example.com\ntasks:\n  - name: My test\n    flow:\n      - ai: do something\n      - aiAssert: result should be X'
		this.#dslEditor.style.cssText =
			'width: 100%; min-height: 180px; background: rgba(15,15,15,0.85); color: #f5f5f5; border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 12px; font-family: "SF Mono", "Monaco", "Menlo", "Consolas", monospace; font-size: 13px; line-height: 1.6; resize: vertical; box-sizing: border-box;'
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
		btnRow.style.cssText = 'display: flex; gap: 6px;'
		btnRow.appendChild(this.#createTestBtn('Run', () => this.#handleTestRun()))
		btnRow.appendChild(this.#createTestBtn('Save', () => this.#handleTestSave()))
		btnRow.appendChild(this.#createTestBtn('Export', () => this.#handleTestExport()))
		container.appendChild(btnRow)

		// Result area
		this.#testResultContainer = document.createElement('div')
		this.#testResultContainer.setAttribute('data-page-agent-ignore', 'true')
		this.#testResultContainer.style.cssText = 'min-height: 0;'
		container.appendChild(this.#testResultContainer)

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

	#createTestBtn(text: string, onClick: () => void): HTMLButtonElement {
		const btn = document.createElement('button')
		btn.setAttribute('data-page-agent-ignore', 'true')
		btn.textContent = text
		btn.style.cssText =
			'padding: 4px 12px; background: rgba(59,130,246,0.7); color: white; border: none; border-radius: 4px; font-size: 11px; cursor: pointer;'
		btn.addEventListener('mouseenter', () => {
			btn.style.background = 'rgba(59,130,246,1)'
		})
		btn.addEventListener('mouseleave', () => {
			btn.style.background = 'rgba(59,130,246,0.7)'
		})
		btn.addEventListener('click', (e) => {
			e.stopPropagation()
			onClick()
		})
		return btn
	}

	async #handleTestRun(): Promise<void> {
		if (!this.#dslEditor || !this.#config.onRunTest) return
		const dsl = this.#dslEditor.value.trim()
		if (!dsl) return

		const parsed = parseTestSpec(dsl)
		if (!parsed.success) {
			this.#showTestMessage(`Parse error:\n${parsed.errors?.join('\n')}`, true)
			return
		}

		this.#testResultContainer!.innerHTML =
			'<div style="color: rgba(59,130,246,0.8); font-size: 11px;">Running...</div>'

		try {
			const report = await this.#config.onRunTest(dsl)
			this.#currentTestReport = report
			this.#renderTestReport(report)
		} catch (error) {
			this.#showTestMessage(`Failed: ${(error as Error).message}`, true)
		}
	}

	#handleTestSave(): void {
		if (!this.#dslEditor) return
		const dsl = this.#dslEditor.value.trim()
		if (!dsl) return
		const parsed = parseTestSpec(dsl)
		if (!parsed.success || !parsed.spec) return
		const name = parsed.spec.tasks.map((t) => t.name).join(' / ') || 'Untitled'
		const saved = JSON.parse(localStorage.getItem('page-agent-test-specs') || '[]')
		saved.push({ name, dsl })
		localStorage.setItem('page-agent-test-specs', JSON.stringify(saved))
		this.#showTestMessage(`Saved: ${name}`)
	}

	#handleTestExport(): void {
		if (!this.#currentTestReport) {
			this.#showTestMessage('No report. Run a test first.')
			return
		}
		const blob = new Blob([JSON.stringify(this.#currentTestReport, null, 2)], {
			type: 'application/json',
		})
		const url = URL.createObjectURL(blob)
		const a = document.createElement('a')
		a.href = url
		a.download = `test-report-${Date.now()}.json`
		a.click()
		URL.revokeObjectURL(url)
	}

	#renderTestReport(report: TestReport): void {
		if (!this.#testResultContainer) return
		const { summary } = report
		const rate = summary.total > 0 ? Math.round((summary.passed / summary.total) * 100) : 0
		const color =
			rate === 100
				? 'rgba(34,197,94,0.8)'
				: rate > 50
					? 'rgba(234,179,8,0.8)'
					: 'rgba(239,68,68,0.8)'
		let html = `<div style="padding:8px;background:rgba(0,0,0,0.3);border-radius:6px;border-left:3px solid ${color};margin-bottom:6px;">`
		html += `<div style="font-size:14px;font-weight:600;color:${color};">${rate}% Passed</div>`
		html += `<div style="color:rgba(255,255,255,0.5);font-size:10px;">${summary.passed}/${summary.total} · ${report.totalDuration}ms</div></div>`
		for (const task of report.tasks) {
			const tc = task.status === 'passed' ? 'rgba(34,197,94,0.2)' : 'rgba(239,68,68,0.2)'
			html += `<div style="border:1px solid rgba(255,255,255,0.08);border-radius:6px;margin-bottom:4px;overflow:hidden;">`
			html += `<div style="padding:6px 8px;background:${tc};font-size:11px;font-weight:500;">${task.status === 'passed' ? '✓' : '✗'} ${task.name} (${task.duration}ms)</div>`
			for (const step of task.steps) {
				const si = step.status === 'passed' ? '✓' : step.status === 'skipped' ? '⊘' : '✗'
				const sc =
					step.status === 'passed'
						? 'rgba(34,197,94,0.7)'
						: step.status === 'skipped'
							? 'rgba(148,163,184,0.4)'
							: 'rgba(239,68,68,0.7)'
				html += `<div style="padding:3px 8px;font-size:10px;border-top:1px solid rgba(255,255,255,0.04);"><span style="color:${sc};">${si}</span> <span style="color:rgba(255,255,255,0.7);">${this.#escapeHtml(step.instruction)}</span> <span style="color:rgba(255,255,255,0.3);">${step.duration}ms</span>`
				if (step.error)
					html += `<div style="color:rgba(239,68,68,0.7);margin-left:12px;">${this.#escapeHtml(step.error)}</div>`
				html += `</div>`
			}
			html += `</div>`
		}
		this.#testResultContainer.innerHTML = html
	}

	#showTestMessage(msg: string, isError = false): void {
		if (!this.#testResultContainer) return
		const color = isError ? 'rgba(239,68,68,0.9)' : 'rgba(255,255,255,0.5)'
		const border = isError ? 'border-left:3px solid rgba(239,68,68,0.7);' : ''
		this.#testResultContainer.innerHTML = `<div style="padding:6px 8px;color:${color};font-size:11px;background:rgba(0,0,0,0.2);border-radius:4px;${border}white-space:pre-wrap;word-break:break-all;margin-top:2px;">${this.#escapeHtml(msg)}</div>`
	}

	#escapeHtml(str: string): string {
		const d = document.createElement('div')
		d.textContent = str
		return d.innerHTML
	}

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
