/* ============================================
   App v4 - Minimal Pro
   极简专业风 · Lucide Icons
   ============================================ */

const API = '/api';
let currentCategory = '全部';
let searchKeyword = '';
let pendingFiles = [];
let allCategories = [];

const CATEGORY_COLORS = {
  '数学': '#4472B8',
  '英语': '#C75B39',
  '政治': '#C94B4B',
  '专业课': '#4A9D6E',
  '其他': '#9E998E'
};

const COLOR_POOL = ['#4472B8', '#C75B39', '#4A9D6E', '#C48A2C', '#8B6BB0', '#C94B4B', '#5B8FB9', '#D17A59'];

function getCategoryColor(name) {
  if (CATEGORY_COLORS[name]) return CATEGORY_COLORS[name];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return COLOR_POOL[Math.abs(hash) % COLOR_POOL.length];
}

async function api(path, options = {}) {
  const url = API + path;
  const opts = { headers: { 'Content-Type': 'application/json' }, ...options };
  if (opts.body && typeof opts.body === 'object') opts.body = JSON.stringify(opts.body);
  const res = await fetch(url, opts);
  const data = await res.json();
  if (!data.success) throw new Error(data.error || '请求失败');
  return data;
}

function escapeHtml(str) {
  if (!str) return '';
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return (bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0) + ' ' + u[i];
}

function formatRelativeTime(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const diff = Date.now() - d.getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return '刚刚';
  const m = Math.floor(s / 60);
  if (m < 60) return m + '分钟前';
  const h = Math.floor(m / 60);
  if (h < 24) return h + '小时前';
  const day = Math.floor(h / 24);
  if (day < 7) return day + '天前';
  const mon = d.getMonth() + 1;
  const day2 = d.getDate();
  return mon + '月' + day2 + '日';
}

function getFileTypeInfo(mimeType) {
  const map = {
    'application/pdf': { label: 'PDF', cls: 'pdf' },
    'application/msword': { label: 'Word', cls: 'word' },
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { label: 'Word', cls: 'word' },
    'application/vnd.ms-powerpoint': { label: 'PPT', cls: 'ppt' },
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': { label: 'PPT', cls: 'ppt' },
    'text/plain': { label: 'TXT', cls: 'txt' },
    'text/url': { label: 'Link', cls: 'link' },
    'image/png': { label: 'IMG', cls: 'img' },
    'image/jpeg': { label: 'IMG', cls: 'img' }
  };
  return map[mimeType] || { label: 'File', cls: 'other' };
}

