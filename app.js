/* ==========================================================================
   Asan Plant Facility & Maintenance PWA — Client Logic (app.js)
   Standalone GitHub Pages Frontend + CORS-Safe Apps Script JSON API
   ========================================================================== */

const DEFAULT_API_URL =
  'https://script.google.com/macros/s/AKfycbyDsmWzqnNBuv2OMQrO_BrrHd8OrTdN2lXz8M-jfZT-lcmvWKbxy26s3xCCcLdacfQ/exec';
const DEFAULT_PROJECT_APP_URL = 'https://mioon1402.github.io/asan-project-2027-app/';

function getProjectAppUrl() {
  return (APP.data && APP.data.projectAppUrl) || DEFAULT_PROJECT_APP_URL;
}

const STORAGE_KEYS = {
  PIN: 'asan_pwa_pin_v52',
  API: 'asan_pwa_api_v52',
  CACHE: 'asan_pwa_init_cache_v52'
};

const URL_PARAMS = new URLSearchParams(window.location.search);
const INIT_EQ = (URL_PARAMS.get('eq') || '').trim().toUpperCase();
const INIT_MODE = (URL_PARAMS.get('mode') || '').trim().toLowerCase();
const PARAM_API = (URL_PARAMS.get('api') || '').trim();
const PARAM_KEY = (URL_PARAMS.get('k') || '').trim();

if (PARAM_API && PARAM_API.startsWith('https://script.google.com/')) {
  localStorage.setItem(STORAGE_KEYS.API, PARAM_API);
} else if (PARAM_KEY && /^[A-Za-z0-9_-]{30,}$/.test(PARAM_KEY)) {
  localStorage.setItem(STORAGE_KEYS.API, 'https://script.google.com/macros/s/' + PARAM_KEY + '/exec');
}

const APP = {
  data: null,
  tab: 'incident',
  didRouteInit: false,
  histFilter: 'open',
  checkSub: 'daily',
  masterSub: 'list',
  masterPhotoFilter: 'all',
  incWorkers: new Set(),
  incPhotos: [],
  chkJudges: [],
  annualJudges: [],
  chkPhoto: null,
  newEqPhoto: null,
  editEq: null,
  editEqPhoto: null,
  fuLogId: null,
  fuPhoto: null,
  photoCache: {}
};

/* ==========================================================================
   1. Utilities, Service Worker & CORS-Safe API Client
   ========================================================================== */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getApiUrl() {
  return (localStorage.getItem(STORAGE_KEYS.API) || '').trim() || DEFAULT_API_URL;
}

function getPin() {
  return (localStorage.getItem(STORAGE_KEYS.PIN) || '').trim();
}

function setSyncStatus(text, isWarn) {
  const el = document.getElementById('syncStatusPill');
  if (!el) return;
  el.textContent = text;
  el.style.background = isWarn ? 'rgba(220,38,38,0.38)' : 'rgba(255,255,255,0.14)';
}

function showToast(msg) {
  const el = document.getElementById('toastBanner');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add('hidden'), 4600);
}

function openModal(id) {
  document.getElementById(id).classList.add('open');
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}

/**
 * CORS-Safe Simple POST to Google Apps Script doPost(e)
 * Uses text/plain;charset=utf-8 to prevent browser OPTIONS preflight!
 */
async function apiCall(action, payload) {
  const pin = getPin();
  if (!pin) {
    promptPinAuth('사내 접속코드를 입력해 주세요.');
    throw new Error('AUTH_REQUIRED');
  }

  const resp = await fetch(getApiUrl(), {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: action,
      pin: pin,
      payload: payload || {}
    })
  });

  const text = await resp.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch (err) {
    throw new Error(
      '서버 응답 형식 오류입니다. Apps Script에 최신 v5.2 코드가 배포되었는지 확인해 주세요.'
    );
  }

  if (!json.ok) {
    if (json.authError) {
      localStorage.removeItem(STORAGE_KEYS.PIN);
      promptPinAuth(json.error || '접속 PIN이 일치하지 않습니다.');
    }
    throw new Error(json.error || '요청 처리 중 오류가 발생했습니다.');
  }
  return json;
}

/* ==========================================================================
   2. PIN Lock & Settings Modal
   ========================================================================== */
function promptPinAuth(msg) {
  const overlay = document.getElementById('authOverlay');
  const sub = document.getElementById('authSubMsg');
  if (msg) sub.textContent = msg;
  document.getElementById('pinInputField').value = '';
  overlay.classList.remove('hidden');
}

function tapPinDigit(d) {
  const inp = document.getElementById('pinInputField');
  if (inp.value.length < 8) inp.value += d;
}

function clearPinDigits() {
  document.getElementById('pinInputField').value = '';
}

async function submitPinAuth() {
  const val = document.getElementById('pinInputField').value.trim();
  if (!val) {
    showToast('접속 PIN을 입력해 주세요.');
    return;
  }
  localStorage.setItem(STORAGE_KEYS.PIN, val);
  document.getElementById('authOverlay').classList.add('hidden');
  await reloadAppData(false);
}

function openSettingsModal() {
  document.getElementById('cfgApiUrl').value = localStorage.getItem(STORAGE_KEYS.API) || '';
  document.getElementById('cfgPin').value = getPin();
  openModal('modalSettings');
}

function saveSettingsModal() {
  const api = document.getElementById('cfgApiUrl').value.trim();
  const pin = document.getElementById('cfgPin').value.trim();
  if (api) localStorage.setItem(STORAGE_KEYS.API, api);
  else localStorage.removeItem(STORAGE_KEYS.API);
  if (pin) localStorage.setItem(STORAGE_KEYS.PIN, pin);
  closeModal('modalSettings');
  document.getElementById('authOverlay').classList.add('hidden');
  reloadAppData(false);
}

function clearLocalCache() {
  localStorage.removeItem(STORAGE_KEYS.CACHE);
  APP.photoCache = {};
  showToast('로컬 캐시가 초기화되었습니다. 최신 데이터를 다시 불러옵니다.');
  closeModal('modalSettings');
  reloadAppData(true);
}

/* ==========================================================================
   3. Image Compression & Drive Photo Loader
   ========================================================================== */
function resizeImageFile(file, maxDim, quality) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        const limit = maxDim || 1280;
        if (w > limit || h > limit) {
          if (w >= h) {
            h = Math.round((h * limit) / w);
            w = limit;
          } else {
            w = Math.round((w * limit) / h);
            h = limit;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve({
          base64: canvas.toDataURL('image/jpeg', quality || 0.8),
          mime: 'image/jpeg'
        });
      };
      img.onerror = () => reject(new Error('이미지 디코딩 실패'));
      img.src = ev.target.result;
    };
    reader.onerror = () => reject(new Error('파일 읽기 실패'));
    reader.readAsDataURL(file);
  });
}

