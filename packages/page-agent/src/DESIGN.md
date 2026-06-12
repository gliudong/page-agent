# PageAgent Design System

> 基于 Warp Terminal 设计系统定制，融合 Linear 组件规范与 Raycast 交互模式。
> 视觉方向：Tech Utility — Refined Dark · Dev-Native · Operational Clarity

---

## 设计系统推荐

| 方案 | 设计系统 | 匹配度 | 特征 | 适合原因 |
|------|---------|--------|------|---------|
| A | **Warp** | ★★★★★ | 终端原生美学、深色表面分层、操作状态指示器、命令行级精确度 | 浏览器自动化配置器与终端工具共享核心 DNA：操作序列可视化、状态流转、深色密集信息层。Warp 的表面层级系统（canvas → surface → elevated）直接映射顶栏/编辑器/底栏三段布局 |
| B | **Linear** | ★★★★☆ | 极简暗色 UI、冷蓝强调色、精准组件层级、键盘优先交互 | Linear 的按钮三态系统（default → hover → active）和状态指示器规范可直接复用于 Run 按钮的 loading/success/error 转换。但项目气质偏项目管理，缺少编辑器级细度 |
| C | **Raycast** | ★★★☆☆ | 聚焦式紧凑 UI、键盘驱动、指令面板交互模式 | Raycast 的顶栏操作模式和紧凑按钮组适合工具栏设计，但缺乏编辑器场景的深度支持（行号、语法高亮、折叠） |

**最终选择：以 Warp 为主系统，融合 Linear 的组件状态规范和 Raycast 的工具栏交互模式。**

---

## 1. Visual Theme

**Philosophy**: Function over form — 每一个像素都服务于操作可读性和执行确定性，像精密仪表盘一样传达状态，像终端一样响应指令。

**Direction**: Refined Dark, Dev-Native, Operational Clarity

**Personality**: Precise, Confident, Efficient, Professional

**Reference**: Warp Terminal (表面分层) + Linear (组件规范) + GitHub Dark (编辑器色彩)

