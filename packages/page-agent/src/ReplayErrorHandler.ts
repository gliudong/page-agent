import type { RecordedEvent } from '@page-agent/recorder'

import styles from './RecordingPanel.module.css'

/**
 * Error recovery action
 */
export type RecoveryAction = 'retry' | 'skip' | 'edit' | 'stop'

/**
 * Error type classification
 */
export type ErrorType = 'ELEMENT_NOT_FOUND' | 'ELEMENT_NOT_CLICKABLE' | 'TIMEOUT' | 'OTHER'

/**
 * ReplayErrorHandler - Handle replay errors with user recovery options
 *
 * Provides user-friendly error dialogs with recovery suggestions
 * and actions when replay fails.
 */
export class ReplayErrorHandler {
  /**
   * Show error dialog and get user action
   */
  async showError(error: Error, event: RecordedEvent): Promise<RecoveryAction> {
    return new Promise((resolve) => {
      // Create overlay
      const overlay = document.createElement('div')
      overlay.className = styles.exportOverlay

      // Create dialog
      const dialog = this.#createErrorDialog(error, event)
      overlay.appendChild(dialog)
      document.body.appendChild(overlay)

      // Setup button handlers
      const retryBtn = dialog.querySelector('[data-action="retry"]')!
      const skipBtn = dialog.querySelector('[data-action="skip"]')!
      const editBtn = dialog.querySelector('[data-action="edit"]')!
      const closeBtn = dialog.querySelector(`.${styles.closeButton}`)!

      const cleanup = () => {
        overlay.remove()
      }

      ;(retryBtn as HTMLElement).onclick = () => {
        cleanup()
        resolve('retry')
      }
      ;(skipBtn as HTMLElement).onclick = () => {
        cleanup()
        resolve('skip')
      }
      ;(editBtn as HTMLElement).onclick = () => {
        cleanup()
        resolve('edit')
      }
      ;(closeBtn as HTMLElement).onclick = () => {
        cleanup()
        resolve('stop')
      }

      // Close on overlay click
      overlay.onclick = (e) => {
        if (e.target === overlay) {
          cleanup()
          resolve('stop')
        }
      }
    })
  }

  /**
   * Create error dialog
   */
  #createErrorDialog(error: Error, event: RecordedEvent): HTMLElement {
    const dialog = document.createElement('div')
    dialog.className = styles.errorDialog

    // Header
    const header = document.createElement('div')
    header.className = styles.errorHeader
    header.innerHTML = `
      <span class="${styles.errorIcon}">⚠️</span>
      <h3>重放失败</h3>
      <button class="${styles.closeButton}">×</button>
    `
    dialog.appendChild(header)

    // Error details
    const details = document.createElement('div')
    details.className = styles.errorDetails
    details.innerHTML = `
      <p><strong>失败步骤:</strong> ${this.#formatEvent(event)}</p>
      <p><strong>错误:</strong> ${error.message}</p>
    `
    dialog.appendChild(details)

    // Error causes
    const causes = document.createElement('div')
    causes.className = styles.errorCauses
    const errorType = this.#classifyError(error)
    const suggestions = this.#generateSuggestions(errorType, event)

    causes.innerHTML = `
      <h4>可能的原因:</h4>
      <ul>
        ${suggestions.map((s) => `<li>${s}</li>`).join('')}
      </ul>
    `
    dialog.appendChild(causes)

    // Actions
    const actions = document.createElement('div')
    actions.className = styles.errorActions
    actions.innerHTML = `
      <button class="${styles.btnPrimary}" data-action="retry">🔄 重试</button>
      <button class="${styles.btnSecondary}" data-action="skip">⏭ 跳过</button>
      <button class="${styles.btnSecondary}" data-action="edit">✏ 编辑选择器</button>
    `
    dialog.appendChild(actions)

    return dialog
  }

  /**
   * Classify error type
   */
  #classifyError(error: Error): ErrorType {
    const message = error.message.toLowerCase()

    if (message.includes('not found') || message.includes('element not found')) {
      return 'ELEMENT_NOT_FOUND'
    }
    if (message.includes('not clickable') || message.includes('not interactable')) {
      return 'ELEMENT_NOT_CLICKABLE'
    }
    if (message.includes('timeout') || message.includes('timed out')) {
      return 'TIMEOUT'
    }
    return 'OTHER'
  }

  /**
   * Generate error suggestions
   */
  #generateSuggestions(errorType: ErrorType, event: RecordedEvent): string[] {
    const suggestions: string[] = []

    switch (errorType) {
      case 'ELEMENT_NOT_FOUND':
        suggestions.push('元素未找到，可能已被移除或属性已更改')
        suggestions.push('页面尚未完全加载完成')
        suggestions.push('选择器策略不匹配当前DOM结构')
        suggestions.push('尝试刷新页面或等待更长时间')
        break
      case 'ELEMENT_NOT_CLICKABLE':
        suggestions.push('元素被其他元素遮挡')
        suggestions.push('元素当前不可见或隐藏')
        suggestions.push('元素处于禁用状态')
        suggestions.push('需要先滚动到元素位置')
        break
      case 'TIMEOUT':
        suggestions.push('页面响应时间过长')
        suggestions.push('网络连接问题')
        suggestions.push('服务器负载过高')
        suggestions.push('尝试增加等待时间')
        break
      default:
        suggestions.push('未知错误')
        suggestions.push('检查页面状态是否正常')
        suggestions.push('查看控制台获取详细信息')
    }

    return suggestions
  }

  /**
   * Format event for display
   */
  #formatEvent(event: RecordedEvent): string {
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
 * Handle error with automatic recovery flow
 */
export async function handleReplayError(
  error: Error,
  event: RecordedEvent
): Promise<RecoveryAction> {
  const handler = new ReplayErrorHandler()
  return await handler.showError(error, event)
}
