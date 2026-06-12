import type { TestReport } from '@page-agent/core'
import { parseTestSpec } from '@page-agent/core'
import type { PanelAgentAdapter, PanelConfig } from '@page-agent/ui'
import { Panel } from '@page-agent/ui'

import testStyles from './TestPanel.module.css'

export interface TestPanelConfig extends PanelConfig {
  onGenerateDSL?: (description: string) => Promise<string>
  onRunTest?: (dsl: string) => Promise<TestReport>
  onSaveTest?: (name: string, dsl: string) => void
  onLoadTests?: () => { name: string; dsl: string }[]
}

const STORAGE_KEY = 'page-agent-test-specs'

/**
 * TestPanel provides a DSL editor and test execution UI.
 * Extends the base Panel with test-specific controls.
 */
export class TestPanel extends Panel {
  #config: TestPanelConfig
  #dslEditor?: HTMLTextAreaElement
  #runButton?: HTMLButtonElement
  #generateButton?: HTMLButtonElement
  #saveButton?: HTMLButtonElement
  #exportButton?: HTMLButtonElement
  #resultContainer?: HTMLElement
  #currentReport?: TestReport
  #savedTests: { name: string; dsl: string }[] = []

  constructor(agent: PanelAgentAdapter, config: TestPanelConfig) {
    super(agent, {
      language: config.language,
      promptForNextTask: config.promptForNextTask,
    })

    this.#config = config
    this.#loadSavedTests()
    this.#setupTestUI()
  }

  // ========== Test UI Setup ==========

  #setupTestUI(): void {
    const header = this.wrapper.children[2] as HTMLElement
    if (!header) return

    const controls = header.children[1] as HTMLElement
    if (!controls) return

    // Insert DSL editor and test controls before the input section
    const inputSection = this.wrapper.children[3] as HTMLElement
    if (!inputSection) return

    // Create test panel container
    const testContainer = document.createElement('div')
    testContainer.setAttribute('data-page-agent-ignore', 'true')
    testContainer.classList.add('page-agent-test-panel-container')
    testContainer.style.cssText = `
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-family: -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 13px;
    `

    // DSL Editor
    const editorLabel = document.createElement('label')
    editorLabel.textContent = 'Test DSL (YAML)'
    editorLabel.style.cssText = 'color: rgba(255,255,255,0.7); font-size: 12px;'
    testContainer.appendChild(editorLabel)

