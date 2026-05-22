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

	constructor(agent: PanelAgentAdapter, config: RecordingPanelConfig) {
		// Call parent constructor (without recorder)
		super(agent, {
			language: config.language,
			promptForNextTask: config.promptForNextTask,
		})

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

		// Call parent dispose
		super.dispose()
	}
}