**Visual DNA**:
- 深色画布上通过微妙的亮度梯度（5-8% 递增）区分表面层级，而非依赖边框或阴影
- 冷蓝 (#58a6ff) 作为唯一强调色，建立"可操作"视觉锚点
- 等宽字体是信息的主角，UI 字体是沉默的配角
- 状态色严格语义化：绿 = 就绪/成功、黄/琥珀 = 运行中、红 = 错误/中断

---

## 2. Color Palette

### 2.1 Surface System (表面层级)

深色主题的核心是通过亮度梯度区分层级，而非边框。5 层表面由暗到明：

| Token | HEX | OKLCh | L* delta | Usage |
|-------|-----|-------|----------|-------|
| `--color-canvas` | #0d1117 | oklch(18% 0.02 260) | — | 最底层：页面背景、容器外壳 |
| `--color-surface` | #161b22 | oklch(22% 0.02 260) | +4% | 基础层：编辑区背景、卡片底色 |
| `--color-surface-raised` | #1c2128 | oklch(24% 0.02 260) | +2% | 浮起层：输入框背景、下拉菜单、工具提示 |
| `--color-surface-overlay` | #21262d | oklch(27% 0.02 255) | +3% | 覆盖层：模态框背景、浮层面板 |
| `--color-surface-inset` | #0a0e14 | oklch(14% 0.02 260) | -4% | 内凹层：代码行当前行高亮底色、嵌套代码块 |

### 2.2 Primary (强调色)

| Token | HEX | OKLCh | Usage |
|-------|-----|-------|-------|
| `--color-primary` | #58a6ff | oklch(70% 0.15 250) | CTA 按钮、链接、活跃状态、焦点环 |
| `--color-primary-hover` | #79c0ff | oklch(76% 0.13 250) | Hover 状态 |
| `--color-primary-pressed` | #388bfd | oklch(62% 0.17 250) | Active/Pressed 状态 |
| `--color-primary-muted` | rgba(56, 139, 253, 0.15) | — | 微妙强调：选中背景、标记高亮 |
| `--color-primary-subtle` | rgba(56, 139, 253, 0.08) | — | 极微妙：行号当前行背景 |

### 2.3 Text (文字层级)

| Token | HEX | Usage | 对比度 (vs surface) |
|-------|-----|-------|---------------------|
| `--color-text-primary` | #e6edf3 | 标题、正文、重要信息 | 12.8:1 AAA |
| `--color-text-secondary` | #8b949e | 副标题、描述、辅助信息 | 5.7:1 AA |
| `--color-text-tertiary` | #6e7681 | 占位符、禁用文字、注释 | 3.8:1 AA Large |
| `--color-text-inverse` | #0d1117 | 反色文字（用于主色背景上） | — |
| `--color-text-link` | #58a6ff | 超链接、可点击文字 | 6.2:1 AA |

### 2.4 Border (边框)

| Token | HEX | Usage |
|-------|-----|-------|
| `--color-border-default` | #30363d | 默认边框、分隔线 |
| `--color-border-muted` | #21262d | 微妙分隔、内部分区 |
| `--color-border-emphasis` | #484f58 | 强调边框、活跃标签 |

### 2.5 Semantic (语义色)

| Token | HEX | OKLCh | Usage | Context |
|-------|-----|-------|-------|---------|
| `--color-success` | #3fb950 | oklch(72% 0.19 145) | 就绪状态、运行成功、通过 | 状态指示器、成功提示 |
| `--color-success-muted` | rgba(63, 185, 80, 0.15) | — | 成功背景色 | 事件列表成功行 |
| `--color-warning` | #d29922 | oklch(72% 0.14 85) | 运行中、等待中、需注意 | 运行状态指示 |
| `--color-warning-muted` | rgba(210, 153, 34, 0.15) | — | 警告背景色 | 运行中事件行 |
| `--color-danger` | #f85149 | oklch(65% 0.22 25) | 错误、失败、中断、破坏性操作 | 错误提示、失败状态 |
| `--color-danger-muted` | rgba(248, 81, 73, 0.15) | — | 错误背景色 | 失败事件行 |
| `--color-info` | #58a6ff | oklch(70% 0.15 250) | 信息提示 | 同 Primary |

### 2.6 Syntax Highlighting (语法高亮色)

编辑器内 YAML/代码语法着色，基于 GitHub Dark 主题调优：

| Token | HEX | Usage |
|-------|-----|-------|
| `--color-syntax-keyword` | #ff7b72 | YAML 关键字 (tasks, flow, web)、控制词 |
| `--color-syntax-string` | #a5d6ff | 字符串值、URL |
| `--color-syntax-comment` | #6e7681 | 注释 |
| `--color-syntax-number` | #79c0ff | 数字值 |
| `--color-syntax-boolean` | #ff7b72 | true/false |
| `--color-syntax-property` | #d2a8ff | YAML 属性名、键名 |
| `--color-syntax-operator` | #79c0ff | 操作符、冒号 |
| `--color-syntax-variable` | #ffa657 | 变量、模板占位符 |
| `--color-syntax-tag` | #7ee787 | 标签名 (ai, aiAssert, click 等) |

---

## 3. Typography

### 3.1 Font Stacks

```css
/* 编辑器等宽字体 — 信息密度和可读性的平衡 */
--font-mono: "JetBrains Mono", "Fira Code", "SF Mono", "Monaco", "Menlo", "Consolas", "Liberation Mono", monospace;

/* UI 字体 — 清晰几何感，与等宽字体和谐共存 */
--font-sans: "Inter", "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
```

### 3.2 Type Scale

| Level | Size | Weight | Line-height | Letter-spacing | Font | Usage |
|-------|------|--------|-------------|----------------|------|-------|
| H1 | 18px / 1.125rem | 600 | 1.4 | -0.01em | Sans | 面板标题、对话框标题 |
| H2 | 14px / 0.875rem | 600 | 1.4 | 0 | Sans | 区段标题、分组标题 |
| Body | 13px / 0.8125rem | 400 | 1.6 | 0 | Sans | 正文、描述、表单标签 |
| Small | 12px / 0.75rem | 400 | 1.5 | 0 | Sans | 辅助文字、元数据、状态文字 |
| Micro | 11px / 0.6875rem | 500 | 1.4 | 0.02em | Sans | 徽章、极小标签 |
| Editor | 13px / 0.8125rem | 400 | 1.65 | 0 | Mono | 代码编辑器正文 |
| Line-number | 13px / 0.8125rem | 400 | 1.65 | 0 | Mono | 行号 |
| Inline-mono | 12px / 0.75rem | 400 | 1.5 | 0 | Mono | 行内代码、参数值 |

### 3.3 Tab Width

```css
--tab-size: 2; /* YAML 标准缩进 */
```

---

## 4. Component Styles

### 4.1 Button

#### Primary Button (Run 按钮)

```
Background:    var(--color-primary) → #58a6ff
Text:          var(--color-text-inverse) → #0d1117
Border:        none
Border-radius: 6px
Padding:       6px 16px
Height:        32px
Font:          var(--font-sans), 13px, weight 600
Gap (icon+text): 6px
```

| State | Background | Text | Transform |
|-------|-----------|------|-----------|
| Default | #58a6ff | #0d1117 | — |
| Hover | #79c0ff | #0d1117 | translateY(-0.5px) |
| Active/Pressed | #388bfd | #0d1117 | translateY(0) |
| Loading | #58a6ff + spinner | #0d1117 (spinner only) | — |
| Success | var(--color-success) → #3fb950 | #0d1117 | — |
| Error | var(--color-danger) → #f85149 | #ffffff | shake 0.3s |
| Disabled | rgba(56, 139, 253, 0.3) | rgba(13, 17, 23, 0.5) | — |

**Loading 状态动画**：
```css
/* 按钮内旋转指示器替代文字 */
@keyframes btn-spinner {
  to { transform: rotate(360deg); }
}
.btn-primary.is-loading .btn-text { visibility: hidden; }
.btn-primary.is-loading::after {
  content: '';
  width: 14px; height: 14px;
  border: 2px solid transparent;
  border-top-color: currentColor;
  border-radius: 50%;
  animation: btn-spinner 0.6s linear infinite;
}
```

**Success/Error 过渡**：
```css
/* Run → Success: 按钮背景色过渡 300ms，图标从 spinner 切换到 checkmark */
.btn-primary.is-success {
  background: var(--color-success);
  transition: background 300ms ease;
}
/* Run → Error: 按钮背景色过渡 300ms + 微震动 */
.btn-primary.is-error {
  background: var(--color-danger);
  animation: btn-shake 0.3s ease;
}
@keyframes btn-shake {
  0%, 100% { transform: translateX(0); }
  20% { transform: translateX(-3px); }
  40% { transform: translateX(3px); }
  60% { transform: translateX(-2px); }
  80% { transform: translateX(2px); }
}
```

#### Secondary Button (Save / Export)

```
Background:    transparent
Text:          var(--color-text-primary) → #e6edf3
Border:        1px solid var(--color-border-default) → #30363d
Border-radius: 6px
Padding:       5px 15px (视觉对齐，考虑 1px border)
Height:        32px
Font:          var(--font-sans), 13px, weight 500
```

| State | Background | Border | Text |
|-------|-----------|--------|------|
| Default | transparent | #30363d | #e6edf3 |
| Hover | rgba(255,255,255,0.05) | #484f58 | #e6edf3 |
| Active | rgba(255,255,255,0.08) | #484f58 | #e6edf3 |
| Disabled | transparent | #21262d | #484f58 |

#### Ghost Button (工具栏按钮 — 设置、文字工具等)

```
Background:    transparent
Text:          var(--color-text-secondary) → #8b949e
Border:        none
Border-radius: 6px
Padding:       6px
Size:          32px × 32px (icon only)
Font:          icon (16px)
```

| State | Background | Text |
|-------|-----------|------|
| Default | transparent | #8b949e |
| Hover | rgba(255,255,255,0.08) | #e6edf3 |
| Active | rgba(255,255,255,0.12) | #e6edf3 |

#### Recording Button (录制按钮)

```
Background:    transparent
Text:          #8b949e → recording: #f85149
Border:        none
Border-radius: 6px
Padding:       6px
Size:          32px × 32px (icon only)
Icon:          ● (实心圆，font-size 14px)
```

| State | Background | Text/Icon | Animation |
|-------|-----------|-----------|-----------|
| Default | transparent | #8b949e, ● | — |
| Hover | rgba(248,81,73,0.1) | #f85149, ● | — |
| Recording | transparent | #f85149, ● | pulse 1.5s ease-in-out infinite |

**录制脉冲动画**：
```css
@keyframes recording-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.6; transform: scale(1.15); }
}
.btn-recording.is-recording .btn-icon {
  color: #f85149;
  animation: recording-pulse 1.5s ease-in-out infinite;
}
```

### 4.2 Status Indicator (状态指示器)

#### Run Status Dot

```
Size:          8px diameter (circle)
Position:      inline, left of status text
```

| Status | Color | Animation |
|--------|-------|-----------|
| Idle/Ready | var(--color-success) → #3fb950 | — |
| Running | var(--color-warning) → #d29922 | pulse 1.2s ease-in-out infinite |
| Error | var(--color-danger) → #f85149 | — |

```css
@keyframes status-pulse {
  0%, 100% { opacity: 1; box-shadow: 0 0 0 0 currentColor; }
  50% { opacity: 0.8; box-shadow: 0 0 0 4px transparent; }
}
.status-dot {
  width: 8px; height: 8px;
  border-radius: 50%;
  display: inline-block;
}
.status-dot.is-running {
  animation: status-pulse 1.2s ease-in-out infinite;
}
```

### 4.3 Editor Area (编辑区)

#### 行号栏

```
Width:         48px (右对齐数字，左侧 12px padding)
Text:          var(--color-text-tertiary) → #6e7681
Font:          var(--font-mono), 13px
Text-align:    right
Background:    var(--color-surface) → #161b22
Border-right:  1px solid var(--color-border-muted) → #21262d
```

| State | Text Color | Background |
|-------|-----------|-----------|
| Default | #6e7681 | transparent |
| Current line | #e6edf3 | var(--color-primary-subtle) |
| Active selection | #e6edf3 | rgba(56, 139, 253, 0.08) |

#### 当前行高亮

```
Background:    rgba(56, 139, 253, 0.04)
Border-left:   2px solid var(--color-primary) → #58a6ff (仅当前行)
```

#### 缩进参考线

```
Color:         var(--color-border-muted) → #21262d
Width:         1px
Offset:        每 2 spaces (YAML 标准)
Active indent: var(--color-primary-subtle) → rgba(56, 139, 253, 0.08)
```

#### 代码折叠

```
Icon:          ▶ (collapsed) / ▼ (expanded)
Size:          12px
Color:         #484f58 (default) → #8b949e (hover)
Margin-right:  4px
```

#### 编辑区容器

```
Background:    var(--color-surface) → #161b22
Border:        none (与 canvas 通过亮度差区分)
Padding:       0
Caret-color:   var(--color-primary) → #58a6ff
Selection:     rgba(56, 139, 253, 0.25)
```

### 4.4 Input (输入框)

```
Height:        32px
Background:    var(--color-surface-raised) → #1c2128
Border:        1px solid var(--color-border-default) → #30363d
Border-radius: 6px
Padding:       6px 12px
Font:          var(--font-sans), 13px
Text:          var(--color-text-primary) → #e6edf3
Placeholder:   var(--color-text-tertiary) → #6e7681
```

| State | Background | Border | Box-shadow |
|-------|-----------|--------|------------|
| Default | #1c2128 | #30363d | none |
| Focus | #1c2128 | #58a6ff | 0 0 0 3px rgba(56,139,253,0.15) |
| Error | #1c2128 | #f85149 | 0 0 0 3px rgba(248,81,73,0.15) |
| Disabled | #0d1117 | #21262d | none |

### 4.5 Dropdown (下拉菜单)

```
Background:    var(--color-surface-overlay) → #21262d
Border:        1px solid var(--color-border-default) → #30363d
Border-radius: 8px
Padding:       4px 0
Min-width:     160px
Box-shadow:    0 8px 24px rgba(0,0,0,0.4)
```

**Menu Item**:
```
Height:        32px
Padding:       0 12px
Font:          var(--font-sans), 13px
Border-radius: 4px (within container)
```

| State | Background | Text |
|-------|-----------|------|
| Default | transparent | #e6edf3 |
| Hover | rgba(255,255,255,0.06) | #e6edf3 |
| Active/Selected | var(--color-primary-muted) | #58a6ff |
| Disabled | transparent | #484f58 |

### 4.6 Dialog / Overlay (对话框)

```
Overlay:       rgba(0, 0, 0, 0.5) + backdrop-filter: blur(4px)
Dialog-bg:     var(--color-surface-overlay) → #21262d + backdrop-filter: blur(20px)
Border:        1px solid var(--color-border-default) → #30363d
Border-radius: 12px
Box-shadow:    0 16px 48px rgba(0,0,0,0.5)
Max-width:     480px
```

**Error Dialog 特殊样式**:
```
Border:        1px solid rgba(248, 81, 73, 0.3)
```

**Success Dialog 特殊样式**:
```
Border:        1px solid rgba(63, 185, 80, 0.3)
```

---

## 5. Layout

### 5.1 Page Structure (三段式)

```
┌──────────────────────────────────────────┐
│  Top Bar (height: 44px)                  │  ← var(--color-canvas)
│  ┌─────────────────────────────────────┐ │
│  │ Status │ [工具按钮组]  [录制状态]   │ │
│  └─────────────────────────────────────┘ │
├──────────────────────────────────────────┤
│  Editor Area (flex: 1)                   │  ← var(--color-surface)
│  ┌─────────────────────────────────────┐ │
│  │ 行号 │ 代码内容 / YAML 编辑器      │ │
│  │      │                              │ │
│  │      │                              │ │
│  └─────────────────────────────────────┘ │
├──────────────────────────────────────────┤
│  Bottom Bar (height: 48px)               │  ← var(--color-canvas)
│  ┌─────────────────────────────────────┐ │
│  │ [Run] [Save] [Export]   状态/进度   │ │
│  └─────────────────────────────────────┘ │
└──────────────────────────────────────────┘
```

### 5.2 Spacing Scale

| Token | Value | Usage |
|-------|-------|-------|
| `--space-0` | 0 | 无间距 |
| `--space-1` | 4px | 行内元素间距、图标与文字间距 |
| `--space-2` | 8px | 紧密间距、按钮组 gap、列表项间距 |
| `--space-3` | 12px | 组件内 padding、输入框水平 padding |
| `--space-4` | 16px | 默认间距、区段内间距 |
| `--space-5` | 20px | 对话框 padding |
| `--space-6` | 24px | 区段间距、对话框 header padding |
| `--space-8` | 32px | 大区段分隔 |
| `--space-10` | 40px | 页面级间距 |

### 5.3 Grid

```
Container:     100% width (单页全屏应用)
Editor gutter: 48px fixed (行号栏)
Editor margin: 16px (代码区左侧内边距)
Editor right:  16px (代码区右侧内边距)
```

---

## 6. Depth & Elevation

### 6.1 Surface Layering (表面层级)

深色主题不依赖阴影建立层级，而是通过**亮度梯度**和**微妙边框**：

| Level | Background | Border | Shadow | Usage |
|-------|-----------|--------|--------|-------|
| Canvas | #0d1117 | — | — | 页面背景 |
| Surface | #161b22 | — | — | 编辑器区域、卡片 |
| Raised | #1c2128 | 1px #30363d | — | 输入框、下拉菜单 |
| Overlay | #21262d | 1px #30363d | 0 8px 24px rgba(0,0,0,0.4) | 对话框、浮层 |
| Inset | #0a0e14 | — | inset 0 1px 2px rgba(0,0,0,0.3) | 内凹元素、当前行底色 |

### 6.2 Z-index Scale

| Token | Value | Usage |
|-------|-------|-------|
| `--z-base` | 0 | 正常文档流 |
| `--z-sticky` | 100 | 顶栏/底栏（position: sticky） |
| `--z-dropdown` | 200 | 下拉菜单、弹出层 |
| `--z-overlay` | 300 | 全屏遮罩 |
| `--z-dialog` | 400 | 对话框 |
| `--z-toast` | 500 | Toast 通知 |
| `--z-max` | 2147483647 | 扩展注入 UI（与当前代码一致） |

---

## 7. Cautions

### 7.1 Never Do

- **不要使用纯黑 (#000000) 作为背景** — 会造成 OLED 烧屏且视觉过于生硬，始终使用 #0d1117 或更亮的深色
- **不要使用紫色作为强调色** — 需求明确要求冷蓝/青色方向，区别于常见紫色调
- **不要在同一层级使用边框+阴影双重强调** — 深色主题下选择其一即可，优先亮度梯度
- **不要让 Run 按钮在 loading 状态下可点击** — 必须禁用交互防止重复提交
- **不要使用 rgba(255,255,255,0.05) 以下的白色透明度** — 在 sRGB 下几乎不可见，浪费渲染
- **不要在编辑器内使用装饰性渐变** — 编辑区是功能区域，视觉装饰会干扰代码阅读
- **不要对状态色做创造性使用** — 绿=好、黄=注意、红=坏，严格语义化

### 7.2 Prefer

- **用亮度梯度替代边框** — 相邻表面层级 4-8% 的亮度差异比 1px 边框更优雅
- **用微动画传达状态变化** — 按钮状态的 200ms 过渡比瞬间切换更专业
- **用 CSS 变量而非硬编码色值** — 所有颜色通过 `var(--color-*)` 引用，便于主题切换
- **用 6px 圆角** — 8px 过圆（偏消费级），4px 过方（偏系统级），6px 是开发工具的甜点
- **用 font-variant-numeric: tabular-nums** — 行号、计时器等数字使用等宽数字，防止数字宽度跳动

---

## 8. Responsive Behavior

### 8.1 Breakpoints

作为桌面端浏览器扩展/单页应用，主要适配窗口宽度变化：

| Name | Width | Behavior |
|------|-------|----------|
| Compact | < 640px | 编辑器行号栏隐藏，仅显示代码；按钮组缩小为图标模式 |
| Standard | 640-1024px | 完整三段式布局，行号栏 48px |
| Wide | > 1024px | 编辑区内边距增大至 24px，行号栏 56px |

### 8.2 Adaptation Rules

- **顶栏/底栏高度固定** — 44px / 48px 不随宽度变化，保证操作区域稳定
- **编辑区 flex: 1** — 自动填充剩余空间，min-height: 200px
- **按钮组在 Compact 模式下** — Secondary 按钮文字隐藏，仅保留图标
- **工具栏按钮间距** — Compact: 4px, Standard/Wide: 8px
- **对话框 max-width** — 始终 min(480px, 90vw)

---

## 9. Agent Prompt Guide

### 9.1 Key Instructions

1. **所有颜色使用 CSS 变量** — `var(--color-primary)` 而非 `#58a6ff`，便于后续主题系统扩展
2. **编辑器区域是主角** — 70%+ 的屏幕空间属于编辑区，确保行号、语法高亮、缩进线精确实现
3. **三态按钮是核心交互** — Run 按钮的 loading → success/error 状态转换必须实现完整的视觉反馈（颜色过渡 + 图标切换 + 微动画）
4. **录制状态是持续信号** — 脉冲动画不能卡顿，使用 CSS animation 而非 JS requestAnimationFrame
5. **表面层级通过 CSS 变量** — `var(--color-canvas)` / `var(--color-surface)` / `var(--color-surface-raised)` 三个层级必须同时出现，建立视觉深度
6. **等宽字体优先** — 编辑区内所有文字使用 `var(--font-mono)`，包括行号、代码、内联代码
7. **保持与现有代码的连贯性** — 现有 CSS 使用 `rgba(30,30,30,0.95)` 和 `rgba(255,255,255,0.1)` 模式，新系统用变量替代但不改变视觉感受

### 9.2 Quick CSS Snippet

```css
:root {
  /* Surface */
  --color-canvas: #0d1117;
  --color-surface: #161b22;
  --color-surface-raised: #1c2128;
  --color-surface-overlay: #21262d;
  --color-surface-inset: #0a0e14;

  /* Primary */
  --color-primary: #58a6ff;
  --color-primary-hover: #79c0ff;
  --color-primary-pressed: #388bfd;
  --color-primary-muted: rgba(56, 139, 253, 0.15);
  --color-primary-subtle: rgba(56, 139, 253, 0.08);

  /* Text */
  --color-text-primary: #e6edf3;
  --color-text-secondary: #8b949e;
  --color-text-tertiary: #6e7681;
  --color-text-inverse: #0d1117;
  --color-text-link: #58a6ff;

  /* Border */
  --color-border-default: #30363d;
  --color-border-muted: #21262d;
  --color-border-emphasis: #484f58;

  /* Semantic */
  --color-success: #3fb950;
  --color-success-muted: rgba(63, 185, 80, 0.15);
  --color-warning: #d29922;
  --color-warning-muted: rgba(210, 153, 34, 0.15);
  --color-danger: #f85149;
  --color-danger-muted: rgba(248, 81, 73, 0.15);

  /* Syntax */
  --color-syntax-keyword: #ff7b72;
  --color-syntax-string: #a5d6ff;
  --color-syntax-comment: #6e7681;
  --color-syntax-number: #79c0ff;
  --color-syntax-boolean: #ff7b72;
  --color-syntax-property: #d2a8ff;
  --color-syntax-operator: #79c0ff;
  --color-syntax-variable: #ffa657;
  --color-syntax-tag: #7ee787;

  /* Font */
  --font-mono: "JetBrains Mono", "Fira Code", "SF Mono", "Monaco", "Menlo", "Consolas", "Liberation Mono", monospace;
  --font-sans: "Inter", "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;

  /* Spacing */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --space-10: 40px;

  /* Z-index */
  --z-base: 0;
  --z-sticky: 100;
  --z-dropdown: 200;
  --z-overlay: 300;
  --z-dialog: 400;
  --z-toast: 500;
  --z-max: 2147483647;

  /* Radius */
  --radius-sm: 4px;
  --radius-md: 6px;
  --radius-lg: 8px;
  --radius-xl: 12px;

  /* Transition */
  --transition-fast: 150ms ease;
  --transition-normal: 200ms ease;
  --transition-slow: 300ms ease;
}
```

### 9.3 Animation Tokens

```css
:root {
  --duration-instant: 100ms;
  --duration-fast: 200ms;
  --duration-normal: 300ms;
  --duration-slow: 500ms;

  --ease-default: cubic-bezier(0.2, 0, 0, 1);
  --ease-in: cubic-bezier(0.4, 0, 1, 1);
  --ease-out: cubic-bezier(0, 0, 0.2, 1);
  --ease-bounce: cubic-bezier(0.34, 1.56, 0.64, 1);
}
```