    this.#dslEditor = document.createElement('textarea')
    this.#dslEditor.setAttribute('data-page-agent-ignore', 'true')
    this.#dslEditor.placeholder = `web:\n  url: https://example.com\ntasks:\n  - name: My test\n    flow:\n      - ai: do something\n      - aiAssert: something should be true`
    this.#dslEditor.style.cssText = `
      width: 100%;
      min-height: 200px;
      background: rgba(15,15,15,0.85);
      color: #f5f5f5;
      border: 1px solid rgba(255,255,255,0.15);
      border-radius: 8px;
      padding: 12px;
      font-family: "SF Mono", "Monaco", "Menlo", "Consolas", monospace;
      font-size: 13px;
      line-height: 1.6;
      resize: vertical;
      box-sizing: border-box;
    `
    testContainer.appendChild(this.#dslEditor)

    // Add placeholder styling for better readability
    const placeholderStyle = document.createElement('style')
    placeholderStyle.textContent = `
      [data-page-agent-ignore="true"]::placeholder {
        color: rgba(255, 255, 255, 0.4) !important;
      }
    `
    document.head.appendChild(placeholderStyle)

    // Buttons row
    const buttonRow = document.createElement('div')
    buttonRow.style.cssText = 'display: flex; gap: 8px; flex-wrap: wrap;'

    this.#generateButton = this.#createButton('Generate', () => this.#handleGenerate())
    this.#runButton = this.#createButton('Run Test', () => this.#handleRun())
    this.#saveButton = this.#createButton('Save', () => this.#handleSave())
    this.#exportButton = this.#createButton('Export Report', () => this.#handleExport())

    buttonRow.appendChild(this.#generateButton)
    buttonRow.appendChild(this.#runButton)
    buttonRow.appendChild(this.#saveButton)
    buttonRow.appendChild(this.#exportButton)
    testContainer.appendChild(buttonRow)

    // Saved tests dropdown
    if (this.#savedTests.length > 0) {
      const selectWrapper = document.createElement('div')
      selectWrapper.style.cssText = 'display: flex; gap: 8px; align-items: center;'

      const selectLabel = document.createElement('span')
      selectLabel.textContent = 'Saved:'
      selectLabel.style.cssText = 'color: rgba(255,255,255,0.7); font-size: 12px;'
      selectWrapper.appendChild(selectLabel)

      const select = document.createElement('select')
      select.setAttribute('data-page-agent-ignore', 'true')
      select.style.cssText = `
        flex: 1;
        background: rgba(0,0,0,0.3);
        color: #e0e0e0;
        border: 1px solid rgba(255,255,255,0.1);
        border-radius: 6px;
        padding: 4px 8px;
        font-size: 12px;
      `
      for (const test of this.#savedTests) {
        const option = document.createElement('option')
        option.value = test.dsl
        option.textContent = test.name
        select.appendChild(option)
      }
      select.addEventListener('change', () => {
        if (this.#dslEditor) this.#dslEditor.value = select.value
      })
      selectWrapper.appendChild(select)
      testContainer.appendChild(selectWrapper)
    }

    // Result container
    this.#resultContainer = document.createElement('div')
    this.#resultContainer.setAttribute('data-page-agent-ignore', 'true')
    this.#resultContainer.style.cssText = 'min-height: 0;'
    testContainer.appendChild(this.#resultContainer)

    // Insert test container before input section
    this.wrapper.insertBefore(testContainer, inputSection)
  }

  #createButton(text: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button')
    button.setAttribute('data-page-agent-ignore', 'true')
    button.textContent = text
    button.style.cssText = `
      padding: 6px 14px;
      background: rgba(59, 130, 246, 0.8);
      color: white;
      border: none;
      border-radius: 6px;
      font-size: 12px;
      cursor: pointer;
      transition: background 0.2s;
    `
    button.addEventListener('mouseenter', () => {
      button.style.background = 'rgba(59, 130, 246, 1)'
    })
    button.addEventListener('mouseleave', () => {
      button.style.background = 'rgba(59, 130, 246, 0.8)'
    })
    button.addEventListener('click', (e) => {
      e.stopPropagation()
      onClick()
    })
    return button
  }

  // ========== Actions ==========

  async #handleGenerate(): Promise<void> {
    if (!this.#dslEditor || !this.#config.onGenerateDSL) return

    // Get description from the DSL editor or use the panel input
    const description = this.#dslEditor.value.trim()
    if (!description) {
      this.#showMessage('Enter a test description first')
      return
    }

    this.#generateButton!.textContent = 'Generating...'
    this.#generateButton!.disabled = true

    try {
      const dsl = await this.#config.onGenerateDSL(description)
      this.#dslEditor.value = dsl
    } catch (error) {
      this.#showMessage(`Generation failed: ${(error as Error).message}`)
    } finally {
      this.#generateButton!.textContent = 'Generate'
      this.#generateButton!.disabled = false
    }
  }

  async #handleRun(): Promise<void> {
    if (!this.#dslEditor || !this.#config.onRunTest) return

    const dsl = this.#dslEditor.value.trim()
    if (!dsl) {
      this.#showMessage('Please enter or generate a test DSL first')
      return
    }

    // Validate DSL
    const parseResult = parseTestSpec(dsl)
    if (!parseResult.success) {
      this.#showMessage(`DSL parse error: ${parseResult.errors?.join(', ')}`)
      return
    }

    this.#runButton!.textContent = 'Running...'
    this.#runButton!.disabled = true
    this.#resultContainer!.innerHTML =
      '<div style="color: rgba(59,130,246,0.8);">Running tests...</div>'

    try {
      const report = await this.#config.onRunTest(dsl)
      this.#currentReport = report
      this.#renderReport(report)
    } catch (error) {
      this.#showMessage(`Test failed: ${(error as Error).message}`)
    } finally {
      this.#runButton!.textContent = 'Run Test'
      this.#runButton!.disabled = false
    }
  }

  #handleSave(): void {
    if (!this.#dslEditor) return

    const dsl = this.#dslEditor.value.trim()
    if (!dsl) return

    const parseResult = parseTestSpec(dsl)
    if (!parseResult.success || !parseResult.spec) return

    const name = parseResult.spec.tasks.map((t) => t.name).join(' / ') || 'Untitled Test'

    // Save to localStorage
    const saved = this.#getSavedTests()
    saved.push({ name, dsl })
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved))

    if (this.#config.onSaveTest) {
      this.#config.onSaveTest(name, dsl)
    }

    this.#showMessage(`Saved: ${name}`)
  }

  #handleExport(): void {
    if (!this.#currentReport) {
      this.#showMessage('No report to export. Run a test first.')
      return
    }

    const json = JSON.stringify(this.#currentReport, null, 2)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)

    const a = document.createElement('a')
    a.href = url
    a.download = `test-report-${Date.now()}.json`
    a.click()

    URL.revokeObjectURL(url)
  }

  // ========== Report Rendering ==========

  #renderReport(report: TestReport): void {
    if (!this.#resultContainer) return

    const { summary } = report
    const passRate = summary.total > 0 ? Math.round((summary.passed / summary.total) * 100) : 0

    // Determine status based on pass rate
    let statusClass: 'passed' | 'warning' | 'failed' = 'failed'
    let statusIcon = '❌'
    if (passRate === 100) {
      statusClass = 'passed'
      statusIcon = '✅'
    } else if (passRate >= 50) {
      statusClass = 'warning'
      statusIcon = '⚠️'
    }

    // Clear container
    this.#resultContainer.innerHTML = ''

    // 1. Summary Card
    const summaryCard = document.createElement('div')
    summaryCard.className = `${testStyles.summaryCard} ${testStyles[statusClass]}`
    summaryCard.innerHTML = `
      <div class="${testStyles.summaryContent}">
        <span class="${testStyles.statusIcon}">${statusIcon}</span>
        <span>${passRate}% Passed</span>
      </div>
      <div class="${testStyles.summaryMeta}">
        ${summary.passed} passed / ${summary.failed} failed / ${summary.skipped} skipped · ${report.totalDuration}ms total
      </div>
    `
    this.#resultContainer.appendChild(summaryCard)

    // 2. Task Cards with Steps
    for (const task of report.tasks) {
      const taskCard = document.createElement('div')
      const taskStatusClass = task.status === 'passed' ? 'passed' : 'failed'

      taskCard.className = `${testStyles.taskCard} ${testStyles[taskStatusClass]}`

      // Task header
      const taskHeader = document.createElement('div')
      taskHeader.className = testStyles.taskContent
      taskHeader.innerHTML = `
        <span class="${testStyles.statusIcon}">🎯</span>
        <span>${this.#escapeHtml(task.name)}</span>
      `
      taskCard.appendChild(taskHeader)

      // Steps list
      const stepsList = document.createElement('div')
      stepsList.className = testStyles.stepsList

      for (const step of task.steps) {
        const stepItem = document.createElement('div')
        const stepStatusClass =
          step.status === 'passed' ? 'passed' : step.status === 'skipped' ? 'skipped' : 'failed'

        // Add highlight for assertion steps
        const isAssertion = step.instruction.toUpperCase().startsWith('ASSERT')
        const highlightClass = isAssertion ? ` ${testStyles.highlight}` : ''

        stepItem.className = `${testStyles.stepItem}${highlightClass} ${testStyles[stepStatusClass]}`

        const stepIcon = step.status === 'passed' ? '✓' : step.status === 'skipped' ? '⊘' : '✗'

        // Step header (instruction + meta)
        const stepHeader = document.createElement('div')
        stepHeader.className = testStyles.stepHeader
        stepHeader.innerHTML = `
          <div class="${testStyles.stepContent}">
            <span class="${testStyles.statusIcon}">${stepIcon}</span>
            <span class="${testStyles.stepInstruction}">${this.#escapeHtml(step.instruction)}</span>
          </div>
          <div class="${testStyles.stepMeta}">Step ${task.steps.indexOf(step) + 1} · ${step.duration}ms</div>
        `
        stepItem.appendChild(stepHeader)

        // Step detail (error only)
        if (step.error) {
          const stepDetail = document.createElement('div')
          stepDetail.className = testStyles.stepDetail
          stepDetail.innerHTML = `
            <div class="${testStyles.errorDetail}">❌ ${this.#escapeHtml(step.error)}</div>
          `
          stepItem.appendChild(stepDetail)
        } else if (step.instruction.includes('ASSERT') || isAssertion) {
          // For assertions, show success message
          const stepDetail = document.createElement('div')
          stepDetail.className = testStyles.stepDetail
          stepDetail.innerHTML = `
            <div class="${testStyles.toolResult}" style="color: rgba(34, 197, 94, 0.8);">✅ Assertion passed</div>
          `
          stepItem.appendChild(stepDetail)
        }

        stepsList.appendChild(stepItem)
      }

      taskCard.appendChild(stepsList)
      this.#resultContainer.appendChild(taskCard)
    }

    // 3. Extracted Data (if any)
    if (Object.keys(report.data).length > 0) {
      const dataCard = document.createElement('div')
      dataCard.className = testStyles.taskCard
      dataCard.innerHTML = `
        <div class="${testStyles.taskContent}" style="font-size: 11px; color: rgba(255,255,255,0.5);">
          📊 Extracted Data
        </div>
        <pre style="color: rgba(255,255,255,0.7); margin: 6px 0 0 0; white-space: pre-wrap; font-size: 10px; padding: 8px; background: rgba(0,0,0,0.3); border-radius: 4px;">${this.#escapeHtml(JSON.stringify(report.data, null, 2))}</pre>
      `
      this.#resultContainer.appendChild(dataCard)
    }
  }

  #showMessage(message: string): void {
    if (!this.#resultContainer) return
    this.#resultContainer.innerHTML = `<div style="padding: 8px; color: rgba(255,255,255,0.6); font-size: 12px;">${this.#escapeHtml(message)}</div>`
  }

  #escapeHtml(str: string): string {
    const div = document.createElement('div')
    div.textContent = str
    return div.innerHTML
  }

  // ========== Persistence ==========

  #getSavedTests(): { name: string; dsl: string }[] {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    } catch {
      return []
    }
  }

  #loadSavedTests(): void {
    this.#savedTests = this.#getSavedTests()
  }

  override dispose(): void {
    this.#dslEditor = undefined
    this.#runButton = undefined
    this.#generateButton = undefined
    this.#saveButton = undefined
    this.#exportButton = undefined
    this.#resultContainer = undefined
    super.dispose()
  }
}
