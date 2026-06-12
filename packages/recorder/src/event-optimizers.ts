import type { RecordedEvent } from './types.js'

/**
 * Event optimizers for reducing redundant events
 */
export class EventOptimizers {
  private lastScrollTime = 0
  private lastInputTime = 0
  private scrollThrottle: number
  private inputThrottle: number
  private enableDeduplication: boolean
  private enableInputMerging: boolean

  constructor(
    config: {
      scrollThrottle?: number
      inputThrottle?: number
      enableDeduplication?: boolean
      enableInputMerging?: boolean
    } = {}
  ) {
    this.scrollThrottle = config.scrollThrottle ?? 200
    this.inputThrottle = config.inputThrottle ?? 300
    this.enableDeduplication = config.enableDeduplication ?? true
    this.enableInputMerging = config.enableInputMerging ?? true
  }

  /**
   * Throttle scroll events
   */
  throttleScroll(event: RecordedEvent): RecordedEvent | null {
    const now = event.timestamp
    if (now - this.lastScrollTime < this.scrollThrottle) {
      return null
    }
    this.lastScrollTime = now
    return event
  }

  /**
   * Throttle input events
   */
  throttleInput(event: RecordedEvent): RecordedEvent | null {
    const now = event.timestamp
    if (now - this.lastInputTime < this.inputThrottle) {
      return null
    }
    this.lastInputTime = now
    return event
  }

  /**
   * Check if event should be filtered out (deduplication)
   * Returns true if event should be filtered
   */
  shouldFilter(event: RecordedEvent, previousEvent?: RecordedEvent): boolean {
    if (!this.enableDeduplication || !previousEvent) {
      return false
    }

    // Filter out duplicate input events triggered by label clicks
    // Label clicks often trigger input events on associated form elements
    if (
      event.type === 'input' &&
      previousEvent.type === 'click' &&
      previousEvent.elementInfo?.tagName === 'LABEL'
    ) {
      return true
    }

    return false
  }

  /**
   * Merge input events if they target the same element
   */
  mergeInput(event: RecordedEvent, previousEvent?: RecordedEvent): RecordedEvent {
    if (
      !this.enableInputMerging ||
      !previousEvent ||
      previousEvent.type !== 'input' ||
      event.type !== 'input'
    ) {
      return event
    }

    // Check if both events target the same element
    const sameElement = event.elementInfo?.xpath === previousEvent.elementInfo?.xpath

    if (sameElement) {
      // Merge by using the latest value but keeping the earlier timestamp
      return {
        ...event,
        timestamp: previousEvent.timestamp,
      }
    }

    return event
  }

  /**
   * Reset all timers and state
   */
  reset(): void {
    this.lastScrollTime = 0
    this.lastInputTime = 0
  }
}
