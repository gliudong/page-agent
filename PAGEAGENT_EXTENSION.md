# PageAgent Extension Guide

How to extend `PageAgent` with custom Panel functionality.

## Base Pattern

```typescript
import { type AgentConfig, PageAgentCore } from '@page-agent/core'
import { PageController, type PageControllerConfig } from '@page-agent/page-controller'
import { Panel } from '@page-agent/ui'

export * from '@page-agent/core'

export type PageAgentConfig = AgentConfig & PageControllerConfig

export class PageAgent extends PageAgentCore {
    panel: Panel

    constructor(config: PageAgentConfig) {
        const pageController = new PageController({
            ...config,
            enableMask: config.enableMask ?? true,
        })

        super({ ...config, pageController })

        this.panel = new Panel(this, {
            language: config.language,
        })
    }
}
```

---

## 1. Override Panel in Subclass (Simple)

Directly replace the panel in your subclass:

```typescript
import { PageAgent } from 'page-agent'
import { Panel } from '@page-agent/ui'

class MyPageAgent extends PageAgent {
  declare panel: MyCustomPanel  // Override type

  constructor(config: PageAgentConfig) {
    super(config)
    // Replace with custom panel
    this.panel.dispose()  // Remove original
    this.panel = new MyCustomPanel(this, config)
  }
}
```

---

## 2. Extend Panel Class (Recommended)

Create a custom panel that extends the base Panel:

```typescript
import { Panel, type PanelConfig, type PanelAgentAdapter } from '@page-agent/ui'

interface MyPanelConfig extends PanelConfig {
  showDebugInfo?: boolean
  customTheme?: 'dark' | 'light'
}

class MyCustomPanel extends Panel {
  #debugInfo: HTMLElement
  #config: MyPanelConfig

  constructor(agent: PanelAgentAdapter, config: MyPanelConfig = {}) {
    super(agent, config)
    this.#config = config
    this.#debugInfo = this.#createDebugInfo()

    if (config.showDebugInfo) {
      this.wrapper.appendChild(this.#debugInfo)
    }
  }

  #createDebugInfo(): HTMLElement {
    const div = document.createElement('div')
    div.className = 'my-debug-panel'
    div.textContent = 'Debug Mode ON'
    return div
  }

  // Add new methods
  showMetrics(metrics: { steps: number; duration: number }): void {
    this.#debugInfo.textContent = `Steps: ${metrics.steps}, Time: ${metrics.duration}ms`
  }
}
```

---

## 3. Panel Config Extension (Minimal)

Use existing config options for simple customizations:

```typescript
const agent = new PageAgent({
  language: 'zh-CN',
  promptForNextTask: false,  // Don't ask for next task after completion
})
```

---

## 4. Composition Pattern (Most Flexible)

Add separate UI components alongside the main panel:

```typescript
class PageAgentWithExtras extends PageAgent {
  #sidePanel: SidePanel
  #toolbar: Toolbar

  constructor(config: PageAgentConfig) {
    super(config)

    // Add extra UI components alongside the main panel
    this.#sidePanel = new SidePanel(this.panel.wrapper)
    this.#toolbar = new Toolbar(this.panel.wrapper)
  }

  // Expose custom methods
  showSidePanel(content: string) {
    this.#sidePanel.show(content)
  }
}
```

---

## 5. Hook into Panel Events (Non-invasive)

Add behavior without subclassing:

```typescript
const agent = new PageAgent(config)

// Listen to panel DOM events
agent.panel.wrapper.addEventListener('click', (e) => {
  if (e.target.closest('.my-custom-button')) {
    handleCustomClick()
  }
})

// Or extend via prototype (quick prototype)
Object.assign(agent.panel, {
  myCustomMethod: () => console.log('Custom behavior')
})
```

---

## Comparison Table

| Approach | Use Case | Complexity |
|----------|----------|------------|
| **Extend Panel class** | Adding new UI elements or methods | Medium |
| **Override in subclass** | Completely replacing panel behavior | Low |
| **Composition** | Adding separate UI components alongside panel | Medium |
| **Config extension** | Simple boolean/string options | Low |
| **Event hooks** | Quick additions without subclassing | Low |

---

## Recommendation

**Best for most cases**: Extend Panel class (#2) — preserves all existing functionality while adding your own in a clean, maintainable way.

**Best for rapid prototyping**: Event hooks (#5) — no subclassing needed.

**Best for major UI changes**: Override in subclass (#1) — full control over panel replacement.
