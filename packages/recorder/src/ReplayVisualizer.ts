import type { ElementInfo, RecordedEvent } from './types.js'

/**
 * Visual feedback configuration for replay
 */
export interface ReplayVisualizerConfig {
  /** Highlight color (default: #3b82f6) */
  highlightColor?: string
  /** Border width in pixels (default: 3) */
  borderWidth?: number
  /** Animation duration in ms (default: 1000) */
  animationDuration?: number
  /** Whether to show action badge (default: true) */
  showBadge?: boolean
  /** Z-index for highlight elements (default: 999999) */
  zIndex?: number
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG: Required<ReplayVisualizerConfig> = {
  highlightColor: '#3b82f6',
  borderWidth: 3,
  animationDuration: 1000,
  showBadge: true,
  zIndex: 999999,
}

/**
 * ReplayVisualizer - Real-time element highlighting during replay
 *
 * Provides visual feedback by highlighting elements as they are
 * being interacted with during replay.
 */
export class ReplayVisualizer {
  private config: Required<ReplayVisualizerConfig>
  #activeHighlight: HTMLElement | null = null
  #activeBadge: HTMLElement | null = null

  constructor(config: ReplayVisualizerConfig = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config }
  }

  /**
   * Highlight element with action badge
   */
  highlightElement(elementInfo: ElementInfo, action: string): void {
    // Remove existing highlight
    this.removeHighlight()

    // Find element in DOM
    const element = this.#findElement(elementInfo)
    if (!element) {
      console.warn(`[ReplayVisualizer] Element not found: ${elementInfo.cssSelector}`)
      return
    }

    // Create highlight
    const highlight = this.#createHighlight(element, action)
    document.body.appendChild(highlight)
    this.#activeHighlight = highlight
  }

  /**
   * Remove active highlight
   */
  removeHighlight(): void {
    this.#activeHighlight?.remove()
    this.#activeHighlight = null
    this.#activeBadge?.remove()
    this.#activeBadge = null
  }

  /**
   * Highlight element at specific position (for elements not in DOM)
   */
  highlightPosition(
    rect: { x: number; y: number; width: number; height: number },
    action: string
  ): void {
    // Remove existing highlight
    this.removeHighlight()

    // Create highlight at position
    const highlight = this.#createPositionHighlight(rect, action)
    document.body.appendChild(highlight)
    this.#activeHighlight = highlight
  }

  /**
   * Show error highlight
   */
  showError(elementInfo: ElementInfo, message: string): void {
    // Remove existing highlight
    this.removeHighlight()

    const element = this.#findElement(elementInfo)
    if (!element) return

    const errorHighlight = this.#createErrorHighlight(element, message)
    document.body.appendChild(errorHighlight)
    this.#activeHighlight = errorHighlight

    // Auto-remove after 3 seconds
    setTimeout(() => {
      errorHighlight.remove()
      if (this.#activeHighlight === errorHighlight) {
        this.#activeHighlight = null
      }
    }, 3000)
  }

  /**
   * Create highlight box for element
   */
  #createHighlight(element: Element, action: string): HTMLElement {
    const rect = element.getBoundingClientRect()

    const box = document.createElement('div')
    box.className = 'replay-highlight'
    box.style.cssText = `
      position: fixed;
      left: ${rect.left}px;
      top: ${rect.top}px;
      width: ${rect.width}px;
      height: ${rect.height}px;
      border: ${this.config.borderWidth}px solid ${this.config.highlightColor};
      border-radius: 4px;
      box-shadow: 0 0 20px ${this.config.highlightColor}80;
      pointer-events: none;
      z-index: ${this.config.zIndex};
      animation: replay-pulse ${this.config.animationDuration}ms infinite;
    `

    // Add action badge if enabled
    if (this.config.showBadge) {
      const badge = this.#createBadge(action, rect)
      box.appendChild(badge)
      this.#activeBadge = badge
    }

