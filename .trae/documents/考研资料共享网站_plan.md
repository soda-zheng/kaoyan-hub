# 考研资料共享网站 - 实现计划（v5.0 云端同步版 - 最终版）

## 项目概述

创建一个**智能混合存储**的考研资料管理系统，结合 **JSONBin.io 云端同步** + **IndexedDB 本地缓存**，实现：

- ✅ **打开即用**（本地缓存秒开）
- ✅ **自动云同步**（无需手动发文件）
- ✅ **离线可用**（断网也能查看）
- ✅ **多人协作**（A上传，B自动看到）
- ✅ **界面高级**（莫兰迪色系 + 细腻微交互）

---

## 核心架构

### 双层存储策略
```
┌─────────────────────────────────────────────┐
│                 用户界面 (UI)                  │
├─────────────────────────────────────────────┤
│              数据访问层 (Data Layer)           │
│  ┌──────────────────┐  ┌──────────────────┐  │
│  │   IndexedDB      │  │   JSONBin.io     │  │
│  │   (本地缓存)      │◄─┤   (云端同步)     │  │
│  │                   │  │                  │  │
│  │ • 秒级读取        │  │ • 多人共享       │  │
│  │ • 离线可用        │  │ • 数据持久       │  │
│  │ • 大容量存储      │  │ • 自动备份       │  │
│  └──────────────────┘  └──────────────────┘  │
└─────────────────────────────────────────────┘
```

### 数据流向

#### 📖 读取流程（页面加载时）
```
1. 用户双击 index.html 打开网页
2. 立即从 IndexedDB（本地）读取数据 → 渲染界面（< 100ms）✅ 秒开
3. 后台异步请求 JSONBin.io（云端）获取最新数据
4. 对比本地和云端数据差异
5. 如果云端有新数据 → 更新本地缓存 → 刷新界面
6. 如果网络失败 → 继续使用本地数据（离线模式）⚠️
```

#### ✏️ 写入流程（上传/添加/删除时）
```
1. 用户点击"上传文件"
2. 文件处理完成后 → **立即写入 IndexedDB**（本地）
3. UI 立即反馈"上传成功！"（用户体验好）
4. 后台异步将数据 **同步到 JSONBin.io**（云端）
5. 其他用户的浏览器会在几秒内检测到更新 → 自动刷新
6. 如果同步失败 → 标记为"待同步" → 下次联网时重试
```

---

## 技术方案详解

### 技术栈
- **HTML5 + CSS3 + 原生 JavaScript**（无框架依赖）
- **IndexedDB API**：本地持久化存储（数百 MB ~ 数 GB）
- **JSONBin.io REST API**：云端数据同步服务
- **FileReader API**：文件读取与 Base64 转换
- **Service Worker**（可选）：实现真正的离线优先体验

### 为什么选择 JSONBin.io？

| 特性 | 说明 |
|------|------|
| 🆓 免费额度 | **1000 次/天 API 请求**（足够小团队使用）|
| 🌐 国内可访问 | 大部分地区可正常访问 |
| 🔧 配置简单 | 创建 Bin → 拿到 ID → 填入代码即可 |
| 📡 REST API | 标准 HTTP 接口，简单易用 |
| 💾 存储容量 | 免费版每个 Bin 最大 **1MB 元数据** |
| 🔒 访问控制 | 可设置读写权限 |
| ⚡ 响应快 | 全球 CDN 分发 |

### JSONBin.io 使用方式