async function loadDrivePhoto(fileRef, imgEl, emptyEl) {
  if (!fileRef) {
    if (imgEl) imgEl.classList.add('hidden');
    if (emptyEl) emptyEl.classList.remove('hidden');
    return;
  }
  if (APP.photoCache[fileRef]) {
    imgEl.src = APP.photoCache[fileRef];
    imgEl.classList.remove('hidden');
    if (emptyEl) emptyEl.classList.add('hidden');
    return;
  }
  if (emptyEl) {
    emptyEl.classList.remove('hidden');
    emptyEl.innerHTML = '<span>⏳</span><span>사진 불러오는 중...</span>';
  }
  imgEl.classList.add('hidden');
  try {
    const res = await apiCall('photo', { fileRef: fileRef });
    if (res.dataUri) {
      APP.photoCache[fileRef] = res.dataUri;
      imgEl.src = res.dataUri;
      imgEl.classList.remove('hidden');
      if (emptyEl) emptyEl.classList.add('hidden');
    } else if (emptyEl) {
      emptyEl.innerHTML = '<span>⚠️</span><span>사진 미리보기를 불러오지 못했습니다</span>';
    }
  } catch (e) {
    if (emptyEl) emptyEl.innerHTML = '<span>⚠️</span><span>사진 로드 실패</span>';
  }
}

async function openPhotoLightbox(url) {
  const img = document.getElementById('lbImg');
  const link = document.getElementById('lbLink');
  link.href = url;
  img.src = '';
  openModal('modalLightbox');
  if (APP.photoCache[url]) {
    img.src = APP.photoCache[url];
    return;
  }
  try {
    const res = await apiCall('photo', { fileRef: url });
    if (res.dataUri) {
      APP.photoCache[url] = res.dataUri;
      img.src = res.dataUri;
    }
  } catch (e) {
    showToast('사진 로드 오류: ' + e.message);
  }
}

/* ==========================================================================
   4. Tab Navigation
   ========================================================================== */
