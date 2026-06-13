# Paget-Test UI 自动化测试快速上手指南

## 简介

Paget-Test 是一款基于 AI 的 UI 自动化测试工具，专门为 QA/测试工程师设计。通过自然语言描述测试步骤，Paget-Test 可以自动识别页面元素并执行操作，无需编写复杂的代码。

本指南将帮助您通过 Tampermonkey 浏览器扩展快速上手 Paget-Test，进行高效的 UI 自动化测试。

## 核心优势

- **零代码测试** - 使用简单的 YAML 配置即可编写测试用例
- **AI 驱动** - 通过自然语言描述定位元素，无需 fragile 的 CSS 选择器
- **快速部署** - 通过浏览器扩展一键注入，无需后端服务器
- **易于调试** - 实时查看执行过程和结果

## 前置要求

### 必需环境

- **浏览器**：Chrome、Edge 或 Firefox（推荐最新版本）
- **Tampermonkey 扩展**：用于注入 Paget-Test 脚本
- **网络访问**：需要访问 CDN 资源（`unpkg.com`）

### 可选知识

- YAML 语法基础（测试脚本使用 YAML 格式）
- 浏览器开发者面板（用于调试）

## Tampermonkey 安装配置

### 第一步：安装 Tampermonkey 扩展

根据您的浏览器选择对应的安装方式：

**Chrome 浏览器**
1. 访问 Chrome 网上应用店
2. 搜索 "Tampermonkey"
3. 点击"添加至 Chrome"按钮安装

**Edge 浏览器**
1. 访问 Edge 加载项商店
2. 搜索 "Tampermonkey"
3. 点击"获取"按钮安装

**Firefox 浏览器**
1. 访问 Firefox 附加组件
2. 搜索 "Tampermonkey"
3. 点击"添加到 Firefox"按钮安装

### 第二步：创建 Paget-Test 注入脚本

1. 点击浏览器工具栏中的 Tampermonkey 图标
2. 选择"管理面板"（或"添加新脚本"）
3. 点击"+"号创建新脚本
4. 将以下完整脚本粘贴到编辑器中：

```javascript
// ==UserScript==
// @name         Page Agent Dev Injector
// @namespace    http://tampermonkey.net/
// @version      1.0.0
// @description  Auto-inject PageAgent development build for debugging
// @author       You
// @match        *://*/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=localhost
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    // 生产环境 CDN 地址
    const DEV_SCRIPT_URL = 'https://unpkg.com/@stv/page-test@1.0.1/dist/iife/page-test.demo.js';

    function injectScript() {
        // 防止重复注入
        if (window.__PAGE_AGENT_INJECTED__) {
            console.log('[PageAgent] Already injected, skipping');
            return;
        }

        const script = document.createElement('script');
        script.src = DEV_SCRIPT_URL;
        script.async = true;

        script.onload = () => {
            window.__PAGE_AGENT_INJECTED__ = true;
            console.log('[PageAgent] Development script loaded successfully');
        };

        script.onerror = () => {
            console.error('[PageAgent] Failed to load development script from', DEV_SCRIPT_URL);
            console.error('[PageAgent] Make sure the dev server is running: npm start');
        };

        document.head.appendChild(script);
    }

    // DOM 准备好后自动注入
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectScript);
    } else {
        injectScript();
    }
})();
```

5. 按 `Ctrl+S`（Mac: `Cmd+S`）保存脚本
6. 为脚本命名，例如 "Paget-Test Injector"

### 第三步：配置 URL 匹配规则

脚本中的 `@match` 规则决定了脚本会在哪些网站上运行：

- `*://*/*` - 在所有网站上运行
- `https://your-test-site.com/*` - 仅在指定网站运行
- `*://*.internal.com/*` - 在特定域名及其子域名运行

根据您的测试需求修改 `@match` 规则。

### 第四步：验证安装

1. 访问任意匹配规则的网页
2. 打开浏览器开发者面板（F12）
3. 在控制台（Console）中输入：
   ```javascript
   console.log(window.__PAGE_AGENT_INJECTED__)
   ```
4. 如果显示 `true`，说明 Paget-Test 已成功注入

## 快速开始指南

### 验证 Paget-Test 加载状态

安装完成后，可以通过以下方式验证：

**控制台检查**
```javascript
// 检查是否已注入
console.log(window.__PAGE_AGENT_INJECTED__)

// 查看 Paget-Test 实例
console.log(window.PageAgent)
```

**预期输出**
- 如果看到 `true` 和 Paget-Test 对象，说明加载成功
- 如果看到加载错误，检查网络连接和 CDN 可访问性

### 访问测试界面

Paget-Test 注入后，会在页面上提供可视化测试界面（如有 UI 组件），或通过控制台 API 进行交互测试。

### 基本测试流程

1. 访问待测试的网页
2. 打开浏览器开发者面板
3. 使用 Paget-Test API 或 YAML 脚本执行测试
4. 查看测试结果和日志

## YAML 测试脚本规范

Paget-Test 使用 YAML 格式编写测试脚本，支持 12 种测试步骤类型。

### 完整规范文档

