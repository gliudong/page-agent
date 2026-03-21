# PageAgent 录制功能技术设计

## Context

为 PageAgent 添加用户操作录制功能，使其能够记录用户在网页上的交互操作（点击、输入、滚动、导航、键盘），并导出为结构化数据用于测试代码生成。

**需求来源**: 参考 Midscene Chrome 扩展的录制实现，为 PageAgent 提供类似的录制能力。

**预期目标**:
- 记录用户交互操作
- 生成可重放的测试数据
- 支持测试代码生成（Playwright/Puppeteer）
- 集成到现有 PageAgent 工作流

## 推荐方案

### 架构设计

采用**独立包架构**，创建 `@page-agent/recorder` 包：

```
packages/recorder/
├── src/
│   ├── ActionRecorder.ts      # 核心录制类
│   ├── types.ts                # 类型定义
│   ├── event-handlers.ts       # 事件处理器
│   ├── event-optimizers.ts     # 事件优化（节流/去重/合并）
│   ├── navigation-monitor.ts   # SPA导航监听
│   ├── exporters.ts            # 导出功能（JSON/Markdown/测试脚本）
│   └── index.ts                # 入口
├── package.json
└── tsconfig.json
```

**优势**:
- ✅ 解耦录制逻辑，可独立使用和测试
- ✅ 符合 monorepo 最佳实践
- ✅ 不影响现有 PageAgentCore 复杂度
- ✅ 便于未来扩展（如独立 npm 包发布）

### 核心组件

#### 1. ActionRecorder 类（核心录制引擎）

**位置**: `packages/recorder/src/ActionRecorder.ts`

**职责**:
- 管理 DOM 事件监听器
- 事件优化和去重
- 导出录制数据

**关键方法**:
```typescript
class ActionRecorder {
  private isRecording = false
  private events: RecordedEvent[] = []
  private optimizers: EventOptimizers

  // 开始录制
  start(): void

  // 停止录制
  stop(): RecordedEvent[]

  // 导出数据
  export(format: 'json' | 'markdown' | 'playwright'): string

  // 获取录制状态
  getStatus(): { isRecording: boolean; eventCount: number }
}
```

**支持的事件类型**:
- `click` - 鼠标点击
- `input` - 文本输入
- `scroll` - 页面/元素滚动
- `navigation` - SPA 路由导航
- `keydown` - 键盘按键

#### 2. 事件优化器

**位置**: `packages/recorder/src/event-optimizers.ts`

**功能**（参考 Midscene 实现）:
- **节流**: Scroll 200ms、Input 300ms
- **去重**: Label 点击触发的重复输入
- **合并**: 同一元素的连续输入

```typescript
class EventOptimizers {
  // 滚动节流 (200ms)
  throttleScroll(event: RecordedEvent): RecordedEvent | null

  // 输入节流 (300ms)
  throttleInput(event: RecordedEvent): RecordedEvent | null

  // 去重 (label 点击)
  deduplicate(event: RecordedEvent, previous: RecordedEvent): boolean

  // 合并输入
  mergeInput(event: RecordedEvent, previous: RecordedEvent): RecordedEvent
}
```

#### 3. SPA 导航监听

**位置**: `packages/recorder/src/navigation-monitor.ts`

**功能**:
- 包装 `history.pushState` 和 `history.replaceState`
- 监听 `popstate` 和 `hashchange` 事件
- 生成 navigation 事件

```typescript
class NavigationMonitor {
  private lastUrl: string

  // 初始化监听
  init(): void

  // 检查导航变化
  checkNavigation(): { navigated: boolean; url: string } | null

  // 清理监听器
  dispose(): void
}
```

#### 4. PageAgent 集成

**位置**: `packages/page-agent/src/PageAgent.ts`

**修改内容**:
```typescript
import { ActionRecorder } from '@page-agent/recorder'

export class PageAgent extends PageAgentCore {
  panel: Panel
  recorder: ActionRecorder  // 新增属性

  constructor(config: PageAgentConfig) {
    // ... 现有代码

    // 初始化录制器
    this.recorder = new ActionRecorder({
      pageController: this.pageController
    })

    // 传递给 Panel
    this.panel = new Panel(this, {
      language: config.language,
      recorder: this.recorder  // 新增参数
    })
  }

  // 新增：便捷方法
  startRecording(): void {
    this.recorder.start()
  }

  stopRecording(): RecordedEvent[] {
    return this.recorder.stop()
  }

  exportRecording(format: ExportFormat): string {
    return this.recorder.export(format)
  }
}
```