function showToast(msg, type = 'success') {
  const icons = { success: '✓', error: '✕', warning: '⚠', info: 'ℹ' };
  const stack = document.getElementById('toastStack');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span class="toast-icon">${icons[type]}</span><span>${escapeHtml(msg)}</span>`;
  stack.appendChild(toast);
  setTimeout(() => { toast.classList.add('out'); setTimeout(() => toast.remove(), 300); }, 3000);
}

function showModal(id) { document.getElementById(id).classList.add('active'); }
function hideModal(id) { document.getElementById(id).classList.remove('active'); }

function showConfirm(title, msg, icon = '!') {
  return new Promise(resolve => {
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMsg').textContent = msg;
    showModal('confirmModal');
    const ok = () => { hideModal('confirmModal'); document.getElementById('confirmOk').removeEventListener('click', ok); resolve(true); };
    const cancel = () => { hideModal('confirmModal'); document.getElementById('confirmCancel').removeEventListener('click', cancel); resolve(false); };
    document.getElementById('confirmOk').addEventListener('click', ok);
    document.getElementById('confirmCancel').addEventListener('click', cancel);
  });
}

async function loadCategories() {
  try {
    const res = await api('/categories');
    allCategories = res.data.list || [];
    renderSidebar(res.data.counts || {});
    populateCategorySelects(allCategories);
  } catch (e) {
    console.error('[App] 加载分类失败:', e);
    allCategories = ['数学', '英语', '政治', '专业课', '其他'];
    renderSidebar({});
    populateCategorySelects(allCategories);
  }
}

function renderSidebar(counts) {
  const list = document.getElementById('categoryList');
  const items = [{ name: '全部', count: counts['全部'] || 0 }, ...allCategories.map(c => ({ name: c, count: counts[c] || 0 }))];

  list.innerHTML = items.map(item => {
    const dotColor = item.name === '全部' ? 'var(--accent)' : getCategoryColor(item.name);
    return `
    <li class="category-item ${item.name === currentCategory ? 'active' : ''}" data-cat="${escapeHtml(item.name)}">
      <span class="category-name">
        <span class="category-dot" style="background:${dotColor}"></span>
        ${escapeHtml(item.name)}
      </span>
      <span class="category-count">${item.count}</span>
    </li>`;
  }).join('');

  list.querySelectorAll('.category-item').forEach(el => {
    el.addEventListener('click', () => {
      currentCategory = el.dataset.cat;
      list.querySelectorAll('.category-item').forEach(e => e.classList.remove('active'));
      el.classList.add('active');

      const titleEl = document.getElementById('pageTitle');
      titleEl.style.animation = 'none';
      titleEl.offsetHeight;
      titleEl.style.animation = 'fadeInUp 0.3s ease';
      titleEl.textContent = currentCategory === '全部' ? '全部资料' : currentCategory;

      loadResources();
    });
  });
}

function populateCategorySelects(cats) {
  const html = cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  ['uploadCategory', 'linkCategory'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  });
}

async function loadResources() {
  try {
    const params = new URLSearchParams();
    if (currentCategory !== '全部') params.set('category', currentCategory);
    if (searchKeyword) params.set('search', searchKeyword);

    const res = await api('/resources?' + params.toString());
    const resources = res.data || [];
    renderGrid(resources);
    updateCount(resources.length);
  } catch (e) {
    console.error('[App] 加载资源失败:', e);
    renderGrid([]);
  }
}

function renderGrid(resources) {
  const grid = document.getElementById('gridContainer');
  const empty = document.getElementById('emptyState');

  if (!resources || resources.length === 0) {
    grid.innerHTML = '';
    empty.style.display = 'flex';
    return;
  }

  empty.style.display = 'none';

  grid.innerHTML = resources.map(r => {
    const typeInfo = r.type === 'link'
      ? { label: 'Link', cls: 'link' }
      : getFileTypeInfo(r.fileType);

    const timeStr = formatRelativeTime(r.uploadDate);
    const sizeStr = r.type === 'file' && r.fileSize ? formatFileSize(r.fileSize) : '';

    const actions = r.type === 'link'
      ? `<button class="card-action-btn copy" title="复制链接" data-id="${r.id}" data-url="${escapeHtml(r.data || r.filePath)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px;stroke-width:2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg></button>
         <button class="card-action-btn delete" title="删除" data-id="${r.id}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px;stroke-width:2"><polyline points="3,6 5,6 21,6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg></button>`
      : `<button class="card-action-btn download" title="下载" data-id="${r.id}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px;stroke-width:2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7,10 12,15 17,10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></button>
         <button class="card-action-btn delete" title="删除" data-id="${r.id}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px;stroke-width:2"><polyline points="3,6 5,6 21,6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg></button>`;

    return `<article class="card" data-id="${r.id}">
      <div class="card-top">
        <span class="type-badge ${typeInfo.cls}">${typeInfo.label}</span>
        <h3 class="card-title">${escapeHtml(r.title)}</h3>
      </div>
      <div class="card-meta">
        ${sizeStr ? `<span class="meta-item">${sizeStr}</span>` : ''}
        <span class="meta-item">${timeStr}</span>
      </div>
      <div class="card-footer">
        <span class="uploader-name">${escapeHtml(r.uploader || '匿名')}</span>
        <div class="card-actions">${actions}</div>
      </div>
    </article>`;
  }).join('');
}

function updateCount(n) {
  const el = document.getElementById('resourceCount');
  if (el) el.textContent = n + ' 个文件';
}

