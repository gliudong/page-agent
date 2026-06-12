import type { IntentType } from '@page-agent/recorder'
import type { AIIntentResult, IntentLabel, RecordedEvent } from '@page-agent/recorder'

import { createTaskCard } from './TaskCard.js'

import styles from './RecordingPanel.module.css'

/**
 * Local TaskCard type to avoid circular dependency
 * This matches the TaskCard type from @page-agent/recorder
 */
interface TaskCardData {
  id: string
  name: string
  intent: AIIntentResult
  events: RecordedEvent[]
  createdAt: number
  eventCount: number
  estimatedDuration?: number
}

/**
 * Storage key for localStorage
 */
const STORAGE_KEY = 'page-agent-tasks'

/**
 * TaskHistory - Manage and display list of recorded tasks
 *
 * Provides task persistence, search, filtering, and rendering
 * of the task history list.
 */
export class TaskHistory {
  #tasks: TaskCardData[] = []
  #onTaskDelete?: (taskId: string) => void
  #onReplay?: (task: TaskCardData) => void
  #onExport?: (task: TaskCardData) => void
  #onEdit?: (task: TaskCardData) => void

  constructor(callbacks?: {
    onTaskDelete?: (taskId: string) => void
    onReplay?: (task: TaskCardData) => void
    onExport?: (task: TaskCardData) => void
    onEdit?: (task: TaskCardData) => void
  }) {
    this.#onTaskDelete = callbacks?.onTaskDelete
    this.#onReplay = callbacks?.onReplay
    this.#onExport = callbacks?.onExport
    this.#onEdit = callbacks?.onEdit

    // Load tasks from storage
    this.#loadFromStorage()
  }

  /**
   * Add new task to history
   */
  addTask(task: TaskCardData): void {
    // Add to beginning of list
    this.#tasks.unshift(task)

    // Save to storage
    this.#saveToStorage()

    // Limit history size (keep last 50 tasks)
    if (this.#tasks.length > 50) {
      this.#tasks = this.#tasks.slice(0, 50)
      this.#saveToStorage()
    }
  }

  /**
   * Get task by ID
   */
  getTask(id: string): TaskCardData | undefined {
    return this.#tasks.find((t) => t.id === id)
  }

  /**
   * Delete task
   */
  deleteTask(id: string): void {
    this.#tasks = this.#tasks.filter((t) => t.id !== id)
    this.#saveToStorage()
    this.#onTaskDelete?.(id)
  }

