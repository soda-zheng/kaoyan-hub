/* ============================================
   Database - IndexedDB 本地存储层
   ============================================ */

const DB_CONFIG = {
  name: 'KaoyanResourceDB',
  version: 1,
  stores: {
    resources: {
      keyPath: 'id',
      autoIncrement: false,
      indexes: [
        { name: 'type', keyPath: 'type', unique: false },
        { name: 'category', keyPath: 'category', unique: false },
        { name: 'uploadDate', keyPath: 'uploadDate', unique: false }
      ]
    },
    categories: { keyPath: 'name', autoIncrement: false },
    settings: { keyPath: 'key', autoIncrement: false },
    syncQueue: { keyPath: 'id', autoIncrement: false }
  }
};

const DEFAULT_CATEGORIES = [
  { name: '数学', order: 1, color: '#C9959A' },
  { name: '英语', order: 2, color: '#9BB0C4' },
  { name: '政治', order: 3, color: '#8FA68E' },
  { name: '专业课', order: 4, color: '#B8A088' },
  { name: '其他', order: 5, color: '#9E9994' }
];

let dbInstance = null;

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (dbInstance) { resolve(dbInstance); return; }

    const request = indexedDB.open(DB_CONFIG.name, DB_CONFIG.version);

    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      dbInstance = request.result;
      dbInstance.onversionchange = () => {
        dbInstance.close();
        dbInstance = null;
      };
      resolve(dbInstance);
    };

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains('resources')) {
        const store = db.createObjectStore('resources', { keyPath: DB_CONFIG.stores.resources.keyPath });
        DB_CONFIG.stores.resources.indexes.forEach(idx => {
          store.createIndex(idx.name, idx.keyPath, { unique: idx.unique });
        });
      }

      if (!db.objectStoreNames.contains('categories')) {
        db.createObjectStore('categories', { keyPath: DB_CONFIG.stores.categories.keyPath });
      }

      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: DB_CONFIG.stores.settings.keyPath });
      }

      if (!db.objectStoreNames.contains('syncQueue')) {
        db.createObjectStore('syncQueue', { keyPath: DB_CONFIG.stores.syncQueue.keyPath });
      }
    };
  });
}

async function initDefaultCategories() {
  const db = await openDatabase();
  const tx = db.transaction('categories', 'readonly');
  const store = tx.objectStore('categories');
  const countReq = store.count();

  return new Promise((resolve) => {
    countReq.onsuccess = async () => {
      if (countReq.result === 0) {
        const tx2 = db.transaction('categories', 'readwrite');
        const store2 = tx2.objectStore('categories');
        DEFAULT_CATEGORIES.forEach(cat => store2.put(cat));
        await new Promise(r => tx2.oncomplete = r);
      }
      resolve();
    };
  });
}

async function addResource(data) {
  const db = await openDatabase();
  const tx = db.transaction('resources', 'readwrite');
  const store = tx.objectStore('resources');

  const resource = {
    id: data.id || Utils.generateUUID(),
    type: data.type,
    title: data.title,
    category: data.category,
    data: data.data || null,
    fileName: data.fileName || '',
    fileType: data.fileType || '',
    fileSize: data.fileSize || 0,
    uploadDate: data.uploadDate || new Date().toISOString(),
    uploader: data.uploader || '',
    syncStatus: 'pending',
    lastSyncTime: null
  };

  return new Promise((resolve, reject) => {
    const req = store.put(resource);
    req.onsuccess = () => resolve(resource);
    req.onerror = () => reject(req.error);
  });
}

