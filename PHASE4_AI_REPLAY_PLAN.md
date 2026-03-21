# Page Agent 录制重放功能 - Phase 4 智能化增强迭代计划

## Context

基于 Phase 1-3 的完成状态，本次迭代聚焦于**两个核心产品价值**：

1. **智能化意图识别** - 从关键词匹配升级为AI驱动的智能理解
2. **浮窗重放体验** - 从"录制→导出→手动执行"升级为"录制→一键重放"

**当前痛点**：
- ❌ 意图识别基于关键词，准确率有限（~70%），无法理解复杂场景
- ❌ 重放功能隐藏在导出后，用户需要在其他工具中执行，体验割裂
- ✅ 核心录制重放引擎完整（ActionRecorder、ReplayEngine、SelectorGenerator）
- ✅ UI基础完善（RecordingPanel）

**产品目标**：打造**智能录制 + 一键重放**的闭环体验

---

## 核心产品价值

### 价值1：智能理解用户意图
**现状**：基于关键词匹配（login、search等）
**目标**：AI驱动的意图理解，支持复杂场景

**用户价值**：
- 自动生成语义化任务名称（如"登录系统"、"搜索商品"）
- 识别任务参数（如搜索关键词、表单数据）
- 提供任务复用建议

### 价值2：浮窗一键重放
**现状**：录制→导出→在其他工具执行
**目标**：浮窗直接重放，实时反馈

**用户价值**：
- 无缝体验：录制后立即重放
- 实时反馈：看到执行进度和结果
- 快速验证：确认录制是否正确

---

## Phase 4.1: 智能意图识别增强（2周）

### 目标
将意图识别准确率从 ~70% 提升至 ~90%，支持复杂场景理解

### Week 1: 基于LLM的意图识别

#### 1.1 LLM驱动的意图识别器
**文件**：`packages/recorder/src/AIIntentRecognizer.ts`（新建）

**核心功能**：
```typescript
class AIIntentRecognizer {
  // 使用LLM分析事件序列
  async recognizeWithAI(events: RecordedEvent[]): Promise<IntentLabel>

  // 生成语义化任务名称
  async generateTaskName(events: RecordedEvent[]): Promise<string>

  // 提取任务参数
  async extractParameters(events: RecordedEvent[]): Promise<TaskParameters>
}
```

**实现要点**：
- 复用现有 `@page-agent/llms` 包
- 设计专门的prompt模板
- 支持中英文意图识别
- 降级策略：LLM失败时使用关键词匹配

**Prompt设计**：
```
你是一个用户意图分析专家。请分析以下用户操作序列：

操作列表：
1. Click on input "用户名"
2. Input "admin"
3. Click on input "密码"
4. Input "******"
5. Click on button "登录"

请返回JSON格式：
{
  "intent": "login",
  "taskName": "登录系统",
  "confidence": 0.95,
  "parameters": {
    "username": "admin"
  },
  "description": "用户使用用户名和密码登录系统"
}
```

#### 1.2 增强的意图类型
**文件**：`packages/recorder/src/types.ts`（修改）

**新增意图类型**：
```typescript
export type IntentType =
  | 'login'           // 登录
  | 'search'          // 搜索
  | 'fill_form'       // 填写表单
  | 'navigate'        // 导航
  | 'data_entry'      // 数据录入
  | 'batch_operation' // 批量操作
  | 'verification'    // 验证操作（如验证码）
  | 'download'        // 下载文件
  | 'upload'          // 上传文件
  | 'other'           // 其他
```

#### 1.3 任务参数提取
**文件**：`packages/recorder/src/TaskParameters.ts`（新建）

**功能**：
- 从事件中提取有意义的参数
- 识别敏感信息（密码、token）并脱敏
- 生成参数模板供复用

**示例**：
```typescript
// 登录任务
{
  taskType: 'login',
  parameters: {
    username: 'admin',
    password: '***'  // 脱敏
  },
  template: {
    username: '{username}',
    password: '{password}'
  }
}

// 搜索任务
{
  taskType: 'search',
  parameters: {
    keyword: 'iPhone 15',
    category: 'electronics'
  },
  template: {
    keyword: '{keyword}',
    category: '{category}'
  }
}
```

### Week 2: 意图识别UI展示

#### 2.1 任务卡片UI
**文件**：`packages/page-agent/src/TaskCard.ts`（新建）

**UI设计**：
```
┌─────────────────────────────────────┐
│ 📋 登录系统          置信度: 95%    │
│                                     │
│ 📊 5个操作 | 预计耗时: ~3秒        │
│                                     │
│ 📝 参数:                            │
│   用户名: admin                     │
│   密码: ***                        │
│                                     │
│ [▶ 立即重放] [📤 导出] [✏ 编辑]    │
└─────────────────────────────────────┘
```

