/**
 * Copyright (C) 2025 Alibaba Group Holding Limited
 * All rights reserved.
 */
import { type AgentConfig, PageAgentCore } from '@page-agent/core'
import { PageController, type PageControllerConfig } from '@page-agent/page-controller'
import { ActionRecorder, type ExportFormat, type RecordedEvent } from '@page-agent/recorder'
import { Panel } from '@page-agent/ui'

export * from '@page-agent/core'

export type PageAgentConfig = AgentConfig & PageControllerConfig

export class PageAgent extends PageAgentCore {
	panel: Panel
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

		this.panel = new Panel(this, {
			language: config.language,
			recorder: this.recorder,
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
}