async function handleUpload() {
  if (pendingFiles.length === 0) return;

  const title = document.getElementById('uploadTitle').value.trim();
  const category = document.getElementById('uploadCategory').value;
  let uploader = document.getElementById('uploaderName').value.trim();

  if (!title) { showToast('请输入标题', 'warning'); return; }
  if (!uploader) uploader = localStorage.getItem('kr_nickname') || '匿名';

  hideModal('uploadModal');
  showToast(`正在上传 ${pendingFiles.length} 个文件...`, 'info');

  let success = 0;

  for (const file of pendingFiles) {
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', title || file.name);
      formData.append('category', category);
      formData.append('uploader', uploader);

      const res = await fetch(API + '/resources/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (data.success) success++;
      else console.error('上传失败:', file.name, data.error);
    } catch (e) {
      console.error('上传异常:', file.name, e);
    }
  }

  pendingFiles = [];

  if (success > 0) {
    showToast(`成功上传 ${success} 个文件！`, 'success');
    await Promise.all([loadResources(), loadCategories()]);
  } else {
    showToast('上传失败，请重试', 'error');
  }
}

async function handleAddLink() {
  const title = document.getElementById('linkTitle').value.trim();
  const url = document.getElementById('linkUrl').value.trim();
  const category = document.getElementById('linkCategory').value;
  let uploader = document.getElementById('linkUploader').value.trim();

  if (!title || !url) { showToast('标题和链接不能为空', 'warning'); return; }
  try { new URL(url); } catch { showToast('链接格式无效', 'error'); return; }
  if (!uploader) uploader = localStorage.getItem('kr_nickname') || '匿名';

  try {
    await api('/resources/link', { method: 'POST', body: { title, url, category, uploader } });
    hideModal('linkModal');
    showToast(`链接"${title}" 已添加`, 'success');
    await Promise.all([loadResources(), loadCategories()]);
  } catch (e) {
    showToast('添加失败: ' + e.message, 'error');
  }
}

async function handleDownload(id) {
  try {
    const res = await api('/resources');
    const resource = (res.data || []).find(r => r.id === id);
    if (!resource) { showToast('资料不存在', 'error'); return; }

    if (resource.type === 'link') {
      window.open(resource.data || resource.filePath, '_blank');
      return;
    }

    const filePath = resource.filePath;
    if (!filePath) { showToast('文件路径无效', 'error'); return; }

    const a = document.createElement('a');
    a.href = filePath;
    a.download = resource.fileName || 'download';
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast('开始下载', 'success');
  } catch (e) {
    showToast('下载失败: ' + e.message, 'error');
  }
}

async function handleDelete(id) {
  const confirmed = await showConfirm('删除资料', '确定要删除吗？此操作无法撤销。', '!');
  if (!confirmed) return;

  try {
    await api('/resources/' + id, { method: 'DELETE' });

    const card = document.querySelector(`.card[data-id="${id}"]`);
    if (card) {
      card.style.animation = 'fadeOut 0.3s ease forwards';
      setTimeout(() => card.remove(), 300);
    }

    showToast('已删除', 'success');
    setTimeout(async () => { await Promise.all([loadResources(), loadCategories()]); }, 320);
  } catch (e) {
    showToast('删除失败: ' + e.message, 'error');
  }
}

function handleFileSelect(files) {
  pendingFiles = Array.from(files);
  renderFilePreview();
  document.getElementById('uploadForm').style.display = 'block';
  document.getElementById('confirmUpload').disabled = false;
  if (pendingFiles[0]) {
    document.getElementById('uploadTitle').value = pendingFiles[0].name.replace(/\.[^/.]+$/, '');
    document.getElementById('uploaderName').value = localStorage.getItem('kr_nickname') || '';
  }
  showModal('uploadModal');
}

function renderFilePreview() {
  const container = document.getElementById('filePreviewList');
  if (pendingFiles.length === 0) { container.style.display = 'none'; return; }
  container.style.display = 'block';
  container.innerHTML = pendingFiles.map((f, i) => `
    <div class="file-preview-item" data-idx="${i}">
      <span class="file-preview-name">${escapeHtml(f.name)}</span>
      <span class="file-preview-size">${formatFileSize(f.size)}</span>
      <span class="file-preview-remove" data-idx="${i}">×</span>
    </div>
  `).join('');
  container.querySelectorAll('.file-preview-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      pendingFiles.splice(+btn.dataset.idx, 1);
      renderFilePreview();
      if (pendingFiles.length === 0) document.getElementById('uploadForm').style.display = 'none';
    });
  });
}