#### 2.2 任务历史列表
**文件**：`packages/page-agent/src/TaskHistory.ts`（新建）

**功能**：
- 展示所有录制的任务
- 按时间倒序排列
- 支持搜索和筛选
- 快速重放入口

**UI布局**：
```
┌─────────────────────────────────────┐
│ 📼 任务历史                         │
├─────────────────────────────────────┤
│ 📋 登录系统          2分钟前        │
│    [▶ 重放] [📤 导出] [✏ 编辑]    │
├─────────────────────────────────────┤
│ 🔍 搜索商品          5分钟前        │
│    [▶ 重放] [📤 导出] [✏ 编辑]    │
├─────────────────────────────────────┤
│ 📝 填写表单          10分钟前       │
│    [▶ 重放] [📤 导出] [✏ 编辑]    │
└─────────────────────────────────────┘
```

#### 2.3 RecordingPanel集成
**文件**：`packages/page-agent/src/RecordingPanel.ts`（修改）

**修改内容**：
- 停止录制后显示任务卡片（而非导出对话框）
- 添加"任务历史"标签页
- 集成AI意图识别

**交互流程**：
```
1. 用户点击"停止录制"
   ↓
2. 显示loading状态（AI分析中...）
   ↓
3. 显示任务卡片（包含意图识别结果）
   ↓
4. 用户可选择：
   - 立即重放
   - 查看详情
   - 导出
   - 编辑
```

---

## Phase 4.2: 浮窗重放体验（2周）

### 目标
实现无缝的录制-重放闭环，在浮窗中直接执行重放并提供实时反馈

### Week 3: 重放UI实现

#### 3.1 重放控制面板
**文件**：`packages/page-agent/src/ReplayPanel.ts`（新建）

**UI设计**：
```
┌─────────────────────────────────────┐
│ ▶ 正在重放: 登录系统                │
├─────────────────────────────────────┤
│ 进度: ████████░░ 80% (4/5)          │
│                                     │
│ 当前操作:                           │
│ ✓ 点击用户名输入框                  │
│ ✓ 输入: admin                       │
│ ✓ 点击密码输入框                    │
│ ✓ 输入: ***                         │
│ → 点击登录按钮                      │
│ ○ 等待跳转                          │
│                                     │
│ [⏸ 暂停] [⏹ 停止]                  │
└─────────────────────────────────────┘
```

**状态指示**：
- ✅ 成功（绿色）
- → 进行中（蓝色动画）
- ❌ 失败（红色）
- ⏸ 等待中（黄色）

#### 3.2 实时元素高亮
**文件**：`packages/recorder/src/ReplayVisualizer.ts`（新建）

**功能**：
- 重放时高亮当前操作的元素
- 显示操作类型图标（👆点击、⌨️输入、📜滚动）
- 平滑的动画过渡

**视觉效果**：
```typescript
// 高亮样式
{
  border: '3px solid #3b82f6',
  borderRadius: '4px',
  boxShadow: '0 0 20px rgba(59, 130, 246, 0.5)',
  animation: 'pulse 1s infinite'
}

// 操作标签
const badge = document.createElement('div')
badge.className = 'replay-action-badge'
badge.innerHTML = '👆 点击'
```

#### 3.3 重放进度指示
**文件**：`packages/page-agent/src/ReplayProgress.ts`（新建）

**功能**：
- 显示总体进度（X/Y）
- 显示当前耗时
- 预估剩余时间
- 实时速度控制

**实现要点**：
```typescript
interface ReplayProgress {
  totalEvents: number
  completedEvents: number
  currentEventIndex: number
  elapsedTime: number  // ms
  estimatedTimeRemaining: number  // ms
  speedMultiplier: number  // 1x, 2x, 0.5x
}
```

### Week 4: 重放控制与反馈

#### 4.1 播放控制
**文件**：`packages/page-agent/src/ReplayControls.ts`（新建）

**控制功能**：
- 播放/暂停
- 停止
- 速度调节（0.5x, 1x, 2x）
- 单步执行
- 跳过当前事件

**键盘快捷键**：
- `Space`: 播放/暂停
- `Esc`: 停止
- `→`: 下一步
- `←`: 上一步
- `↑/↓`: 调节速度

#### 4.2 错误处理与恢复
**文件**：`packages/page-agent/src/ReplayErrorHandler.ts`（新建）

**UI设计**：
```
┌─────────────────────────────────────┐
│ ⚠️ 重放失败                         │
├─────────────────────────────────────┤
│ 失败步骤: 点击登录按钮              │
│                                     │
│ 可能的原因:                         │
│ • 元素未找到                        │
│ • 页面尚未加载完成                  │
│ • 元素被遮挡                        │
│                                     │
│ [🔄 重试] [⏭ 跳过] [✏ 编辑选择器] │
└─────────────────────────────────────┘
```

