# DeepSeek 划词生词本（Chrome 扩展 · Manifest V3）

一个基于原生 JavaScript 的 Chrome 扩展：

- 网页划词后显示渐变浅蓝气泡；
- 点击气泡调用 DeepSeek 解析单词或长难句；
- 右下角常驻玻璃液态渐变蓝色像素悬浮球；
- 手动输入英文，按 Enter 解析；
- 解析结果可一键加入 Firebase Firestore 生词本；
- 保存内容包含原文、解析结果、当前网页 URL、网页标题和服务器时间戳。

## 📸 效果展示

<table align="center" border="0">
  <tr>
    <td align="center" width="50%">
      <img src="demo-1.png" width="100%" alt="划词解析演示" />
      <br />
      <em>图 1：网页划词</em>
    </td>
    <td align="center" width="50%">
      <img src="demo-2.png" width="100%" alt="悬浮球主动查询" />
      <br />
      <em>图 2：划词解析</em>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="demo-3.png" width="100%" alt="一键加入生词本" />
      <br />
      <em>图 3：右下角悬浮球</em>
    </td>
    <td align="center" width="50%">
      <img src="demo-4.png" width="100%" alt="Firebase 数据库存储" />
      <br />
      <em>图 4：输入并解析</em>
    </td>
  </tr>
</table>

## 1. 项目结构

```text
deepseek-vocab-extension/
├── manifest.json          # 扩展清单（MV3）
├── firebase-config.js     # Firebase + DeepSeek 配置
├── background.js          # DeepSeek API、Firestore REST 写入
├── content.js             # 页面 UI、划词、悬浮球、输入面板
├── styles.css             # Shadow DOM 样式
├── firestore.rules        # Firestore 安全规则（部署到 Firebase）
└── README.md              # 本文件
```

---

## 2. 安装到 Chrome

### 第一步：确认目录

确保 `manifest.json` 就在你准备加载的文件夹第一层，例如：

```text
C:\Users\你的用户名\Documents\deepseek-vocab-extension\
├── manifest.json
├── background.js
├── content.js
├── styles.css
├── firebase-config.js
└── firestore.rules
```

不要选择它的上一层文件夹，否则 Chrome 会提示 `Manifest file is missing or unreadable`。

### 第二步：填写 DeepSeek API Key

打开 `firebase-config.js`，确认：

```js
export const DEEPSEEK_CONFIG = {
  apiKey: "sk-你的真实Key",
  apiBase: "https://api.deepseek.com",
  model: "deepseek-chat"
};
```

> API Key 获取地址：<https://platform.deepseek.com/api_keys>  
> 不要把这个文件发给别人，也不要提交到公开 GitHub。

### 第三步：确认 Firebase

