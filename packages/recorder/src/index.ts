export { ActionRecorder } from './ActionRecorder.js'
export { RecordingExporter } from './exporters.js'
export { NavigationMonitor } from './navigation-monitor.js'
export { EventOptimizers } from './event-optimizers.js'
export { ReplayEngine } from './ReplayEngine.js'
export { SelectorGenerator, defaultSelectorGenerator } from './SelectorGenerator.js'
export { IntentRecognizer, defaultIntentRecognizer } from './IntentRecognizer.js'
export { SemanticMatcher, defaultSemanticMatcher } from './semantic-matcher.js'
export { VisualFeedbackManager } from './visual-feedback.js'
export {
	handleClick,
	handleInput,
	handleScroll,
	handleKeydown,
	generateXPath,
	generateCSSSelector,
	extractElementInfo,
	extractEnhancedElementInfo,
} from './event-handlers.js'
export type {
	RecordedEvent,
	RecordedEventType,
	ElementInfo,
	EventMetadata,
	RecordingSession,
	RecordingData,
	ExportFormat,
	ActionRecorderConfig,
	ReplayConfig,
	ReplayResult,
	ReplayStatistics,
	EventExecutionResult,
	SelectorStrategy,
	SelectorStrategyType,
	EnhancedElementInfo,
	SelectorGeneratorConfig,
	UtilityClassPatterns,
	IntentType,
	IntentLabel,
	IntentRecognizerConfig,
	VisualFeedbackConfig,
} from './types.js'
