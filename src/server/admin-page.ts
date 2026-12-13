const ADMIN_PAGE = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<link rel="icon" type="image/png" href="/admin/favicon.png?v=1" />
<title>CineLab Server</title>
<style>
:root { color-scheme: dark; --bg:#111315; --panel:#191c1f; --border:#2a2f35; --fg:#e6e8ea; --muted:#8b929a; --accent:#4c8dff; --danger:#ef4444; --ok:#22c55e; }
* { box-sizing: border-box; }
body { margin:0; font:13px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; background:var(--bg); color:var(--fg); }
header { display:flex; align-items:center; justify-content:space-between; padding:14px 20px; border-bottom:1px solid var(--border); }
h1 { margin:0; font-size:15px; }
main { max-width:1080px; margin:0 auto; padding:24px 20px 48px; }
.panel { background:var(--panel); border:1px solid var(--border); border-radius:10px; padding:16px; margin-bottom:16px; }
.panel-head { display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:10px; }
label { display:block; margin:10px 0 4px; color:var(--muted); font-size:12px; }
input, select { width:100%; padding:8px 10px; border-radius:6px; border:1px solid var(--border); background:#0d0f11; color:var(--fg); }
.row { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:12px; }
.check { display:flex; align-items:center; gap:8px; margin-top:26px; }
.check input { width:auto; }
button { margin-top:14px; padding:8px 14px; border-radius:6px; border:0; background:var(--accent); color:#fff; cursor:pointer; }
button.secondary { background:#2a2f35; }
button.danger { background:var(--danger); }
button.small { margin:0; padding:3px 8px; font-size:12px; }
table { width:100%; border-collapse:collapse; }
th,td { text-align:left; padding:8px 6px; border-bottom:1px solid var(--border); font-size:12px; vertical-align:middle; }
th { color:var(--muted); font-weight:500; }
.muted { color:var(--muted); }
.error { color:var(--danger); margin-top:10px; }
.hidden { display:none; }
code { background:#0d0f11; padding:2px 6px; border-radius:4px; }
.badge { display:inline-block; padding:1px 7px; border-radius:999px; background:#2a2f35; font-size:11px; }
.badge.active { color:var(--ok); }
.badge.disabled { color:var(--muted); }
.actions { display:flex; gap:6px; flex-wrap:wrap; }
.actions button { margin:0; }
</style>
</head>
<body>
<header><h1>CineLab Server · 管理页</h1><span class="muted" id="version"></span></header>
<main>
  <section id="login" class="panel">
    <div class="muted">使用服务器账号登录；只有管理员可以查看此页。</div>
    <label>用户名 / Username</label><input id="name" autocomplete="username" />
    <label>密码 / Password</label><input id="password" type="password" autocomplete="current-password" />
    <button id="loginBtn">登录 / Sign in</button>
    <div id="loginError" class="error hidden"></div>
  </section>

  <section id="dashboard" class="hidden">
    <div class="panel">
      <div class="panel-head">
        <strong>概览 / Overview</strong>
        <button id="logoutBtn" class="secondary" style="margin:0">退出 / Sign out</button>
      </div>
      <div id="overview" class="muted"></div>
    </div>

    <div class="panel">
      <div class="panel-head"><strong>存储与备份策略 / Storage &amp; backup policy</strong></div>
      <div class="row">
        <div><label>资产库配额 (GB，0 不限) / Quota (GB)</label><input id="quotaGb" type="number" min="0" step="0.1" /></div>
        <div><label>备份间隔 (小时) / Interval (hours)</label><input id="backupHours" type="number" min="1" max="720" step="1" /></div>
        <div><label>保留份数 / Retention</label><input id="backupKeep" type="number" min="1" max="90" step="1" /></div>
        <div><label>配额预警 (%) / Quota alert</label><input id="quotaAlert" type="number" min="0" max="100" step="1" /></div>
        <div class="check"><input id="backupEnabled" type="checkbox" /><span>启用自动备份 / Enabled</span></div>
      </div>
      <div class="row" style="margin-top:10px">
        <div><label>S3 Endpoint / 对象存储地址</label><input id="offsiteEndpoint" placeholder="https://s3.example.com" /></div>
        <div><label>S3 Region</label><input id="offsiteRegion" placeholder="us-east-1" /></div>
        <div><label>S3 Bucket</label><input id="offsiteBucket" placeholder="cinelab-backups" /></div>
        <div><label>Key Prefix</label><input id="offsitePrefix" placeholder="cinelab-backups" /></div>
      </div>
      <div class="row" style="margin-top:10px">
        <div><label>Access Key Env / 访问密钥环境变量</label><input id="offsiteAccessEnv" placeholder="CINELAB_S3_ACCESS_KEY" /></div>
        <div><label>Secret Key Env / 私钥环境变量</label><input id="offsiteSecretEnv" placeholder="CINELAB_S3_SECRET_KEY" /></div>
        <div class="check"><input id="offsitePathStyle" type="checkbox" /><span>Path-style / 路径风格</span></div>
        <div class="check"><input id="offsiteEnabled" type="checkbox" /><span>启用异地备份 / Offsite backup</span></div>
      </div>
      <button id="saveSettingsBtn">保存设置 / Save</button>
      <span id="settingsHint" class="muted" style="margin-left:10px"></span>
    </div>

    <div class="panel">
      <div class="panel-head"><strong>团队品牌 / Team branding</strong></div>
      <div class="row">
        <div><label>水印文字 / Watermark text</label><input id="watermarkText" maxlength="80" placeholder="CineLab Team" /></div>
        <div><label>水印位置 / Position</label>
          <select id="watermarkPosition">
            <option value="bottom-right">右下 / Bottom right</option>
            <option value="bottom-left">左下 / Bottom left</option>
            <option value="top-right">右上 / Top right</option>
            <option value="top-left">左上 / Top left</option>
          </select>
        </div>
        <div><label>不透明度 (0-1) / Opacity</label><input id="watermarkOpacity" type="number" min="0" max="1" step="0.05" /></div>
        <div class="check"><input id="introEnabled" type="checkbox" /><span>渲染时加片头 / Use intro</span></div>
      </div>
      <div class="row" style="margin-top:10px">
        <div><label>片头 MP4 / Intro video</label><input id="introFile" type="file" accept="video/mp4" /></div>
        <div class="check"><button id="uploadIntroBtn" class="secondary" style="margin:0">上传片头 / Upload intro</button></div>
        <div class="check"><button id="removeIntroBtn" class="danger" style="margin:0">移除片头 / Remove intro</button></div>
        <div><label>当前片头 / Current intro</label><div id="introStatus" class="muted"></div></div>
      </div>
      <div id="brandingHint" class="muted" style="margin-top:8px"></div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <strong>备份 / Backups</strong>
        <button id="createBackupBtn" class="secondary" style="margin:0">立即备份 / Back up now</button>
      </div>
      <table><thead><tr><th>ID</th><th>时间</th><th>原因</th><th>大小</th><th>操作</th></tr></thead><tbody id="backups"></tbody></table>
      <div id="backupHint" class="muted" style="margin-top:8px"></div>
      <div class="panel-head" style="margin-top:14px">
        <strong>异地备份 / Offsite backups</strong>
        <button id="refreshOffsiteBtn" class="secondary" style="margin:0">刷新 / Refresh</button>
      </div>
      <table><thead><tr><th>Key</th><th>时间</th><th>大小</th><th>操作</th></tr></thead><tbody id="offsiteBackups"></tbody></table>
      <div id="offsiteHint" class="muted" style="margin-top:8px"></div>
    </div>

    <div class="panel">
      <div class="panel-head"><strong>项目 / Projects</strong></div>
      <table><thead><tr><th>名称</th><th>ID</th><th>画布</th><th>大小</th><th>更新时间</th><th>操作</th></tr></thead><tbody id="projects"></tbody></table>
    </div>

    <div class="panel">
      <div class="panel-head"><strong>成员 / Members</strong></div>
      <table><thead><tr><th>用户名</th><th>角色</th><th>状态</th><th>ID</th><th>操作</th></tr></thead><tbody id="users"></tbody></table>
    </div>

    <div class="panel">
      <div class="panel-head"><strong>邀请码 / Invite code</strong></div>
      <div><code id="invite"></code></div>
      <button id="rotateBtn" class="secondary">轮换 / Rotate</button>
    </div>
  </section>
</main>
<script>
const state = { token: localStorage.getItem('cinelab-server-token') || '' };
const $ = (id) => document.getElementById(id);
function showError(message) { const el = $('loginError'); el.textContent = message; el.classList.remove('hidden'); }
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
function formatBytes(bytes) {
  const units = ['B','KB','MB','GB','TB'];
  let value = Number(bytes) || 0; let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return (unit === 0 ? value.toFixed(0) : value.toFixed(1)) + ' ' + units[unit];
}
async function api(path, options = {}) {
  const headers = { 'X-CineLab-Api-Version': '1', ...(options.headers || {}) };
  if (state.token) headers.Authorization = 'Bearer ' + state.token;
  if (options.body) headers['Content-Type'] = 'application/json';
  const response = await fetch(path, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || data.error || ('HTTP ' + response.status));
  return data;
}
let overview = null;
async function refresh() {
  overview = await api('/api/admin/overview');
  $('version').textContent = 'v' + overview.version + (overview.https ? ' · HTTPS' : ' · HTTP');
  const storage = overview.storage;
  $('overview').textContent = '项目 ' + overview.projects + ' · 成员 ' + overview.users + ' · 在线会话 ' + overview.sessions
    + ' · 资产库 ' + formatBytes(storage.libraryBytes) + ' · 项目 ' + formatBytes(storage.projectBytes)
    + ' · 备份 ' + formatBytes(storage.backupBytes)
    + ' · 配额 ' + (storage.quotaBytes > 0 ? formatBytes(storage.quotaBytes) : '不限')
    + (storage.quotaBytes > 0 ? ' · 已用 ' + Number(storage.usagePercent || 0).toFixed(1) + '%' : '');

  const settings = overview.settings;
  $('quotaGb').value = settings.storageQuotaBytes > 0 ? (settings.storageQuotaBytes / 1024 / 1024 / 1024).toFixed(2) : '0';
  $('backupHours').value = settings.backupIntervalHours;
  $('backupKeep').value = settings.backupRetention;
  $('quotaAlert').value = settings.quotaAlertPercent ?? 80;
  $('backupEnabled').checked = !!settings.backupEnabled;
  const offsite = settings.offsite || {};
  $('offsiteEndpoint').value = offsite.endpoint || '';
  $('offsiteRegion').value = offsite.region || 'us-east-1';
  $('offsiteBucket').value = offsite.bucket || '';
  $('offsitePrefix').value = offsite.prefix || 'cinelab-backups';
  $('offsiteAccessEnv').value = offsite.accessKeyEnv || 'CINELAB_S3_ACCESS_KEY';
  $('offsiteSecretEnv').value = offsite.secretKeyEnv || 'CINELAB_S3_SECRET_KEY';
  $('offsitePathStyle').checked = offsite.pathStyle !== false;
  $('offsiteEnabled').checked = !!offsite.enabled;
  if (overview.offsite && !overview.offsite.ready) {
    $('offsiteHint').textContent = '对象存储状态：' + (overview.offsite.reason || '未就绪');
  }
  const branding = settings.branding || {};
  $('watermarkText').value = branding.watermarkText || '';
  $('watermarkPosition').value = branding.watermarkPosition || 'bottom-right';
  $('watermarkOpacity').value = branding.watermarkOpacity ?? 0.7;
  $('introEnabled').checked = !!branding.introEnabled;
  $('introStatus').textContent = overview.brandingIntro && overview.brandingIntro.exists
    ? '已上传 ' + formatBytes(overview.brandingIntro.bytes)
    : '未上传 / Not uploaded';

  $('backups').innerHTML = overview.backups.length === 0
    ? '<tr><td colspan="5" class="muted">暂无备份 / No backups</td></tr>'
    : overview.backups.map((b) => '<tr><td><code>' + escapeHtml(b.id) + '</code></td><td>' + escapeHtml(b.createdAt) + '</td><td>' + escapeHtml(b.reason) + '</td><td>' + formatBytes(b.bytes) + '</td><td><button class="danger small" data-restore="' + escapeHtml(b.id) + '">恢复 / Restore</button></td></tr>').join('');

  $('projects').innerHTML = overview.projectList.map((p) => '<tr><td>' + escapeHtml(p.name) + '</td><td><code>' + escapeHtml(p.id) + '</code></td><td>' + p.canvasCount + '</td><td>' + formatBytes(p.bytes) + '</td><td>' + escapeHtml(p.updatedAt) + '</td><td><button class="danger small" data-delete-project="' + escapeHtml(p.id) + '">删除 / Delete</button></td></tr>').join('');

  $('users').innerHTML = overview.userList.map((u) => {
    const active = u.status !== 'disabled';
    return '<tr><td>' + escapeHtml(u.name) + '</td><td>' + escapeHtml(u.role) + '</td><td><span class="badge ' + (active ? 'active' : 'disabled') + '">' + (active ? '正常' : '禁用') + '</span></td><td><code>' + escapeHtml(u.id) + '</code></td><td><div class="actions">'
      + '<button class="secondary small" data-toggle-user="' + escapeHtml(u.id) + '" data-status="' + (active ? 'disabled' : 'active') + '">' + (active ? '禁用' : '启用') + '</button>'
      + '<button class="secondary small" data-reset-password="' + escapeHtml(u.id) + '">重置密码</button>'
      + '</div></td></tr>';
  }).join('');

  $('invite').textContent = overview.inviteCode;
  $('login').classList.add('hidden');
  $('dashboard').classList.remove('hidden');
  void refreshOffsite();
}
async function refreshOffsite() {
  try {
    const data = await api('/api/admin/backups/offsite');
    const status = data.status || {};
    if (!status.ready) {
      $('offsiteHint').textContent = '对象存储未就绪：' + (status.reason || 'unknown');
      $('offsiteBackups').innerHTML = '<tr><td colspan="4" class="muted">暂无异地备份 / No offsite backups</td></tr>';
      return;
    }
    $('offsiteHint').textContent = (data.objects || []).length + ' 个异地备份';
    $('offsiteBackups').innerHTML = (data.objects || []).length === 0
      ? '<tr><td colspan="4" class="muted">暂无异地备份 / No offsite backups</td></tr>'
      : data.objects.map((item) => '<tr><td><code>' + escapeHtml(item.key) + '</code></td><td>' + escapeHtml(item.lastModified) + '</td><td>' + formatBytes(item.bytes) + '</td><td><button class="secondary small" data-offsite-restore="' + escapeHtml(item.key) + '">异地恢复 / Restore</button></td></tr>').join('');
  } catch (error) {
    $('offsiteHint').textContent = error.message;
  }
}
$('refreshOffsiteBtn').onclick = () => void refreshOffsite();
$('offsiteBackups').addEventListener('click', async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const key = target.dataset.offsiteRestore;
  if (!key) return;
  if (!confirm('异地恢复会覆盖当前数据，确定继续？ / Restore from offsite and overwrite current data?')) return;
  try {
    $('offsiteHint').textContent = '恢复中… / Restoring…';
    await api('/api/admin/backups/offsite/restore', { method:'POST', body: JSON.stringify({ key, confirm: true }) });
    alert('异地恢复完成，建议重启服务端 / Restored. Restart recommended.');
    await refresh();
  } catch (error) { $('offsiteHint').textContent = error.message; }
});
$('loginBtn').onclick = async () => {
  try {
    $('loginError').classList.add('hidden');
    const data = await api('/api/auth/login', { method:'POST', body: JSON.stringify({ name: $('name').value.trim(), password: $('password').value }) });
    if (data.user.role !== 'admin') throw new Error('需要管理员账号 / Admin required');
    state.token = data.token; localStorage.setItem('cinelab-server-token', data.token);
    await refresh();
  } catch (error) { showError(error.message); }
};
$('logoutBtn').onclick = async () => {
  try { await api('/api/auth/logout', { method:'POST' }); } catch {}
  state.token = ''; localStorage.removeItem('cinelab-server-token');
  $('dashboard').classList.add('hidden'); $('login').classList.remove('hidden');
};
$('rotateBtn').onclick = async () => {
  try { const data = await api('/api/admin/invite', { method:'POST' }); $('invite').textContent = data.inviteCode; } catch (error) { alert(error.message); }
};
$('saveSettingsBtn').onclick = async () => {
  try {
    const quotaGb = Number($('quotaGb').value) || 0;
    await api('/api/admin/settings', {
      method:'PUT',
      body: JSON.stringify({
        storageQuotaBytes: Math.max(0, Math.round(quotaGb * 1024 * 1024 * 1024)),
        backupIntervalHours: Number($('backupHours').value) || 24,
        backupRetention: Number($('backupKeep').value) || 7,
        quotaAlertPercent: Number($('quotaAlert').value) || 0,
        backupEnabled: $('backupEnabled').checked,
        offsite: {
          enabled: $('offsiteEnabled').checked,
          endpoint: $('offsiteEndpoint').value || '',
          region: $('offsiteRegion').value || 'us-east-1',
          bucket: $('offsiteBucket').value || '',
          prefix: $('offsitePrefix').value || 'cinelab-backups',
          accessKeyEnv: $('offsiteAccessEnv').value || 'CINELAB_S3_ACCESS_KEY',
          secretKeyEnv: $('offsiteSecretEnv').value || 'CINELAB_S3_SECRET_KEY',
          pathStyle: $('offsitePathStyle').checked
        },
        branding: {
          watermarkText: $('watermarkText').value || '',
          watermarkPosition: $('watermarkPosition').value,
          watermarkOpacity: Number($('watermarkOpacity').value),
          introEnabled: $('introEnabled').checked
        }
      })
    });
    $('settingsHint').textContent = '已保存 / Saved';
    await refresh();
    setTimeout(() => { $('settingsHint').textContent = ''; }, 2500);
  } catch (error) { alert(error.message); }
};
$('uploadIntroBtn').onclick = async () => {
  const file = $('introFile').files && $('introFile').files[0];
  if (!file) { alert('请选择 MP4 片头 / Choose an MP4 intro'); return; }
  try {
    $('brandingHint').textContent = '上传中… / Uploading…';
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('read failed'));
      reader.readAsDataURL(file);
    });
    const data = dataUrl.slice(dataUrl.indexOf(',') + 1);
    await api('/api/admin/branding/intro', { method:'POST', body: JSON.stringify({ data }) });
    $('brandingHint').textContent = '片头已上传 / Intro uploaded';
    await refresh();
  } catch (error) { $('brandingHint').textContent = error.message; }
};
$('removeIntroBtn').onclick = async () => {
  try {
    await api('/api/admin/branding/intro', { method:'DELETE' });
    $('brandingHint').textContent = '片头已移除 / Intro removed';
    await refresh();
  } catch (error) { $('brandingHint').textContent = error.message; }
};
$('createBackupBtn').onclick = async () => {  try {
    $('backupHint').textContent = '备份中… / Creating…';
    const backup = await api('/api/admin/backups', { method:'POST', body: JSON.stringify({ reason: 'manual' }) });
    $('backupHint').textContent = '已创建 ' + backup.id + ' / Created';
    await refresh();
  } catch (error) { $('backupHint').textContent = error.message; }
};
$('dashboard').addEventListener('click', async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  try {
    const restore = target.getAttribute('data-restore');
    if (restore) {
      if (!confirm('恢复会覆盖当前数据，并先自动创建一份恢复前备份。继续？ / Restore will overwrite current data. Continue?')) return;
      await api('/api/admin/backups/restore', { method:'POST', body: JSON.stringify({ id: restore, confirm: true }) });
      alert('恢复完成，建议重启服务端 / Restored. Restart recommended.');
      await refresh();
      return;
    }
    const deleteProject = target.getAttribute('data-delete-project');
    if (deleteProject) {
      if (!confirm('删除项目会移入回收站。继续？ / Move project to trash?')) return;
      await api('/api/projects/' + encodeURIComponent(deleteProject) + '/delete', { method:'POST' });
      await refresh();
      return;
    }
    const toggleUser = target.getAttribute('data-toggle-user');
    if (toggleUser) {
      const status = target.getAttribute('data-status');
      await api('/api/admin/users/status', { method:'POST', body: JSON.stringify({ userId: toggleUser, status }) });
      await refresh();
      return;
    }
    const resetPassword = target.getAttribute('data-reset-password');
    if (resetPassword) {
      const password = prompt('输入新密码（至少 8 位） / New password (8+ chars)');
      if (!password) return;
      await api('/api/admin/users/password', { method:'POST', body: JSON.stringify({ userId: resetPassword, password }) });
      alert('密码已重置 / Password reset');
      return;
    }
  } catch (error) { alert(error.message); }
});
if (state.token) refresh().catch(() => { state.token = ''; localStorage.removeItem('cinelab-server-token'); });
</script>
</body>
</html>`

export function adminPage(): string {
  return ADMIN_PAGE
}
