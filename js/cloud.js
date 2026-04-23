/* ============================================
   Cloud - JSONBin.io 云端同步层
   ============================================ */

const CLOUD_CONFIG = {
  binId: '',
  apiKey: '',
  baseUrl: 'https://api.jsonbin.io/v3',
  syncInterval: 120000,
  maxRetries: 3,
  retryDelay: 5000
};

let syncTimer = null;
let isSyncing = false;

function isCloudEnabled() {
  return !!(CLOUD_CONFIG.binId && CLOUD_CONFIG.apiKey);
}

async function cloudFetchData() {
  if (!isCloudEnabled()) throw new Error('云端未配置');

  const url = `${CLOUD_CONFIG.baseUrl}/b/${CLOUD_CONFIG.binId}/latest`;

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'X-Master-Key': CLOUD_CONFIG.apiKey,
      'X-Bin-Meta': 'false'
    }
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error('API Key 无效或权限不足');
    }
    if (response.status === 404) {
      throw new Error('Bin ID 不存在');
    }
    if (response.status === 429) {
      throw new Error('请求过于频繁，请稍后再试');
    }
    throw new Error(`云端请求失败 (${response.status})`);
  }

  return await response.json();
}

async function cloudPushData(data) {
  if (!isCloudEnabled()) throw new Error('云端未配置');

  const url = `${CLOUD_CONFIG.baseUrl}/b/${CLOUD_CONFIG.binId}`;

  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'X-Master-Key': CLOUD_CONFIG.apiKey,
      'X-Bin-Versioning': 'false'
    },
    body: JSON.stringify(data)
  });

  if (!response.ok) {
    if (response.status === 413) {
      throw new Error('数据过大，超出存储限制');
    }
    throw new Error(`上传失败 (${response.status})`);
  }

  return await response.json();
}

function prepareCloudData(resources, categories) {
  return {
    schemaVersion: '1.0',
    lastUpdated: new Date().toISOString(),
    categories: categories.map(c => c.name),
    resources: resources.map(r => ({
      id: r.id,
      type: r.type,
      title: r.title,
      category: r.category,
      fileName: r.fileName,
      fileType: r.fileType,
      fileSize: r.fileSize,
      uploadDate: r.uploadDate,
      uploader: r.uploader,
      data: null,
      dataHash: r.data ? Utils.calculateSimpleHash(r.data) : null,
      isLargeFile: (r.type === 'file' && r.fileSize > 512000)
    }))
  };
}

async function syncFromCloud() {
  if (!isCloudEnabled() || isSyncing) return { updated: false };

  isSyncing = true;
  updateSyncUI('syncing');

  try {
    console.log('[Cloud] 开始从云端拉取数据...', CLOUD_CONFIG.binId);
    const cloudData = await cloudFetchData();
    console.log('[Cloud] 云端数据:', cloudData);

    if (!cloudData || typeof cloudData !== 'object') {
      console.log('[Cloud] 云数据为空或格式异常');
      isSyncing = false;
      updateSyncUI('success');
      return { updated: false };
    }

    const resources = cloudData.resources;

    if (!Array.isArray(resources)) {
      console.log('[Cloud] resources 不是数组，尝试兼容格式');
      isSyncing = false;
      updateSyncUI('success');
      return { updated: false };
    }

    if (resources.length === 0) {
      console.log('[Cloud] 云端资料列表为空（正常，首次使用）');
      isSyncing = false;
      updateSyncUI('success');
      return { updated: false };
    }

    const localResources = await getAllResources();
    const localMap = new Map(localResources.map(r => [r.id, r]));

    let addedCount = 0;

    for (const cloudRes of resources) {
      if (!cloudRes.id) continue;

      const local = localMap.get(cloudRes.id);

      if (!local) {
        cloudRes.syncStatus = 'synced';
        cloudRes.lastSyncTime = new Date().toISOString();

        try {
          await addResource(cloudRes);
          addedCount++;
          console.log(`[Cloud] 新增资料: ${cloudRes.title}`);
        } catch (e) {
          console.error(`[Cloud] 添加资料失败: ${cloudRes.title}`, e);
        }
      } else {
        const cloudDate = new Date(cloudRes.uploadDate);
        const localDate = new Date(local.uploadDate);

        if (cloudDate > localDate && !isNaN(cloudDate.getTime())) {
          cloudRes.data = local.data;
          cloudRes.syncStatus = 'synced';
          cloudRes.lastSyncTime = new Date().toISOString();
          try {
            await addResource(cloudRes);
          } catch (e) {
            console.error(`[Cloud] 更新资料失败`, e);
          }
        }
        localMap.delete(cloudRes.id);
      }
    }

    isSyncing = false;
    updateSyncUI('success');

    if (addedCount > 0) {
      return { updated: true, added: addedCount };
    }

    return { updated: false };

  } catch (error) {
    console.error('[Cloud] 从云端同步失败:', error.message, error);
    isSyncing = false;
    updateSyncUI('error', error.message);

    if (navigator.onLine) {
      return { updated: false, error: error.message };
    }
    return { updated: false, error: '离线状态' };
  }
}

