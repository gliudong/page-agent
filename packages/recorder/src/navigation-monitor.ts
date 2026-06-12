import type { RecordedEvent } from './types.js'

/**
 * Monitor for SPA navigation changes
 */
export class NavigationMonitor {
  private lastUrl: string
  private originalPushState: typeof history.pushState
  private originalReplaceState: typeof history.replaceState
  private listeners: (() => void)[] = []

  constructor() {
    this.lastUrl = window.location.href
    this.originalPushState = history.pushState.bind(history)
    this.originalReplaceState = history.replaceState.bind(history)
  }

  /**
   * Initialize navigation monitoring
   */
  init(): void {
    // Override history.pushState
    history.pushState = (...args) => {
      this.originalPushState(...args)
      this.checkNavigation()
    }

    // Override history.replaceState
    history.replaceState = (...args) => {
      this.originalReplaceState(...args)
      this.checkNavigation()
    }

    // Listen for popstate (back/forward buttons)
    window.addEventListener('popstate', this.handlePopState)

    // Listen for hash changes
    window.addEventListener('hashchange', this.handleHashChange)
  }

  /**
   * Check if navigation occurred and return event if so
   */
  checkNavigation(): RecordedEvent | null {
    const currentUrl = window.location.href

    if (currentUrl !== this.lastUrl) {
      const event: RecordedEvent = {
        type: 'navigation',
        timestamp: Date.now(),
        url: currentUrl,
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight,
        },
      }

      this.lastUrl = currentUrl
      this.notifyListeners()

      return event
    }

    return null
  }

  /**
   * Add a listener for navigation events
   */
  onNavigation(callback: () => void): void {
    this.listeners.push(callback)
  }

  /**
   * Remove a navigation listener
   */
  removeNavigationListener(callback: () => void): void {
    const index = this.listeners.indexOf(callback)
    if (index > -1) {
      this.listeners.splice(index, 1)
    }
  }

  /**
   * Notify all listeners
   */
  private notifyListeners(): void {
    this.listeners.forEach((listener) => listener())
  }

  /**
   * Handle popstate event
   */
  private handlePopState = (): void => {
    this.checkNavigation()
  }

  /**
   * Handle hashchange event
   */
  private handleHashChange = (): void => {
    this.checkNavigation()
  }

  /**
   * Clean up and restore original methods
   */
  dispose(): void {
    history.pushState = this.originalPushState
    history.replaceState = this.originalReplaceState
    window.removeEventListener('popstate', this.handlePopState)
    window.removeEventListener('hashchange', this.handleHashChange)
    this.listeners = []
  }
}