详细的 YAML 测试脚本规范请参考：
[YAML 自动化测试脚本规范文档](https://joyspace.jd.com/pages/1mIvkchEZsjBcOeHhZhk)

### 支持的步骤类型概览

- `aiWaitFor` - 等待页面状态
- `aiTap` - 点击元素
- `aiInput` - 输入文本
- `aiAssert` - 断言验证
- `aiScroll` - 滚动页面
- `aiHover` - 鼠标悬停
- `aiSelect` - 选择下拉选项
- `aiNavigate` - 页面导航
- `aiWaitForElement` - 等待元素出现
- `aiScreenshot` - 截图
- `aiExtract` - 提取数据
- `aiRunScript` - 执行自定义脚本

## 实战示例

### 示例一：网卡限速修改测试

以下是一个完整的测试用例，演示如何测试弹性网卡的限速修改功能：

```yaml
web:
  url: https://gaia.stack-pakistan.local/host/eni/list
tasks:
  - name: 正常流程：设置网卡限速为固定值
    flow:
      - aiWaitFor: 弹性网卡列表页面已完全加载
        timeout: 10000
      - aiTap: 选择列表中第一个网卡 "操作"→"修改限速"按钮
      - aiTap: 对话框中"修改限速"选项
      - aiWaitFor: 修改限速对话框已弹出
        timeout: 5000
      - aiInput: 限速值输入框
        value: "200"
      - aiTap: 对话框"确定"按钮
      - aiWaitFor: 列表已完成刷新
        timeout: 10000
      - aiTap: 选择列表中第一个网卡再次 "操作"→"修改限速"按钮
      - aiAssert: 修改网卡限速弹窗输入框值显示为"200"
```

#### 步骤详解

1. **设置起始页面** - `web.url` 指定测试开始页面
2. **等待页面加载** - `aiWaitFor` 确保页面完全加载，超时时间 10 秒
3. **操作按钮** - `aiTap` 通过自然语言描述定位并点击"操作"→"修改限速"按钮
4. **打开对话框** - 点击"修改限速"选项
5. **等待对话框** - `aiWaitFor` 等待对话框弹出，超时 5 秒
6. **输入限速值** - `aiInput` 在限速值输入框中输入"200"
7. **确认修改** - 点击对话框"确定"按钮
8. **等待刷新** - 等待列表刷新完成，超时 10 秒
9. **再次打开** - 再次点击"修改限速"按钮
10. **验证结果** - `aiAssert` 断言输入框值显示为"200"

### 示例二：简单登录流程

```yaml
web:
  url: https://example.com/login
tasks:
  - name: 用户登录测试
    flow:
      - aiWaitFor: 登录页面已完全加载
        timeout: 5000
      - aiInput: 用户名输入框
        value: "testuser@example.com"
      - aiInput: 密码输入框
        value: "password123"
      - aiTap: 登录按钮
      - aiWaitFor: 登录成功，跳转到首页
        timeout: 10000
      - aiAssert: 页面显示欢迎信息
```

### 示例三：表单提交测试

```yaml
web:
  url: https://example.com/form
tasks:
  - name: 表单提交测试
    flow:
      - aiWaitFor: 表单页面已加载
        timeout: 5000
      - aiInput: 姓名输入框
        value: "张三"
      - aiSelect: 性别下拉框
        value: "男"
      - aiInput: 手机号输入框
        value: "13800138000"
      - aiTap: 提交按钮
      - aiWaitFor: 提交成功提示出现
        timeout: 10000
      - aiAssert: 显示"提交成功"消息
```

### 调试技巧

**查看详细日志**
- 控制台会显示每个步骤的执行情况
- 失败的步骤会显示错误信息和建议

**超时配置**
- 根据页面加载速度调整 `timeout` 值
- 建议设置合理的超时时间，避免测试失败

**元素定位**
- 使用清晰、具体的自然语言描述元素
- 包含元素的上下文信息（如"登录表单中的用户名输入框"）

## 常见问题解答

### 元素定位失败

**问题**：`aiTap` 或其他操作无法找到元素

**解决方案**：
1. 使用更具体的元素描述
2. 确认元素确实存在于页面上
3. 增加等待时间确保元素加载完成
4. 检查元素是否在 iframe 中（需要特殊处理）

### 超时问题

**问题**：`aiWaitFor` 步骤超时

**解决方案**：
1. 增加 `timeout` 值
2. 检查页面加载速度
3. 确认等待的状态确实会出现
4. 优化页面性能或网络环境

### 错误消息解读

**常见错误**：
- `Element not found` - 元素定位失败，检查描述是否准确
- `Timeout exceeded` - 操作超时，增加超时时间或检查页面状态
- `Assertion failed` - 断言失败，验证预期结果是否正确

### 性能优化建议

1. **合理设置超时** - 根据实际页面加载速度设置 timeout
2. **精确描述元素** - 使用具体的元素描述减少定位时间
3. **并行执行** - 对于独立的测试用例，考虑并行执行
4. **复用浏览器会话** - 避免频繁打开和关闭浏览器

## 相关资源

### 规范文档

- **YAML 测试脚本规范**：[详细规范文档](https://joyspace.jd.com/pages/1mIvkchEZsjBcOeHhZhk)
- **最佳实践**：测试脚本编写指南和模式


## 下一步

现在您已经掌握了 Paget-Test 的基础使用方法，可以：

1. **编写第一个测试用例** - 从简单的页面交互开始
2. **探索高级功能** - 学习数据提取、自定义脚本等
3. **集成到测试流程** - 将自动化测试融入日常工作
4. **分享测试经验** - 与团队协作，积累测试用例库

祝您测试愉快！