function bindEvents() {
  // Search
  document.getElementById('searchInput').addEventListener('input', (() => {
    let timer;
    return (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => { searchKeyword = e.target.value.trim(); loadResources(); }, 300);
    };
  })());

  // Upload
  document.getElementById('uploadBtn').addEventListener('click', () => {
    document.getElementById('fileInput').value = '';
    handleFileSelect([]);
  });
  document.getElementById('fileInput').addEventListener('change', e => handleFileSelect(e.target.files));
  document.getElementById('browseFiles').addEventListener('click', () => document.getElementById('fileInput').click());
  document.getElementById('dropZone').addEventListener('click', () => document.getElementById('fileInput').click());
  document.getElementById('confirmUpload').addEventListener('click', handleUpload);

  // Link
  document.getElementById('linkBtn').addEventListener('click', () => {
    document.getElementById('linkTitle').value = '';
    document.getElementById('linkUrl').value = '';
    document.getElementById('linkUploader').value = localStorage.getItem('kr_nickname') || '';
    showModal('linkModal');
  });
  document.getElementById('confirmLink').addEventListener('click', handleAddLink);

  // Export/Import
  document.getElementById('exportBtn').addEventListener('click', async () => {
    try {
      window.location.href = API + '/export';
      showToast('导出中...', 'info');
    } catch (e) { showToast('导出失败', 'error'); }
  });
  document.getElementById('importInput').addEventListener('change', async (e) => {
    if (!e.target.files[0]) return;
    try {
      const text = await e.target.files[0].text();
      const json = JSON.parse(text);
      const res = await api('/import', { method: 'POST', body: json });
      showToast(`导入完成：新增 ${res.data.added} 个，跳过 ${res.data.skipped} 个`, 'success');
      await Promise.all([loadResources(), loadCategories()]);
    } catch (err) { showToast('导入失败: ' + err.message, 'error'); }
    e.target.value = '';
  });

  // Category add
  document.getElementById('addCategoryBtn').addEventListener('click', async () => {
    const name = prompt('输入新分类名称：');
    if (!name || !name.trim()) return;
    try {
      await api('/categories', { method: 'POST', body: { name: name.trim() } });
      showToast(`分类 "${name.trim()}" 已添加`, 'success');
      await loadCategories();
      loadResources();
    } catch (e) { showToast(e.message, 'warning'); }
  });

  // Grid actions (event delegation)
  document.getElementById('gridContainer').addEventListener('click', (e) => {
    const btn = e.target.closest('.card-action-btn');
    if (!btn) return;
    e.stopPropagation();
    const id = btn.closest('.card').dataset.id;
    if (btn.classList.contains('download')) handleDownload(id);
    else if (btn.classList.contains('delete')) handleDelete(id);
    else if (btn.classList.contains('copy')) {
      navigator.clipboard.writeText(btn.dataset.url).then(
        () => showToast('链接已复制', 'success'),
        () => showToast('复制失败', 'error')
      );
    }
  });

  // Modal close
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => hideModal(btn.dataset.close));
  });
  document.querySelectorAll('.modal-overlay').forEach(ov => {
    ov.addEventListener('click', e => { if (e.target === ov) ov.classList.remove('active'); });
  });

  // Keyboard
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); document.getElementById('searchInput').focus(); }
  });

  // Drag & drop
  ['dragenter', 'dragover'].forEach(evt => {
    document.addEventListener(evt, e => { e.preventDefault(); document.getElementById('dropZone')?.classList.add('drag-over'); }, false);
  });
  ['dragleave', 'drop'].forEach(evt => {
    document.addEventListener(evt, e => { e.preventDefault(); document.getElementById('dropZone')?.classList.remove('drag-over'); }, false);
  });
  document.addEventListener('drop', e => {
    if (e.dataTransfer.files.length > 0) { handleFileSelect(e.dataTransfer.files); showModal('uploadModal'); }
  }, false);
}

// Init
document.addEventListener('DOMContentLoaded', async () => {
  bindEvents();
  await Promise.all([loadCategories(), loadResources()]);

  if (!localStorage.getItem('kr_nickname')) {
    const name = prompt('请输入你的昵称（方便识别上传者）：');
    if (name && name.trim()) localStorage.setItem('kr_nickname', name.trim());
  }

  console.log('[App v3] 考研资料库就绪 · Warm Paper Theme');
});