**恢复策略**：
1. **自动重试**：使用下一个选择器策略
2. **手动重试**：用户点击重试按钮
3. **跳过**：跳过当前事件继续执行
4. **编辑**：允许用户手动修正选择器

#### 4.3 重放结果报告
**文件**：`packages/page-agent/src/ReplayReport.ts`（新建）

**成功报告**：
```
┌─────────────────────────────────────┐
│ ✅ 重放成功                         │
├─────────────────────────────────────┤
│ 总耗时: 3.2秒                       │
│ 成功率: 100% (5/5)                  │
│ 重试次数: 0                         │
│                                     │
│ 📊 详情:                            │
│ ✓ 点击用户名输入框    (0.5s)       │
│ ✓ 输入: admin           (0.3s)     │
│ ✓ 点击密码输入框      (0.5s)       │
│ ✓ 输入: ***             (0.3s)     │
│ ✓ 点击登录按钮        (1.6s)       │
│                                     │
│ [🔄 再次重放] [💾 保存为任务]      │
└─────────────────────────────────────┘
```

**失败报告**：
```
┌─────────────────────────────────────┐
│ ⚠️ 重放部分成功                     │
├─────────────────────────────────────┤
│ 成功率: 80% (4/5)                   │
│ 失败步骤: 1                         │
│                                     │
│ ❌ 点击登录按钮                     │
│    原因: 元素未找到                 │
│    尝试: 3次                        │
│                                     │
│ [🔧 修复] [📊 查看日志] [⏭ 跳过] │
└─────────────────────────────────────┘
```

---

## 关键文件清单

### Phase 4.1: 智能意图识别
| 文件路径 | 操作 | 说明 |
|---------|------|------|
| `packages/recorder/src/AIIntentRecognizer.ts` | 新建 | LLM驱动的意图识别 |
| `packages/recorder/src/TaskParameters.ts` | 新建 | 任务参数提取 |
| `packages/recorder/src/types.ts` | 修改 | 扩展意图类型 |
| `packages/page-agent/src/TaskCard.ts` | 新建 | 任务卡片UI |
| `packages/page-agent/src/TaskHistory.ts` | 新建 | 任务历史列表 |
| `packages/page-agent/src/RecordingPanel.ts` | 修改 | 集成AI识别和任务卡片 |
| `packages/page-agent/src/RecordingPanel.module.css` | 修改 | 添加新样式 |

### Phase 4.2: 浮窗重放体验
| 文件路径 | 操作 | 说明 |
|---------|------|------|
| `packages/page-agent/src/ReplayPanel.ts` | 新建 | 重放控制面板 |
| `packages/recorder/src/ReplayVisualizer.ts` | 新建 | 实时元素高亮 |
| `packages/page-agent/src/ReplayProgress.ts` | 新建 | 重放进度指示 |
| `packages/page-agent/src/ReplayControls.ts` | 新建 | 播放控制 |
| `packages/page-agent/src/ReplayErrorHandler.ts` | 新建 | 错误处理UI |
| `packages/page-agent/src/ReplayReport.ts` | 新建 | 重放结果报告 |
| `packages/page-agent/src/RecordingPanel.ts` | 修改 | 集成重放功能 |
| `packages/page-agent/src/RecordingPanel.module.css` | 修改 | 添加新样式 |

---

## 技术实现要点

### 1. AI意图识别集成

**LLM调用流程**：
```typescript
// RecordingPanel.ts
async #analyzeIntent(events: RecordedEvent[]): Promise<IntentLabel> {
  try {
    // 使用AIIntentRecognizer
    const aiRecognizer = new AIIntentRecognizer({
      llmClient: this.agent.llmClient  // 复用现有LLM客户端
    })

    const intent = await aiRecognizer.recognizeWithAI(events)

    // 生成任务名称
    const taskName = await aiRecognizer.generateTaskName(events)

    // 提取参数
    const parameters = await aiRecognizer.extractParameters(events)

    return { ...intent, taskName, parameters }
  } catch (error) {
    // 降级到关键词匹配
    return this.fallbackRecognizer.analyzeEvents(events)
  }
}
```

**Prompt优化**：
- 使用few-shot learning提供示例
- 明确输出格式要求
- 添加中英文支持
- 处理敏感信息脱敏

### 2. 实时重放反馈

**ReplayEngine扩展**：
```typescript
// 扩展ReplayEngine支持进度回调
interface ReplayConfig {
  onEventStart?: (event: RecordedEvent, index: number) => void
  onEventComplete?: (result: EventExecutionResult) => void
  onEventFailed?: (error: Error, event: RecordedEvent) => void
  onProgress?: (progress: ReplayProgress) => void
}

// UI订阅进度更新
const replayEngine = new ReplayEngine({
  onEventStart: (event, index) => {
    replayPanel.showCurrentEvent(event, index)
    visualizer.highlightElement(event.elementInfo)
  },
  onEventComplete: (result) => {
    replayPanel.markEventComplete(result.event, result.success)
  },
  onProgress: (progress) => {
    replayPanel.updateProgress(progress)
  }
})
```

