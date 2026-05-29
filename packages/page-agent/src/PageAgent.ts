import { type AgentConfig, PageAgentCore } from '@page-agent/core'
import { PageController, type PageControllerConfig } from '@page-agent/page-controller'
import {
	ActionRecorder,
	type ExportFormat,
	type RecordedEvent,
	type ReplayConfig,
	type ReplayResult,
} from '@page-agent/recorder'
import { Panel, type PanelConfig } from '@page-agent/ui'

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
}