#### 5. Panel UI 扩展

**位置**: `packages/ui/src/panel/Panel.ts`

**新增 UI 元素**:
- 录制状态指示器（红色圆点）
- "开始录制" / "停止录制" 按钮
- 事件计数器显示

**修改内容**:
```typescript
export class Panel {
  #recorder?: ActionRecorder  // 新增属性
  #recordingIndicator?: HTMLElement  // 新增元素
  #recordingButton?: HTMLElement     // 新增按钮
  #eventCounter?: HTMLElement        // 新增计数器

  constructor(agent: PanelAgentAdapter, config: PanelConfig = {}) {
    // ... 现有代码
    this.#recorder = config.recorder
    this.#setupRecordingUI()  // 新增方法
  }

  #setupRecordingUI(): void {
    if (!this.#recorder) return

    // 创建录制按钮
    this.#recordingButton = document.createElement('button')
    this.#recordingButton.className = styles.recordingButton
    this.#recordingButton.textContent = this.#i18n.t('ui.panel.startRecording')
    this.#recordingButton.onclick = () => this.#toggleRecording()

    // 添加到 header 的 controls 区域
    const controls = this.wrapper.querySelector(`.${styles.controls}`)!
    controls.insertBefore(this.#recordingButton, controls.firstChild)
  }

  #toggleRecording(): void {
    if (!this.#recorder) return

    const status = this.#recorder.getStatus()
    if (status.isRecording) {
      const events = this.#recorder.stop()
      this.#showExportDialog(events)
      this.#updateRecordingUI(false)
    } else {
      this.#recorder.start()
      this.#updateRecordingUI(true)
    }
  }

  #updateRecordingUI(isRecording: boolean): void {
    if (isRecording) {
      this.#recordingButton.textContent = this.#i18n.t('ui.panel.stopRecording')
      this.#recordingButton.classList.add(styles.recording)
      this.#updateEventCounter()
    } else {
      this.#recordingButton.textContent = this.#i18n.t('ui.panel.startRecording')
      this.#recordingButton.classList.remove(styles.recording)
    }
  }
}
```

### 数据结构

#### RecordedEvent 接口

**位置**: `packages/recorder/src/types.ts`

```typescript
interface RecordedEvent {
  type: 'click' | 'input' | 'scroll' | 'navigation' | 'keydown'
  timestamp: number
  elementInfo?: {
    tagName: string
    id?: string
    className?: string
    textContent?: string
    xpath?: string
    cssSelector?: string
    rect?: { x: number; y: number; width: number; height: number }
  }
  value?: string  // 输入值
  url?: string    // 当前页面 URL
  viewport?: { width: number; height: number }
  metadata?: {
    scrollTarget?: string  // 滚动目标
    scrollAmount?: number  // 滚动量
    key?: string          // 按键
  }
}
```

### 导出格式

#### 1. JSON 格式

```json
{
  "session": {
    "startTime": 1234567890,
    "endTime": 1234567900,
    "url": "https://example.com",
    "eventCount": 5
  },
  "events": [
    {
      "type": "click",
      "timestamp": 1234567891,
      "elementInfo": {
        "tagName": "BUTTON",
        "textContent": "Submit",
        "xpath": "/html/body/button[1]"
      }
    }
  ]
}
```

#### 2. Markdown 格式

```markdown
# User Action Recording

**Start Time**: 2025-01-01 12:00:00
**URL**: https://example.com
**Events**: 5

## Actions

1. **Click** - Button "Submit"
2. **Input** - Text "hello" into input field
3. **Scroll** - Down 1 page
```

#### 3. Playwright 测试脚本

```typescript
import { test, expect } from '@playwright/test'

test('user recording', async ({ page }) => {
  await page.goto('https://example.com')
  await page.click('button:has-text("Submit")')
  await page.fill('input', 'hello')
  await page.evaluate(() => window.scrollBy(0, window.innerHeight))
})
```

## 实现步骤

