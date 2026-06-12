import type { VisualFeedbackConfig } from './types.js'

/**
 * Default configuration for visual feedback
 */
const DEFAULT_CONFIG: Required<VisualFeedbackConfig> = {
  enabled: true,
  highlightDuration: 500,
  highlightColor: '#00ff00',
  showProgress: true,
  showStatus: true,
}

/**
 * Visual Feedback Manager
 */
export class VisualFeedbackManager {
  private config: Required<VisualFeedbackConfig>
  private overlayContainer: HTMLElement | null = null
  private progressBar: HTMLElement | null = null
  private statusIndicator: HTMLElement | null = null

  constructor(config: VisualFeedbackConfig = {}) {
    this.config = {
      ...DEFAULT_CONFIG,
      ...config,
    }
  }

  /**
   * Initialize visual feedback elements
   */
  initialize(): void {
    if (!this.config.enabled) return

    // Create overlay container
    this.overlayContainer = document.createElement('div')
    this.overlayContainer.id = 'pageagent-feedback-overlay'
    this.overlayContainer.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 999999;
    `
    document.body.appendChild(this.overlayContainer)

    // Create progress bar
    if (this.config.showProgress) {
      this.createProgressBar()
    }

    // Create status indicator
    if (this.config.showStatus) {
      this.createStatusIndicator()
    }
  }

  /**
   * Create progress bar
   */
  private createProgressBar(): void {
    this.progressBar = document.createElement('div')
    this.progressBar.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      height: 3px;
      background: linear-gradient(90deg, #4CAF50, #8BC34A);
      transition: width 0.3s ease;
      z-index: 999999;
      box-shadow: 0 2px 4px rgba(0,0,0,0.2);
    `
    this.progressBar.style.width = '0%'
    this.overlayContainer!.appendChild(this.progressBar)
  }

  /**
   * Create status indicator
   */
  private createStatusIndicator(): void {
    this.statusIndicator = document.createElement('div')
    this.statusIndicator.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: rgba(0, 0, 0, 0.8);
      color: white;
      padding: 10px 15px;
      border-radius: 5px;
      font-family: monospace;
      font-size: 12px;
      z-index: 999999;
      box-shadow: 0 2px 8px rgba(0,0,0,0.3);
      transition: all 0.3s ease;
    `
    this.statusIndicator.textContent = 'Ready'
    this.overlayContainer!.appendChild(this.statusIndicator)
  }

  /**
   * Highlight an element
   */
  highlightElement(element: HTMLElement, status: 'active' | 'success' | 'error' = 'active'): void {
    if (!this.config.enabled || !this.overlayContainer) return

    const rect = element.getBoundingClientRect()

    // Create highlight box
    const highlight = document.createElement('div')
    const color = this.getColorForStatus(status)

    highlight.style.cssText = `
      position: absolute;
      left: ${rect.left}px;
      top: ${rect.top}px;
      width: ${rect.width}px;
      height: ${rect.height}px;
      border: 3px solid ${color};
      background: ${color}22;
      box-shadow: 0 0 10px ${color};
      border-radius: 4px;
      pointer-events: none;
      animation: pulse 0.5s ease-in-out;
      transition: all 0.3s ease;
    `

    this.overlayContainer.appendChild(highlight)

    // Auto-remove after duration
    setTimeout(() => {
      highlight.style.opacity = '0'
      setTimeout(() => highlight.remove(), 300)
    }, this.config.highlightDuration)
  }

  /**
   * Update progress bar
   */
  updateProgress(current: number, total: number): void {
    if (!this.config.showProgress || !this.progressBar) return

    const percentage = (current / total) * 100
    this.progressBar.style.width = `${percentage}%`
  }

  /**
   * Update status indicator
   */
  updateStatus(message: string, type: 'info' | 'success' | 'error' = 'info'): void {
    if (!this.config.showStatus || !this.statusIndicator) return

    this.statusIndicator.textContent = message

    // Update color based on type
    const colors = {
      info: '#2196F3',
      success: '#4CAF50',
      error: '#f44336',
    }
    this.statusIndicator.style.background = colors[type]
  }

  /**
   * Get color for status
   */
  private getColorForStatus(status: string): string {
    const colors = {
      active: this.config.highlightColor,
      success: '#4CAF50',
      error: '#f44336',
    }
    return colors[status as keyof typeof colors] || colors.active
  }

  /**
   * Show completion message
   */
  showCompletion(
    success: boolean,
    statistics: { successfulEvents: number; totalEvents: number }
  ): void {
    if (!this.config.showStatus || !this.statusIndicator) return

    const message = success
      ? `✅ Complete: ${statistics.successfulEvents}/${statistics.totalEvents} events`
      : `❌ Failed: ${statistics.successfulEvents}/${statistics.totalEvents} events`

    this.updateStatus(message, success ? 'success' : 'error')

    // Auto-hide after 3 seconds
    setTimeout(() => {
      this.cleanup()
    }, 3000)
  }

  /**
   * Clean up visual feedback elements
   */
  cleanup(): void {
    if (this.overlayContainer) {
      this.overlayContainer.remove()
      this.overlayContainer = null
    }
    this.progressBar = null
    this.statusIndicator = null
  }

  /**
   * Add animation keyframes if not already present
   */
  static initializeStyles(): void {
    if (document.getElementById('pageagent-feedback-styles')) return

    const style = document.createElement('style')
    style.id = 'pageagent-feedback-styles'
    style.textContent = `
      @keyframes pulse {
        0%, 100% { opacity: 0.6; transform: scale(1); }
        50% { opacity: 1; transform: scale(1.02); }
      }
    `
    document.head.appendChild(style)
  }
}

// Initialize styles
if (typeof window !== 'undefined') {
  VisualFeedbackManager.initializeStyles()
}
