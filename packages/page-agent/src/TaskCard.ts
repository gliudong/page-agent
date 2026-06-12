import type { TaskCard as TaskCardData } from '@page-agent/recorder'

import styles from './RecordingPanel.module.css'

/**
 * TaskCard - Display a single recorded task with intent and actions
 *
 * Shows task name, intent confidence, parameters, and provides
 * replay, export, and edit actions.
 */
export class TaskCard {
  #task: TaskCardData
  #onReplay?: (task: TaskCardData) => void
  #onExport?: (task: TaskCardData) => void
  #onEdit?: (task: TaskCardData) => void

  constructor(
    task: TaskCardData,
    callbacks?: {
      onReplay?: (task: TaskCardData) => void
      onExport?: (task: TaskCardData) => void
      onEdit?: (task: TaskCardData) => void
    }
  ) {
    this.#task = task
    this.#onReplay = callbacks?.onReplay
    this.#onExport = callbacks?.onExport
    this.#onEdit = callbacks?.onEdit
  }

  /**
   * Render task card element
   */
  render(): HTMLElement {
    const card = document.createElement('div')
    card.className = styles.taskCard
    card.dataset.taskId = this.#task.id

    // Header with icon, name, and confidence
    const header = this.#renderHeader()
    card.appendChild(header)

    // Stats (event count, duration)
    const stats = this.#renderStats()
    card.appendChild(stats)

    // Parameters (if any)
    if (Object.keys(this.#task.intent.parameters.values).length > 0) {
      const params = this.#renderParameters()
      card.appendChild(params)
    }

    // Action buttons
    const actions = this.#renderActions()
    card.appendChild(actions)

    return card
  }

  /**
   * Render card header
   */
  #renderHeader(): HTMLElement {
    const header = document.createElement('div')
    header.className = styles.taskCardHeader

    // Intent icon
    const icon = document.createElement('span')
    icon.className = styles.taskIcon
    icon.textContent = this.#getIntentIcon(this.#task.intent.action)
    header.appendChild(icon)

    // Task name
    const name = document.createElement('h3')
    name.className = styles.taskName
    name.textContent = this.#task.name
    header.appendChild(name)

    // Confidence badge
    const confidence = document.createElement('span')
    confidence.className = styles.confidenceBadge
    const confidencePercent = Math.round(this.#task.intent.confidence * 100)
    confidence.textContent = `${confidencePercent}%`
    confidence.title = `置信度: ${confidencePercent}%`
    header.appendChild(confidence)

    return header
  }

  /**
   * Render task statistics
   */
  #renderStats(): HTMLElement {
    const stats = document.createElement('div')
    stats.className = styles.taskStats

    // Event count
    const eventCount = document.createElement('span')
    eventCount.textContent = `${this.#task.eventCount} 个操作`
    stats.appendChild(eventCount)

    // Estimated duration
    if (this.#task.estimatedDuration) {
      const duration = document.createElement('span')
      duration.textContent = `预计 ${this.#formatDuration(this.#task.estimatedDuration)}`
      stats.appendChild(duration)
    }

    return stats
  }

  /**
   * Render parameters section
   */
  #renderParameters(): HTMLElement {
    const params = document.createElement('div')
    params.className = styles.taskParameters

    const label = document.createElement('h4')
    label.textContent = '参数:'
    params.appendChild(label)

    for (const [key, value] of Object.entries(this.#task.intent.parameters.values)) {
      const paramItem = document.createElement('div')
      paramItem.className = styles.parameterItem

      const keySpan = document.createElement('span')
      keySpan.className = styles.paramKey
      keySpan.textContent = `${key}:`
      paramItem.appendChild(keySpan)

      const valueSpan = document.createElement('span')
      valueSpan.className = styles.paramValue
      valueSpan.textContent = String(value)
      paramItem.appendChild(valueSpan)

      params.appendChild(paramItem)
    }

    return params
  }

  /**
   * Render action buttons
   */
  #renderActions(): HTMLElement {
    const actions = document.createElement('div')
    actions.className = styles.taskActions

    // Replay button
    const replayBtn = document.createElement('button')
    replayBtn.className = `${styles.btnPrimary} ${styles.actionButton}`
    replayBtn.dataset.action = 'replay'
    replayBtn.textContent = '▶ 立即重放'
    replayBtn.onclick = () => this.#onReplay?.(this.#task)
    actions.appendChild(replayBtn)

    // Export button
    const exportBtn = document.createElement('button')
    exportBtn.className = `${styles.btnSecondary} ${styles.actionButton}`
    exportBtn.dataset.action = 'export'
    exportBtn.textContent = '📤 导出'
    exportBtn.onclick = () => this.#onExport?.(this.#task)
    actions.appendChild(exportBtn)

    // Edit button
    const editBtn = document.createElement('button')
    editBtn.className = `${styles.btnSecondary} ${styles.actionButton}`
    editBtn.dataset.action = 'edit'
    editBtn.textContent = '✏ 编辑'
    editBtn.onclick = () => this.#onEdit?.(this.#task)
    actions.appendChild(editBtn)

    return actions
  }

  /**
   * Get intent icon
   */
  #getIntentIcon(intent: string): string {
    const icons: Record<string, string> = {
      login: '🔐',
      search: '🔍',
      fill_form: '📝',
      navigate: '🧭',
      data_entry: '⌨️',
      batch_operation: '🔄',
      verification: '✅',
      download: '⬇️',
      upload: '⬆️',
      select: '☑️',
      scroll: '📜',
      input_text: '💬',
      click_button: '👆',
      other: '📋',
    }
    return icons[intent] || '📋'
  }

  /**
   * Format duration in human-readable format
   */
  #formatDuration(ms: number): string {
    const seconds = Math.round(ms / 1000)
    if (seconds < 60) {
      return `${seconds}秒`
    }
    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = seconds % 60
    return `${minutes}分${remainingSeconds}秒`
  }
}

/**
 * Create a task card element
 */
export function createTaskCard(
  task: TaskCardData,
  callbacks?: {
    onReplay?: (task: TaskCardData) => void
    onExport?: (task: TaskCardData) => void
    onEdit?: (task: TaskCardData) => void
  }
): HTMLElement {
  const card = new TaskCard(task, callbacks)
  return card.render()
}
