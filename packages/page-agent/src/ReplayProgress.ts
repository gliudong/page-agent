import type { ReplayProgress } from '@page-agent/recorder'

/**
 * ReplayProgressTracker - Track and display replay progress
 *
 * Monitors replay execution and provides progress metrics
 * for UI updates.
 */
export class ReplayProgressTracker {
  #startTime: number = 0
  #completedEvents: number = 0
  #totalEvents: number = 0
  #currentEventIndex: number = 0
  #isRunning: boolean = false

  /**
   * Start tracking progress
   */
  start(totalEvents: number): void {
    this.#startTime = Date.now()
    this.#totalEvents = totalEvents
    this.#completedEvents = 0
    this.#currentEventIndex = 0
    this.#isRunning = true
  }

  /**
   * Update progress (increment completed events)
   */
  increment(): void {
    if (!this.#isRunning) return

    this.#completedEvents++
    this.#currentEventIndex++
  }

  /**
   * Set current event index (for step-by-step updates)
   */
  setCurrentIndex(index: number): void {
    if (!this.#isRunning) return

    this.#currentEventIndex = index
    this.#completedEvents = index
  }

  /**
   * Get current progress
   */
  getProgress(): ReplayProgress {
    return {
      totalEvents: this.#totalEvents,
      completedEvents: this.#completedEvents,
      currentEventIndex: this.#currentEventIndex,
      elapsedTime: Date.now() - this.#startTime,
      estimatedTimeRemaining: this.#estimateRemaining(),
      speedMultiplier: 1,
    }
  }

  /**
   * Get completion percentage
   */
  getPercentage(): number {
    if (this.#totalEvents === 0) return 0
    return Math.round((this.#completedEvents / this.#totalEvents) * 100)
  }

  /**
   * Check if replay is complete
   */
  isComplete(): boolean {
    return this.#totalEvents > 0 && this.#completedEvents >= this.#totalEvents
  }

  /**
   * Check if tracker is running
   */
  isRunning(): boolean {
    return this.#isRunning
  }

  /**
   * Stop tracking
   */
  stop(): void {
    this.#isRunning = false
  }

  /**
   * Reset tracker
   */
  reset(): void {
    this.#startTime = 0
    this.#completedEvents = 0
    this.#totalEvents = 0
    this.#currentEventIndex = 0
    this.#isRunning = false
  }

  /**
   * Estimate remaining time in milliseconds
   */
  #estimateRemaining(): number {
    if (!this.#isRunning || this.#completedEvents === 0 || this.#totalEvents === 0) {
      return 0
    }

    const elapsed = Date.now() - this.#startTime
    const avgTimePerEvent = elapsed / this.#completedEvents
    const remainingEvents = this.#totalEvents - this.#completedEvents

    return Math.round(remainingEvents * avgTimePerEvent)
  }

  /**
   * Format time in human-readable format
   */
  static formatTime(ms: number): string {
    if (ms < 1000) {
      return `${ms}ms`
    }

    const seconds = Math.floor(ms / 1000)
    if (seconds < 60) {
      return `${seconds}秒`
    }

    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = seconds % 60
    return `${minutes}分${remainingSeconds}秒`
  }

  /**
   * Format progress as string
   */
  static formatProgress(progress: ReplayProgress): string {
    const percentage = Math.round((progress.completedEvents / progress.totalEvents) * 100)
    return `${progress.completedEvents}/${progress.totalEvents} (${percentage}%)`
  }
}

/**
 * Progress bar UI component
 */
export class ProgressBar {
  #container: HTMLElement
  #fill: HTMLElement
  #label: HTMLElement

  constructor() {
    this.#container = document.createElement('div')
    this.#container.className = 'replay-progress-bar'

    this.#fill = document.createElement('div')
    this.#fill.className = 'replay-progress-fill'
    this.#container.appendChild(this.#fill)

    this.#label = document.createElement('span')
    this.#label.className = 'replay-progress-label'
    this.#container.appendChild(this.#label)

    this.#applyStyles()
  }

  /**
   * Update progress bar
   */
  update(progress: ReplayProgress): void {
    const percentage = (progress.completedEvents / progress.totalEvents) * 100
    this.#fill.style.width = `${percentage}%`

    const timeText = ReplayProgressTracker.formatTime(progress.estimatedTimeRemaining)
    this.#label.textContent = `${ReplayProgressTracker.formatProgress(progress)} - 剩余 ${timeText}`
  }

  /**
   * Get container element
   */
  getElement(): HTMLElement {
    return this.#container
  }

  /**
   * Apply default styles
   */
  #applyStyles(): void {
    this.#container.style.cssText = `
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px;
      background: rgba(0, 0, 0, 0.3);
      border-radius: 8px;
      margin-bottom: 16px;
    `

    this.#fill.style.cssText = `
      flex: 1;
      height: 8px;
      background: linear-gradient(90deg, #3b82f6, #60a5fa);
      border-radius: 4px;
      transition: width 0.3s ease;
      min-width: 0;
    `

    this.#label.style.cssText = `
      font-size: 12px;
      color: rgba(255, 255, 255, 0.8);
      white-space: nowrap;
      min-width: 120px;
    `
  }
}

/**
 * Create a progress tracker
 */
export function createProgressTracker(): ReplayProgressTracker {
  return new ReplayProgressTracker()
}

/**
 * Create a progress bar UI
 */
export function createProgressBar(): ProgressBar {
  return new ProgressBar()
}
