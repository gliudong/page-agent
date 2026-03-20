/**
 * Copyright (C) 2025 Alibaba Group Holding Limited
 * All rights reserved.
 *
 * Type definitions for the action recorder
 */

/**
 * Supported event types for recording
 */
export type RecordedEventType = 'click' | 'input' | 'scroll' | 'navigation' | 'keydown'

/**
 * Element information captured during recording
 */
export interface ElementInfo {
	tagName: string
	id?: string
	className?: string
	textContent?: string
	xpath?: string
	cssSelector?: string
	rect?: {
		x: number
		y: number
		width: number
		height: number
	}
}

/**
 * Metadata for specific event types
 */
export interface EventMetadata {
	/** For scroll events: target element selector */
	scrollTarget?: string
	/** For scroll events: scroll amount in pixels */
	scrollAmount?: number
	/** For scroll events: scroll direction ('up' | 'down' | 'left' | 'right') */
	scrollDirection?: 'up' | 'down' | 'left' | 'right'
	/** For keydown events: the key pressed */
	key?: string
	/** For keydown events: key code */
	keyCode?: number
	/** For input events: input type (text, checkbox, etc.) */
	inputType?: string
}

/**
 * A single recorded event
 */
export interface RecordedEvent {
	type: RecordedEventType
	timestamp: number
	elementInfo?: ElementInfo
	value?: string
	url?: string
	viewport?: {
		width: number
		height: number
	}
	metadata?: EventMetadata
}

/**
 * Recording session information
 */
export interface RecordingSession {
	startTime: number
	endTime: number
	url: string
	eventCount: number
}

/**
 * Complete recording data with session info and events
 */
export interface RecordingData {
	session: RecordingSession
	events: RecordedEvent[]
}

/**
 * Export format options
 */
export type ExportFormat = 'json' | 'markdown' | 'playwright'

/**
 * Configuration for ActionRecorder
 */
export interface ActionRecorderConfig {
	/** PageController instance for DOM access */
	pageController?: any
	/** Throttle duration for scroll events in ms (default: 200) */
	scrollThrottle?: number
	/** Throttle duration for input events in ms (default: 300) */
	inputThrottle?: number
	/** Whether to enable event deduplication (default: true) */
	enableDeduplication?: boolean
	/** Whether to enable input merging (default: true) */
	enableInputMerging?: boolean
}