### Phase 1: 创建录制器包（Week 1）

1. 创建 `packages/recorder/` 目录结构
2. 实现 `ActionRecorder` 核心类
3. 实现基础事件处理器（click, input, scroll）
4. 编写单元测试

### Phase 2: 事件优化与导航（Week 2）

1. 实现事件优化器（节流、去重、合并）
2. 实现 SPA 导航监听
3. 添加键盘事件支持
4. 集成测试

### Phase 3: PageAgent 集成（Week 3）

1. 修改 `PageAgent.ts` 添加录制器
2. 扩展 Panel UI
3. 添加国际化文本
4. 实现 JSON 导出

### Phase 4: 高级功能（Week 4）

1. 实现 Markdown 导出
2. 实现 Playwright 测试脚本生成
3. 添加导出对话框 UI
4. 完善文档和示例

## 关键文件清单

### 新建文件

| 文件路径 | 说明 |
|---------|------|
| `packages/recorder/package.json` | 包配置 |
| `packages/recorder/src/index.ts` | 入口文件 |
| `packages/recorder/src/ActionRecorder.ts` | 核心录制类 |
| `packages/recorder/src/types.ts` | 类型定义 |
| `packages/recorder/src/event-handlers.ts` | 事件处理器 |
| `packages/recorder/src/event-optimizers.ts` | 事件优化器 |
| `packages/recorder/src/navigation-monitor.ts` | 导航监听 |
| `packages/recorder/src/exporters.ts` | 导出功能 |

### 修改文件

| 文件路径 | 修改内容 |
|---------|---------|
| `package.json` | 添加 `packages/recorder` 到 workspaces |
| `packages/page-agent/src/PageAgent.ts` | 添加 recorder 属性和控制方法 |
| `packages/ui/src/panel/Panel.ts` | 添加录制 UI 元素和事件处理 |
| `packages/ui/src/panel/Panel.module.css` | 添加录制按钮样式 |
| `packages/ui/src/i18n/locales.ts` | 添加录制相关翻译 |

## 验证方法

### 1. 单元测试

```bash
cd packages/recorder
npm test
```

测试覆盖:
- ActionRecorder 基本功能
- 事件捕获（各种事件类型）
- 事件优化（节流、去重、合并）
- 导出功能

### 2. 集成测试

在 demo 页面测试:
```bash
npm run dev:demo
```

测试流程:
1. 初始化 PageAgent
2. 点击"开始录制"
3. 执行各种操作（点击、输入、滚动）
4. 点击"停止录制"
5. 验证导出数据
6. 生成测试脚本
7. 回放验证

### 3. 视觉验证

- 录制状态指示器正确显示
- 事件计数器实时更新
- 导出对话框正常工作
- UI 不影响现有功能

### 4. 兼容性测试

- 测试 SPA 应用（React、Vue）
- 测试传统多页应用
- 测试不同浏览器（Chrome、Firefox、Safari）

## 技术参考

### 现有工具和函数

**可复用的 PageController 方法**:
- `pageController.updateTree()` - 更新 DOM 树
- `pageController.getSimplifiedHTML()` - 获取简化 HTML
- `pageController.getPageInfo()` - 获取页面信息

**可复用的 Core 工具**:
- `@page-agent/core/src/utils.ts` - 通用工具函数
- `@page-agent/core/src/tools/` - 工具系统模式

### 参考实现

- Midscene EventRecorder: `/Users/liudong320/workspace/midscene/packages/recorder/src/recorder.ts`
- Midscene 导航监听: `/Users/liudong320/workspace/midscene/apps/chrome-extension/src/scripts/event-recorder-bridge.ts`

## 向后兼容性

✅ **100% 向后兼容**

录制功能是**可选的**，不影响现有代码：
```typescript
// 现有代码继续工作
const agent = new PageAgent(config)

// 录制功能是显式调用的
agent.startRecording()  // 不会自动启动
```

## 未来扩展

1. **截图功能**: 事件前后自动截图
2. **IndexedDB 持久化**: 跨会话保存录制数据
3. **视觉反馈**: Water-flow 动画效果
4. **回放功能**: 在 PageAgent 中回放录制
5. **云端同步**: 录制数据云端存储
6. **AI 优化**: 使用 LLM 优化录制数据