**元素高亮实现**：
```typescript
class ReplayVisualizer {
  highlightElement(elementInfo: ElementInfo, action: string) {
    // 查找元素
    const element = document.querySelector(elementInfo.cssSelector)

    if (element) {
      // 创建高亮框
      const highlight = this.createHighlightBox(element, action)

      // 添加到页面
      document.body.appendChild(highlight)

      // 自动清理
      setTimeout(() => highlight.remove(), 2000)
    }
  }

  createHighlightBox(element: HTMLElement, action: string) {
    const rect = element.getBoundingClientRect()
    const box = document.createElement('div')

    box.className = 'replay-highlight'
    box.style.cssText = `
      position: fixed;
      left: ${rect.left}px;
      top: ${rect.top}px;
      width: ${rect.width}px;
      height: ${rect.height}px;
      border: 3px solid #3b82f6;
      border-radius: 4px;
      box-shadow: 0 0 20px rgba(59, 130, 246, 0.5);
      pointer-events: none;
      z-index: 999999;
      animation: replay-pulse 1s infinite;
    `

    // 添加操作标签
    const badge = document.createElement('div')
    badge.className = 'replay-action-badge'
    badge.innerHTML = this.getActionIcon(action)
    box.appendChild(badge)

    return box
  }
}
```

### 3. 错误恢复机制

**多层级恢复**：
```typescript
class ReplayErrorHandler {
  async handleError(error: Error, event: RecordedEvent) {
    // 分析错误类型
    const errorType = this.classifyError(error)

    switch (errorType) {
      case 'ELEMENT_NOT_FOUND':
        // 1. 尝试其他选择器策略
        const fallbackResult = await this.tryFallbackSelectors(event)
        if (fallbackResult.success) return fallbackResult

        // 2. 使用语义匹配
        const semanticResult = await this.trySemanticMatch(event)
        if (semanticResult.success) return semanticResult

        // 3. 显示手动修复UI
        return this.showManualFixUI(event)

      case 'ELEMENT_NOT_CLICKABLE':
        // 1. 滚动到元素
        await this.scrollToElement(event)
        // 2. 尝试JavaScript点击
        return this.tryJavaScriptClick(event)

      case 'TIMEOUT':
        // 增加等待时间后重试
        return this.retryWithLongerTimeout(event)

      default:
        return this.showGenericError(error, event)
    }
  }
}
```

---

## 验证方法

### Phase 4.1 验证
1. **意图识别准确率**
   - 测试100个真实录制场景
   - 目标准确率: 90%+
   - 对比关键词匹配（~70%）

2. **任务名称生成质量**
   - 人工评估50个生成的任务名称
   - 目标: 80%+的名称语义准确

3. **参数提取准确性**
   - 测试各种表单类型
   - 目标: 敏感信息100%脱敏

### Phase 4.2 验证
1. **重放用户体验**
   - 新手用户完成录制-重放流程
   - 目标: 95%+用户能独立完成

2. **实时反馈流畅性**
   - 测试重放50个事件
   - 目标: 无卡顿，UI更新及时

3. **错误恢复有效性**
   - 模拟各种失败场景
   - 目标: 70%+的失败可自动恢复

---

## 成功标准

### Phase 4.1: 智能意图识别
- ✅ 意图识别准确率 ≥ 90%
- ✅ 任务名称生成质量 ≥ 80%
- ✅ 参数提取准确率 ≥ 95%
- ✅ LLM响应时间 < 3秒

### Phase 4.2: 浮窗重放体验
- ✅ 录制-重放闭环完成率 100%
- ✅ 用户满意度 ≥ 90%
- ✅ 重放成功率（无UI改动）100%
- ✅ 错误恢复成功率 ≥ 70%

---

## 预期成果

完成 Phase 4 后，Page Agent 录制重放功能将达到：

### 产品价值
1. **智能理解**：自动识别用户意图，无需手动命名
2. **一键重放**：录制后立即在浮窗重放，无需切换工具
3. **实时反馈**：清晰看到执行进度和结果
4. **错误恢复**：智能处理失败，提供修复建议

### 用户体验
- 录制 → 识别意图 → 确认 → 一键重放
- 全程在浮窗完成，体验流畅
- 适合非技术用户使用

### 技术指标
- 意图识别准确率: 90%+ (vs 70%)
- 录制-重放闭环时间: < 10秒
- 重放成功率: 100% (无UI改动)

这将是一个**智能、易用、高效**的录制重放解决方案！

---

**文档版本**: v1.0
**创建时间**: 2026-03-21
**预计周期**: 4周
**状态**: 待评审