async function getResource(id) {
  const db = await openDatabase();
  const tx = db.transaction('resources', 'readonly');
  const store = tx.objectStore('resources');

  return new Promise((resolve, reject) => {
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllResources() {
  const db = await openDatabase();
  const tx = db.transaction('resources', 'readonly');
  const store = tx.objectStore('resources');
  const index = store.index('uploadDate');
  const req = index.openCursor(null, 'prev');
  const results = [];

  return new Promise((resolve, reject) => {
    req.onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        results.push(cursor.value);
        cursor.continue();
      } else {
        resolve(results);
      }
    };
    req.onerror = () => reject(req.error);
  });
}

async function updateResource(id, updates) {
  const db = await openDatabase();
  const tx = db.transaction('resources', 'readwrite');
  const store = tx.objectStore('resources');

  const existing = await getResource(id);
  if (!existing) throw new Error('Resource not found');

  const updated = { ...existing, ...updates, syncStatus: 'pending' };

  return new Promise((resolve, reject) => {
    const req = store.put(updated);
    req.onsuccess = () => resolve(updated);
    req.onerror = () => reject(req.error);
  });
}

async function deleteResource(id) {
  const db = await openDatabase();
  const tx = db.transaction('resources', 'readwrite');
  const store = tx.objectStore('resources');

  return new Promise((resolve, reject) => {
    const req = store.delete(id);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

async function searchResources(keyword) {
  if (!keyword) return getAllResources();

  const all = await getAllResources();
  const kw = keyword.toLowerCase();

  return all.filter(r =>
    (r.title && r.title.toLowerCase().includes(kw)) ||
    (r.fileName && r.fileName.toLowerCase().includes(kw)) ||
    (r.uploader && r.uploader.toLowerCase().includes(kw))
  );
}

async function getResourcesByCategory(category) {
  if (category === '全部') return getAllResources();

  const db = await openDatabase();
  const tx = db.transaction('resources', 'readonly');
  const index = tx.objectStore('resources').index('category');
  const req = index.getAll(category);

  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result.sort((a, b) =>
      new Date(b.uploadDate) - new Date(a.uploadDate)
    ));
    req.onerror = () => reject(req.error);
  });
}

async function getAllCategories() {
  const db = await openDatabase();
  const tx = db.transaction('categories', 'readonly');
  const store = tx.objectStore('categories');
  const req = store.getAll();

  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function addCategory(name) {
  const db = await openDatabase();
  const tx = db.transaction('categories', 'readwrite');
  const store = tx.objectStore('categories');

  const cat = { name, order: Date.now(), color: getRandomColor() };

  return new Promise((resolve, reject) => {
    const req = store.put(cat);
    req.onsuccess = () => resolve(cat);
    req.onerror = () => reject(req.error);
  });
}

async function deleteCategory(name) {
  const db = await openDatabase();
  const tx = db.transaction(['resources', 'categories'], 'readwrite');

  const resStore = tx.objectStore('resources');
  const catStore = tx.objectStore('categories');

  const resources = resStore.index('category').getAll(name);
  resources.onsuccess = () => {
    (resources.result || []).forEach(r => {
      r.category = '其他';
      resStore.put(r);
    });
  };

  return new Promise((resolve, reject) => {
    catStore.delete(name).onsuccess = () => resolve(true);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

function getRandomColor() {
  const colors = ['#C9959A', '#9BB0C4', '#8FA68E', '#B8A088', '#D4A574', '#7A9EC0'];
  return colors[Math.floor(Math.random() * colors.length)];
}

async function getResourcesCount() {
  const db = await openDatabase();
  const tx = db.transaction('resources', 'readonly');
  const req = tx.objectStore('resources').count();

  return new Promise((resolve) => {
    req.onsuccess = () => resolve(req.result);
  });
}

async function getTotalSize() {
  const all = await getAllResources();
  let total = 0;
  all.forEach(r => { if (r.fileSize) total += r.fileSize; });
  return total;
}

async function getCountByCategory() {
  const all = await getAllResources();
  const counts = {};
  all.forEach(r => { counts[r.category] = (counts[r.category] || 0) + 1; });
  return counts;
}

async function addToSyncQueue(action, resourceId, payload) {
  const db = await openDatabase();
  const tx = db.transaction('syncQueue', 'readwrite');
  const store = tx.objectStore('syncQueue');

  const item = {
    id: Utils.generateUUID(),
    action,
    resourceId,
    payload,
    createdAt: new Date().toISOString(),
    retryCount: 0
  };

  return new Promise((resolve, reject) => {
    const req = store.put(item);
    req.onsuccess = () => resolve(item);
    req.onerror = () => reject(req.error);
  });
}

async function getPendingSyncItems() {
  const db = await openDatabase();
  const tx = db.transaction('syncQueue', 'readonly');
  const req = tx.objectStore('syncQueue').getAll();

  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function markSyncCompleted(queueId) {
  const db = await openDatabase();
  const tx = db.transaction('syncQueue', 'readwrite');
  tx.objectStore('syncQueue').delete(queueId);
  return new Promise(r => tx.oncomplete = r);
}

async function markSyncFailed(queueId) {
  const db = await openDatabase();
  const tx = db.transaction('syncQueue', 'readwrite');
  const store = tx.objectStore('syncQueue');
  const item = await new Promise((res, rej) => {
    const req = store.get(queueId);
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });

  if (item) {
    item.retryCount = (item.retryCount || 0) + 1;
    store.put(item);
  }

  return new Promise(r => tx.oncomplete = r);
}

async function clearSyncQueue() {
  const db = await openDatabase();
  const tx = db.transaction('syncQueue', 'readwrite');
  tx.objectStore('syncQueue').clear();
  return new Promise(r => tx.oncomplete = r);
}

async function markResourceSynced(resourceId) {
  const db = await openDatabase();
  const tx = db.transaction('resources', 'readwrite');
  const store = tx.objectStore('resources');
  const existing = await new Promise((res, rej) => {
    const req = store.get(resourceId);
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });

  if (existing) {
    existing.syncStatus = 'synced';
    existing.lastSyncTime = new Date().toISOString();
    store.put(existing);
  }

  return new Promise(r => tx.oncomplete = r);
}

async function getSetting(key) {
  const db = await openDatabase();
  const tx = db.transaction('settings', 'readonly');
  const req = tx.objectStore('settings').get(key);

  return new Promise((resolve) => {
    req.onsuccess = () => resolve(req.result ? req.result.value : null);
  });
}

async function saveSetting(key, value) {
  const db = await openDatabase();
  const tx = db.transaction('settings', 'readwrite');
  tx.objectStore('settings').put({ key, value });
  return new Promise(r => tx.oncomplete = r);
}

async function exportAllData() {
  const [resources, categories, nickname] = await Promise.all([
    getAllResources(),
    getAllCategories(),
    getSetting('nickname')
  ]);

  let totalSize = 0;
  resources.forEach(r => { if (r.fileSize) totalSize += r.fileSize; });

  return {
    schemaVersion: '1.0',
    exportDate: new Date().toISOString(),
    exportedBy: nickname || '未知用户',
    statistics: {
      totalResources: resources.length,
      fileCount: resources.filter(r => r.type === 'file').length,
      linkCount: resources.filter(r => r.type === 'link').length,
      totalSize: Utils.formatFileSize(totalSize)
    },
    categories: categories.map(c => c.name),
    resources
  };
}

async function importData(jsonString, mode = 'merge') {
  let data;
  try {
    data = JSON.parse(jsonString);
  } catch (e) {
    throw new Error('无效的 JSON 文件格式');
  }

  if (!data.resources || !Array.isArray(data.resources)) {
    throw new Error('数据格式不正确，缺少 resources 字段');
  }

  const existingIds = new Set((await getAllResources()).map(r => r.id));
  let added = 0;
  let skipped = 0;
  let updated = 0;

  for (const resource of data.resources) {
    if (!resource.id) continue;

    if (mode === 'overwrite') {
      await addResource(resource);
      added++;
    } else {
      if (existingIds.has(resource.id)) {
        skipped++;
      } else {
        await addResource(resource);
        added++;
      }
    }
  }

  if (data.categories && Array.isArray(data.categories)) {
    for (const catName of data.categories) {
      const cats = await getAllCategories();
      if (!cats.find(c => c.name === catName)) {
        await addCategory(catName);
      }
    }
  }

  return { added, skipped, updated, total: data.resources.length };
}