  /**
   * Search tasks by name/intent
   */
  searchTasks(query: string): TaskCardData[] {
    const lowerQuery = query.toLowerCase()
    return this.#tasks.filter(
      (t) =>
        t.name.toLowerCase().includes(lowerQuery) ||
        t.intent.action.toLowerCase().includes(lowerQuery) ||
        t.intent.description.toLowerCase().includes(lowerQuery)
    )
  }

  /**
   * Filter by intent type
   */
  filterByIntent(intent: IntentType): TaskCardData[] {
    if (intent === 'other') {
      return this.#tasks
    }
    return this.#tasks.filter((t) => t.intent.action === intent)
  }

  /**
   * Get all tasks
   */
  getAllTasks(): TaskCardData[] {
    return [...this.#tasks]
  }

  /**
   * Clear all tasks
   */
  clearAll(): void {
    this.#tasks = []
    this.#saveToStorage()
  }

  /**
   * Render history list
   */
  render(): DocumentFragment {
    const fragment = document.createDocumentFragment()

    // Header with title and search
    const header = this.#renderHeader()
    fragment.appendChild(header)

    // Filter tabs
    const filters = this.#renderFilters()
    fragment.appendChild(filters)

    // Task list
    const taskList = this.#renderTaskList()
    fragment.appendChild(taskList)

    return fragment
  }

  /**
   * Render header
   */
  #renderHeader(): HTMLElement {
    const header = document.createElement('div')
    header.className = styles.historyHeader

    const title = document.createElement('h3')
    title.textContent = '📼 任务历史'
    header.appendChild(title)

    const searchInput = document.createElement('input')
    searchInput.type = 'text'
    searchInput.className = styles.searchInput
    searchInput.placeholder = '搜索任务...'
    searchInput.oninput = (e) => {
      const query = (e.target as HTMLInputElement).value
      this.#refreshTaskList(query)
    }
    header.appendChild(searchInput)

    return header
  }

  /**
   * Render filter tabs
   */
  #renderFilters(): HTMLElement {
    const filters = document.createElement('div')
    filters.className = styles.filterTabs

    const filterOptions: { label: string; intent: IntentType }[] = [
      { label: '全部', intent: 'other' },
      { label: '登录', intent: 'login' },
      { label: '搜索', intent: 'search' },
      { label: '表单', intent: 'fill_form' },
    ]

    for (const option of filterOptions) {
      const tab = document.createElement('button')
      tab.className = styles.filterTab
      if (option.intent === 'other') {
        tab.classList.add(styles.active)
      }
      tab.textContent = option.label
      tab.dataset.intent = option.intent
      tab.onclick = () => {
        // Remove active from all tabs
        filters
          .querySelectorAll(`.${styles.filterTab}`)
          .forEach((t) => t.classList.remove(styles.active))
        // Add active to clicked tab
        tab.classList.add(styles.active)
        // Refresh list
        this.#refreshTaskList('', option.intent)
      }
      filters.appendChild(tab)
    }

    return filters
  }

  /**
   * Render task list
   */
  #renderTaskList(tasks?: TaskCardData[]): HTMLElement {
    const container = document.createElement('div')
    container.className = styles.taskList

    const taskList = tasks || this.#tasks

    if (taskList.length === 0) {
      const empty = document.createElement('div')
      empty.className = styles.emptyState
      empty.textContent = '暂无录制的任务'
      container.appendChild(empty)
      return container
    }

    for (const task of taskList) {
      const card = createTaskCard(task, {
        onReplay: this.#onReplay,
        onExport: this.#onExport,
        onEdit: this.#onEdit,
      })
      container.appendChild(card)
    }

    return container
  }

  /**
   * Refresh task list with optional search/filter
   */
  #refreshTaskList(searchQuery: string = '', intentFilter?: IntentType): void {
    let tasks = this.#tasks

    // Apply search
    if (searchQuery) {
      tasks = this.searchTasks(searchQuery)
    }

    // Apply filter
    if (intentFilter && intentFilter !== 'other') {
      tasks = tasks.filter((t) => t.intent.action === intentFilter)
    }

    // Re-render list
    const taskList = document.querySelector(`.${styles.taskList}`)
    if (taskList) {
      const newList = this.#renderTaskList(tasks)
      taskList.replaceWith(newList)
    }
  }

  /**
   * Save to localStorage
   */
  #saveToStorage(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.#tasks))
    } catch (error) {
      console.warn('[TaskHistory] Failed to save to localStorage:', error)
    }
  }

  /**
   * Load from localStorage
   */
  #loadFromStorage(): void {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored) {
        this.#tasks = JSON.parse(stored)
      }
    } catch (error) {
      console.warn('[TaskHistory] Failed to load from localStorage:', error)
      this.#tasks = []
    }
  }

  /**
   * Generate unique task ID
   */
  static generateId(): string {
    return `task-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`
  }
}

/**
 * Helper function to create task history
 */
export function createTaskHistory(callbacks?: {
  onTaskSelect?: (task: TaskCardData) => void
  onTaskDelete?: (taskId: string) => void
  onReplay?: (task: TaskCardData) => void
  onExport?: (task: TaskCardData) => void
  onEdit?: (task: TaskCardData) => void
}): TaskHistory {
  return new TaskHistory(callbacks)
}
