import type {
	EventExecutionResult,
	RecordedEvent,
	TaskCard as TaskCardData,
} from '@page-agent/recorder'
import { ReplayEngine } from '@page-agent/recorder'
import { ReplayVisualizer } from '@page-agent/recorder'
import { type ReplayProgressTracker, createProgressBar } from '@page-agent/recorder'

import { type ReplayAction, createReplayControls } from './ReplayControls.js'

import styles from './RecordingPanel.module.css'

/**
 * ReplayPanel - Main replay control panel with progress visualization
 *
 * Displays replay progress, controls, and provides real-time feedback
 * during replay execution.
 */
export class ReplayPanel {
	#task: TaskCardData
	#replayEngine: ReplayEngine
	#visualizer: ReplayVisualizer
	#controls: ReturnType<typeof createReplayControls>
	#progressTracker: ReplayProgressTracker
	#progressBar: ReturnType<typeof createProgressBar>
	#container: HTMLElement
	#eventList: HTMLElement

	constructor(task: TaskCardData) {
		this.#task = task

		// Create container
		this.#container = document.createElement('div')
		this.#container.className = styles.replayPanel

		// Initialize visualizer
		this.#visualizer = new ReplayVisualizer()

		// Initialize progress tracker
		this.#progressTracker = new (window as any).ReplayProgressTracker()
		this.#progressBar = createProgressBar()

		// Setup replay engine with callbacks
		this.#replayEngine = new ReplayEngine({
			onEventStart: (event, index) => this.#onEventStart(event, index),
			onEventComplete: (result) => this.#onEventComplete(result),
			onEventFailed: (error, event, attempts) => this.#onEventFailed(error, event, attempts),
			onProgress: (progress) => this.#onProgress(progress),
		})

		// Build UI
		this.#buildUI()
	}

	/**
	 * Start replay
	 */
	async startReplay(): Promise<void> {
		// Update UI
		this.#container.querySelector(`.${styles.replayStatus}`)!.textContent = '正在重放...'

		// Start progress tracking
		this.#progressTracker.start(this.#task.events.length)

		try {
			// Execute replay
			const result = await this.#replayEngine.replay(this.#task.events)

			// Show result
			this.#showResult(result)
		} catch (error) {
			console.error('[ReplayPanel] Replay failed:', error)
			this.#showError(error as Error)
		} finally {
			// Cleanup
			this.#visualizer.removeHighlight()
		}
	}

	/**
	 * Build UI
	 */
	#buildUI(): void {
		// Header
		const header = this.#createHeader()
		this.#container.appendChild(header)

		// Progress bar
		this.#container.appendChild(this.#progressBar.getElement())

		// Event list
		this.#eventList = this.#createEventList()
		this.#container.appendChild(this.#eventList)

		// Controls
		const controlsContainer = document.createElement('div')
		this.#controls = createReplayControls(controlsContainer, (action, value) =>
			this.#handleControl(action, value)
		)
		this.#container.appendChild(controlsContainer)
	}

	/**
	 * Create header
	 */
	#createHeader(): HTMLElement {
		const header = document.createElement('div')
		header.className = styles.replayHeader

		const icon = document.createElement('span')
		icon.className = styles.replayIcon
		icon.textContent = '▶'
		header.appendChild(icon)

		const title = document.createElement('h3')
		title.textContent = `正在重放: ${this.#task.name}`
		header.appendChild(title)

		const status = document.createElement('span')
		status.className = styles.replayStatus
		status.textContent = '准备就绪'
		header.appendChild(status)

		return header
	}

	/**
	 * Create event list
	 */
	#createEventList(): HTMLElement {
		const list = document.createElement('div')
		list.className = styles.eventList

		for (let i = 0; i < this.#task.events.length; i++) {
			const event = this.#task.events[i]!
			const item = this.#createEventItem(event, i)
			list.appendChild(item)
		}

		return list
	}

	/**
	 * Create event item
	 */
	#createEventItem(event: RecordedEvent, index: number): HTMLElement {
		const item = document.createElement('div')
		item.className = `${styles.eventItem} ${styles.statusPending}`
		item.dataset.eventIndex = String(index)

		const statusIcon = document.createElement('span')
		statusIcon.className = styles.eventStatusIcon
		statusIcon.textContent = '○'
		item.appendChild(statusIcon)

		const description = document.createElement('span')
		description.className = styles.eventDescription
		description.textContent = this.#formatEvent(event)
		item.appendChild(description)

		return item
	}

	/**
	 * Handle control actions
	 */
	#handleControl(action: ReplayAction, value?: any): void {
		switch (action) {
			case 'play':
				this.#isPaused = false
				this.#replayEngine.resume()
				break
			case 'pause':
				this.#isPaused = true
				this.#replayEngine.pause()
				break
			case 'stop':
				this.#replayEngine.stop()
				break
			case 'speed':
				// Adjust replay speed (not implemented in ReplayEngine yet)
				console.log('[ReplayPanel] Speed set to:', value)
				break
		}
	}

	/**
	 * Event start callback
	 */
	#onEventStart(event: RecordedEvent, index: number): void {
		// Update event item status
		const item = this.#eventList.children[index] as HTMLElement
		if (item) {
			item.className = `${styles.eventItem} ${styles.statusRunning}`
			item.querySelector(`.${styles.eventStatusIcon}`)!.textContent = '→'
		}

		// Highlight element
		if (event.elementInfo) {
			this.#visualizer.highlightElement(event.elementInfo, event.type)
		}
	}

	/**
	 * Event complete callback
	 */
	#onEventComplete(result: EventExecutionResult): void {
		const index = this.#task.events.indexOf(result.event)
		const item = this.#eventList.children[index] as HTMLElement

		if (item) {
			if (result.success) {
				item.className = `${styles.eventItem} ${styles.statusSuccess}`
				item.querySelector(`.${styles.eventStatusIcon}`)!.textContent = '✓'
			} else {
				item.className = `${styles.eventItem} ${styles.statusFailed}`
				item.querySelector(`.${styles.eventStatusIcon}`)!.textContent = '✗'
			}

			// Add duration
			if (result.duration) {
				const duration = document.createElement('span')
				duration.className = styles.eventDuration
				duration.textContent = `(${result.duration}ms)`
				item.appendChild(duration)
			}
		}

		// Remove highlight
		this.#visualizer.removeHighlight()

		// Update progress
		this.#progressTracker.increment()
	}

	/**
	 * Event failed callback
	 */
	#onEventFailed(error: Error, event: RecordedEvent, attempts: number): void {
		console.error(`[ReplayPanel] Event failed after ${attempts} attempts:`, error)

		// Show error on element
		if (event.elementInfo) {
			this.#visualizer.showError(event.elementInfo, error.message)
		}
	}

	/**
	 * Progress callback
	 */
	#onProgress(progress: any): void {
		this.#progressBar.update(progress)
	}

	/**
	 * Show replay result
	 */
	#showResult(result: any): void {
		const status = this.#container.querySelector(`.${styles.replayStatus}`)!

		if (result.success) {
			status.textContent = '重放成功'
			status.className = `${styles.replayStatus} ${styles.statusSuccess}`
		} else {
			status.textContent = '重放失败'
			status.className = `${styles.replayStatus} ${styles.statusFailed}`
		}
	}

	/**
	 * Show error
	 */
	#showError(error: Error): void {
		const status = this.#container.querySelector(`.${styles.replayStatus}`)!
		status.textContent = `错误: ${error.message}`
		status.className = `${styles.replayStatus} ${styles.statusFailed}`
	}

	/**
	 * Format event for display
	 */
	#formatEvent(event: RecordedEvent): string {
		switch (event.type) {
			case 'click': {
				const text = event.elementInfo?.textContent
				return `点击 ${event.elementInfo?.tagName.toLowerCase()}${text ? ` "${text}"` : ''}`
			}
			case 'input': {
				const inputValue = event.elementInfo?.textContent || event.elementInfo?.id || 'field'
				return `输入到 ${event.elementInfo?.tagName.toLowerCase()} "${inputValue}"`
			}
			case 'scroll':
				return `滚动 ${event.metadata?.scrollDirection || 'down'}`
			case 'navigation':
				return `跳转到 ${event.url || 'new page'}`
			default:
				return `${event.type} 事件`
		}
	}

	/**
	 * Get container element
	 */
	getElement(): HTMLElement {
		return this.#container
	}

	/**
	 * Dispose panel
	 */
	dispose(): void {
		this.#visualizer.dispose()
		this.#controls.dispose()
		this.#progressTracker.reset()
	}
}

/**
 * Create replay panel
 */
export function createReplayPanel(task: TaskCardData): ReplayPanel {
	return new ReplayPanel(task)
}