async function syncToCloud() {
  if (!isCloudEnabled() || isSyncing) return;

  try {
    const [resources, categories] = await Promise.all([
      getAllResources(),
      getAllCategories()
    ]);

    const cloudData = prepareCloudData(resources, categories);
    await cloudPushData(cloudData);

    const pendingItems = await getPendingSyncQueue();

    for (const item of pendingItems) {
      await markSyncCompleted(item.id);
    }

    for (const resource of resources) {
      if (resource.syncStatus !== 'synced') {
        await markResourceSynced(resource.id);
      }
    }

    updateSyncUI('success');

  } catch (error) {
    console.error('同步到云端失败:', error);
    updateSyncUI('error', error.message);
  }
}

async function getPendingSyncQueue() {
  const all = await getPendingSyncItems();
  return all.filter(item => item.retryCount < CLOUD_CONFIG.maxRetries);
}

function startAutoSync() {
  if (!isCloudEnabled()) return;

  stopAutoSync();

  syncTimer = setInterval(async () => {
    if (navigator.onLine && !isSyncing) {
      await syncFromCloud();

      const pending = await getPendingSyncQueue();
      if (pending.length > 0) {
        await syncToCloud();
      }
    }
  }, CLOUD_CONFIG.syncInterval);
}

function stopAutoSync() {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
}

async function manualSync() {
  if (!isCloudEnabled()) {
    Utils.showToast('云端未配置，请在 cloud.js 中设置 Bin ID 和 API Key', 'warning');
    return;
  }

  updateSyncUI('syncing');

  try {
    const fromResult = await syncFromCloud();
    await syncToCloud();

    if (fromResult.updated) {
      Utils.showToast(`已同步 ${fromResult.added || 0} 个新资料`, 'success');
    } else {
      Utils.showToast('已是最新数据', 'info');
    }

    if (typeof window.appInstance !== 'undefined' && window.appInstance.renderAll) {
      await window.appInstance.renderAll();
    }

  } catch (e) {
    Utils.showToast('同步失败: ' + e.message, 'error');
  }
}

function updateSyncUI(status, message) {
  const dot = document.getElementById('syncDot');
  const text = document.getElementById('syncText');

  if (!dot || !text) return;

  dot.className = 'sync-dot';

  switch (status) {
    case 'syncing':
      dot.classList.add('syncing');
      text.textContent = '同步中...';
      break;
    case 'success':
      text.textContent = '已同步';
      break;
    case 'error':
      dot.classList.add('error');
      text.textContent = message ? '同步失败' : '离线';
      break;
    case 'offline':
      dot.classList.add('offline');
      text.textContent = '离线';
      break;
    default:
      text.textContent = status;
  }
}

function handleOnlineStatus() {
  if (navigator.onLine) {
    updateSyncUI('syncing');
    setTimeout(() => {
      syncFromCloud().then(result => {
        if (result.updated && typeof window.appInstance !== 'undefined' && window.appInstance.renderAll) {
          window.appInstance.renderAll();
        }
      });
    }, 1000);
  } else {
    updateSyncUI('offline');
  }
}

window.addEventListener('online', handleOnlineStatus);
window.addEventListener('offline', () => updateSyncUI('offline'));