function switchTab(t) {
  APP.tab = t;
  ['incident', 'history', 'check', 'master', 'misc'].forEach(k => {
    document.getElementById('tab-' + k).classList.toggle('hidden', k !== t);
    document.getElementById('nav-' + k).classList.toggle('active', k === t);
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ==========================================================================
   5. TAB 1: 사건·사진 등록
   ========================================================================== */
function renderIncEqSelect(forceId) {
  if (!APP.data) return;
  const q = (document.getElementById('incEqSearch').value || '').trim().toLowerCase();
  const sel = document.getElementById('incEqSel');
  const prev = forceId || sel.value;
  const list = APP.data.equipments
    .filter(e => {
      if (!q) return true;
      return (e.id + ' ' + e.stdName + ' ' + e.mgmtNo + ' ' + e.spec).toLowerCase().includes(q);
    })
    .slice(0, 130);

  sel.innerHTML = '';
  list.forEach(e => {
    const o = document.createElement('option');
    o.value = e.id;
    o.textContent = e.stdName + (e.photoId ? ' 🖼️' : '');
    if (e.id === prev) o.selected = true;
    sel.appendChild(o);
  });
  onIncEqChange();
}

function onIncEqChange() {
  if (!APP.data) return;
  const eqId = document.getElementById('incEqSel').value;
  const eq = APP.data.equipments.find(e => e.id === eqId);
  const badge = document.getElementById('incEqBadge');
  const box = document.getElementById('incEqInfoBox');
  if (!eq) {
    badge.textContent = '';
    box.innerHTML = '';
    return;
  }
  badge.textContent = eq.id;
  const tel = (eq.phone || '').replace(/[^0-9-]/g, '');
  let html = '<div class="eq-meta-banner">';
  html +=
    '<div><strong>' +
    esc(eq.name) +
    '</strong> ' +
    (eq.mgmtNo ? '<span class="badge b-neutral">' + esc(eq.mgmtNo) + '</span>' : '') +
    '</div>';
  if (eq.spec) html += '<div class="muted-text">규격: ' + esc(eq.spec) + '</div>';
  if (eq.vendor || eq.phone) {
    html +=
      '<div class="muted-text">업체: ' +
      esc(eq.vendor) +
      (eq.manager ? ' (' + esc(eq.manager) + ')' : '') +
      (tel
        ? ' · <a href="tel:' +
          tel +
          '" style="color:var(--brand-primary);font-weight:700;text-decoration:none;">📞 ' +
          esc(eq.phone) +
          '</a>'
        : '') +
      '</div>';
  }
  html +=
    '<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">' +
    '<button type="button" class="btn btn-outline btn-sm" onclick="openMasterModal(\'' +
    esc(eq.id) +
    '\')">🏭 사진·제원 관리</button>' +
    '<button type="button" class="btn btn-outline btn-sm" onclick="jumpToHistoryById(\'' +
    esc(eq.id) +
    '\')">📜 이력보기</button>' +
    '</div></div>';
  box.innerHTML = html;
}

function renderIncWorkerChips() {
  const box = document.getElementById('incWorkerChips');
  box.innerHTML = '';
  APP.data.workers.forEach(w => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (APP.incWorkers.has(w) ? ' on' : '');
    b.textContent = w;
    b.onclick = () => {
      if (APP.incWorkers.has(w)) APP.incWorkers.delete(w);
      else APP.incWorkers.add(w);
      renderIncWorkerChips();
    };
    box.appendChild(b);
  });
}

async function handleIncFiles(files) {
  if (!files || !files.length) return;
  for (let i = 0; i < files.length; i++) {
    if (APP.incPhotos.length >= 5) {
      showToast('사진은 최대 5장까지 첨부 가능합니다.');
      break;
    }
    try {
      const res = await resizeImageFile(files[i], 1280, 0.8);
      APP.incPhotos.push(res);
    } catch (e) {
      showToast('이미지 처리 실패: ' + e.message);
    }
  }
  renderIncThumbs();
}

function renderIncThumbs() {
  const grid = document.getElementById('incThumbGrid');
  grid.innerHTML = '';
  APP.incPhotos.forEach((p, idx) => {
    const div = document.createElement('div');
    div.className = 'thumb-cell';
    div.innerHTML =
      '<img src="' +
      p.base64 +
      '" alt="첨부사진"><button type="button" class="thumb-remove" onclick="APP.incPhotos.splice(' +
      idx +
      ',1);renderIncThumbs();">✕</button>';
    grid.appendChild(div);
  });
}

function onIncStatusChange() {
  const st = document.getElementById('incStatus').value;
  const chk = document.getElementById('incSyncProject');
  if (chk) chk.checked = st !== '완료';
}

async function saveIncident() {
  const eqId = document.getElementById('incEqSel').value;
  const eq = APP.data.equipments.find(e => e.id === eqId);
  const detail = document.getElementById('incDetail').value.trim();
  const reason = document.getElementById('incReason').value.trim();
  if (!eq) return showToast('설비를 선택해 주세요.');
  if (!detail && !reason) return showToast('사유 또는 상세 내용을 입력해 주세요.');

  const wList = Array.from(APP.incWorkers);
  const customW = document.getElementById('incWorkerCustom').value.trim();
  if (customW) wList.push(customW);

  const btn = document.getElementById('btnSaveInc');
  btn.disabled = true;
  btn.textContent = '⏳ 저장 및 사진 업로드 중...';
  try {
    const res = await apiCall('saveIncident', {
      date: document.getElementById('incDate').value,
      eqId: eq.id,
      stdName: eq.stdName,
      workType: document.getElementById('incType').value,
      reason: reason,
      detail: detail || reason,
      worker: wList.join(', '),
      status: document.getElementById('incStatus').value,
      priority: document.getElementById('incPriority').value,
      downtime: document.getElementById('incDowntime').value,
      cost: document.getElementById('incCost').value,
      photos: APP.incPhotos,
      setAsMasterPhoto: document.getElementById('incSetMaster').checked,
      syncToProject: Boolean(document.getElementById('incSyncProject') && document.getElementById('incSyncProject').checked)
    });
    document.getElementById('incReason').value = '';
    document.getElementById('incDetail').value = '';
    document.getElementById('incDowntime').value = '';
    document.getElementById('incCost').value = '';
    APP.incPhotos = [];
    renderIncThumbs();
    showToast(res.message);
    reloadAppData(true);
  } catch (e) {
    if (e.message !== 'AUTH_REQUIRED') showToast('❌ ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 설비일지 저장';
  }
}

/* ==========================================================================
   6. TAB 2: 이력·조치
   ========================================================================== */
function setHistFilter(f) {
  APP.histFilter = f;
  document.getElementById('hFilterOpen').classList.toggle('on', f === 'open');
  document.getElementById('hFilterAll').classList.toggle('on', f === 'all');
  document.getElementById('hFilterPhoto').classList.toggle('on', f === 'photo');
  renderHistoryList();
}

function jumpToHistoryById(eqId) {
  document.getElementById('histSearch').value = eqId;
  setHistFilter('all');
  switchTab('history');
}

function renderHistoryList() {
  if (!APP.data) return;
  const q = (document.getElementById('histSearch').value || '').trim().toLowerCase();
  const list = APP.data.logs
    .filter(l => {
      if (APP.histFilter === 'open' && l.status === '완료') return false;
      if (APP.histFilter === 'photo' && l.photos.length === 0) return false;
      if (!q) return true;
      return (l.id + ' ' + l.eqId + ' ' + l.stdName + ' ' + l.reason + ' ' + l.detail + ' ' + l.worker)
        .toLowerCase()
        .includes(q);
    })
    .slice(0, 60);

  const box = document.getElementById('historyList');
  if (!list.length) {
    box.innerHTML =
      '<div class="surface-card muted-text" style="text-align:center;padding:26px;">조건에 맞는 설비 이력이 없습니다.</div>';
    return;
  }

  box.innerHTML = list
    .map(l => {
      const stCls = l.status === '완료' ? 'b-ok' : l.status === '진행중' ? 'b-warn' : 'b-danger';
      const photoBtns = l.photos
        .map(
          (u, idx) =>
            '<button type="button" class="btn btn-outline btn-sm" onclick="event.stopPropagation();openPhotoLightbox(\'' +
            esc(u) +
            '\')">📸 사진' +
            (idx + 1) +
            '</button>'
        )
        .join(' ');
      return (
        '<article class="record-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">' +
        '<div style="display:flex;gap:5px;flex-wrap:wrap;">' +
        '<span class="badge b-primary">' +
        esc(l.id) +
        '</span>' +
        '<span class="badge ' +
        stCls +
        '">' +
        esc(l.status || '미정') +
        '</span>' +
        '<span class="badge b-neutral">' +
        esc(l.workType) +
        '</span>' +
        (l.linkedMiscId
          ? '<a href="' + esc(getProjectAppUrl() + '#misc') + '" target="_blank" rel="noopener" class="badge b-primary" style="text-decoration:none;">🔗 ' + esc(l.linkedMiscId) + '</a>'
          : '') +
        '</div>' +
        '<span class="muted-text">' +
        esc(l.date) +
        '</span>' +
        '</div>' +
        '<div style="font-weight:800;font-size:0.9rem;margin-bottom:4px;">' +
        esc(l.stdName) +
        '</div>' +
        '<div style="font-size:0.85rem;color:var(--ink-body);white-space:pre-line;margin-bottom:8px;">' +
        esc(l.detail || l.reason) +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">' +
        '<span class="muted-text">👷 ' +
        esc(l.worker || '-') +
        '</span>' +
        '<div style="display:flex;gap:5px;flex-wrap:wrap;">' +
        photoBtns +
        (!l.linkedMiscId && l.status !== '완료'
          ? '<button type="button" class="btn btn-outline btn-sm" onclick="event.stopPropagation();runPushLogToProject(\'' +
            esc(l.id) +
            '\')">📅 일정 보내기</button>'
          : '') +
        (l.status !== '완료'
          ? '<button type="button" class="btn btn-ok btn-sm" onclick="event.stopPropagation();openFollowUpModal(\'' +
            esc(l.id) +
            '\')">✅ 조치/완료</button>'
          : '') +
        '</div></div></article>'
      );
    })
    .join('');
}

function openFollowUpModal(logId) {
  const l = APP.data.logs.find(x => x.id === logId);
  if (!l) return;
  APP.fuLogId = logId;
  APP.fuPhoto = null;
  document.getElementById('fuPhotoPrev').classList.add('hidden');
  document.getElementById('fuTitle').textContent = '✅ 후속 조치 — ' + l.id;
  document.getElementById('fuSummary').textContent = l.stdName + ' | ' + (l.detail || l.reason);
  const hintEl = document.getElementById('fuSyncHint');
  if (hintEl) {
    if (l.linkedMiscId) {
      hintEl.textContent = '🔗 연동된 프로젝트 앱 잡무(' + l.linkedMiscId + ')의 상태와 조치내용도 함께 반영됩니다.';
      hintEl.classList.remove('hidden');
    } else {
      hintEl.classList.add('hidden');
    }
  }
  document.getElementById('fuStatus').value = '완료';
  document.getElementById('fuNote').value = '';
  openModal('modalFollowUp');
}

async function runPushLogToProject(logId) {
  try {
    const res = await apiCall('pushLogToProject', { logId: logId });
    showToast(res.message);
    reloadAppData(true);
  } catch (e) {
    if (e.message !== 'AUTH_REQUIRED') showToast('❌ ' + e.message);
  }
}

async function handleFuPhoto(file) {
  if (!file) return;
  APP.fuPhoto = await resizeImageFile(file, 1280, 0.8);
  const img = document.getElementById('fuPhotoPrev');
  img.src = APP.fuPhoto.base64;
  img.classList.remove('hidden');
}

async function submitFollowUp() {
  const btn = document.getElementById('btnSaveFu');
  btn.disabled = true;
  btn.textContent = '⏳ 저장 중...';
  try {
    const res = await apiCall('updateFollowUp', {
      logId: APP.fuLogId,
      status: document.getElementById('fuStatus').value,
      actor: document.getElementById('fuActor').value,
      note: document.getElementById('fuNote').value,
      photoBase64: APP.fuPhoto ? APP.fuPhoto.base64 : '',
      photoMime: APP.fuPhoto ? APP.fuPhoto.mime : ''
    });
    closeModal('modalFollowUp');
    showToast(res.message);
    reloadAppData(true);
  } catch (e) {
    if (e.message !== 'AUTH_REQUIRED') showToast('❌ ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '✅ 조치 내용 저장';
  }
}

/* ==========================================================================
   7. TAB 3: 설비점검 (일상 · 주간 · 년간)
   ========================================================================== */
function switchCheckSub(sub) {
  APP.checkSub = sub;
  document.getElementById('subChkDaily').classList.toggle('active', sub === 'daily');
  document.getElementById('subChkWeekly').classList.toggle('active', sub === 'weekly');
  document.getElementById('subChkAnnual').classList.toggle('active', sub === 'annual');

  const isAnn = sub === 'annual';
  document.getElementById('panelDailyWeekly').classList.toggle('hidden', isAnn);
  document.getElementById('panelAnnual').classList.toggle('hidden', !isAnn);
  document.getElementById('chkLblDate').textContent = isAnn ? '기준연도' : '점검일자';
  document.getElementById('chkDate').classList.toggle('hidden', isAnn);
  document.getElementById('chkYear').classList.toggle('hidden', !isAnn);
  document.getElementById('chkLblSecond').textContent = isAnn ? '점검월' : '점검자';
  document.getElementById('chkInspector').classList.toggle('hidden', isAnn);
  document.getElementById('chkMonth').classList.toggle('hidden', !isAnn);
  document.getElementById('chkAnnualInspWrap').classList.toggle('hidden', !isAnn);

  if (!isAnn) {
    const labelTxt = sub === 'weekly' ? '주간점검' : '일상점검';
    document.getElementById('bulkLabel').textContent = '⚡ ' + labelTxt + ' 초고속 처리 (라인 일괄 양호)';
    document.getElementById('btnBulkGood').textContent = '⚡ 선택 라인 ' + labelTxt + ' 일괄 ○(양호) 등록';
    document.getElementById('btnSaveCheck').textContent = '💾 ' + labelTxt + ' 저장';
    onSelectCheckUnit();
  }
}

function filterDailyUnits() {
  if (!APP.data) return;
  const ln = document.getElementById('chkSelLine').value;
  const sel = document.getElementById('chkSelUnit');
  sel.innerHTML = '';
  APP.data.dailyUnits
    .filter(u => u.line === ln)
    .forEach(u => {
      const o = document.createElement('option');
      o.value = u.code;
      o.textContent = u.code + ' (' + u.eqId + ')';
      sel.appendChild(o);
    });
  onSelectCheckUnit();
}

function onSelectCheckUnit() {
  if (!APP.data) return;
  const code = document.getElementById('chkSelUnit').value;
  const u = APP.data.dailyUnits.find(x => x.code === code);
  if (!u) return;
  const items = APP.checkSub === 'weekly' ? u.weeklyItems : u.items;
  document.getElementById('chkGuideBadge').textContent =
    APP.checkSub === 'weekly'
      ? '📅 주간점검 (' + items.length + '항목) · 양식_일상점검표 우측 1~4주 표 자동반영'
      : '📏 실측기준: ' + (u.guide || '육안·청음 점검');
  loadDrivePhoto(u.photoFileId, document.getElementById('chkPhotoImg'), null);
  APP.chkJudges = ['-', '-', '-', '-', '-'];
  items.forEach(it => {
    APP.chkJudges[it.idx - 1] = '○';
  });
  renderJudgeList('chkItemsBox', items, APP.chkJudges, 0);
}

function filterAnnualUnits() {
  if (!APP.data) return;
  const zn = document.getElementById('chkSelZone').value;
  const sel = document.getElementById('chkSelAnnualUnit');
  sel.innerHTML = '';
  APP.data.annualUnits
    .filter(u => u.zone === zn)
    .forEach(u => {
      const o = document.createElement('option');
      o.value = u.code;
      o.textContent = u.code;
      sel.appendChild(o);
    });
  onSelectAnnualUnit();
}

function onSelectAnnualUnit() {
  if (!APP.data) return;
  const code = document.getElementById('chkSelAnnualUnit').value;
  const u = APP.data.annualUnits.find(x => x.code === code);
  if (!u) return;
  loadDrivePhoto(u.photoFileId, document.getElementById('chkAnnualImg'), null);
  renderAnnualItems();
}

function renderAnnualItems() {
  if (!APP.data) return;
  const code = document.getElementById('chkSelAnnualUnit').value;
  const mo = Number(document.getElementById('chkMonth').value);
  const u = APP.data.annualUnits.find(x => x.code === code);
  if (!u) return;
  APP.annualJudges = ['-', '-', '-', '-', '-', '-', '-'];
  u.items.forEach(it => {
    if (it.months.includes(mo)) APP.annualJudges[it.idx - 1] = '○';
  });
  renderJudgeList('chkAnnualItems', u.items, APP.annualJudges, mo);
}

function renderJudgeList(boxId, items, arr, activeMonth) {
  const box = document.getElementById(boxId);
  box.innerHTML = '';
  if (!items.length) {
    box.innerHTML = '<div class="muted-text" style="padding:10px 0;">등록된 점검 항목이 없습니다.</div>';
    return;
  }
  items.forEach(it => {
    const i0 = it.idx - 1;
    const cur = arr[i0];
    const isPlanned = activeMonth ? it.months.includes(activeMonth) : false;
    const div = document.createElement('div');
    div.className = 'insp-item';
    div.innerHTML =
      '<div class="insp-item-title">' +
      it.idx +
      '. ' +
      esc(it.part) +
      (isPlanned ? ' <span class="badge b-primary">📅 이번달 계획 □</span>' : '') +
      '</div>' +
      '<div class="insp-item-desc">' +
      esc(it.desc) +
      (it.method ? ' · ' + esc(it.method) : '') +
      (it.freq ? ' (주기: ' + esc(it.freq) + ')' : '') +
      '</div>';

    const grp = document.createElement('div');
    grp.className = 'judge-row';
    [
      { v: '○', lbl: '○ 양호', cls: 'sel-o' },
      { v: '△', lbl: '△ 조치/보충', cls: 'sel-d' },
      { v: '×', lbl: '× 교체', cls: 'sel-x' }
    ].forEach(op => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'judge-btn' + (cur === op.v ? ' ' + op.cls : '');
      b.textContent = op.lbl;
      b.onclick = () => {
        arr[i0] = arr[i0] === op.v && activeMonth ? '-' : op.v;
        renderJudgeList(boxId, items, arr, activeMonth);
      };
      grp.appendChild(b);
    });
    div.appendChild(grp);
    box.appendChild(div);
  });
}

async function handleChkPhoto(file) {
  if (!file) return;
  APP.chkPhoto = await resizeImageFile(file, 1280, 0.8);
  const img = document.getElementById('chkAttachPrev');
  img.src = APP.chkPhoto.base64;
  img.classList.remove('hidden');
}

async function runBulkGood() {
  const btn = document.getElementById('btnBulkGood');
  const checkType = APP.checkSub === 'weekly' ? '주간' : '일상';
  btn.disabled = true;
  btn.textContent = '⏳ 일괄 등록 처리 중...';
  try {
    const res = await apiCall('bulkCheck', {
      checkType: checkType,
      date: document.getElementById('chkDate').value,
      line: document.getElementById('chkSelLine').value,
      inspector: document.getElementById('chkInspector').value
    });
    showToast(res.message);
  } catch (e) {
    if (e.message !== 'AUTH_REQUIRED') showToast('❌ ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '⚡ 선택 라인 ' + checkType + '점검 일괄 ○(양호) 등록';
  }
}

async function saveDailyOrWeekly() {
  const code = document.getElementById('chkSelUnit').value;
  const u = APP.data.dailyUnits.find(x => x.code === code);
  if (!u) return;
  const checkType = APP.checkSub === 'weekly' ? '주간' : '일상';
  const btn = document.getElementById('btnSaveCheck');
  btn.disabled = true;
  btn.textContent = '⏳ 저장 중...';
  try {
    const res = await apiCall('saveDailyCheck', {
      checkType: checkType,
      date: document.getElementById('chkDate').value,
      code: u.code,
      line: u.line,
      category: u.category,
      stdEquip: u.stdEquip,
      inspector: document.getElementById('chkInspector').value,
      judges: APP.chkJudges,
      measured: document.getElementById('chkMeasured').value,
      note: document.getElementById('chkNote').value,
      photoBase64: APP.chkPhoto ? APP.chkPhoto.base64 : '',
      photoMime: APP.chkPhoto ? APP.chkPhoto.mime : ''
    });
    document.getElementById('chkMeasured').value = '';
    document.getElementById('chkNote').value = '';
    APP.chkPhoto = null;
    document.getElementById('chkAttachPrev').classList.add('hidden');
    showToast(res.message);
    if (res.synced > 0) reloadAppData(true);
  } catch (e) {
    if (e.message !== 'AUTH_REQUIRED') showToast('❌ ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 ' + checkType + '점검 저장';
  }
}

async function saveAnnualCheck() {
  const code = document.getElementById('chkSelAnnualUnit').value;
  const u = APP.data.annualUnits.find(x => x.code === code);
  if (!u) return;
  const btn = document.getElementById('btnSaveAnnual');
  btn.disabled = true;
  btn.textContent = '⏳ 저장 중...';
  try {
    const res = await apiCall('saveAnnualCheck', {
      year: document.getElementById('chkYear').value,
      month: document.getElementById('chkMonth').value,
      zone: u.zone,
      code: u.code,
      stdEquip: u.stdEquip,
      inspector: document.getElementById('chkInspectorAnnual').value,
      judges: APP.annualJudges,
      note: document.getElementById('chkAnnualNote').value
    });
    document.getElementById('chkAnnualNote').value = '';
    showToast(res.message);
  } catch (e) {
    if (e.message !== 'AUTH_REQUIRED') showToast('❌ ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 년간점검 실적 저장';
  }
}

/* ==========================================================================
   8. TAB 4: 🏭 설비관리 (설비_마스터 등록 · 수정 · 대표사진 교체)
   ========================================================================== */
function switchMasterSub(sub) {
  APP.masterSub = sub;
  document.getElementById('subMasterList').classList.toggle('active', sub === 'list');
  document.getElementById('subMasterAdd').classList.toggle('active', sub === 'add');
  document.getElementById('panelMasterList').classList.toggle('hidden', sub !== 'list');
  document.getElementById('panelMasterAdd').classList.toggle('hidden', sub !== 'add');
}

function setMasterPhotoFilter(f) {
  APP.masterPhotoFilter = f;
  document.getElementById('mChipAll').classList.toggle('on', f === 'all');
  document.getElementById('mChipNoPhoto').classList.toggle('on', f === 'nophoto');
  document.getElementById('mChipHasPhoto').classList.toggle('on', f === 'hasphoto');
  renderMasterList();
}

function renderMasterList() {
  if (!APP.data) return;
  const q = (document.getElementById('mSearch').value || '').trim().toLowerCase();
  const grpF = document.getElementById('mGroupFilter').value;

  const filtered = APP.data.equipments.filter(e => {
    if (grpF && e.grp !== grpF) return false;
    if (APP.masterPhotoFilter === 'nophoto' && e.photoId) return false;
    if (APP.masterPhotoFilter === 'hasphoto' && !e.photoId) return false;
    if (!q) return true;
    return (e.id + ' ' + e.stdName + ' ' + e.cat + ' ' + e.sys + ' ' + e.mgmtNo + ' ' + e.spec + ' ' + e.vendor)
      .toLowerCase()
      .includes(q);
  });

  const withP = APP.data.equipments.filter(e => e.photoId).length;
  document.getElementById('mCountInfo').textContent =
    '검색 결과: ' +
    filtered.length +
    '대  |  전체 ' +
    APP.data.equipments.length +
    '대 중 대표사진 등록 ' +
    withP +
    '대';

  const box = document.getElementById('masterListBox');
  const slice = filtered.slice(0, 80);
  if (!slice.length) {
    box.innerHTML =
      '<div class="surface-card muted-text" style="text-align:center;padding:26px;">해당 조건의 설비가 없습니다.</div>';
    return;
  }

  box.innerHTML =
    slice
      .map(e => {
        const pBadge = e.photoId
          ? '<span class="badge b-ok">🖼️ 사진있음</span>'
          : '<span class="badge b-warn">📷 미등록</span>';
        return (
          '<article class="record-card interactive" onclick="openMasterModal(\'' +
          esc(e.id) +
          '\')">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">' +
          '<div style="display:flex;gap:5px;flex-wrap:wrap;">' +
          '<span class="badge b-primary">' +
          esc(e.id) +
          '</span>' +
          pBadge +
          (e.hasRefCheck ? '<span class="badge b-neutral">점검표연동</span>' : '') +
          '</div>' +
          '<span class="muted-text">' +
          esc(e.grp || e.cat) +
          '</span>' +
          '</div>' +
          '<div style="font-weight:800;font-size:0.93rem;margin-bottom:2px;">' +
          esc(e.name) +
          '</div>' +
          '<div class="muted-text">' +
          (e.mgmtNo ? '관리번호: ' + esc(e.mgmtNo) + ' · ' : '') +
          (e.spec ? '규격: ' + esc(e.spec) + ' · ' : '') +
          (e.vendor ? '업체: ' + esc(e.vendor) : esc(e.sys || '')) +
          '</div></article>'
        );
      })
      .join('') +
    (filtered.length > 80
      ? '<div class="muted-text" style="text-align:center;padding:8px;">검색어를 입력하면 더 정확하게 조회됩니다 (상위 80건 표시)</div>'
      : '');
}

function openMasterModal(eqId) {
  const eq = APP.data.equipments.find(e => e.id === eqId);
  if (!eq) return;
  APP.editEq = eq;
  APP.editEqPhoto = null;

  document.getElementById('edEqIdBadge').textContent = eq.id;
  document.getElementById('edEqTitle').textContent = eq.name;
  document.getElementById('edNewPhotoConfirm').classList.add('hidden');

  const openLink = document.getElementById('edPhotoOpenLink');
  if (eq.photoUrl) {
    openLink.href = eq.photoUrl;
    openLink.classList.remove('hidden');
  } else {
    openLink.classList.add('hidden');
  }

  const emptyEl = document.getElementById('edPhotoEmpty');
  emptyEl.innerHTML = '<span>📷</span><span>등록된 대표사진이 없습니다</span>';
  loadDrivePhoto(eq.photoId, document.getElementById('edPhotoImg'), emptyEl);

  document.getElementById('edSyncRefWrap').classList.toggle('hidden', !eq.hasRefCheck);
  document.getElementById('edSyncRef').checked = !!eq.hasRefCheck;

  document.getElementById('edName').value = eq.name;
  document.getElementById('edCat').value = eq.cat;
  document.getElementById('edGrp').value = eq.grp;
  document.getElementById('edSys').value = eq.sys;
  document.getElementById('edType').value = eq.type || '주설비';
  document.getElementById('edQty').value = eq.qty;
  document.getElementById('edUnitKw').value = eq.unitKw;
  document.getElementById('edMgmtNo').value = eq.mgmtNo;
  document.getElementById('edSpec').value = eq.spec;
  document.getElementById('edInstallDate').value = eq.installDate;
  document.getElementById('edVendor').value = eq.vendor;
  document.getElementById('edManager').value = eq.manager;
  document.getElementById('edPhone').value = eq.phone;
  document.getElementById('edEmail').value = eq.email;
  document.getElementById('edNote').value = eq.note;
  document.getElementById('edVendorPreset').value = '';
  openModal('modalMaster');
}

async function handleEditEqPhoto(file) {
  if (!file) return;
  try {
    APP.editEqPhoto = await resizeImageFile(file, 1280, 0.82);
    const img = document.getElementById('edPhotoImg');
    img.src = APP.editEqPhoto.base64;
    img.classList.remove('hidden');
    document.getElementById('edPhotoEmpty').classList.add('hidden');
    document.getElementById('edNewPhotoConfirm').classList.remove('hidden');
  } catch (e) {
    showToast('사진 처리 오류: ' + e.message);
  }
}

function cancelEditEqPhoto() {
  APP.editEqPhoto = null;
  document.getElementById('edNewPhotoConfirm').classList.add('hidden');
  if (APP.editEq) {
    loadDrivePhoto(
      APP.editEq.photoId,
      document.getElementById('edPhotoImg'),
      document.getElementById('edPhotoEmpty')
    );
  }
}

async function submitEditEqPhoto() {
  if (!APP.editEq || !APP.editEqPhoto) return;
  const btn = document.getElementById('btnUploadEqPhoto');
  btn.disabled = true;
  btn.textContent = '⏳ 업로드 중...';
  try {
    const savedBase64 = APP.editEqPhoto.base64;
    const res = await apiCall('updateEquipmentPhoto', {
      id: APP.editEq.id,
      photoBase64: savedBase64,
      photoMime: APP.editEqPhoto.mime,
      syncRefPhotos: document.getElementById('edSyncRef').checked
    });
    APP.editEq.photoUrl = res.photoUrl;
    APP.editEq.photoId = res.photoId;
    APP.photoCache[res.photoId] = savedBase64;
    APP.editEqPhoto = null;
    document.getElementById('edNewPhotoConfirm').classList.add('hidden');
    const lnk = document.getElementById('edPhotoOpenLink');
    lnk.href = res.photoUrl;
    lnk.classList.remove('hidden');
    showToast(res.message);
    renderMasterList();
    saveCacheQuietly();
  } catch (e) {
    if (e.message !== 'AUTH_REQUIRED') showToast('❌ ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '⬆️ 대표사진 저장';
  }
}

async function submitEditEqMaster() {
  if (!APP.editEq) return;
  const btn = document.getElementById('btnSaveEqEdit');
  btn.disabled = true;
  btn.textContent = '⏳ 저장 중...';
  try {
    const res = await apiCall('updateEquipment', {
      id: APP.editEq.id,
      cat: document.getElementById('edCat').value,
      grp: document.getElementById('edGrp').value,
      sys: document.getElementById('edSys').value,
      name: document.getElementById('edName').value,
      type: document.getElementById('edType').value,
      qty: document.getElementById('edQty').value,
      unitKw: document.getElementById('edUnitKw').value,
      mgmtNo: document.getElementById('edMgmtNo').value,
      spec: document.getElementById('edSpec').value,
      installDate: document.getElementById('edInstallDate').value,
      vendor: document.getElementById('edVendor').value,
      manager: document.getElementById('edManager').value,
      phone: document.getElementById('edPhone').value,
      email: document.getElementById('edEmail').value,
      note: document.getElementById('edNote').value
    });
    showToast(res.message);
    closeModal('modalMaster');
    reloadAppData(true);
  } catch (e) {
    if (e.message !== 'AUTH_REQUIRED') showToast('❌ ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 설비 제원 수정 저장';
  }
}

function jumpToIncidentFromMaster() {
  if (!APP.editEq) return;
  const id = APP.editEq.id;
  closeModal('modalMaster');
  document.getElementById('incEqSearch').value = '';
  renderIncEqSelect(id);
  switchTab('incident');
}

function jumpToHistoryFromMaster() {
  if (!APP.editEq) return;
  const id = APP.editEq.id;
  closeModal('modalMaster');
  jumpToHistoryById(id);
}

function initNewEqDropdowns() {
  document.getElementById('newEqIdPreview').textContent = '자동채번: ' + APP.data.nextEqId;
  document.getElementById('newInstallDate').value = APP.data.today;
  const catSel = document.getElementById('newCat');
  catSel.innerHTML = '';
  Object.keys(APP.data.hierarchy)
    .sort()
    .forEach(c => {
      const o = document.createElement('option');
      o.value = c;
      o.textContent = c;
      if (c.includes('발포')) o.selected = true;
      catSel.appendChild(o);
    });
  const cust = document.createElement('option');
  cust.value = '__CUSTOM__';
  cust.textContent = '➕ 새 대분류 직접 입력';
  catSel.appendChild(cust);
  onNewCatChange();
}

function onNewCatChange() {
  const cat = document.getElementById('newCat').value;
  const isCust = cat === '__CUSTOM__';
  document.getElementById('newCatCustom').classList.toggle('hidden', !isCust);
  const grpSel = document.getElementById('newGrp');
  grpSel.innerHTML = '';
  const groups = !isCust && APP.data.hierarchy[cat] ? Object.keys(APP.data.hierarchy[cat]).sort() : [];
  groups.forEach(g => {
    const o = document.createElement('option');
    o.value = g;
    o.textContent = g;
    grpSel.appendChild(o);
  });
  const cOpt = document.createElement('option');
  cOpt.value = '__CUSTOM__';
  cOpt.textContent = '➕ 새 설비그룹(라인) 직접 입력';
  grpSel.appendChild(cOpt);
  if (!groups.length) grpSel.value = '__CUSTOM__';
  onNewGrpChange();
}

function onNewGrpChange() {
  const cat = document.getElementById('newCat').value;
  const grp = document.getElementById('newGrp').value;
  const isCust = grp === '__CUSTOM__';
  document.getElementById('newGrpCustom').classList.toggle('hidden', !isCust);
  const sysSel = document.getElementById('newSys');
  sysSel.innerHTML = '';
  const systems =
    !isCust && APP.data.hierarchy[cat] && APP.data.hierarchy[cat][grp]
      ? APP.data.hierarchy[cat][grp].slice().sort()
      : [];
  systems.forEach(s => {
    const o = document.createElement('option');
    o.value = s;
    o.textContent = s;
    sysSel.appendChild(o);
  });
  const emptyOpt = document.createElement('option');
  emptyOpt.value = '';
  emptyOpt.textContent = '(계통 미지정)';
  sysSel.appendChild(emptyOpt);
  const cOpt = document.createElement('option');
  cOpt.value = '__CUSTOM__';
  cOpt.textContent = '➕ 새 계통 직접 입력';
  sysSel.appendChild(cOpt);
  onNewSysChange();
}

function onNewSysChange() {
  document
    .getElementById('newSysCustom')
    .classList.toggle('hidden', document.getElementById('newSys').value !== '__CUSTOM__');
}

function updateNewKwPreview() {
  const q = parseFloat(document.getElementById('newQty').value);
  const u = parseFloat(document.getElementById('newUnitKw').value);
  document.getElementById('newTotalKw').value =
    !isNaN(q) && !isNaN(u) ? Math.round(q * u * 100) / 100 + ' kW' : '-';
}

function applyVendorPreset(prefix) {
  const vId = document.getElementById(prefix + 'VendorPreset').value;
  const v = APP.data.vendors.find(x => x.id === vId);
  if (!v) return;
  document.getElementById(prefix + 'Vendor').value = v.name + (v.area ? ' (' + v.area + ')' : '');
  document.getElementById(prefix + 'Manager').value = v.manager;
  document.getElementById(prefix + 'Phone').value = v.phone || v.office;
}

async function handleNewEqPhoto(file) {
  if (!file) return;
  APP.newEqPhoto = await resizeImageFile(file, 1280, 0.82);
  document.getElementById('newPhotoPrev').src = APP.newEqPhoto.base64;
  document.getElementById('newPhotoWrap').classList.remove('hidden');
}

function clearNewEqPhoto() {
  APP.newEqPhoto = null;
  document.getElementById('newPhotoWrap').classList.add('hidden');
}

async function submitNewEquipment() {
  const cat =
    document.getElementById('newCat').value === '__CUSTOM__'
      ? document.getElementById('newCatCustom').value.trim()
      : document.getElementById('newCat').value;
  const grp =
    document.getElementById('newGrp').value === '__CUSTOM__'
      ? document.getElementById('newGrpCustom').value.trim()
      : document.getElementById('newGrp').value;
  const sys =
    document.getElementById('newSys').value === '__CUSTOM__'
      ? document.getElementById('newSysCustom').value.trim()
      : document.getElementById('newSys').value;
  const name = document.getElementById('newName').value.trim();
  if (!name) return showToast('설비명(품목)을 입력해 주세요.');

  const btn = document.getElementById('btnRegisterEq');
  btn.disabled = true;
  btn.textContent = '⏳ 설비 등록 및 사진 저장 중...';
  try {
    const res = await apiCall('registerEquipment', {
      cat: cat,
      grp: grp,
      sys: sys,
      name: name,
      type: document.getElementById('newType').value,
      qty: document.getElementById('newQty').value,
      unitKw: document.getElementById('newUnitKw').value,
      mgmtNo: document.getElementById('newMgmtNo').value,
      spec: document.getElementById('newSpec').value,
      installDate: document.getElementById('newInstallDate').value.replace(/-/g, '.'),
      vendor: document.getElementById('newVendor').value,
      manager: document.getElementById('newManager').value,
      phone: document.getElementById('newPhone').value,
      email: document.getElementById('newEmail').value,
      note: document.getElementById('newNote').value,
      photoBase64: APP.newEqPhoto ? APP.newEqPhoto.base64 : '',
      photoMime: APP.newEqPhoto ? APP.newEqPhoto.mime : ''
    });
    document.getElementById('newName').value = '';
    document.getElementById('newMgmtNo').value = '';
    document.getElementById('newSpec').value = '';
    document.getElementById('newUnitKw').value = '';
    document.getElementById('newTotalKw').value = '-';
    document.getElementById('newNote').value = '';
    clearNewEqPhoto();
    showToast(res.message);
    switchMasterSub('list');
    reloadAppData(true);
  } catch (e) {
    if (e.message !== 'AUTH_REQUIRED') showToast('❌ ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '✅ 신규 설비 등록하기';
  }
}

/* ==========================================================================
   9. TAB 5: 잡무·구매 (프로젝트 앱 통합원본 연동)
   ========================================================================== */
function renderMiscEqSelect() {
  if (!APP.data) return;
  const qEl = document.getElementById('miscEqSearch');
  const sel = document.getElementById('miscEqSel');
  if (!sel) return;
  const q = qEl ? qEl.value.trim().toLowerCase() : '';
  const prev = sel.value;
  const list = APP.data.equipments
    .filter(e => {
      if (e.id === prev) return true;
      if (!q) return true;
      return (e.id + ' ' + e.stdName + ' ' + e.mgmtNo).toLowerCase().includes(q);
    })
    .slice(0, 100);
  sel.innerHTML = '<option value="">(일반 잡무 — 설비 미연동)</option>';
  list.forEach(e => {
    const o = document.createElement('option');
    o.value = e.id;
    o.textContent = e.stdName;
    if (e.id === prev) o.selected = true;
    sel.appendChild(o);
  });
  onMiscEqChange();
}

function onMiscEqChange() {
  const sel = document.getElementById('miscEqSel');
  const wrap = document.getElementById('miscWorkTypeWrap');
  if (wrap) wrap.classList.toggle('hidden', !(sel && sel.value));
}

function renderMiscList() {
  if (!APP.data) return;
  const box = document.getElementById('miscListBox');
  if (!APP.data.miscList.length) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = APP.data.miscList
    .map(m => {
      const isDone = m.status === '완료';
      return (
        '<article class="record-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:6px;flex-wrap:wrap;">' +
        '<div style="display:flex;gap:5px;flex-wrap:wrap;">' +
        (m.id ? '<span class="badge b-neutral">' + esc(m.id) + '</span>' : '') +
        '<span class="badge b-primary">' +
        esc(m.cat) +
        '</span>' +
        '<span class="badge ' +
        (isDone ? 'b-ok' : (m.status === '부품대기' ? 'b-danger' : 'b-warn')) +
        '">' +
        esc(m.status) +
        '</span>' +
        (m.eqId ? '<span class="badge b-neutral">🏭 ' + esc(m.eqId) + '</span>' : '') +
        (m.facLogId ? '<button type="button" class="badge b-ok" style="border:none;cursor:pointer;" onclick="jumpToHistoryById(\'' + esc(m.eqId || m.facLogId) + '\')">🔗 ' + esc(m.facLogId) + '</button>' : '') +
        '</div>' +
        '<span class="muted-text">' +
        esc(m.date) +
        '</span>' +
        '</div>' +
        '<div style="font-size:0.86rem;white-space:pre-line;margin-bottom:8px;">' +
        esc(m.content) +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;">' +
        '<span class="muted-text">' +
        esc(m.owner || '-') +
        '</span>' +
        '<button type="button" class="btn btn-sm ' +
        (isDone ? 'btn-outline' : 'btn-ok') +
        '" onclick="onToggleMisc(' +
        m.row +
        ',\'' +
        (isDone ? '진행중' : '완료') +
        '\',\'' +
        esc(m.id || '') +
        '\')">' +
        (isDone ? '진행중으로' : '✅ 완료 처리') +
        '</button></div></article>'
      );
    })
    .join('');
}

async function submitMisc() {
  const content = document.getElementById('miscContent').value.trim();
  if (!content) return showToast('내용을 입력해 주세요.');
  const eqId = (document.getElementById('miscEqSel') && document.getElementById('miscEqSel').value) || '';
  const facWorkType = (document.getElementById('miscWorkType') && document.getElementById('miscWorkType').value) || '기타';
  const btn = document.getElementById('btnSaveMisc');
  btn.disabled = true;
  btn.textContent = '⏳ 저장 중...';
  try {
    const res = await apiCall('saveMisc', {
      date: document.getElementById('miscDate').value,
      cat: document.getElementById('miscCat').value,
      content: content,
      owner: document.getElementById('miscOwner').value,
      status: document.getElementById('miscStatus').value,
      eqId: eqId,
      facWorkType: eqId ? facWorkType : '',
      syncToLog: Boolean(eqId)
    });
    document.getElementById('miscContent').value = '';
    if (document.getElementById('miscEqSel')) {
      document.getElementById('miscEqSel').value = '';
      onMiscEqChange();
    }
    showToast(res.message);
    reloadAppData(true);
  } catch (e) {
    if (e.message !== 'AUTH_REQUIRED') showToast('❌ ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 잡무·구매 저장 (통합원본)';
  }
}

async function onToggleMisc(row, nextSt, miscId) {
  try {
    const res = await apiCall('toggleMisc', { rowNum: row, nextStatus: nextSt, miscId: miscId || '' });
    showToast(res.message);
    reloadAppData(true);
  } catch (e) {
    if (e.message !== 'AUTH_REQUIRED') showToast('❌ ' + e.message);
  }
}

/* ==========================================================================
   10. Bootstrap, Instant Cache & Deep-Link Routing
   ========================================================================== */
function fillSelect(id, items, includeBlankLabel) {
  const el = document.getElementById(id);
  if (!el) return;
  const prev = el.value;
  el.innerHTML = '';
  if (includeBlankLabel) {
    const o = document.createElement('option');
    o.value = '';
    o.textContent = includeBlankLabel;
    el.appendChild(o);
  }
  items.forEach(v => {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = v;
    if (v === prev) o.selected = true;
    el.appendChild(o);
  });
}

function saveCacheQuietly() {
  if (!APP.data) return;
  try {
    localStorage.setItem(STORAGE_KEYS.CACHE, JSON.stringify(APP.data));
  } catch (e) {}
}

function bindInitData(init, keepTab) {
  APP.data = init;
  document.getElementById('loadingSkeleton').classList.add('hidden');

  ['incDate', 'chkDate', 'miscDate'].forEach(id => {
    const el = document.getElementById(id);
    if (!el.value) el.value = init.today;
  });
  document.getElementById('chkYear').value = String(init.year);

  const mSel = document.getElementById('chkMonth');
  if (!mSel.options.length) {
    for (let m = 1; m <= 12; m++) {
      const o = document.createElement('option');
      o.value = m;
      o.textContent = m + '월';
      if (m === init.month) o.selected = true;
      mSel.appendChild(o);
    }
  }

  fillSelect('incType', init.workTypes);
  fillSelect('incStatus', init.statuses);
  fillSelect('incPriority', init.priorities);
  if (!document.getElementById('incPriority').value) {
    document.getElementById('incPriority').value = '보통';
  }
  fillSelect('fuStatus', init.statuses);
  fillSelect('fuActor', init.workers);
  fillSelect('chkInspector', init.workers);
  fillSelect('chkInspectorAnnual', init.workers);
  fillSelect('miscCat', init.miscCats);
  fillSelect('miscWorkType', init.workTypes);
  fillSelect('miscOwner', init.workers, '(담당자 선택)');
  const projBtn = document.getElementById('btnOpenProjectApp');
  if (projBtn) projBtn.href = getProjectAppUrl();
  const projCalBtn = document.getElementById('miscOpenProjCalLink');
  if (projCalBtn) projCalBtn.href = getProjectAppUrl() + '#calendar';
  const srcBadge = document.getElementById('miscSourceBadge');
  if (srcBadge) {
    if (init.miscSource === 'project') {
      srcBadge.textContent = '프로젝트 앱 통합원본 ✓';
      srcBadge.className = 'badge b-ok';
    } else if (init.miscSource === 'mirror') {
      srcBadge.textContent = '동기화 미러 (오프라인 대비)';
      srcBadge.className = 'badge b-warn';
    } else {
      srcBadge.textContent = 'Code.gs v5.3 배포 필요';
      srcBadge.className = 'badge b-warn';
    }
  }
  onIncStatusChange();

  ['newVendorPreset', 'edVendorPreset'].forEach(id => {
    const el = document.getElementById(id);
    el.innerHTML = '<option value="">-- 기존 협력업체에서 선택 (선택) --</option>';
    init.vendors.forEach(v => {
      const o = document.createElement('option');
      o.value = v.id;
      o.textContent =
        v.name +
        (v.manager ? ' / ' + v.manager : '') +
        (v.equip ? ' — ' + v.equip.slice(0, 18) : '');
      el.appendChild(o);
    });
  });

  const lines = [...new Set(init.dailyUnits.map(u => u.line))];
  fillSelect('chkSelLine', lines);
  filterDailyUnits();

  const zones = [...new Set(init.annualUnits.map(u => u.zone))];
  fillSelect('chkSelZone', zones);
  filterAnnualUnits();

  const grps = [...new Set(init.equipments.map(e => e.grp).filter(Boolean))].sort();
  fillSelect('mGroupFilter', grps, '전체 설비그룹 (라인 전체)');

  renderIncWorkerChips();
  renderIncEqSelect(!APP.didRouteInit && INIT_EQ ? INIT_EQ : undefined);
  renderMiscEqSelect();
  initNewEqDropdowns();
  renderHistoryList();
  renderMasterList();
  renderMiscList();

  if (!keepTab && !APP.didRouteInit) {
    APP.didRouteInit = true;
    if (INIT_MODE === 'history') {
      if (INIT_EQ) {
        document.getElementById('histSearch').value = INIT_EQ;
        setHistFilter('all');
      }
      switchTab('history');
    } else if (INIT_MODE === 'check') {
      switchTab('check');
    } else if (INIT_MODE === 'master') {
      switchTab('master');
      if (INIT_EQ) openMasterModal(INIT_EQ);
    } else {
      switchTab('incident');
    }
  } else if (keepTab) {
    switchTab(APP.tab);
  }
}

function retryFromErrorCard() {
  const inlineUrl = (document.getElementById('inlineApiUrl').value || '').trim();
  if (inlineUrl) {
    localStorage.setItem(STORAGE_KEYS.API, inlineUrl);
  }
  document.getElementById('connErrorCard').classList.add('hidden');
  document.getElementById('loadingSkeleton').classList.remove('hidden');
  reloadAppData(false);
}

async function reloadAppData(keepTab) {
  if (!getPin()) {
    promptPinAuth('최초 1회 사내 접속코드를 입력해 주세요.');
    return;
  }

  const errCard = document.getElementById('connErrorCard');
  if (errCard) errCard.classList.add('hidden');

  // Instant Stale-While-Revalidate render from cache on initial open
  if (!APP.data) {
    try {
      const rawCache = localStorage.getItem(STORAGE_KEYS.CACHE);
      if (rawCache) {
        const parsed = JSON.parse(rawCache);
        if (parsed && parsed.equipments) {
          bindInitData(parsed, keepTab);
          setSyncStatus('동기화중…', false);
        }
      }
    } catch (e) {}
  } else {
    setSyncStatus('동기화중…', false);
  }

  try {
    const res = await apiCall('init', {});
    if (errCard) errCard.classList.add('hidden');
    bindInitData(res.data, keepTab);
    saveCacheQuietly();
    setSyncStatus('동기화됨 ✓', false);
  } catch (e) {
    if (e.message !== 'AUTH_REQUIRED') {
      setSyncStatus('오프라인/오류', true);
      if (!APP.data) {
        document.getElementById('loadingSkeleton').classList.add('hidden');
        if (errCard) {
          document.getElementById('inlineApiUrl').value = localStorage.getItem(STORAGE_KEYS.API) || '';
          errCard.classList.remove('hidden');
        }
      }
      showToast('⚠️ 연결 확인 필요: Apps Script 액세스 권한을 「모든 사용자」로 배포해 주세요.');
    }
  }
}

// Start App
reloadAppData(false);
