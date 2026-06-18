# Page Test YAML DSL 技能快速上手指南

## 简介

page-test-yaml-dsl 是一个 Claude Code 技能，帮助您将自然语言测试描述转换为符合 Page Agent YAML 测试规范的 YAML 格式。

### 它能做什么？

- ✅ 将测试步骤描述转换为标准 YAML 格式
- ✅ 自动验证生成的 YAML 是否符合规范
- ✅ 提供步骤类型建议和最佳实践
- ✅ 帮助发现和修复常见错误

## 快速开始

### 如何激活这个技能？

有两种方式：

**方式 1：直接描述您的需求**
```
请将以下测试步骤转换为 YAML 格式：
1. 打开登录页面
2. 输入用户名 "test@example.com"
3. 输入密码 "password123"
4. 点击登录按钮
5. 等待首页加载
```

**方式 2：明确引用技能**
```
使用 page-test-yaml-dsl 技能，帮我将测试用例转换为 YAML 格式
```

### 第一个示例

**您的输入（自然语言）**：
```
测试用户登录功能：
- 访问 https://example.com/login
- 等待登录页面加载完成
- 在用户名输入框输入 "test@example.com"
- 在密码输入框输入 "password123"
- 点击登录按钮
- 等待跳转到首页
- 验证用户头像已显示
```

**技能输出（标准 YAML）**：
```yaml
web:
  url: https://example.com/login
tasks:
  - name: 用户登录功能测试
    flow:
      - aiWaitFor: 登录页面加载完成
        timeout: 5000
      - aiInput: 用户名输入框
        value: "test@example.com"
      - aiInput: 密码输入框
        value: "password123"
      - aiTap: 登录按钮
      - aiWaitFor: 跳转到首页
        timeout: 10000
      - aiAssert: 用户头像已显示
```

## 支持的步骤类型

page-test-yaml-dsl 技能支持 12 种测试步骤类型。以下是您最常用的几种：

### 🎯 最常用的 5 种步骤

| 步骤类型 | 用途 | 示例 |
|---------|------|------|
| `aiWaitFor` | 等待页面状态 | `aiWaitFor: 登录页面已加载` |
| `aiTap` | 点击按钮/链接 | `aiTap: 提交按钮` |
| `aiInput` | 输入文本 | `aiInput: 用户名框` + `value: "test"` |
| `aiAssert` | 验证结果 | `aiAssert: 成功提示已显示` |
| `aiScroll` | 滚动页面 | `aiScroll: 向下滚动列表` |

### 📋 完整的 12 种步骤类型

1. **aiWaitFor** - 等待页面状态
   ```yaml
   - aiWaitFor: 页面加载完成
     timeout: 5000
   ```

2. **aiTap** - 点击元素（注意：不要用 aiClick）
   ```yaml
   - aiTap: 提交按钮
   ```

3. **aiInput** - 输入文本
   ```yaml
   - aiInput: 用户名输入框
     value: "text"  # 必填
   ```

4. **aiAssert** - 断言验证
   ```yaml
   - aiAssert: 成功提示已显示
   ```

5. **aiScroll** - 滚动页面
   ```yaml
   - aiScroll: 向下滚动列表
   ```

6. **aiHover** - 鼠标悬停
   ```yaml
   - aiHover: 导航菜单项
   ```

7. **aiSelect** - 选择下拉选项
   ```yaml
   - aiSelect: 性别下拉框
     value: "男"
   ```

8. **aiNavigate** - 页面导航
   ```yaml
   - aiNavigate: https://example.com
   ```

9. **aiWaitForElement** - 等待元素出现
   ```yaml
   - aiWaitForElement: 确认对话框
     timeout: 3000
   ```

10. **aiScreenshot** - 截图
    ```yaml
    - aiScreenshot: 页面截图
    ```

11. **aiExtract** - 提取数据
    ```yaml
    - aiExtract: 提取订单号
      name: orderId
    ```

12. **javascript** - 执行自定义脚本
    ```yaml
    - javascript: window.scrollTo(0, 1000)
    ```

### ⚠️ 常见错误提醒

- ❌ 不要使用 `aiClick` → ✅ 应该使用 `aiTap`
- ❌ `aiInput` 缺少 `value` → ✅ 必须添加 `value` 字段
- ❌ 使用箭头符号 `→` → ✅ 使用纯文字描述

## 使用示例

### 示例 1：简单表单提交

**您的描述**：
```
我有一个表单测试：
打开 https://example.com/contact
等待表单加载
在姓名输入框输入"张三"
在邮箱输入框输入"zhangsan@example.com"
点击提交按钮
等待成功提示出现
验证显示"提交成功"文字
```

**生成的 YAML**：
```yaml
web:
  url: https://example.com/contact
tasks:
  - name: 表单提交测试
    flow:
      - aiWaitFor: 表单加载完成
        timeout: 5000
      - aiInput: 姓名输入框
        value: "张三"
      - aiInput: 邮箱输入框
        value: "zhangsan@example.com"
      - aiTap: 提交按钮
      - aiWaitFor: 成功提示出现
        timeout: 10000
      - aiAssert: 显示提交成功文字
```

