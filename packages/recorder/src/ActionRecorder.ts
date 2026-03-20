/**
 * Copyright (C) 2025 Alibaba Group Holding Limited
 * All rights reserved.
 *
 * ActionRecorder - Record user interactions for testing
 */
import { handleClick, handleInput, handleKeydown, handleScroll } from './event-handlers.js'
import { EventOptimizers } from './event-optimizers.js'
import { RecordingExporter } from './exporters.js'
import { NavigationMonitor } from './navigation-monitor.js'
import type {
	ActionRecorderConfig,
	ExportFormat,
	RecordedEvent,
	RecordingData,
	RecordingSession,
} from './types.js'

/**
 * Main recorder class for capturing user interactions
 */
export class ActionRecorder {
	private isRecording = false
	private events: RecordedEvent[] = []
	private optimizers: EventOptimizers
	private navigationMonitor: NavigationMonitor
	private startTime = 0
	private config: Required<ActionRecorderConfig>

	// Event listener references for cleanup
	private boundClickHandler: ((event: MouseEvent) => void) | null = null
	private boundInputHandler: ((event: Event) => void) | null = null
	private boundScrollHandler: ((event: Event) => void) | null = null
	private boundKeydownHandler: ((event: KeyboardEvent) => void) | null = null

	constructor(config: ActionRecorderConfig = {}) {
		this.config = {
			pageController: config.pageController,
			scrollThrottle: config.scrollThrottle ?? 200,
			inputThrottle: config.inputThrottle ?? 300,
			enableDeduplication: config.enableDeduplication ?? true,
			enableInputMerging: config.enableInputMerging ?? true,
		}

		this.optimizers = new EventOptimizers({
			scrollThrottle: this.config.scrollThrottle,
			inputThrottle: this.config.inputThrottle,
			enableDeduplication: this.config.enableDeduplication,
			enableInputMerging: this.config.enableInputMerging,
		})

		this.navigationMonitor = new NavigationMonitor()
	}

	/**
	 * Start recording user interactions
	 */
	start(): void {
		if (this.isRecording) {
			console.warn('[ActionRecorder] Already recording')
			return
		}

		this.isRecording = true
		this.events = []
		this.startTime = Date.now()
		this.optimizers.reset()

		// Set up event listeners
		this.boundClickHandler = this.handleEventClick.bind(this)
		this.boundInputHandler = this.handleEventInput.bind(this)
		this.boundScrollHandler = this.handleEventScroll.bind(this)
		this.boundKeydownHandler = this.handleEventKeydown.bind(this)

		// Capture events in capture phase for better accuracy
		document.addEventListener('click', this.boundClickHandler, true)
		document.addEventListener('input', this.boundInputHandler, true)
		document.addEventListener('scroll', this.boundScrollHandler, true)
		document.addEventListener('keydown', this.boundKeydownHandler, true)

		// Initialize navigation monitoring
		this.navigationMonitor.init()

		console.log('[ActionRecorder] Recording started')
	}

	/**
	 * Stop recording and return captured events
	 */
	stop(): RecordedEvent[] {
		if (!this.isRecording) {
			console.warn('[ActionRecorder] Not recording')
			return []
		}

		// Remove event listeners
		if (this.boundClickHandler) {
			document.removeEventListener('click', this.boundClickHandler, true)
		}
		if (this.boundInputHandler) {
			document.removeEventListener('input', this.boundInputHandler, true)
		}
		if (this.boundScrollHandler) {
			document.removeEventListener('scroll', this.boundScrollHandler, true)
		}
		if (this.boundKeydownHandler) {
			document.removeEventListener('keydown', this.boundKeydownHandler, true)
		}

		// Dispose navigation monitor
		this.navigationMonitor.dispose()

		this.isRecording = false
		console.log(`[ActionRecorder] Recording stopped, captured ${this.events.length} events`)

		return [...this.events]
	}

	/**
	 * Export recorded events in specified format
	 */
	export(format: ExportFormat, events?: RecordedEvent[]): string {
		const eventsToExport = events || this.events

		if (eventsToExport.length === 0) {
			console.warn('[ActionRecorder] No events to export')
			return ''
		}

		const data: RecordingData = {
			session: {
				startTime: this.startTime,
				endTime: Date.now(),
				url: window.location.href,
				eventCount: eventsToExport.length,
			},
			events: eventsToExport,
		}

		return RecordingExporter.export(data, format)
	}

	/**
	 * Get current recording status
	 */
	getStatus(): { isRecording: boolean; eventCount: number } {
		return {
			isRecording: this.isRecording,
			eventCount: this.events.length,
		}
	}

	/**
	 * Get all recorded events
	 */
	getEvents(): RecordedEvent[] {
		return [...this.events]
	}

	/**
	 * Clear all recorded events
	 */
	clear(): void {
		this.events = []
		this.startTime = 0
		console.log('[ActionRecorder] Events cleared')
	}

	/**
	 * Handle click events
	 */
	private handleEventClick(event: MouseEvent): void {
		if (!this.isRecording) return

		const recordedEvent = handleClick(event)
		if (recordedEvent) {
			this.addEvent(recordedEvent)
		}
	}

	/**
	 * Handle input events
	 */
	private handleEventInput(event: Event): void {
		if (!this.isRecording) return

		const recordedEvent = handleInput(event)
		if (recordedEvent) {
			// Apply input throttling
			const throttled = this.optimizers.throttleInput(recordedEvent)
			if (throttled) {
				this.addEvent(throttled)
			}
		}
	}

	/**
	 * Handle scroll events
	 */
	private handleEventScroll(event: Event): void {
		if (!this.isRecording) return

		const recordedEvent = handleScroll(event)
		// Apply scroll throttling
		const throttled = this.optimizers.throttleScroll(recordedEvent)
		if (throttled) {
			this.addEvent(throttled)
		}
	}

	/**
	 * Handle keydown events
	 */
	private handleEventKeydown(event: KeyboardEvent): void {
		if (!this.isRecording) return

		const recordedEvent = handleKeydown(event)
		if (recordedEvent) {
			this.addEvent(recordedEvent)
		}
	}

	/**
	 * Add an event after optimization
	 */
	private addEvent(event: RecordedEvent): void {
		const previousEvent = this.events[this.events.length - 1]

		// Check if event should be filtered out
		if (this.optimizers.shouldFilter(event, previousEvent)) {
			return
		}

		// Merge input events if applicable
		const finalEvent = this.optimizers.mergeInput(event, previousEvent)

		// If merging occurred, replace the last event
		if (finalEvent.timestamp !== event.timestamp && this.events.length > 0) {
			this.events[this.events.length - 1] = finalEvent
		} else {
			this.events.push(finalEvent)
		}
	}
}
