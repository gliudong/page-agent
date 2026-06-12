import type { ReplayResult, TaskCard as TaskCardData } from '@page-agent/recorder'

import styles from './RecordingPanel.module.css'

/**
 * ReplayReport - Display success/failure report after replay
 *
 * Shows detailed statistics and results after replay completion.
 */
export class ReplayReport {
  #result: ReplayResult

  constructor(result: ReplayResult, task: TaskCardData) {
    this.#result = result
  }

  /**
   * Show report in overlay
   */
  show(): void {
    const overlay = document.createElement('div')
    overlay.className = styles.exportOverlay

    const report = this.#result.success ? this.#renderSuccessReport() : this.#renderFailureReport()
    overlay.appendChild(report)
    document.body.appendChild(overlay)

    // Close on overlay click
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        overlay.remove()
      }
    })
  }

  /**
   * Render success report
   */
  #renderSuccessReport(): HTMLElement {
    const dialog = document.createElement('div')
    dialog.className = `${styles.replayReport} ${styles.success}`

    // Header
    const header = document.createElement('div')
    header.className = styles.reportHeader
    header.innerHTML = `
      <span class="${styles.reportIcon}">✅</span>
      <h3>重放成功</h3>
      <button class="${styles.closeButton}">×</button>
    `
    dialog.appendChild(header)

    // Stats
    const stats = document.createElement('div')
    stats.className = styles.reportStats
    const duration = this.#result.statistics.executionTime
      ? this.#formatDuration(this.#result.statistics.executionTime)
      : '未知'
    const successRate = this.#calculateSuccessRate()

    stats.innerHTML = `
      <div class="${styles.statItem}">
        <span class="${styles.statLabel}">总耗时:</span>
        <span class="${styles.statValue}">${duration}</span>
      </div>
      <div class="${styles.statItem}">
        <span class="${styles.statLabel}">成功率:</span>
        <span class="${styles.statValue}">${successRate}%</span>
      </div>
      <div class="${styles.statItem}">
        <span class="${styles.statLabel}">重试次数:</span>
        <span class="${styles.statValue}">${this.#result.statistics.retryCount}</span>
      </div>
    `
    dialog.appendChild(stats)

    // Details
    if (this.#result.eventResults) {
      const details = document.createElement('div')
      details.className = styles.reportDetails

      const detailsHeader = document.createElement('h4')
      detailsHeader.textContent = '📊 详情:'
      details.appendChild(detailsHeader)

      for (const result of this.#result.eventResults) {
        const item = this.#renderEventResult(result)
        details.appendChild(item)
      }

      dialog.appendChild(details)
    }

    // Actions
    const actions = document.createElement('div')
    actions.className = styles.reportActions
    actions.innerHTML = `
      <button class="${styles.btnPrimary}" data-action="replay">🔄 再次重放</button>
      <button class="${styles.btnSecondary}" data-action="save">💾 保存为任务</button>
      <button class="${styles.btnSecondary}" data-action="close">关闭</button>
    `
    dialog.appendChild(actions)

    // Setup button handlers
    this.#setupActionHandlers(actions)

    return dialog
  }

  /**
   * Render failure report
   */
  #renderFailureReport(): HTMLElement {
    const dialog = document.createElement('div')
    dialog.className = `${styles.replayReport} ${styles.failure}`

    // Header
    const header = document.createElement('div')
    header.className = styles.reportHeader
    header.innerHTML = `
      <span class="${styles.reportIcon}">⚠️</span>
      <h3>重放失败</h3>
      <button class="${styles.closeButton}">×</button>
    `
    dialog.appendChild(header)

    // Stats
    const stats = document.createElement('div')
    stats.className = styles.reportStats
    const successRate = this.#calculateSuccessRate()

    stats.innerHTML = `
      <div class="${styles.statItem}">
        <span class="${styles.statLabel}">成功率:</span>
        <span class="${styles.statValue}">${successRate}%</span>
      </div>
      <div class="${styles.statItem}">
        <span class="${styles.statLabel}">失败步骤:</span>
        <span class="${styles.statValue}">${this.#result.statistics.failedEvents}</span>
      </div>
    `
    dialog.appendChild(stats)

    // Error details
    if (this.#result.failedEvent) {
      const errorDetails = document.createElement('div')
      errorDetails.className = styles.errorDetails

      const errorTitle = document.createElement('h4')
      errorTitle.textContent = '❌ 失败详情'
      errorDetails.appendChild(errorTitle)

      const eventDesc = document.createElement('p')
      eventDesc.innerHTML = `<strong>步骤:</strong> ${this.#formatEvent(this.#result.failedEvent)}`
      errorDetails.appendChild(eventDesc)

      if (this.#result.error) {
        const errorMsg = document.createElement('p')
        errorMsg.innerHTML = `<strong>错误:</strong> ${this.#result.error.message}`
        errorDetails.appendChild(errorMsg)
      }

      dialog.appendChild(errorDetails)
    }

    // Actions
    const actions = document.createElement('div')
    actions.className = styles.reportActions
    actions.innerHTML = `
      <button class="${styles.btnPrimary}" data-action="retry">🔧 修复并重试</button>
      <button class="${styles.btnSecondary}" data-action="skip">⏭ 跳过继续</button>
      <button class="${styles.btnSecondary}" data-action="close">关闭</button>
    `
    dialog.appendChild(actions)

    // Setup button handlers
    this.#setupActionHandlers(actions)

    return dialog
  }

  /**
   * Render event result item
   */
  #renderEventResult(result: any): HTMLElement {
    const item = document.createElement('div')
    const statusClass = result.success ? styles.statusSuccess : styles.statusFailed
    item.className = `${styles.eventResult} ${statusClass}`

    const statusIcon = result.success ? '✓' : '✗'
    const duration = result.duration ? ` (${result.duration}ms)` : ''

    item.textContent = `${statusIcon} ${this.#formatEvent(result.event)}${duration}`

    return item
  }

  /**
   * Setup action button handlers
   */
  #setupActionHandlers(actions: HTMLElement): void {
    const closeBtn = actions.querySelector('[data-action="close"]')! as HTMLElement
    closeBtn.onclick = () => {
      actions.closest(`.${styles.exportOverlay}`)?.remove()
    }

    const replayBtn = actions.querySelector('[data-action="replay"], [data-action="retry"]')
    if (replayBtn) {
      ;(replayBtn as HTMLElement).onclick = () => {
        // TODO: Implement replay functionality
        console.log('[ReplayReport] Replay requested')
        alert('重放功能即将推出')
      }
    }

    const saveBtn = actions.querySelector('[data-action="save"]')
    if (saveBtn) {
      ;(saveBtn as HTMLElement).onclick = () => {
        // TODO: Implement save functionality
        console.log('[ReplayReport] Save requested')
        alert('保存功能即将推出')
      }
    }

    const skipBtn = actions.querySelector('[data-action="skip"]')
    if (skipBtn) {
      ;(skipBtn as HTMLElement).onclick = () => {
        // TODO: Implement skip functionality
        console.log('[ReplayReport] Skip requested')
        alert('跳过功能即将推出')
      }
    }
  }

  /**
   * Calculate success rate
   */
  #calculateSuccessRate(): number {
    if (this.#result.statistics.totalEvents === 0) return 0
    return Math.round(
      (this.#result.statistics.successfulEvents / this.#result.statistics.totalEvents) * 100
    )
  }

  /**
   * Format duration
   */
  #formatDuration(ms: number): string {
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
   * Format event
   */
  #formatEvent(event: any): string {
    switch (event.type) {
      case 'click': {
        const text = event.elementInfo?.textContent
        return `点击 ${event.elementInfo?.tagName.toLowerCase()}${text ? ` "${text}"` : ''}`
      }
      case 'input': {
        const inputValue = event.elementInfo?.textContent || event.elementInfo?.id || 'field'
        return `输入到 ${event.elementInfo?.tagName.toLowerCase()} "${inputValue}"`
      }
      case 'scroll':
        return `滚动 ${event.metadata?.scrollDirection || 'down'}`
      case 'navigation':
        return `跳转到 ${event.url || 'new page'}`
      default:
        return `${event.type} 事件`
    }
  }
}

/**
 * Show replay report
 */
export function showReplayReport(result: ReplayResult, task: TaskCardData): void {
  const report = new ReplayReport(result, task)
  report.show()
}
