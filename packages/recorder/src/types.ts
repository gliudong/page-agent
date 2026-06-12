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
  /** Element attributes (Phase 4: Enhanced) */
  attributes?: Record<string, string>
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
  /** Intent of the entire recording session (Phase 3) */
  intent?: IntentLabel
}

/**
 * Complete recording data with session info and events
 */
export interface RecordingData {
  session: RecordingSession
  events: RecordedEvent[]
}

/**
 * Extended recorded event with intent (Phase 3)
 */
export interface ExtendedRecordedEvent extends RecordedEvent {
  /** Intent of this specific event */
  intent?: IntentLabel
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

/**
 * Configuration for SelectorGenerator
 */
export interface SelectorGeneratorConfig {
  /** Maximum depth for structural selectors (default: 3) */
  maxDepth?: number
  /** Maximum number of class names to use (default: 2) */
  maxClasses?: number
  /** Maximum length of text content to use in selector (default: 20) */
  maxTextLength?: number
  /** Whether to filter utility classes (default: true) */
  filterUtilityClasses?: boolean
  /** Custom utility class patterns */
  customUtilityPatterns?: RegExp[]
}

/**
 * Utility class patterns for filtering
 */
export interface UtilityClassPatterns {
  /** Tailwind CSS patterns */
  tailwind?: RegExp[]
  /** Bootstrap patterns */
  bootstrap?: RegExp[]
  /** Custom framework patterns */
  custom?: RegExp[]
}

/**
 * Configuration for replay functionality
 */
export interface ReplayConfig {
  /** Maximum number of retry attempts for each event (default: 3) */
  maxAttempts?: number
  /** Delay between retry attempts in ms (default: 500) */
  retryDelay?: number
  /** Whether to enable fallback selector strategies (default: true) */
  enableFallback?: boolean
  /** Wait time for DOM stability after each event in ms (default: 100) */
  waitForStability?: number
  /** Whether to throw error on first failure (default: false) */
  failFast?: boolean
}

/**
 * Statistics from replay execution
 */
export interface ReplayStatistics {
  /** Total number of events to replay */
  totalEvents: number
  /** Number of successfully executed events */
  successfulEvents: number
  /** Number of failed events */
  failedEvents: number
  /** Total number of retry attempts */
  retryCount: number
  /** Total execution time in ms */
  executionTime?: number
}

/**
 * Result of replay execution
 */
export interface ReplayResult {
  /** Whether all events were successfully replayed */
  success: boolean
  /** The event that failed (if any) */
  failedEvent?: RecordedEvent
  /** Error that caused failure (if any) */
  error?: Error
  /** Execution statistics */
  statistics: ReplayStatistics
  /** Detailed information about each event execution */
  eventResults?: EventExecutionResult[]
}

/**
 * Result of a single event execution
 */
export interface EventExecutionResult {
  /** The event that was executed */
  event: RecordedEvent
  /** Whether the event was successfully executed */
  success: boolean
  /** Number of attempts made */
  attempts: number
  /** Error that occurred (if any) */
  error?: Error
  /** Time taken to execute in ms */
  duration?: number
}

/**
 * Selector strategy type (for Phase 2: multi-strategy selectors)
 */
export type SelectorStrategyType =
  | 'data-testid'
  | 'aria'
  | 'name'
  | 'id'
  | 'text'
  | 'class'
  | 'structural'

/**
 * Single selector strategy with priority
 */
export interface SelectorStrategy {
  /** The CSS selector string */
  selector: string
  /** Type of selector strategy */
  type: SelectorStrategyType
  /** Priority (1 = highest) */
  priority: number
  /** Robustness level */
  robustness: 'high' | 'medium' | 'low'
}

/**
 * Enhanced element information (for Phase 2)
 * This extends ElementInfo with additional robustness properties
 */
export interface EnhancedElementInfo extends ElementInfo {
  /** Form element name attribute */
  name?: string
  /** ARIA label attribute */
  ariaLabel?: string
  /** Test ID attribute */
  dataTestId?: string
  /** Cypress test attribute */
  dataCy?: string
  /** ARIA role */
  role?: string
  /** Placeholder text */
  placeholder?: string
  /** Link href attribute */
  href?: string
  /** Short selector (2-3 levels) */
  shortSelector?: string
  /** Semantic selector */
  semanticSelector?: string
  /** Multiple selector strategies (for Phase 2) */
  selectorStrategies?: SelectorStrategy[]
}

/**
 * Intent types for user actions
 * Extended for Phase 4: AI Intent Recognition
 */
export type IntentType =
  | 'login'
  | 'search'
  | 'fill_form'
  | 'navigate'
  | 'data_entry' // Data entry operations (NEW)
  | 'batch_operation' // Batch operations (NEW)
  | 'verification' // Verification operations (NEW)
  | 'download' // Download files (NEW)
  | 'upload' // Upload files (NEW)
  | 'select'
  | 'scroll'
  | 'input_text'
  | 'click_button'
  | 'other'

/**
 * Intent label with confidence score
 */
export interface IntentLabel {
  /** Identified intent type */
  action: IntentType
  /** Confidence score (0-1) */
  confidence: number
  /** Context information */
  context: {
    /** Form type if applicable */
    formType?: string
    /** Target element type */
    targetElement?: string
    /** Semantic description of the action */
    semanticContext?: string
    /** Keywords that matched */
    matchedKeywords?: string[]
  }
}

/**
 * Configuration for IntentRecognizer
 */
export interface IntentRecognizerConfig {
  /** Minimum confidence threshold (default: 0.7) */
  minConfidence?: number
  /** Whether to enable keyword matching (default: true) */
  enableKeywordMatching?: boolean
  /** Custom keyword patterns */
  customKeywords?: Record<string, string[]>
}

/**
 * AI-enhanced intent result (Phase 4)
 * Extends IntentLabel with LLM-driven analysis
 */
export interface AIIntentResult extends IntentLabel {
  /** Semantic task name (e.g., "登录系统", "搜索商品") */
  taskName: string
  /** Extracted parameters with sensitive masking */
  parameters: TaskParameters
  /** AI-generated description */
  description: string
}

/**
 * Task parameters with sensitive data handling (Phase 4)
 */
export interface TaskParameters {
  /** Parameter values (sensitive data masked) */
  values: Record<string, string | number | boolean>
  /** Parameter metadata */
  metadata: {
    /** Fields that contain sensitive data */
    sensitiveFields: string[]
    /** Detected parameter types */
    types: Record<string, 'text' | 'email' | 'password' | 'number' | 'date' | 'url'>
  }
  /** Reusable template (e.g., {username}, {password}) */
  template?: Record<string, string | number | boolean>
}

/**
 * Task card data for UI display (Phase 4)
 */
export interface TaskCard {
  /** Unique task ID */
  id: string
  /** Task name (AI-generated or user-edited) */
  name: string
  /** Intent analysis result */
  intent: AIIntentResult
  /** Recorded events */
  events: RecordedEvent[]
  /** Timestamp */
  createdAt: number
  /** Number of events */
  eventCount: number
  /** Estimated duration (ms) */
  estimatedDuration?: number
}

/**
 * Replay progress for UI updates (Phase 4)
 */
export interface ReplayProgress {
  totalEvents: number
  completedEvents: number
  currentEventIndex: number
  elapsedTime: number
  estimatedTimeRemaining: number
  speedMultiplier: number
}

/**
 * Extended replay configuration with callbacks (Phase 4)
 */
export interface ExtendedReplayConfig extends ReplayConfig {
  /** Callback before executing each event */
  onEventStart?: (event: RecordedEvent, index: number) => void
  /** Callback after event execution completes */
  onEventComplete?: (result: EventExecutionResult) => void
  /** Callback when event fails */
  onEventFailed?: (error: Error, event: RecordedEvent, attempts: number) => void
  /** Callback for progress updates */
  onProgress?: (progress: ReplayProgress) => void
}

/**
 * Visual feedback configuration
 */
export interface VisualFeedbackConfig {
  /** Whether to enable visual feedback (default: true) */
  enabled?: boolean
  /** Highlight duration in ms (default: 500) */
  highlightDuration?: number
  /** Highlight color (default: '#00ff00') */
  highlightColor?: string
  /** Show progress indicator (default: true) */
  showProgress?: boolean
  /** Show execution status (default: true) */
  showStatus?: boolean
}