    return box
  }

  /**
   * Create highlight at specific position
   */
  #createPositionHighlight(
    rect: { x: number; y: number; width: number; height: number },
    action: string
  ): HTMLElement {
    const box = document.createElement('div')
    box.className = 'replay-highlight'
    box.style.cssText = `
      position: fixed;
      left: ${rect.x}px;
      top: ${rect.y}px;
      width: ${rect.width}px;
      height: ${rect.height}px;
      border: ${this.config.borderWidth}px solid ${this.config.highlightColor};
      border-radius: 4px;
      box-shadow: 0 0 20px ${this.config.highlightColor}80;
      pointer-events: none;
      z-index: ${this.config.zIndex};
      animation: replay-pulse ${this.config.animationDuration}ms infinite;
    `

    // Add action badge
    if (this.config.showBadge) {
      const badge = this.#createBadge(action, rect)
      box.appendChild(badge)
    }

    return box
  }

  /**
   * Create error highlight
   */
  #createErrorHighlight(element: Element, message: string): HTMLElement {
    const rect = element.getBoundingClientRect()

    const box = document.createElement('div')
    box.className = 'replay-highlight-error'
    box.style.cssText = `
      position: fixed;
      left: ${rect.left - 5}px;
      top: ${rect.top - 5}px;
      width: ${rect.width + 10}px;
      height: ${rect.height + 10}px;
      border: 3px solid #ef4444;
      border-radius: 4px;
      box-shadow: 0 0 20px #ef444480;
      pointer-events: none;
      z-index: ${this.config.zIndex};
      animation: replay-error 0.5s ease-in-out 3;
    `

    // Add error message tooltip
    const tooltip = document.createElement('div')
    tooltip.style.cssText = `
      position: absolute;
      bottom: 100%;
      left: 0;
      background: #ef4444;
      color: white;
      padding: 8px 12px;
      border-radius: 4px;
      font-size: 12px;
      white-space: nowrap;
      margin-bottom: 8px;
    `
    tooltip.textContent = message
    box.appendChild(tooltip)

    return box
  }

  /**
   * Create action badge
   */
  #createBadge(action: string, rect: { width: number; height: number }): HTMLElement {
    const badge = document.createElement('div')
    badge.className = 'replay-action-badge'
    badge.textContent = this.#getActionLabel(action)
    badge.style.cssText = `
      position: absolute;
      top: -28px;
      left: 0;
      background: ${this.config.highlightColor};
      color: white;
      padding: 4px 8px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
    `

    return badge
  }

  /**
   * Find element by selector
   */
  #findElement(elementInfo: ElementInfo): Element | null {
    // Try CSS selector first
    if (elementInfo.cssSelector) {
      const element = document.querySelector(elementInfo.cssSelector)
      if (element) return element
    }

    // Try ID
    if (elementInfo.id) {
      const element = document.getElementById(elementInfo.id)
      if (element) return element
    }

    // Try XPath
    if (elementInfo.xpath) {
      const result = document.evaluate(
        elementInfo.xpath,
        document,
        null,
        XPathResult.FIRST_ORDERED_NODE_TYPE,
        null
      )
      return result.singleNodeValue as Element | null
    }

    return null
  }

  /**
   * Get action label for badge
   */
  #getActionLabel(action: string): string {
    const labels: Record<string, string> = {
      click: '👆 点击',
      input: '⌨️ 输入',
      scroll: '📜 滚动',
      navigation: '🔗 跳转',
      keydown: '⌨️ 按键',
    }
    return labels[action] || action
  }

  /**
   * Clean up visualizer
   */
  dispose(): void {
    this.removeHighlight()
  }
}

/**
 * Inject CSS animations for replay visualizer
 */
export function injectReplayStyles(): void {
  const styleId = 'replay-visualizer-styles'
  if (document.getElementById(styleId)) return

  const style = document.createElement('style')
  style.id = styleId
  style.textContent = `
    @keyframes replay-pulse {
      0%, 100% {
        opacity: 1;
        transform: scale(1);
      }
      50% {
        opacity: 0.8;
        transform: scale(1.02);
      }
    }

    @keyframes replay-error {
      0%, 100% {
        opacity: 1;
      }
      50% {
        opacity: 0.5;
      }
    }

    .replay-highlight {
      animation: replay-pulse 1s infinite;
    }

    .replay-highlight-error {
      animation: replay-error 0.5s ease-in-out 3;
    }
  `
  document.head.appendChild(style)
}

/**
 * Create replay visualizer with default config
 */
export function createReplayVisualizer(config?: ReplayVisualizerConfig): ReplayVisualizer {
  // Inject styles
  injectReplayStyles()
  return new ReplayVisualizer(config)
}