1. 打开 [Firebase 控制台](https://console.firebase.google.com/)。
2. 确认项目 `benthos-english-vocab` 已创建 Firestore 数据库。
3. 打开 **Firestore Database → Rules**。
4. 把 `firestore.rules` 的内容粘贴进去并发布。

当前规则允许未登录创建 `vocabulary` 文档，但只允许写入、不允许读取/修改/删除。  
这适合个人学习工具，不适合直接作为公开产品。

### 第四步：加载扩展

1. Chrome 地址栏输入：

   ```text
   chrome://extensions
   ```

2. 打开右上角的 **开发者模式**。
3. 点击 **加载已解压的扩展程序**。
4. 选择包含 `manifest.json` 的 `deepseek-vocab-extension` 文件夹。
5. 加载成功后，点击扩展卡片上的 **固定**，把图标固定到工具栏。

### 第五步：刷新网页

扩展加载后，**已经打开的网页需要刷新一次**，`content.js` 才会注入。

然后打开任意普通网页（`http://` 或 `https://`），就可以使用了。

> 注意：`chrome://` 开头的页面、Chrome 应用商店、部分 PDF 阅读器页面不允许注入内容脚本，这是 Chrome 的限制。

---

## 3. 使用方法

### 划词解析

1. 在网页中选中一个英文单词或英文句子。
2. 选区附近会出现浅蓝色 **解析** 气泡。
3. 点击气泡。
4. 稍等片刻，会出现解析卡片：
   - 单词：音标、词性、释义、例句、用法提示；
   - 句子：中文翻译、长难句拆解、语法点、关键词。
5. 点击卡片底部的 **加入生词本**。

### 悬浮球查询

1. 点击网页右下角的 **Aa** 玻璃悬浮球。
2. 在输入框中输入英文单词或句子。
3. 按 **Enter** 解析；按 **Shift + Enter** 换行。
4. 解析完成后，在面板底部点击 **加入生词本**。
5. 按 **Esc** 或点击面板右上角关闭。

### 工具栏图标

点击 Chrome 工具栏里的扩展图标，也可以打开/关闭输入面板。

---

## 4. Firestore 数据长什么样

集合名固定为：

```text
vocabulary
```

每篇文档的字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `text` | string | 单词或句子原文 |
| `type` | string | `word` 或 `sentence` |
| `result` | string | 解析结果的 JSON 字符串 |
| `url` | string | 加入生词本时的网页 URL |
| `title` | string | 网页标题 |
| `schemaVersion` | integer | 当前为 `1` |
| `addedAt` | timestamp | Firestore 服务器时间戳 |

读取 `result` 时：

```js
const parsed = JSON.parse(document.result);
```

单词结果大致结构：

```json
{
  "type": "word",
  "text": "benevolent",
  "phonetic": "/bəˈnevələnt/",
  "partOfSpeech": "adj.",
  "meanings": [
    {
      "partOfSpeech": "adj.",
      "definition": "仁慈的；乐善好施的",
      "example": "a benevolent smile"
    }
  ],
  "examples": [
    {
      "en": "She gave him a benevolent smile.",
      "zh": "她对他露出了仁慈的微笑。"
    }
  ],
  "notes": "常用来形容人或行为。"
}
```

句子结果大致结构：

```json
{
  "type": "sentence",
  "text": "Although it was raining, she went out.",
  "translation": "尽管当时在下雨，她还是出去了。",
  "breakdown": [
    {
      "part": "Although it was raining",
      "role": "让步状语从句",
      "explanation": "Although 引导让步状语从句。"
    }
  ],
  "grammar": [
    {
      "point": "Although 的用法",
      "explanation": "Although 不能与 but 连用。"
    }
  ],
  "keyWords": [
    {
      "word": "although",
      "meaning": "尽管；虽然"
    }
  ]
}
```

---

## 5. 技术说明

### 为什么没有 `lib/firebase/`？

本扩展没有使用 Firebase Web SDK，而是由 `background.js` 直接调用 **Firestore REST API**：

```text
https://firestore.googleapis.com/v1/projects/{projectId}/databases/(default)/documents:commit
```

原因：

1. Chrome MV3 的扩展页面 CSP 只允许 `script-src 'self'`，不能从 `gstatic.com` 加载 Firebase SDK；
2. 把 Firebase Web SDK 打包进 MV3 Service Worker 会遇到体积、IndexedDB、长连接等兼容问题；
3. REST 方案体积更小，逻辑更直接，也不需要 npm / 构建工具；
4. 服务器时间戳可以通过 `updateTransforms` 的 `REQUEST_TIME` 实现，效果等价于 `FieldValue.serverTimestamp()`。

所以 `manifest.json` 里只放行了两个域名：

```json
"host_permissions": [
  "https://api.deepseek.com/*",
  "https://firestore.googleapis.com/*"
]
```

### 为什么 UI 不会和网页样式打架？

`content.js` 创建了一个 Shadow DOM：

```js
const shadow = host.attachShadow({ mode: "open" });
```

`styles.css` 只作用于 Shadow DOM 内部，网页自己的 `button`、`input`、`*` 选择器不会污染插件 UI。

同时，宿主元素设置：

```js
z-index: 2147483647;
```

这是浏览器允许的最大 z-index。

### 事件隔离

插件内部对 `pointerdown`、`mousedown`、`click`、`keydown` 等事件调用了 `stopPropagation()`，避免触发网页原有的点击和快捷键逻辑。

---

## 6. 常见问题

### 划词后没有气泡

按顺序检查：

1. 当前页面是不是普通网页？`chrome://`、应用商店、部分 PDF 页面不支持。
2. 是不是刚加载扩展？刷新网页后再试。
3. 选中的内容是否包含英文字母？
4. 打开 `chrome://extensions`，点击扩展的 **Service Worker** 链接，查看后台有没有报错。
5. 打开网页 DevTools 的 Console，查看有没有 `content.js` 报错。

### 点击解析后提示 `DeepSeek API Key 无效（401）`

检查 `firebase-config.js` 中的 `DEEPSEEK_CONFIG.apiKey` 是否完整，是否多了引号、空格或换行。

### 提示余额不足（402）

DeepSeek 账户余额不足，需要先充值。

### 提示请求过于频繁（429）

稍等一会儿再试，或降低连续点击频率。

### 保存时提示 Firestore 拒绝写入（403）

检查：

1. Firestore 规则是否已经发布；
2. 是否在正确的项目 `benthos-english-vocab` 下；
3. 规则是否允许 `create` 到 `vocabulary`。

### 保存时提示找不到 Firestore 数据库（404）

Firebase 控制台里还没有创建 Firestore 数据库，或数据库不在默认位置。

### 修改代码后没有生效

1. 打开 `chrome://extensions`；
2. 点击扩展卡片上的 **刷新** 图标；
3. 回到网页，按 `Ctrl + R` 刷新页面；
4. 如果仍然不生效，关闭网页重新打开。

### 提示“扩展已更新，请刷新页面”

扩展重新加载后，旧页面里的 content script 会失效。刷新网页即可。

---

## 7. 安全提醒

1. **DeepSeek API Key 会打包在扩展里**。普通用户不一定能直接看到，但它不是绝对安全的。正式产品应该通过自己的后端代理调用 DeepSeek。
2. 当前 Firestore 规则允许未登录创建文档，任何拿到扩展代码的人都可以向你的数据库写入数据。个人使用可以接受；公开产品建议接入 Firebase Auth 或 App Check。
3. 扩展申请了 `http://*/*` 和 `https://*/*` 的页面注入权限，因此 Chrome 会提示“读取和更改所有网站上的数据”。这是划词功能所必需的。
4. 不要把自己的 `firebase-config.js` 上传到公开仓库。

---

## 8. 开发与验证

本项目不依赖框架、npm 或构建工具。

已经做过的验证：

- `background.js` 通过 Node 模拟 `chrome.runtime` 和 `fetch`，验证了 DeepSeek 请求、单词/句子结果规范化、Firestore commit 请求和服务器时间戳字段；
- `content.js` 通过 jsdom 模拟页面、选区、点击和消息通信，验证了划词气泡、单词卡片、句子卡片、输入面板和保存按钮；
- `styles.css` 通过 CSS 语法解析器检查；
- `content.js` 通过 Node 语法检查。

真实环境中的最终验证需要在 Chrome 中加载扩展后，用你的 DeepSeek Key 和 Firestore 项目实际测试。

---

## 9. 后续可以扩展的功能

- 生词本列表页（需要额外开放 Firestore `read` 权限）；
- 搜索、按标签筛选、导出 CSV；
- 复习模式 / 间隔重复；
- Firefox 兼容版本；
- 使用 Firebase Auth 匿名登录；
- 把 DeepSeek Key 移到自己的后端代理。

---

## 10. 免责声明

本项目用于学习和技术演示。DeepSeek API 的费用、Firebase 的配额和安全规则由你自己的账号承担。请根据实际使用情况设置预算和规则。
