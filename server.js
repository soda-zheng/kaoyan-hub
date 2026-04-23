const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use(express.static(path.join(__dirname)));

const DATA_FILE = path.join(__dirname, 'data.json');

function loadData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    }
  } catch (e) {
    console.error('读取数据失败:', e);
  }
  return { resources: [], categories: ['数学', '英语', '政治', '专业课', '其他'] };
}

function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, 'uploads');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1e9) + path.extname(file.originalname);
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = [
      '.pdf', '.doc', '.docx', '.ppt', '.pptx',
      '.txt', '.zip', '.rar', '.xlsx', '.xls',
      '.png', '.jpg', '.jpeg', '.gif', '.webp'
    ];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) cb(null, true);
    else cb(new Error('不支持的文件类型: ' + ext));
  }
});

// API: 获取所有资料
app.get('/api/resources', (req, res) => {
  try {
    const data = loadData();

    let resources = data.resources || [];

    const { category, search, sort } = req.query;

    if (category && category !== '全部') {
      resources = resources.filter(r => r.category === category);
    }

    if (search) {
      const kw = search.toLowerCase();
      resources = resources.filter(r =>
        (r.title && r.title.toLowerCase().includes(kw)) ||
        (r.fileName && r.fileName.toLowerCase().includes(kw)) ||
        (r.uploader && r.uploader.toLowerCase().includes(kw))
      );
    }

    if (sort === 'name') resources.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    else if (sort === 'size') resources.sort((a, b) => (b.fileSize || 0) - (a.fileSize || 0));
    else resources.sort((a, b) => new Date(b.uploadDate || 0) - new Date(a.uploadDate || 0));

    res.json({ success: true, data: resources });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// API: 获取分类列表及统计
app.get('/api/categories', (req, res) => {
  try {
    const data = loadData();
    const resources = data.resources || [];
    const categories = data.categories || [];

    const counts = {};
    counts['全部'] = resources.length;
    categories.forEach(c => {
      counts[c] = resources.filter(r => r.category === c).length;
    });

    res.json({ success: true, data: { list: categories, counts } });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// API: 上传文件
app.post('/api/resources/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, error: '没有上传文件' });

    const { title, category, uploader } = req.body;

    const resource = {
      id: Date.now().toString(36) + Math.random().toString(36).substr(2, 9),
      type: 'file',
      title: title || req.file.originalname,
      category: category || '其他',
      fileName: req.file.originalname,
      fileType: req.file.mimetype,
      fileSize: req.file.size,
      filePath: '/uploads/' + req.file.filename,
      uploadDate: new Date().toISOString(),
      uploader: uploader || '匿名'
    };

    const data = loadData();
    data.resources = data.resources || [];
    data.resources.push(resource);
    saveData(data);

    res.json({ success: true, data: resource });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// API: 添加链接
app.post('/api/resources/link', (req, res) => {
  try {
    const { title, url, category, uploader } = req.body;

    if (!title || !url) return res.status(400).json({ success: false, error: '标题和链接不能为空' });

    const resource = {
      id: Date.now().toString(36) + Math.random().toString(36).substr(2, 9),
      type: 'link',
      title,
      category: category || '其他',
      data: url,
      fileName: '',
      fileType: 'text/url',
      fileSize: 0,
      filePath: url,
      uploadDate: new Date().toISOString(),
      uploader: uploader || '匿名'
    };

    const data = loadData();
    data.resources = data.resources || [];
    data.resources.push(resource);
    saveData(data);

    res.json({ success: true, data: resource });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// API: 删除资料
app.delete('/api/resources/:id', (req, res) => {
  try {
    const data = loadData();
    const index = (data.resources || []).findIndex(r => r.id === req.params.id);

    if (index === -1) return res.status(404).json({ success: false, error: '不存在' });

    const removed = data.resources[index];

    if (removed.type === 'file' && removed.filePath) {
      const fullPath = path.join(__dirname, removed.filePath.replace(/^\/uploads\//, 'uploads/'));
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    }

    data.resources.splice(index, 1);
    saveData(data);

    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// API: 添加分类
app.post('/api/categories', (req, res) => {
  try {
    const { name } = req.body;
    if (!name) return res.status(400).json({ success: false, error: '名称不能为空' });

    const data = loadData();
    data.categories = data.categories || [];

    if (data.categories.includes(name)) {
      return res.status(409).json({ success: false, error: '分类已存在' });
    }

    data.categories.push(name);
    saveData(data);

    res.json({ success: true, data: name });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// API: 删除分类
app.delete('/api/categories/:name', (req, res) => {
  try {
    const data = loadData();
    const name = decodeURIComponent(req.params.name);

    data.categories = (data.categories || []).filter(c => c !== name);

    (data.resources || []).forEach(r => {
      if (r.category === name) r.category = '其他';
    });

    saveData(data);

    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// API: 导出所有数据
app.get('/api/export', (req, res) => {
  try {
    const data = loadData();
    let totalSize = 0;
    (data.resources || []).forEach(r => { if (r.fileSize) totalSize += r.fileSize; });

    const exportData = {
      schemaVersion: '2.0',
      exportDate: new Date().toISOString(),
      statistics: {
        totalResources: (data.resources || []).length,
        fileCount: (data.resources || []).filter(r => r.type === 'file').length,
        linkCount: (data.resources || []).filter(r => r.type === 'link').length,
        totalSize
      },
      categories: data.categories || [],
      resources: data.resources || []
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=kaoyan-export-${new Date().toISOString().slice(0,10)}.json`);
    res.json(exportData);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// API: 导入数据
app.post('/api/import', (req, res) => {
  try {
    const importData = req.body;

    if (!importData.resources || !Array.isArray(importData.resources)) {
      return res.status(400).json({ success: false, error: '数据格式无效' });
    }

    const data = loadData();
    const existingIds = new Set((data.resources || []).map(r => r.id));

    let added = 0, skipped = 0;

    for (const item of importData.resources) {
      if (!item.id) continue;

      if (existingIds.has(item.id)) {
        skipped++;
      } else {
        (data.resources || []).push(item);
        added++;
      }
    }

    if (importData.categories && Array.isArray(importData.categories)) {
      for (const cat of importData.categories) {
        if (!(data.categories || []).includes(cat)) {
          (data.categories || []).push(cat);
        }
      }
    }

    saveData(data);

    res.json({ success: true, data: { added, skipped, total: importData.resources.length } });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 首页路由
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// 启动服务器
app.listen(PORT, () => {
  console.log(`\n🚀 考研资料库服务器已启动!`);
  console.log(`   本地访问: http://localhost:${PORT}`);
  console.log(`   局域网访问: http://${getLocalIP()}:${PORT}\n`);

  const dataDir = path.join(__dirname, 'uploads');
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

  if (!fs.existsSync(DATA_FILE)) {
    saveData({ resources: [], categories: ['数学', '英语', '政治', '专业课', '其他'] });
  }
});

function getLocalIP() {
  const interfaces = require('os').networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address;
    }
  }
  return 'localhost';
}