### 示例 2：复杂业务流程

**您的描述**：
```
测试网卡限速修改功能：
访问网卡列表页面
点击第一个网卡的操作按钮
点击修改限速选项
等待修改对话框弹出（5秒内）
在限速值输入框输入"200"
点击对话框确定按钮
等待列表刷新完成（10秒内）
再次点击操作按钮
验证输入框值显示为"200"
```

**生成的 YAML**：
```yaml
web:
  url: https://example.com/network/list
tasks:
  - name: 网卡限速修改测试
    flow:
      - aiWaitFor: 网卡列表页面已完全加载
        timeout: 10000
      - aiTap: 第一个网卡操作按钮
      - aiTap: 修改限速选项
      - aiWaitFor: 修改对话框已弹出
        timeout: 5000
      - aiInput: 限速值输入框
        value: "200"
      - aiTap: 对话框确定按钮
      - aiWaitFor: 列表刷新完成
        timeout: 10000
      - aiTap: 操作按钮
      - aiAssert: 限速值显示为200
```

## 最佳实践

### ✅ 如何编写好的测试描述

**1. 使用清晰具体的元素描述**

好的描述 ✅：
- "登录表单中的用户名输入框"
- "页面右上角的注销按钮"

不够清晰的描述 ⚠️：
- "输入框"（太模糊）
- "按钮"（不明确）

**2. 描述测试意图，而不是实现细节**

好的描述 ✅：
- "等待登录成功，跳转到首页"

过于技术化 ⚠️：
- "等待 HTTP 200 响应，URL 变为 /home"

**3. 合理设置等待时间**

```yaml
- aiWaitFor: 页面加载完成
  timeout: 5000   # 根据实际加载速度调整
```

**建议**：
- 页面加载：5-10 秒
- 弹窗出现：3-5 秒
- 网络请求：10-15 秒

### ⚠️ 常见陷阱

**陷阱 1：忘记等待页面加载**

错误 ❌：
```yaml
flow:
  - aiTap: 登录按钮      # 页面可能还没加载完
```

正确 ✅：
```yaml
flow:
  - aiWaitFor: 登录页面已加载
    timeout: 5000
  - aiTap: 登录按钮
```

**陷阱 2：操作后没有验证**

错误 ❌：
```yaml
flow:
  - aiTap: 提交按钮     # 不知道是否成功
```

正确 ✅：
```yaml
flow:
  - aiTap: 提交按钮
  - aiWaitFor: 提交成功提示
    timeout: 10000
  - aiAssert: 显示提交成功
```

**陷阱 3：描述过于复杂**

过于复杂 ⚠️：
```
点击位于页面中央偏左位置的、带有蓝色背景的、写着"提交"文字的按钮
```

简洁明了 ✅：
```
点击提交按钮
```

### 💡 提高转换质量的技巧

1. **按步骤顺序描述**：按照实际执行顺序列出每个步骤
2. **明确每个动作的对象**：说明要操作哪个元素
3. **包含验证步骤**：描述如何知道操作成功了
4. **考虑异常情况**：添加等待、重试等容错步骤

## 常见问题

### Q1：如何知道我的描述是否足够清晰？

**A**：一个好的测试描述应该让另一个人能够照着执行。如果别人看了您的描述会问"哪个按钮？"或"在哪找这个元素？"，说明描述需要更具体。

### Q2：生成的 YAML 可以直接使用吗？

**A**：生成的 YAML 符合规范，但建议：
1. 检查元素描述是否准确
2. 根据实际页面加载速度调整 timeout 值
3. 在测试环境运行验证
4. 根据实际结果微调

### Q3：如果测试失败怎么办？

**A**：常见原因和解决方案：
- **元素找不到**：使用更具体的元素描述
- **操作太快**：增加等待时间
- **页面结构变化**：更新元素描述

### Q4：可以用这个技能测试任何网站吗？

**A**：可以，但需要注意：
- 网站需要是公开可访问的
- 避免测试生产环境的敏感操作
- 某些需要特殊权限的功能可能需要额外配置

### Q5：YAML 文件应该放在哪里？

**A**：通常放在项目的测试用例目录中，例如：
```
my-project/
  tests/
    login-test.yaml
    form-test.yaml
    network-test.yaml
```

### Q6：技能会修改我的代码吗？

**A**：不会。技能只是生成 YAML 文件内容，不会修改任何现有文件。

---

## 下一步

现在您已经掌握了如何使用 page-test-yaml-dsl 技能，可以：

1. **尝试第一个转换**：用简单的测试描述开始
2. **积累测试用例**：将常用场景转换为 YAML 库
3. **持续优化**：根据实际运行结果改进描述

## 相关资源

- **完整 DSL 规范**：参考项目中的详细文档
- **示例集合**：查看 `.claude-plugin/page-test-yaml-create/skills/page-test-yaml-dsl/examples/` 目录中的完整示例

