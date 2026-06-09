# YAML Test DSL Specification

Page Agent的测试任务YAML规范文档。

## Root Structure

```yaml
web:
  url: "https://example.com"  # 可选，指定测试起始URL
tasks:
  - name: "Task name"
    flow: [...]
```

## Supported Step Types

### 1. ai - 通用AI操作
```yaml
- ai: "natural language description"
  deepLocate: true  # 可选，是否深度定位元素
```

### 2. aiTap - 点击元素
```yaml
- aiTap: "element description"
  xpath: "//button[@id='submit']"  # 可选，使用xpath精确定位
```

### 3. aiHover - 悬停元素
```yaml
- aiHover: "element description"
  xpath: "..."  # 可选
```

### 4. aiInput - 输入文本
```yaml
- aiInput: "element description"
  value: "text to input"
  xpath: "..."  # 可选
```

### 5. aiKeyboardPress - 按键
```yaml
- aiKeyboardPress: "element description"
  keyName: "Enter"  # 按键名称
  xpath: "..."  # 可选
```

### 6. aiScroll - 滚动
```yaml
- aiScroll: "element description"
  direction: "down"  # 可选: up, down, left, right
  distance: 100      # 可选，滚动距离
  xpath: "..."       # 可选
```

### 7. aiAssert - 断言
```yaml
- aiAssert: "assertion description"
  name: "assertion name"           # 可选，命名断言
  errorMessage: "error message"   # 可选，失败时的错误信息
```

### 8. aiQuery - 查询并命名数据
```yaml
- aiQuery: "query description"
  name: "variableName"  # 必填，用于后续引用查询结果
```

### 9. aiWaitFor - 等待条件
```yaml
- aiWaitFor: "wait condition description"
  timeout: 10000  # 可选，超时时间（毫秒）
```

### 10. sleep - 延迟
```yaml
- sleep: 1000  # 休眠毫秒数，必须 >= 0
```

### 11. recordToReport - 记录到报告
```yaml
- recordToReport: "description"
  content: "additional content"  # 可选
```

### 12. javascript - 执行JS
```yaml
- javascript: "console.log('hello');"
  name: "operation name"  # 可选
```

## Important Notes

1. **点击操作使用 `aiTap`，不是 `aiClick`** ❌
2. 每个步骤只有一个操作类型键
3. 嵌套点击（如菜单）应在描述中说明，不支持箭头语法
4. `value` 对于 `aiInput` 是必填的
5. `name` 对于 `aiQuery` 是必填的
6. 使用xpath可以提高定位精度，可选

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| `aiClick` | 不存在的操作类型 | 改为 `aiTap` |
| `aiInput` without `value` | 缺少必填字段 | 添加 `value` 字段 |
| `aiQuery` without `name` | 缺少必填字段 | 添加 `name` 字段 |
| Arrow syntax `→` | 不支持的语法 | 拆分为多个步骤 |

## Example: Network Card Speed Limit Test

```yaml
web:
  url: "https://your-console.com/network"
tasks:
  - name: 正常流程：设置网卡限速为固定值
    flow:
      - aiWaitFor: 弹性网卡列表页面已完全加载
        timeout: 10000
      - aiTap: 状态为running的普通网卡的操作按钮
      - aiWaitFor: 操作菜单已展开
        timeout: 2000
      - aiTap: 修改限速选项
      - aiWaitFor: 修改限速对话框已弹出
        timeout: 5000
      - aiInput: 限速值输入框
        value: "100"
      - aiTap: 对话框确定按钮
      - aiWaitFor: 请求成功提示已显示
        timeout: 10000
      - aiAssert: 网卡限速显示为100 Mbps
      - aiAssert: 列表已完成刷新
```

## Example: Login Flow

```yaml
web:
  url: "https://example.com/login"
tasks:
  - name: 用户登录
    flow:
      - aiWaitFor: 登录页面已加载
        timeout: 5000
      - aiInput: 用户名输入框
        value: "test@example.com"
      - aiInput: 密码输入框
        value: "password123"
      - aiTap: 登录按钮
      - aiWaitFor: 首页已加载
        timeout: 10000
      - aiAssert: 用户头像已显示
```

## Example: Data Query

```yaml
tasks:
  - name: 查询订单信息
    flow:
      - aiQuery: 当前页面的订单号
        name: "orderId"
      - aiAssert: 订单号不为空
      - javascript: "console.log('Order ID:', orderId)"
```

## Implementation Reference

- Parser: `packages/core/src/testing/parser.ts`
- Types: `packages/core/src/testing/types.ts`
- Zod Schemas定义了所有步骤的验证规则