#### 第一步：注册账号（2分钟）
1. 访问 [jsonbin.io](https://jsonbin.io)
2. 点击 "Get Started Free"
3. 使用 GitHub 或 Google 账号登录
4. 进入控制台 Dashboard

#### 第二步：创建 Bin（1分钟）
1. 点击 "Create New Bin"
2. 输入初始数据（空数组或示例数据）：
   ```json
   {
     "version": "1.0",
     "resources": [],
     "categories": ["数学", "英语", "政治", "专业课", "其他"],
     "lastUpdated": ""
   }
   ```
3. 点击 Create
4. 复制 **Bin ID**（类似：`6123456789abcdef01234567`）

#### 第三步：获取 API Key
1. 点击右上角头像 → API Keys
2. 创建一个新的 API Key
3. 复制 Key（以 `$2a$10$` 开头的字符串）

#### 第四步：填入代码
在 `js/cloud.js` 中配置：
```javascript
const CLOUD_CONFIG = {
  binId: '你的Bin_ID',
  apiKey: '你的API_Key'
};
```

**完成！现在所有使用这个 HTML 的人都会连接到同一个云端数据库！**

### ⚠️ 关于存储限制的重要说明

**JSONBin.io 免费版的限制**：
- 单个 Bin：**1MB 存储**
- 这意味着不能直接存大文件的 Base64 内容

**解决方案：智能分层存储**

```javascript
// 小文件（< 500KB）：直接存 Base64 到云端
// 大文件（> 500KB）：只存元数据到云端，实际内容存本地

// 云端存储结构：
{
  "resources": [
    {
      "id": "xxx",
      "type": "file",
      "title": "笔记.pdf",        // ✅ 存云端
      "category": "数学",          // ✅ 存云端
      "fileName": "笔记.pdf",      // ✅ 存云端
      "fileType": "application/pdf", // ✅ 存云端
      "fileSize": 15728640,         // ✅ 存云端
      "uploadDate": "...",          // ✅ 存云端
      "uploader": "张三",           // ✅ 存云端
      "dataHash": "abc123...",      // ✅ 存云端（用于校验）
      "data": null,                 // ❌ 不存云端（太大）
      "isLargeFile": true           // 标记为大文件
    },
    {
      "id": "yyy",
      "type": "link",
      "title": "百度网盘",          // ✅ 完整存云端
      "data": "https://pan.baidu.com/s/xxx",
      ...
    }
  ]
}

// 本地 IndexedDB 存储完整数据（包括大文件内容）
```

**实际效果**：
- ✅ 链接、小文件（< 500KB）：完整云同步
- ⚠️ 大文件（PDF等）：元数据同步，文件内容需单独分享一次
- 💡 解决方案：大文件首次需要导入 JSON，之后元数据自动同步

---

## 功能模块设计

### 1️⃣ 核心功能清单

#### 资料管理
| 功能 | 说明 |
|------|------|
| 上传文件 | 支持 PDF/Word/PPT/TXT/ZIP 等格式，批量上传 |
| 添加链接 | 支持百度网盘/阿里云盘/任意 URL |
| 预览下载 | PDF 可在线预览，其他文件触发下载 |
| 删除资料 | 二次确认后删除，云端同步移除 |
| 编辑信息 | 修改标题、分类等信息 |

#### 分类管理
| 功能 | 说明 |
|------|------|
| 默认分类 | 数学、英语、政治、专业课、其他 |
| 自定义分类 | 支持添加/编辑/删除分类 |
| 分类筛选 | 点击侧边栏快速筛选 |
| 统计显示 | 显示各分类资料数量 |

#### 搜索与排序
| 功能 | 说明 |
|------|------|
| 关键词搜索 | 搜索标题、文件名、上传者（防抖 300ms）|
| 多维度排序 | 按时间/名称/大小/类型排序 |
| 组合筛选 | 分类 + 搜索 + 排序组合使用 |

#### 云端同步
| 功能 | 说明 |
|------|------|
| 自动同步 | 后台静默同步，无感更新 |
| 同步状态指示 | 显示同步状态图标（已同步/同步中/待同步/失败）|
| 手动刷新 | 强制从云端拉取最新数据 |
| 冲突解决 | 自动合并或提示用户选择 |

#### 导出/导入（备用方案）
| 功能 | 说明 |
|------|------|
| 完整导出 | 导出所有数据为 JSON 文件（包含大文件内容）|
| 选择性导出 | 按分类/时间范围导出 |
| 数据导入 | 从 JSON 文件恢复数据 |
| 冲突处理 | 合并/覆盖/跳过重复项 |

### 2️⃣ 数据模型设计

#### 云端数据结构（JSONBin.io）
```json
{
  "schemaVersion": "1.0",
  "metadata": {
    "createdBy": "系统管理员",
    "createdAt": "2024-01-01T00:00:00Z",
    "lastUpdated": "2024-03-20T10:30:00Z",
    "resourceCount": 25,
    "totalSize": "156MB"
  },
  "categories": [
    { "name": "数学", "order": 1, "color": "#C9959A" },
    { "name": "英语", "order": 2, "color": "#9BB0C4" },
    { "name": "政治", "order": 3, "color": "#8FA68E" },
    { "name": "专业课", "order": 4, "color": "#B8A088" },
    { "name": "其他", "order": 5, "color": "#9E9994" }
  ],
  "resources": [
    {
      "id": "uuid-string",
      "type": "file",
      "title": "高数强化讲义",
      "category": "数学",
      "fileName": "高数强化讲义_2024.pdf",
      "fileType": "application/pdf",
      "fileSize": 15728640,
      "uploadDate": "2024-03-15T10:30:00Z",
      "uploader": "张三",
      "uploaderId": "user_zhangsan",
      "data": null,
      "dataHash": "sha256-hash-string",
      "isLargeFile": true,
      "thumbnail": null
    }
  ]
}
```

#### 本地数据结构（IndexedDB）
```javascript
// ObjectStore: resources
{
  id: "uuid-string",
  type: "file",
  title: "高数强化讲义",
  category: "数学",
  data: "base64-encoded-full-content...",  // ← 完整的文件内容
  fileName: "高数强化讲义_2024.pdf",
  fileType: "application/pdf",
  fileSize: 15728640,
  uploadDate: "2024-03-15T10:30:00Z",
  uploader": "张三",
  syncStatus: "synced",  // synced | pending | failed
  lastSyncTime": "2024-03-20T10:30:00Z"
}

// ObjectStore: syncQueue (待同步队列)
{
  id: "queue-uuid",
  action: "add" | "update" | "delete",
  resourceId: "uuid-string",
  payload: { /* 变更的数据 */ },
  createdAt: "2024-03-20T10:30:00Z",
  retryCount: 0
}
```

---

## UI 设计规范

### 设计理念
> **"Quiet Luxury" - 静奢风格**  
> 克制的精致，温暖的质感，不张扬的高级感。

### 配色方案（温暖莫兰迪色系）
```css
:root {
  /* === 主色调 === */
  --primary: #B8A088;          /* 驼棕色 */
  --primary-light: #D4C4B0;
  --primary-dark: #9A8268;

  /* === 辅助色 === */
  --secondary: #8FA68E;        /* 鼠尾草绿 - 成功 */
  --accent: #C9959A;           /* 干枯玫瑰 - 强调 */
  --tertiary: #9BB0C4;         /* 雾霾蓝 - 信息 */

  /* === 语义色 === */
  --success: #7D9F75;          /* 成功 */
  --warning: #D4A574;          /* 警告 */
  --error: #C47070;            /* 错误 */
  --info: #7A9EC0;             /* 信息 */

  /* === 背景色 === */
  --bg-body: #F9F7F4;
  --bg-card: #FFFFFF;
  --bg-elevated: #FEFCFA;
  --bg-hover: #F5F0EA;
  --bg-modal-overlay: rgba(58, 53, 48, 0.4);

  /* === 文字色 === */
  --text-primary: #3A3530;
  --text-secondary: #6B6460;
  --text-muted: #9E9994;
  --text-inverse: #FFFFFF;

  /* === 边框 === */
  --border-subtle: #EDE8E2;
  --border-default: #DDD5CC;
  --border-strong: #C4B8AC;

  /* === 阴影 === */
  --shadow-xs: 0 1px 3px rgba(58,53,48,0.04);
  --shadow-sm: 0 2px 6px rgba(58,53,48,0.06);
  --shadow-md: 0 4px 12px rgba(58,53,48,0.08);
  --shadow-lg: 0 8px 24px rgba(58,53,48,0.12);
  --shadow-xl: 0 16px 40px rgba(58,53,48,0.16);
  --shadow-hover: 0 12px 32px rgba(58,53,48,0.14);

  /* === 圆角 === */
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 14px;
  --radius-xl: 20px;

  /* === 动画 === */
  --transition-fast: 150ms ease;
  --transition-normal: 250ms ease;
  --transition-slow: 400ms cubic-bezier(0.4, 0, 0.2, 1);
}
```

### 页面布局
```
╔══════════════════════════════════════════════════════╗
║  📚 考研资料库                    [🔍 搜索...]  [↻] ║
║  已保存 25 个 · 占用 156 MB        ● 已同步        ║
╠═════════╦═════════════════════════════════════════════╣
║         ║                                               ║
║  📂 分类 ║         资料卡片网格（自适应）               ║
║         ║  ┌──────────────┐  ┌──────────────┐         ║
║  ○ 全部   ║  │ 📄 PDF       │  │ 📝 Word      │         ║
║    (25)  ║  │ 高数强化讲义  │  │ 英语真题集   │         ║
║  ○ 数学   ║  │              │  │              │         ║
║    (8)   ║  │ 15.0 MB      │  │ 3.2 MB       │         ║
║  ○ 英语   ║  │ 张三 · 3天前 │  │ 李四 · 昨天  │         ║
║    (7)   ║  │ [⬇] [🗑]    │  │ [⬇] [🗑]    │         ║
║  ○ 政治   ║  └──────────────┘  └──────────────┘         ║
║    (5)   ║                                               ║
║  ○ 专业课 ║  ┌──────────────┐  ┌──────────────┐         ║
║    (3)   ║  │ 🔗 Link       │  │ 📄 PDF       │         ║
║  ○ 其他   ║  │ 百度网盘链接  │  │ 政治思维导图 │         ║
║    (2)   ║  │              │  │ 8.1 MB       │         ║
║         ║  │ [↗] [📋]     │  │ [⬇] [🗑]    │         ║
║  ➕ 添加  ║  └──────────────┘  └──────────────┘         ║
╠═════════╩═════════════════════════════════════════════╣
║  [📤 上传文件] [🔗 添加链接] [💾 导出] [📥 导入]       ║
╚════════════════════════════════════════════════════════╝
```

### 视觉特点
- ✅ 卡片式布局，圆角 14px，柔和阴影
- ✅ Hover 时卡片上浮 4px + 阴影加深
- ✅ 微妙动效（不浮夸）
- ✅ 大量留白，呼吸感强
- ✅ 文件类型彩色标签（PDF=玫瑰红, Word=雾霾蓝, PPT=琥珀橙, Link=鼠尾草绿）
- ✅ 同步状态指示器（绿色圆点=已同步，黄色=同步中，红色=失败）
- ✅ 相对时间显示（"3分钟前"、"昨天"）

---

## 文件结构

```
d:\resource project\
├── index.html              # 主页面
├── css/
│   └── style.css           # 完整样式系统
├── js/
│   ├── app.js              # 应用主逻辑 & UI
│   ├── database.js         # IndexedDB 本地存储操作
│   ├── cloud.js            # JSONBin.io 云端同步操作
│   └── utils.js            # 工具函数库
└── README.md               # 使用说明（含 JSONBin.io 配置教程）
```

**总计：6 个文件**

---

## 详细实现步骤

### Step 1: 项目初始化
- [ ] 创建文件夹结构 `css/`, `js/`
- [ ] 编写 `index.html` 完整 HTML 结构
  - 语义化标签
  - 响应式 viewport
  - 引入 CSS 和 JS 文件（按顺序）

### Step 2: CSS 样式系统开发（🎨 重点）
- [ ] CSS 变量定义（完整的 design token）
- [ ] Normalize / Reset 样式
- [ ] 全局字体与排版基础
- [ ] 自定义滚动条样式
- [ ] Header 顶栏样式（fixed + backdrop-filter 毛玻璃）
- [ ] Sidebar 侧边栏样式（分类列表）
- [ ] Content Area 主内容区
- [ ] Card 卡片组件（核心视觉元素）
  - 基础样式、hover 效果、文件类型标签
  - 操作按钮组（hover 显示）
- [ ] Modal 模态框组件（上传表单、确认对话框）
- [ ] Toolbar 底部工具栏
- [ ] Toast 消息提示组件
- [ ] Empty State 空状态组件
- [ ] Search 搜索框组件
- [ ] Sync Status 同步状态指示器
- [ ] 动画关键帧定义
- [ ] **响应式适配**（桌面/平板/手机）

### Step 3: 工具函数库（utils.js）
- [ ] `generateUUID()` - UUID 生成
- [ ] `formatFileSize(bytes)` - 文件大小格式化
- [ ] `formatRelativeTime(dateStr)` - 相对时间
- [ ] `debounce(fn, delay)` / `throttle(fn, limit)` - 防抖节流
- [ ] `isValidFileType(type)` / `isValidURL(str)` - 验证函数
- [ ] `readFileAsBase64(file)` - 文件读取
- [ ] `base64ToBlob(base64, mime)` - Base64 转 Blob
- [ ] `showToast(msg, type)` - Toast 提示
- [ ] `showModal(id)` / `hideModal(id)` - 模态框控制
- [ ] `showConfirm(title, msg)` - 确认对话框（Promise）
- [ ] `escapeHtml(str)` - XSS 防护
- [ ] `calculateHash(str)` - 简单哈希计算（用于数据校验）
- [ ] `getFileIcon(type)` / `getFileColor(type)` - 文件类型识别

### Step 4: IndexedDB 本地存储层（database.js）
- [ ] 数据库初始化（KaoyanResourceDB v1）
- [ ] ObjectStore 定义：
  - `resources`（主数据，含 indexes）
  - `categories`（分类）
  - `settings`（设置）
  - `syncQueue`（待同步队列）
- [ ] CRUD 操作封装：
  - `addResource(data)` - 添加
  - `getResource(id)` - 获取单个
  - `getAllResources()` - 获取全部
  - `updateResource(id, updates)` - 更新
  - `deleteResource(id)` - 删除
  - `searchResources(keyword)` - 搜索
  - `getByCategory(category)` - 按分类
- [ ] 分类管理：
  - `initDefaultCategories()` - 初始化默认分类
  - `getAllCategories()` - 获取分类列表
  - `addCategory(name)` / `deleteCategory(name)`
- [ ] 同步队列管理：
  - `addToSyncQueue(action, resourceId, payload)`
  - `getPendingSyncItems()`
  - `markSyncCompleted(queueId)`
  - `markSyncFailed(queueId)`
- [ ] 统计信息：
  - `getResourcesCount()`
  - `getTotalSize()`
  - `getCountByCategory()`
- [ ] 导出/导入：
  - `exportAllData()` - 导出完整数据（含大文件 base64）
  - `importData(jsonStr, mode)` - 导入数据（merge/overwrite）

### Step 5: JSONBin.io 云端同步层（cloud.js）
- [ ] 配置管理：
  ```javascript
  const CLOUD_CONFIG = {
    binId: 'YOUR_BIN_ID',
    apiKey: 'YOUR_API_KEY',
    baseUrl: 'https://api.jsonbin.io/v3',
    syncInterval: 30000,  // 30秒检查一次更新
    maxRetries: 3,
    retryDelay: 5000
  };
  ```
- [ ] API 封装：
  - `cloudFetchData()` - 从云端读取数据
  - `cloudPushData(data)` - 向云端写入数据
  - `cloudUpdateData(data)` - 更新云端数据（PATCH）
- [ ] 同步引擎：
  - `syncFromCloud()` - 从云端拉取更新
    - 请求云端数据
    - 与本地数据对比（基于 id 和 lastUpdated）
    - 识别新增/修改/删除的项目
    - 更新本地 IndexedDB
    - 触发 UI 刷新
  - `syncToCloud()` - 将本地变更推送到云端
    - 检查 syncQueue 中待同步的项目
    - 批量打包变更
    - 发送 PATCH 请求到云端
    - 成功后清空队列，失败则增加重试计数
  - `autoSync()` - 自动同步调度器
    - 定时器定期调用 syncFromCloud()
    - 监听 online/offline 事件
    - 网络恢复时立即同步
- [ ] 冲突解决策略：
  - **Last Write Wins**：以最后更新的时间为准
  - **版本号机制**：每次更新递增版本号
  - **用户提示**：检测到冲突时让用户选择
- [ ] 错误处理与重试：
  - 网络错误自动重试（指数退避）
  - 速率限制（429）处理
  - 认证错误（401/403）提示
  - 服务不可用（503）降级到纯本地模式

### Step 6: 应用主逻辑（app.js）
- [ ] App 类定义：
  ```javascript
  class KaoyanResourceApp {
    constructor() {
      this.db = null;           // IndexedDB 实例
      this.cloud = null;        // Cloud sync 实例
      this.state = {
        currentCategory: '全部',
        searchKeyword: '',
        currentSort: 'date',
        viewMode: 'grid',       // grid | list
        isOnline: navigator.onLine,
        lastSyncTime: null,
        syncStatus: 'idle'      // idle | syncing | success | error
      };
    }
  }
  ```
- [ ] 初始化流程：
  ```
  async init() {
    1. 显示加载动画
    2. 初始化 IndexedDB
    3. 检查/设置用户昵称（localStorage）
    4. 初始化默认分类（如果不存在）
    5. 从本地加载数据 → 渲染界面（秒开！）
    6. 初始化云端同步引擎
    7. 启动后台同步 → 静默更新
    8. 绑定事件监听
    9. 隐藏加载动画
  }
  ```
- [ ] 事件绑定：
  - 搜索输入（debounce 300ms）
  - 分类切换
  - 上传按钮 → file input
  - file input change → handleFileUpload()
  - 添加链接 → showLinkModal()
  - 导出/导入按钮
  - 卡片操作（download/delete）→ 事件委托
  - 模态框关闭（遮罩/X/ESC）
  - 拖拽上传（drag events）
  - 在线/离线状态变化
  - 手动刷新按钮
- [ ] 渲染函数：
  - `renderResourceList(resources)` - 列表渲染
  - `renderCard(resource)` - 单个卡片 HTML
  - `renderSidebar(categories)` - 侧边栏
  - `renderStatistics(stats)` - 顶部统计
  - `renderEmptyState()` - 空状态
  - `renderSyncStatus(status)` - 同步状态
  - `updateSyncIndicator()` - 更新同步图标
- [ ] 文件上传处理：
  ```
  async handleFileUpload(files):
    for each file:
      1. 验证类型和大小
      2. FileReader → Base64
      3. 弹窗填写标题/分类
      4. 写入 IndexedDB（立即）
      5. 加入同步队列
      6. 触发 UI 更新 + Toast
      7. 后台自动同步到云端
  ```
- [ ] 下载功能：
  ```
  async handleDownload(resource):
    if (resource.type === 'file'):
      if (resource.data exists locally):
        → 直接下载（从 IndexedDB）
      else:
        → Toast 提示"文件内容未同步，请等待或联系上传者"
    
    if (resource.type === 'link'):
      → window.open(url, '_blank')
  ```
- [ ] 删除功能：
  ```
  async handleDelete(id):
    1. 确认对话框
    2. IndexedDB.delete(id)
    3. 加入同步队列（action: delete）
    4. 卡片淡出动画
    5. 后台同步到云端
  ```

### Step 7: 交互体验优化
- [ ] **拖拽上传**
  - 全页 drag 目标区域
  - 视觉反馈 overlay
  - 拖入有效/无效文件的不同提示
- [ ] **加载状态**
  - 骨架屏（首屏）
  - 按钮 loading 态（spinner）
  - 同步进行中的指示器
- [ ] **空状态设计**
  - SVG 插画（手绘风格）
  - 引导文案
  - CTA 按钮
  - 轻微浮动动画
- [ ] **Toast 系统**
  - 三种类型：success/error/warning
  - 右上角滑入
  - 3s 自动消失
  - 队列机制（同时只显示一条）
- [ ] **键盘快捷键**
  - `Ctrl+K`：搜索
  - `Esc`：关闭弹窗
  - `Ctrl+S`：手动同步（可选）
- [ ] **批量操作**（可选增强）
  - 多选 checkbox
  - 批量下载/删除/移动分类

### Step 8: README 文档编写
- [ ] 项目介绍与截图
- [ ] 快速开始指南
- [ ] JSONBin.io 配置详细教程（图文步骤）
- [ ] 如何邀请朋友使用
- [ ] 功能使用说明
- [ ] 常见问题 FAQ
- [ ] 大文件处理建议
- [ ] 数据备份建议
- [ ] 浏览器兼容性说明

### Step 9: 测试与完善
- [ ] **功能测试**
  - 上传各种格式文件
  - 添加各种链接
  - 下载/预览功能
  - 删除操作
  - 搜索/筛选/排序
  - 分类管理
  - 导出/导入
  - 云端同步（多窗口测试）
  - 冲突处理
  - 离线模式
  - 断网重连恢复
- [ ] **多浏览器测试**
  - Chrome / Firefox / Edge / Safari
  - 移动端浏览器
- [ ] **性能测试**
  - 首屏加载时间
  - 大文件处理（20MB+）
  - 大量资料（100+）时的表现
- [ ] **边界情况**
  - JSONBin.io API 限流
  - 网络不稳定
  - 并发写入冲突
  - 浏览器存储空间不足

---

## 使用流程

### 👤 第一次使用（管理员）
```
1. 注册 JSONBin.io 账号（2分钟）
2. 创建一个 Bin 并获取 ID 和 API Key（1分钟）
3. 将配置填入 cloud.js
4. 双击 index.html 打开
5. 设置昵称
6. 开始上传资料...
7. 把整个文件夹发给朋友（或只发 index.html）
```

### 👥 朋友使用
```
1. 收到 index.html 文件
2. 双击打开
3. 设置昵称
4. 等待几秒...（首次从云端加载数据）
5. 看到！所有资料都在这里了 ✅
6. 可以自由浏览、搜索、下载
7. 也可以自己上传/添加链接 → 其他人很快也能看到
```

### 🔄 日常协作
```
周一：张三在家上传了几个 PDF
  → 自动同步到云端
  → 李四在学校打开网页 → 几秒后看到新资料 ✅

周二：李四添加了一个百度网盘链接
  → 自动同步
  → 所有人都能看到 ✅

周三：王五在家里断网打开了网页
  → 显示之前缓存的资料（离线模式）✅
  -> 联网后自动同步最新数据 ✅
```

---

## 注意事项

### ⚠️ JSONBin.io 限制
- **免费额度**：1000 次/天 API 请求
  - 预估够 5-10 人团队日常使用
  - 每 30 秒同步一次 ≈ 2880 次/天（超了！）
  - **解决方案**：改为 2-5 分钟同步一次，或只在有操作时同步
- **存储空间**：1MB per Bin
  - 只存元数据（不含大文件 Base64）
  - 大文件存在本地 IndexedDB
- **如果超出限额**：
  - 升级到付费版（$1/月起，很便宜）
  - 或切换到其他免费服务

### 💡 最佳实践
1. **大文件处理**：超过 10MB 的文件建议存网盘，只存链接
2. **定期导出备份**：虽然云端有数据，但本地导出更保险
3. **同步频率**：默认 2 分钟检查一次更新（可调整）
4. **团队规模**：建议 5-10 人以内（免费额度限制）

### 🔒 数据安全
- 云端数据通过 HTTPS 加密传输
- API Key 存在前端代码中（注意不要公开分享源码）
- 建议设置 Bin 的访问权限为需要 API Key 读写
- 敏感资料注意隐私（不要上传含个人信息的文件）

---

## 总结

这是一个**智能混合存储**的现代 Web 应用：

| 维度 | 评价 |
|------|------|
| 🎨 **视觉** | ★★★★★ 莫兰迪色系 + 静奢风格 |
| ⚡ **速度** | ★★★★★ 本地缓存秒开 |
| ☁️ **同步** | ★★★★☆ 自动云同步（需配置 JSONBin.io）|
| 👥 **协作** | ★★★★☆ 多人实时共享 |
| 💰 **成本** | ★★★★★ 免费或极低成本 |
| 🔒 **隐私** | ★★★★★ 数据加密 + 本地优先 |
| 📱 **跨平台** | ★★★★★ PC/手机/平板 |
| 📦 **存储** | ★★★★★ 本地无限 + 云端元数据 |

---

**这就是最终方案！准备开始实施吗？** 🚀
