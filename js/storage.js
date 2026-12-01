// ============================================================
//  💾 GLOBAL CONSTANTS & STATE
// ============================================================
const STORAGE_KEY = 'detektif_fakta_records_v2';
const TIMER_SETTING_KEY = 'detektif_fakta_timer';
// 🛡️ SECURITY: PIN Guru disimpan dalam bentuk Hash SHA-256 (Mencegah pencurian PIN lewat Source Code)
const PIN_GURU_HASH = '887846b0aa6af194c7e153372b41453af317c9407cb72cd75b9f633eb8ebf3a4';
window.PIN_GURU_HASH = PIN_GURU_HASH;

// 🛡️ GLOBAL SECURITY HELPERS: XSS ESCAPING & CSV/EXCEL FORMULA SANITIZATION
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
window.escapeHtml = escapeHtml;

function sanitizeSpreadsheetValue(val) {
    if (val === null || val === undefined) return '';
    const s = String(val).trim();
    if (/^[=+\-@\t\r]/.test(s)) {
        return "'" + s;
    }
    return s;
}
window.sanitizeSpreadsheetValue = sanitizeSpreadsheetValue;

// ☁️ SUPABASE CLOUD DATABASE CONFIGURATION (DAPAT DISESUAIKAN GURU)
const SUPABASE_CONFIG_KEY = 'quizmaster_supabase_config_v2';
const DEFAULT_SUPABASE_URL = 'https://vuegrohnszqtmnthcaqp.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_nDQrTtj1ZqRFgb7rtBVFkQ_i6Kr1FdA';
const DEFAULT_SUPABASE_SECRET_KEY = '';

function getSupabaseConfig() {
    try {
        const saved = JSON.parse(localStorage.getItem(SUPABASE_CONFIG_KEY));
        // Jika belum ada atau masih pakai key lama (JWT eyJ...), perbarui ke publishable key baru
        if (saved && saved.url && saved.key && !saved.key.startsWith('eyJ')) {
            return saved;
        }
    } catch (e) { }
    const fresh = {
        url: DEFAULT_SUPABASE_URL,
        key: DEFAULT_SUPABASE_ANON_KEY,
        secretKey: DEFAULT_SUPABASE_SECRET_KEY,
        table: 'quiz_results'
    };
    try {
        localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(fresh));
    } catch (e) { }
    return fresh;
}
window.getSupabaseConfig = getSupabaseConfig;

function saveSupabaseConfig(url, key, table = 'quiz_results', secretKey = '') {
    const cfg = {
        url: (url || DEFAULT_SUPABASE_URL).trim(),
        key: (key || DEFAULT_SUPABASE_ANON_KEY).trim(),
        secretKey: (secretKey || DEFAULT_SUPABASE_SECRET_KEY).trim(),
        table: (table || 'quiz_results').trim()
    };
    localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(cfg));
    return initSupabaseClient();
}
window.saveSupabaseConfig = saveSupabaseConfig;

let supabaseClient = null;

function initSupabaseClient() {
    const cfg = getSupabaseConfig();
    try {
        if (window.supabase && typeof window.supabase.createClient === 'function' && cfg.url && cfg.key) {
            const keepaliveFetch = (typeof fetch === 'function')
                ? (input, init) => {
                    const opts = (init && typeof init === 'object') ? { ...init } : {};
                    const method = String(opts.method || 'GET').toUpperCase();
                    if (method === 'POST' && typeof opts.body === 'string' && opts.body.length < 55000 && opts.keepalive === undefined) {
                        opts.keepalive = true;
                    }
                    return fetch(input, opts);
                }
                : undefined;
            supabaseClient = window.supabase.createClient(
                cfg.url,
                cfg.key,
                keepaliveFetch ? { global: { fetch: keepaliveFetch } } : undefined
            );
            window.supabaseClient = supabaseClient;
            return supabaseClient;
        }
    } catch (err) {
        console.warn('Supabase init error:', err);
    }
    supabaseClient = null;
    window.supabaseClient = null;
    return null;
}
window.initSupabaseClient = initSupabaseClient;
initSupabaseClient();

// ============================================================
// 🌐 MULTI-DEVICE CLOUD SHARED STATE & COMPACT SERIALIZER
// ============================================================
const CLOUD_STATE_ROW_NAME = '__QUIZMASTER_SHARED_STATE__';
const CLOUD_STATE_ROW_CLASS = '__SYSTEM_CONFIG__';
const PENDING_SYNC_KEY = 'quizmaster_pending_sync_records_v1';
const LEGACY_OFFLINE_SYNC_KEY = 'quizmaster_offline_pending_sync';
const CLOUD_SYNCED_SIGS_KEY = 'quizmaster_cloud_synced_sigs_v1';
const CLOUD_CHEAT_LOCKS_KEY = 'quizmaster_cloud_cheat_locks';
const CLOUD_TEACHER_APPROVALS_KEY = 'quizmaster_cloud_teacher_approvals';
const FIREBASE_RTDB_FALLBACK_URL = 'https://kuis-informatika-c8781-default-rtdb.firebaseio.com';

function getFirebaseRtdbUrl() {
    try {
        if (typeof getFirebaseConfig === 'function') {
            const fbCfg = getFirebaseConfig();
            if (fbCfg && fbCfg.databaseURL) return fbCfg.databaseURL.replace(/\/$/, '');
        }
    } catch (e) { }
    return FIREBASE_RTDB_FALLBACK_URL;
}

/**
 * Padatkan array detailedAnswers agar tidak menggembungkan JSON payload (>185 KB/record Tryout -> ~6 KB).
 * Menghapus duplikasi teks soal, opsi, dan pembahasan karena dashboard merekonstruksinya dari bank soal.
 */
function compactDetailedAnswersForCloud(list) {
    if (!Array.isArray(list)) return null;
    return list.map((item) => {
        if (!item || typeof item !== 'object') return null;
        const slim = {
            qIndex: item.qIndex,
            selectedIndices: Array.isArray(item.selectedIndices) ? item.selectedIndices : [],
            correctIndices: Array.isArray(item.correctIndices) ? item.correctIndices : [],
            isCorrect: !!item.isCorrect,
            pointsEarned: item.pointsEarned !== undefined ? Number(item.pointsEarned) : (item.isCorrect ? 1 : 0),
            maxPoints: item.maxPoints !== undefined ? Number(item.maxPoints) : 1
        };
        if (item.isPartial) slim.isPartial = true;
        if (item.topicCode) slim.topicCode = item.topicCode;
        return slim;
    });
}
window.compactDetailedAnswersForCloud = compactDetailedAnswersForCloud;

function compactRecordForStorage(record) {
    if (!record || typeof record !== 'object') return record;
    const copy = { ...record };
    if (Array.isArray(record.detailedAnswers)) {
        copy.detailedAnswers = compactDetailedAnswersForCloud(record.detailedAnswers);
    }
    return copy;
}
window.compactRecordForStorage = compactRecordForStorage;

function compactRecordsForStorage(records) {
    if (!Array.isArray(records)) return [];
    return records.map(compactRecordForStorage);
}
window.compactRecordsForStorage = compactRecordsForStorage;

/**
 * Bangun payload resmi yang 100% kompatibel dengan skema tabel Supabase `quiz_results`
 * serta Firebase RTDB (tanpa kolom invalid top-level `topic_breakdown` / `detailed_answers`).
 */
function buildCloudRowPayload(record, proofCode, options = {}) {
    const r = record || {};
    const modId = (typeof normalizeModuleId === 'function')
        ? normalizeModuleId(r.moduleId || r.module_id, r.id, r.date || r.quiz_date)
        : (r.moduleId || 'modul_detektif_fakta');
    const modTitle = r.moduleTitle || (
        typeof moduleTitleFor === 'function'
            ? moduleTitleFor(modId)
            : (modId === 'modul_tryout_terpadu'
                ? 'Tryout Terpadu 60 Soal (6 Materi)'
                : (modId === 'modul_jaringan_keamanan'
                    ? 'Penilaian Harian: Infrastruktur Jaringan & Keamanan Digital'
                    : 'Misi Detektif Fakta'))
    );
    const proof = proofCode || r.submissionProofId || '';
    const compactDetails = Array.isArray(r.detailedAnswers) ? compactDetailedAnswersForCloud(r.detailedAnswers) : null;

    const payload = {
        student_name: r.name,
        student_class: r.class,
        score: Math.round(Number(r.score) || 0),
        correct_count: Math.round(Number(r.correct) || 0),
        total_questions: Math.round(Number(r.total) || (modId === 'modul_tryout_terpadu' ? 60 : 20)),
        wrong_questions: {
            list: Array.isArray(r.wrongQuestions) ? r.wrongQuestions : [],
            ans: Array.isArray(r.studentAnswers) ? r.studentAnswers : [],
            moduleId: modId,
            moduleTitle: modTitle,
            proofId: proof,
            isRemedial: !!r.isRemedial,
            originalScore: r.isRemedial ? (r.originalScore ?? null) : null,
            remedialScore: r.isRemedial ? (r.remedialScore ?? null) : null,
            ...(r.adjustedByTeacher ? { adjustedByTeacher: true, ...(r.adjustedScore != null ? { adjustedScore: Number(r.adjustedScore) } : {}), adjustmentNote: r.adjustmentNote || '' } : {}),
            ...(r.remedialDate ? { remedialDate: r.remedialDate } : {}),
            topicBreakdown: r.topicBreakdown || null,
            detailedAnswers: compactDetails,
            isCheated: !!r.isCheated,
            cheatReason: r.cheatReason || null,
            statusNote: r.statusNote || null,
            tabSwitchCount: Number(r.tabSwitchCount) || 0,
            timestamp: Number(r.timestamp) || Date.now()
        },
        duration: r.duration || '0m',
        time_str: r.time || '00:00',
        quiz_date: r.date || new Date().toLocaleDateString('id-ID')
    };

    if (options && options.forFirebase) {
        payload.topic_breakdown = r.topicBreakdown || null;
        payload.submission_proof_id = proof;
        payload.submitted_at = Number(r.submitted_at || r.submittedAt || r.timestamp) || Date.now();
    }
    return payload;
}
window.buildCloudRowPayload = buildCloudRowPayload;

function getCheatApprovalKey(name, cls, moduleId) {
    const mod = (typeof normalizeModuleId === 'function')
        ? normalizeModuleId(moduleId)
        : (moduleId || 'modul_detektif_fakta');
    const cNorm = String(cls || '-').replace(/\s+/g, ' ').trim().toUpperCase();
    const nNorm = String(name || '-').replace(/\s+/g, ' ').trim().toUpperCase();
    return `${mod}::${cNorm}::${nNorm}`;
}
window.getCheatApprovalKey = getCheatApprovalKey;

function loadLocalCheatLocks() {
    try {
        const raw = localStorage.getItem(CLOUD_CHEAT_LOCKS_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (e) {
        return {};
    }
}
window.loadLocalCheatLocks = loadLocalCheatLocks;

function loadVisibleExamModules() {
    try {
        const raw = localStorage.getItem('quizmaster_visible_exam_modules');
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter(id => typeof id === 'string' && id.trim().length > 0) : [];
    } catch (e) {
        return [];
    }
}
window.loadVisibleExamModules = loadVisibleExamModules;

function loadLocalTeacherApprovals() {
    try {
        const raw = localStorage.getItem(CLOUD_TEACHER_APPROVALS_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (e) {
        return {};
    }
}
window.loadLocalTeacherApprovals = loadLocalTeacherApprovals;

async function fetchCloudSharedState() {
    const cfg = getSupabaseConfig();
    const fbUrl = `${getFirebaseRtdbUrl()}/quiz_results/${encodeURIComponent(CLOUD_STATE_ROW_NAME)}.json`;
    const sbUrl = `${cfg.url.replace(/\/$/, '')}/rest/v1/${cfg.table || 'quiz_results'}?student_name=eq.${encodeURIComponent(CLOUD_STATE_ROW_NAME)}&select=wrong_questions&order=id.desc&limit=1`;

    const [fbRes, sbRes] = await Promise.allSettled([
        fetch(fbUrl).then(r => (r.ok ? r.json() : null)).catch(() => null),
        fetch(sbUrl, {
            headers: {
                'apikey': cfg.key,
                'Authorization': 'Bearer ' + cfg.key
            }
        }).then(r => (r.ok ? r.json() : null)).catch(() => null)
    ]);

    const fbRaw = (fbRes.status === 'fulfilled' && fbRes.value && typeof fbRes.value === 'object')
        ? (fbRes.value.wrong_questions || fbRes.value)
        : null;
    const sbRows = (sbRes.status === 'fulfilled' && Array.isArray(sbRes.value) && sbRes.value.length > 0)
        ? sbRes.value
        : null;
    const sbState = (sbRows && sbRows[0].wrong_questions && typeof sbRows[0].wrong_questions === 'object')
        ? sbRows[0].wrong_questions
        : null;

    if (fbRaw && sbState) {
        const fbTs = Number(fbRaw.updatedAt) || 0;
        const sbTs = Number(sbState.updatedAt) || 0;
        return fbTs >= sbTs ? fbRaw : sbState;
    }
    return fbRaw || sbState || null;
}
window.fetchCloudSharedState = fetchCloudSharedState;

async function saveCloudSharedState(partialState) {
    const cfg = getSupabaseConfig();
    const baseUrl = `${cfg.url.replace(/\/$/, '')}/rest/v1/${cfg.table || 'quiz_results'}`;

    // Simpan perubahan cheat lock / approval secara lokal terlebih dahulu agar instan di perangkat ini
    try {
        if (partialState && partialState.cheatLockRequests && typeof partialState.cheatLockRequests === 'object') {
            const mergedLocks = { ...loadLocalCheatLocks(), ...partialState.cheatLockRequests };
            localStorage.setItem(CLOUD_CHEAT_LOCKS_KEY, JSON.stringify(mergedLocks));
        }
        if (partialState && partialState.teacherApprovals && typeof partialState.teacherApprovals === 'object') {
            const mergedApprovals = { ...loadLocalTeacherApprovals(), ...partialState.teacherApprovals };
            localStorage.setItem(CLOUD_TEACHER_APPROVALS_KEY, JSON.stringify(mergedApprovals));
        }
    } catch (e) { }

    // Gabungkan dengan state yang sudah tersimpan
    let currentState = {};
    try {
        const existing = await fetchCloudSharedState();
        if (existing && typeof existing === 'object') {
            currentState = existing;
        }
    } catch (e) { }

    const mergedState = {
        ...currentState,
        ...partialState,
        updatedAt: Date.now()
    };

    if (partialState && partialState.cheatLockRequests && typeof partialState.cheatLockRequests === 'object') {
        const curLocks = (currentState && currentState.cheatLockRequests && typeof currentState.cheatLockRequests === 'object') ? currentState.cheatLockRequests : {};
        mergedState.cheatLockRequests = { ...curLocks };
        Object.keys(partialState.cheatLockRequests).forEach(k => {
            const c = curLocks[k], p = partialState.cheatLockRequests[k];
            if (!c || !p) { mergedState.cheatLockRequests[k] = p || c; return; }
            const cTs = Math.max(Number(c.resolvedAt) || 0, Number(c.lockedAt) || 0);
            const pTs = Math.max(Number(p.resolvedAt) || 0, Number(p.lockedAt) || 0);
            // Jangan biarkan status lama menimpa lockId baru yang masih pending
            if (p.status === 'pending' && p.lockId && p.lockId !== c.lockId && c.status !== 'pending') {
                mergedState.cheatLockRequests[k] = p;
            } else if (c.status === 'pending' && c.lockId && c.lockId !== p.lockId && p.status !== 'pending') {
                mergedState.cheatLockRequests[k] = c;
            } else {
                mergedState.cheatLockRequests[k] = (pTs >= cTs) ? p : c;
            }
        });
    }
    if (partialState && partialState.teacherApprovals && typeof partialState.teacherApprovals === 'object') {
        const curAp = (currentState && currentState.teacherApprovals && typeof currentState.teacherApprovals === 'object') ? currentState.teacherApprovals : {};
        mergedState.teacherApprovals = { ...curAp };
        Object.keys(partialState.teacherApprovals).forEach(k => {
            const c = curAp[k], p = partialState.teacherApprovals[k];
            if (!c || !p) { mergedState.teacherApprovals[k] = p || c; return; }
            const cTs = Math.max(Number(c.approvedAt) || 0, Number(c.rejectedAt) || 0);
            const pTs = Math.max(Number(p.approvedAt) || 0, Number(p.rejectedAt) || 0);
            mergedState.teacherApprovals[k] = (pTs >= cTs) ? p : c;
        });
    }

    // 🛡️ ANTI-REVERSION SERVER GUARD: Jangan biarkan state tersimpan di cloud kembali mengunci 1 modul jika tidak disetel
    const lockedExamMode = partialState.activeExamModuleMode || currentState.activeExamModuleMode || localStorage.getItem('quizmaster_active_exam_module_mode') || 'all';
    if (lockedExamMode === 'custom') {
        mergedState.activeExamModuleMode = 'custom';
        const customList = Array.isArray(partialState.visibleExamModules)
            ? partialState.visibleExamModules
            : (Array.isArray(currentState.visibleExamModules) ? currentState.visibleExamModules : loadVisibleExamModules());
        mergedState.visibleExamModules = customList;
        mergedState.activeModuleId = (customList && customList.length > 0)
            ? customList[0]
            : (currentState.activeModuleId || 'modul_jaringan_keamanan');
    } else if (lockedExamMode && lockedExamMode !== 'all') {
        mergedState.activeExamModuleMode = lockedExamMode;
        mergedState.activeModuleId = lockedExamMode;
    }

    // 🛡️ ANTI-LOCKOUT SERVER GUARD: Jangan biarkan mode schedule/auto mengunci siswa di cloud
    if (mergedState.accessSettings && typeof mergedState.accessSettings === 'object') {
        if (!mergedState.accessSettings.mode || mergedState.accessSettings.mode === 'schedule' || mergedState.accessSettings.mode === 'auto') {
            mergedState.accessSettings.mode = 'always_open';
        }
    }

    const strippedNext = { ...mergedState };
    delete strippedNext.updatedAt;
    const strippedCur = { ...(currentState || {}) };
    delete strippedCur.updatedAt;
    if (currentState && Object.keys(currentState).length > 0 && JSON.stringify(strippedNext) === JSON.stringify(strippedCur)) {
        return true;
    }

    let fbSaved = false;
    try {
        const fbRes = await fetch(`${getFirebaseRtdbUrl()}/quiz_results/${encodeURIComponent(CLOUD_STATE_ROW_NAME)}.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                student_name: CLOUD_STATE_ROW_NAME,
                student_class: CLOUD_STATE_ROW_CLASS,
                score: 100,
                correct_count: 0,
                total_questions: 1,
                wrong_questions: mergedState,
                quiz_date: new Date().toLocaleDateString('id-ID')
            })
        });
        if (fbRes.ok) fbSaved = true;
    } catch (e) { }

    try {
        // 1. Coba PATCH pada baris yang sudah ada di Supabase
        const patchRes = await fetch(`${baseUrl}?student_name=eq.${encodeURIComponent(CLOUD_STATE_ROW_NAME)}`, {
            method: 'PATCH',
            headers: {
                'apikey': cfg.key,
                'Authorization': 'Bearer ' + cfg.key,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
            },
            body: JSON.stringify({
                wrong_questions: mergedState,
                quiz_date: new Date().toLocaleDateString('id-ID')
            })
        });
        const patchData = patchRes.ok ? await patchRes.json() : [];

        // 2. Cegah banjir 47.000+ baris __SYSTEM_CONFIG__ akibat RLS UPDATE:
        // Hash konfigurasi guru: setiap perubahan konfigurasi guru tetap tersimpan ke Supabase tanpa throttle,
        // sedangkan heartbeat / anti-cheat berulang tanpa perubahan konfigurasi dibatasi 60 detik.
        const nowTs = Date.now();
        const hasTeacherConfigChange = !!(partialState && (
            partialState.accessSettings !== undefined ||
            partialState.timerSeconds !== undefined ||
            partialState.activeExamModuleMode !== undefined ||
            partialState.visibleExamModules !== undefined ||
            partialState.cheatMaxTolerance !== undefined ||
            partialState.cheatToleranceLimit !== undefined ||
            partialState.examTokenMode !== undefined ||
            partialState.examTokenCode !== undefined ||
            partialState.teacherApprovals !== undefined
        ));
        const teacherConfigHash = JSON.stringify({
            a: mergedState.accessSettings || null,
            t: mergedState.timerSeconds || null,
            m: mergedState.activeExamModuleMode || null,
            v: mergedState.visibleExamModules || null,
            c: mergedState.cheatToleranceLimit ?? null,
            em: mergedState.examTokenMode || null,
            ec: mergedState.examTokenCode || null,
            ap: mergedState.teacherApprovals || null
        });
        const teacherConfigChanged = hasTeacherConfigChange && teacherConfigHash !== window._lastSbTeacherConfigHash;
        const sbThrottleOk = !window._lastSbConfigPostAt || (nowTs - window._lastSbConfigPostAt >= 60000);
        if ((!Array.isArray(patchData) || patchData.length === 0) && (!fbSaved || teacherConfigChanged || (hasTeacherConfigChange && sbThrottleOk))) {
            window._lastSbConfigPostAt = nowTs;
            window._lastSbTeacherConfigHash = teacherConfigHash;
            await fetch(baseUrl, {
                method: 'POST',
                headers: {
                    'apikey': cfg.key,
                    'Authorization': 'Bearer ' + cfg.key,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=minimal'
                },
                body: JSON.stringify({
                    student_name: CLOUD_STATE_ROW_NAME,
                    student_class: CLOUD_STATE_ROW_CLASS,
                    score: 100,
                    correct_count: 0,
                    total_questions: 1,
                    wrong_questions: mergedState,
                    duration: '0',
                    time_str: '00:00',
                    quiz_date: new Date().toLocaleDateString('id-ID')
                })
            });
        }
        return true;
    } catch (e) {
        console.warn('Gagal menyimpan Cloud Shared State:', e.message);
        return fbSaved;
    }
}
window.saveCloudSharedState = saveCloudSharedState;

// ============================================================
// 📱 OFFLINE RESILIENT WRITE-AHEAD OUTBOX (PER-BACKEND TRACKING)
// ============================================================
function getOutboxRecordSignature(record) {
    if (!record || typeof record !== 'object') return '';
    if (record.submissionProofId) return `proof:${String(record.submissionProofId).trim()}`;
    const modId = (typeof normalizeModuleId === 'function')
        ? normalizeModuleId(record.moduleId || record.module_id, record.id, record.date || record.quiz_date)
        : (record.moduleId || 'modul_detektif_fakta');
    const nm = String(record.name || '').trim().toUpperCase();
    const cls = String(record.class || '').trim().toUpperCase();
    return `${nm}|${cls}|${modId}|${Number(record.score) || 0}|${record.isRemedial ? 1 : 0}|${record.date || ''}|${record.time || ''}`;
}

function writePendingRecordsQueue(queue) {
    const json = JSON.stringify(Array.isArray(queue) ? queue : []);
    if (typeof safeLocalStorageSet === 'function') {
        return safeLocalStorageSet(PENDING_SYNC_KEY, json);
    }
    try {
        localStorage.setItem(PENDING_SYNC_KEY, json);
        return true;
    } catch (e) {
        return false;
    }
}

function absorbLegacyOfflineQueueInto(queue) {
    try {
        const legacyRaw = localStorage.getItem(LEGACY_OFFLINE_SYNC_KEY);
        if (!legacyRaw) return false;
        const legacyArr = JSON.parse(legacyRaw);
        localStorage.removeItem(LEGACY_OFFLINE_SYNC_KEY);
        if (!Array.isArray(legacyArr) || legacyArr.length === 0) return false;
        const existingSigs = new Set(queue.map(item => getOutboxRecordSignature(item && item.record)));
        let added = false;
        legacyArr.forEach(entry => {
            const rec = (entry && entry.record) ? entry.record : entry;
            if (!rec || !rec.name) return;
            const sig = getOutboxRecordSignature(rec);
            if (!existingSigs.has(sig)) {
                existingSigs.add(sig);
                queue.push({
                    record: compactRecordForStorage(rec),
                    queuedAt: Date.now(),
                    syncedFb: false,
                    syncedSb: false
                });
                added = true;
            }
        });
        return added;
    } catch (e) {
        return false;
    }
}

function getPendingRecords() {
    try {
        const raw = localStorage.getItem(PENDING_SYNC_KEY);
        const queue = raw ? JSON.parse(raw) : [];
        const valid = Array.isArray(queue) ? queue : [];
        if (absorbLegacyOfflineQueueInto(valid)) {
            writePendingRecordsQueue(valid);
        }
        return valid;
    } catch (e) {
        return [];
    }
}
window.getPendingRecords = getPendingRecords;

function queueRecordForSync(record, status = {}) {
    if (!record || typeof record !== 'object') return;
    const queue = getPendingRecords();
    const compactRec = compactRecordForStorage(record);
    const sig = getOutboxRecordSignature(compactRec);
    const syncedFb = !!(status && status.syncedFb);
    const syncedSb = !!(status && status.syncedSb);
    if (syncedFb && syncedSb) return;

    const existingIdx = queue.findIndex(item => getOutboxRecordSignature(item && item.record) === sig);
    if (existingIdx >= 0) {
        queue[existingIdx].record = compactRec;
        queue[existingIdx].syncedFb = !!(queue[existingIdx].syncedFb || syncedFb);
        queue[existingIdx].syncedSb = !!(queue[existingIdx].syncedSb || syncedSb);
        if (queue[existingIdx].syncedFb && queue[existingIdx].syncedSb) {
            queue.splice(existingIdx, 1);
        }
    } else {
        queue.push({
            record: compactRec,
            queuedAt: Date.now(),
            syncedFb: syncedFb,
            syncedSb: syncedSb
        });
    }
    writePendingRecordsQueue(queue);
    console.log('📦 Nilai disimpan ke antrean outbox sync:', compactRec.name, `{FB:${syncedFb}, SB:${syncedSb}}`);
}
window.queueRecordForSync = queueRecordForSync;

function getCloudSyncedSignaturesSet() {
    try {
        const raw = localStorage.getItem(CLOUD_SYNCED_SIGS_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(arr) ? arr : []);
    } catch (e) {
        return new Set();
    }
}

function recordCloudSyncSuccess(record) {
    if (!record || typeof record !== 'object') return;
    const sig = getOutboxRecordSignature(record);
    if (!sig) return;
    try {
        const set = getCloudSyncedSignaturesSet();
        if (set.has(sig)) return;
        const arr = Array.from(set);
        arr.push(sig);
        while (arr.length > 300) arr.shift();
        const json = JSON.stringify(arr);
        if (typeof safeLocalStorageSet === 'function') safeLocalStorageSet(CLOUD_SYNCED_SIGS_KEY, json);
        else localStorage.setItem(CLOUD_SYNCED_SIGS_KEY, json);
    } catch (e) { }
}
window.recordCloudSyncSuccess = recordCloudSyncSuccess;

function markPendingRecordSynced(record, status = {}) {
    if (!record || typeof record !== 'object') return;
    if (status && status.syncedFb && status.syncedSb) {
        recordCloudSyncSuccess(record);
    }
    const queue = getPendingRecords();
    if (!queue || queue.length === 0) return;
    const sig = getOutboxRecordSignature(record);
    let changed = false;
    const nextQueue = [];
    for (let i = 0; i < queue.length; i++) {
        const item = queue[i];
        if (getOutboxRecordSignature(item && item.record) === sig) {
            const nextFb = !!(item.syncedFb || status.syncedFb);
            const nextSb = !!(item.syncedSb || status.syncedSb);
            if (nextFb !== !!item.syncedFb || nextSb !== !!item.syncedSb) {
                changed = true;
            }
            if (!(nextFb && nextSb)) {
                nextQueue.push({ ...item, syncedFb: nextFb, syncedSb: nextSb });
            } else {
                changed = true;
                recordCloudSyncSuccess(item.record || record);
            }
        } else {
            nextQueue.push(item);
        }
    }
    if (changed) {
        writePendingRecordsQueue(nextQueue);
    }
}
window.markPendingRecordSynced = markPendingRecordSynced;

let _flushPendingBusy = false;
async function flushPendingRecords(options) {
    if (_flushPendingBusy) return 0; // cegah pengiriman ganda saat dipicu bersamaan
    const queue = getPendingRecords();
    if (!queue || queue.length === 0) return 0;
    _flushPendingBusy = true;
    try {
        return await _flushPendingRecordsInner(queue, options);
    } finally {
        _flushPendingBusy = false;
    }
}

async function _flushPendingRecordsInner(queue, options) {
    const fastKeepalive = !!(options && options.fastKeepalive);
    console.log(`⏳ Memulai sinkronisasi ${queue.length} data nilai outbox (Firebase + Supabase)...`);
    const cfg = getSupabaseConfig();
    const tableName = cfg.table || 'quiz_results';
    const supabaseRestUrl = `${cfg.url.replace(/\/$/, '')}/rest/v1/${tableName}`;
    let fullyCompletedCount = 0;
    let updatedAny = false;
    const sentStamps = new Set();
    const partialBySig = new Map();

    for (let i = 0; i < queue.length; i++) {
        const item = queue[i];
        if (!item || !item.record) continue;
        const r = compactRecordForStorage(item.record);
        const sig = getOutboxRecordSignature(r);
        const inFlightSet = (typeof window !== 'undefined' && window.__inFlightCloudSyncKeys instanceof Set)
            ? window.__inFlightCloudSyncKeys
            : null;
        // Skip items whose saveRecord() upload (with keepalive) is actively in flight to prevent duplicate Supabase inserts
        if (inFlightSet && ((r.submissionProofId && inFlightSet.has(r.submissionProofId)) || inFlightSet.has(sig))) {
            continue;
        }
        let syncedFb = !!item.syncedFb;
        let syncedSb = !!item.syncedSb;

        const fbTask = (!syncedFb && typeof saveRecordToFirebase === 'function')
            ? saveRecordToFirebase(r, r.submissionProofId).then(ok => {
                if (ok) { syncedFb = true; updatedAny = true; }
            }).catch(() => { })
            : Promise.resolve();

        const sbTask = (!syncedSb) ? (async () => {
            const uploadPayload = buildCloudRowPayload(r, r.submissionProofId);
            const targetMod = (uploadPayload.wrong_questions && uploadPayload.wrong_questions.moduleId) || 'modul_detektif_fakta';
            const targetProof = (uploadPayload.wrong_questions && uploadPayload.wrong_questions.proofId) || '';
            const targetRem = !!(uploadPayload.wrong_questions && uploadPayload.wrong_questions.isRemedial);
            if (!fastKeepalive) {
                try {
                    const checkUrl = `${supabaseRestUrl}?student_name=eq.${encodeURIComponent(r.name)}&student_class=eq.${encodeURIComponent(r.class)}&score=eq.${Math.round(Number(r.score) || 0)}&select=id,duration,wrong_questions&limit=10`;
                    const dupRes = await fetch(checkUrl, {
                        headers: { 'apikey': cfg.key, 'Authorization': 'Bearer ' + cfg.key }
                    });
                    if (dupRes.ok) {
                        const existingRows = await dupRes.json();
                        if (Array.isArray(existingRows) && existingRows.some(row => {
                            const wq = (row && row.wrong_questions && typeof row.wrong_questions === 'object' && !Array.isArray(row.wrong_questions)) ? row.wrong_questions : {};
                            if (targetProof && wq.proofId && wq.proofId === targetProof) return true;
                            const rowIsCheated = !!(wq.isCheated || (Number(r.score) === 0 && row.duration === 'Diskualifikasi'));
                            if (!!r.isCheated !== rowIsCheated) return false;
                            const rMod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(wq.moduleId, row.id) : (wq.moduleId || 'modul_detektif_fakta');
                            return rMod === targetMod && !!wq.isRemedial === targetRem;
                        })) {
                            syncedSb = true;
                            updatedAny = true;
                        }
                    }
                } catch (e) { }
            }
            if (!syncedSb && !fastKeepalive && typeof supabaseClient !== 'undefined' && supabaseClient) {
                try {
                    const { error } = await supabaseClient.from(tableName).insert([uploadPayload]);
                    if (!error) {
                        syncedSb = true;
                        updatedAny = true;
                    }
                } catch (e) { }
            }
            if (!syncedSb) {
                const sbBodyStr = JSON.stringify(uploadPayload);
                const canKeepAlive = sbBodyStr.length < 55000;
                const maxTries = fastKeepalive ? 1 : 2;
                for (let a = 0; a < maxTries && !syncedSb; a++) {
                    if (a > 0) await new Promise(res => setTimeout(res, 250 + Math.random() * 350));
                    try {
                        const res = await fetch(supabaseRestUrl, {
                            method: 'POST',
                            headers: {
                                'apikey': cfg.key,
                                'Authorization': 'Bearer ' + cfg.key,
                                'Content-Type': 'application/json',
                                'Prefer': 'return=minimal'
                            },
                            body: sbBodyStr,
                            ...(canKeepAlive ? { keepalive: true } : {})
                        });
                        if (res.ok) {
                            syncedSb = true;
                            updatedAny = true;
                        } else if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
                            break;
                        }
                    } catch (e) { }
                }
            }
        })() : Promise.resolve();

        await Promise.allSettled([fbTask, sbTask]);

            if (syncedFb && syncedSb) {
                fullyCompletedCount++;
                sentStamps.add(item.queuedAt);
                recordCloudSyncSuccess(r);
                updatedAny = true;
            } else {
                partialBySig.set(sig, {
                    record: r,
                    queuedAt: item.queuedAt || Date.now(),
                    syncedFb: syncedFb,
                    syncedSb: syncedSb
                });
            }
        }

        if (updatedAny) {
            // Pertahankan item baru yang mungkin masuk ke antrean saat flush berlangsung
            const latestQueue = getPendingRecords().filter(it => !sentStamps.has(it.queuedAt));
            const mergedRemaining = [];
            const seen = new Set();
            latestQueue.forEach(it => {
                const s = getOutboxRecordSignature(it && it.record);
                if (!seen.has(s)) {
                    seen.add(s);
                    mergedRemaining.push(partialBySig.has(s) ? partialBySig.get(s) : it);
                }
            });
            for (const [s, p] of partialBySig.entries()) {
                if (!seen.has(s)) {
                    seen.add(s);
                    mergedRemaining.push(p);
                }
            }
            writePendingRecordsQueue(mergedRemaining);
            if (fullyCompletedCount > 0 && typeof showToast === 'function') {
                showToast(`🌐 ${fullyCompletedCount} data nilai tertunda berhasil disinkronkan ke Firebase & Supabase!`, '☁️');
            }
        }

        return fullyCompletedCount;
    }
    window.flushPendingRecords = flushPendingRecords;

    /**
     * Menyelamatkan nilai pengerjaan yang pernah selesai & tertulis ke cadangan lokal HP siswa
     * (`quizmaster_emergency_backup_records`) tetapi sempat terputus sebelum sampai ke cloud.
     */
    let _rescueBusy = false;
    async function rescueLocalUnsyncedRecords() {
        if (_rescueBusy) return 0;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
        _rescueBusy = true;
        try {
            const rawEmerg = localStorage.getItem('quizmaster_emergency_backup_records');
            if (!rawEmerg) return 0;
            const emergList = JSON.parse(rawEmerg);
            if (!Array.isArray(emergList) || emergList.length === 0) return 0;

            const syncedSet = getCloudSyncedSignaturesSet();
            const maxAgeMs = 14 * 24 * 60 * 60 * 1000;
            const now = Date.now();
            let queuedAny = false;

            for (const r of emergList) {
                if (!r || !r.name || !r.class) continue;
                const proof = String(r.submissionProofId || '');
                const savedAt = Number(r.savedAt || r.timestamp || 0);
                const isRecentOrOfficialLocal = proof.startsWith('SMAN4-') || (savedAt > 0 && (now - savedAt) <= maxAgeMs);
                if (!isRecentOrOfficialLocal) continue;

                const sig = getOutboxRecordSignature(r);
                if (!sig || syncedSet.has(sig)) continue;

                let syncedFb = false;
                if (typeof fetchFirebaseRecordsForStudent === 'function') {
                    try {
                        const modId = (typeof normalizeModuleId === 'function')
                            ? normalizeModuleId(r.moduleId || r.module_id, r.id, r.date || r.quiz_date)
                            : (r.moduleId || 'modul_detektif_fakta');
                        const fbMatches = await fetchFirebaseRecordsForStudent(r.name, r.class);
                        if (Array.isArray(fbMatches) && fbMatches.some(fbRec =>
                            fbRec && fbRec.moduleId === modId &&
                            Number(fbRec.score) === Number(r.score) &&
                            !!fbRec.isRemedial === !!r.isRemedial
                        )) {
                            syncedFb = true;
                        }
                    } catch (e) { }
                }

                queueRecordForSync(r, { syncedFb, syncedSb: false });
                queuedAny = true;
            }

            if (!queuedAny) return 0;
            return await flushPendingRecords();
        } catch (e) {
            return 0;
        } finally {
            _rescueBusy = false;
        }
    }
    window.rescueLocalUnsyncedRecords = rescueLocalUnsyncedRecords;

    // 🕒 JADWAL MENGAJAR RESMI GURU MATA PELAJARAN: MUHAMMAD HAFIDH PUTRA ROSHADI, S.Pd.
    // 0: Minggu, 1: Senin, 2: Selasa, 3: Rabu, 4: Kamis, 5: Jumat, 6: Sabtu
    const SCHEDULE_RINI_SYAFITRI = {
        'X E 1': { day: 1, dayName: 'Senin', start: '08:35', end: '09:25', period: 'Jam ke 4 - 5' },
        'X E 2': { day: 1, dayName: 'Senin', start: '10:35', end: '11:25', period: 'Jam ke 8 - 9' },
        'X E 6': { day: 3, dayName: 'Rabu', start: '10:50', end: '11:50', period: 'Jam ke 8 - 9' },
        'X E 3': { day: 4, dayName: 'Kamis', start: '08:00', end: '09:00', period: 'Jam ke 3 - 4' },
        'X E 5': { day: 5, dayName: 'Jumat', start: '07:00', end: '08:10', period: 'Jam ke 1 - 2' },
        'X E 4': { day: 5, dayName: 'Jumat', start: '09:20', end: '10:50', period: 'Jam ke 5 - 6' },
        'KELAS DEMO': { day: 0, dayName: 'Setiap Hari', start: '00:00', end: '23:59', period: 'Ruang Uji Coba & Demo QA 24 Jam Bebas Akses' }
    };
    const SCHEDULE_MUHAMMAD_HAFIDH = SCHEDULE_RINI_SYAFITRI;
    const SCHEDULE_PAK_HAFIDH = SCHEDULE_RINI_SYAFITRI;
    const SCHEDULE_BUK_RINI = SCHEDULE_RINI_SYAFITRI;
    const SCHEDULE_TEACHER = SCHEDULE_MUHAMMAD_HAFIDH;
    const OFFICIAL_TEACHER_NAME = "Muhammad Hafidh Putra Roshadi, S.Pd.";
    window.SCHEDULE_RINI_SYAFITRI = SCHEDULE_RINI_SYAFITRI;
    window.SCHEDULE_MUHAMMAD_HAFIDH = SCHEDULE_MUHAMMAD_HAFIDH;
    window.SCHEDULE_PAK_HAFIDH = SCHEDULE_PAK_HAFIDH;
    window.SCHEDULE_BUK_RINI = SCHEDULE_BUK_RINI;
    window.SCHEDULE_TEACHER = SCHEDULE_TEACHER;
    window.OFFICIAL_TEACHER_NAME = OFFICIAL_TEACHER_NAME;
    const ACCESS_SETTINGS_KEY = 'detektif_fakta_access_control';

    let TIMER_MAX = 30;
    let studentName = '';
    let studentClass = '';
    let currentQ = 0;
    let score = 0;
    let streak = 0;
    let maxStreak = 0;
    let timerVal = 30;
    let timerInterval = null;
    let answeredCorrectly = [];
    let detailedAnswers = [];
    let quizStartTime = null;
    let prevRecordCount = 0;
    let shuffledQuizOrder = [];
    let currentShuffleMap = [];
    let isBackendOnline = false;
    let currentActiveModule = null;
    let earnedPointsTotal = 0;
    let totalPossiblePoints = 100;
    let generatedQuizDraft = null;
    let quizData = (typeof window !== 'undefined' && Array.isArray(window.DEFAULT_BUILTIN_QUESTIONS) && window.DEFAULT_BUILTIN_QUESTIONS.length > 0)
        ? [...window.DEFAULT_BUILTIN_QUESTIONS]
        : [];
    window.quizData = quizData;

    let isRemedialSession = false;
    let remedialSourceRecord = null;
    let remedialOriginalQuestions = [];
    window.isRemedialSession = isRemedialSession;
    window.remedialSourceRecord = remedialSourceRecord;

    let currentStudent = { name: '', kelas: '' };
    window.currentStudent = currentStudent;

    const screens = {
        get home() { return document.getElementById('screen-home'); },
        get learn() { return document.getElementById('screen-learn'); },
        get games() { return document.getElementById('screen-games'); },
        get quiz() { return document.getElementById('screen-quiz'); },
        get result() { return document.getElementById('screen-result'); },
        get teacher() { return document.getElementById('screen-teacher'); }
    };
    window.screens = screens;

    function switchScreen(key) {
        // 🔒 SECURITY GUARD: Cegah pembobolan layar guru via console jika belum terotentikasi PIN
        if (key === 'teacher' && typeof isTeacherAuthValid === 'function' && !isTeacherAuthValid()) {
            if (typeof openPinModal === 'function') openPinModal();
            return;
        }

        Object.values(screens).forEach(s => {
            if (s) s.classList.remove('active');
        });
        if (screens[key]) {
            screens[key].classList.add('active');
        }

        // 🔝 Pastikan halaman selalu tampil dari paling atas (siswa tidak perlu scroll ke atas saat nilai keluar)
        const resetViewportTop = () => {
            try {
                if (document.activeElement && document.activeElement !== document.body && typeof document.activeElement.blur === 'function') {
                    document.activeElement.blur();
                }
                if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
                if (document.documentElement) document.documentElement.scrollTop = 0;
                if (document.body) document.body.scrollTop = 0;
                const appContainer = document.querySelector('.app-container');
                if (appContainer) appContainer.scrollTop = 0;
                if (screens[key]) {
                    screens[key].scrollTop = 0;
                    if (key === 'result' && typeof screens[key].scrollIntoView === 'function') {
                        screens[key].scrollIntoView({ behavior: 'auto', block: 'start' });
                    }
                }
            } catch (e) { }
        };
        resetViewportTop();
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(resetViewportTop);
        }
        if (key === 'result') {
            setTimeout(resetViewportTop, 80);
            setTimeout(resetViewportTop, 250);
        }

        // 🛡️ MODE UJIAN BEBAS DISTRAKSI: KETIKA UJIAN AKTIF, HILANGKAN SEMUA NAVIGASI (HANYA SOAL & PILIHAN JAWABAN)
        if (key === 'quiz') {
            document.body.classList.add('exam-mode-active');
            if (typeof renderExamWatermark === 'function') renderExamWatermark();
        } else {
            document.body.classList.remove('exam-mode-active');
            if (typeof removeExamWatermark === 'function') removeExamWatermark();
        }

        // Sync Modern Header Elements
        const portalBadge = document.getElementById('header-portal-badge');
        const navItems = document.querySelectorAll('.header-nav .nav-item');
        const profName = document.getElementById('header-profile-name');
        const profRole = document.getElementById('header-profile-role');
        const profAvatar = document.getElementById('header-avatar-text');

        if (navItems) {
            navItems.forEach(el => el.classList.remove('active'));
        }

        if (key === 'home') {
            if (portalBadge) portalBadge.innerHTML = '<span class="pulse-dot"></span> STUDENT PORTAL';
            const homeNav = document.getElementById('nav-btn-home');
            if (homeNav) homeNav.classList.add('active');
            if (profName) profName.textContent = currentStudent.name || 'Akun Siswa';
            if (profRole) profRole.textContent = currentStudent.kelas ? `Kelas ${currentStudent.kelas}` : 'SMAN 4 Padang';
            if (profAvatar) {
                if (currentStudent.name) {
                    const parts = currentStudent.name.trim().split(/\s+/);
                    profAvatar.textContent = parts.length > 1 ? (parts[0][0] + parts[1][0]).toUpperCase() : parts[0].substring(0, 2).toUpperCase();
                } else {
                    profAvatar.textContent = '🎓';
                }
            }
        } else if (key === 'learn') {
            if (portalBadge) portalBadge.innerHTML = '<span class="pulse-dot" style="background: #10B981;"></span> RUANG BELAJAR';
            const learnNav = document.getElementById('nav-btn-learn');
            if (learnNav) learnNav.classList.add('active');
            if (profName) profName.textContent = currentStudent.name || 'Ruang Belajar';
            if (profRole) profRole.textContent = 'Modul Belajar';
            if (profAvatar) profAvatar.textContent = '📖';
        } else if (key === 'games') {
            if (portalBadge) portalBadge.innerHTML = '<span class="pulse-dot" style="background: #EC4899;"></span> ARENA GAME';
            const gamesNav = document.getElementById('nav-btn-games');
            if (gamesNav) gamesNav.classList.add('active');
            if (profName) profName.textContent = currentStudent.name || 'Arena Game';
            if (profRole) profRole.textContent = 'Ice Breaking';
            if (profAvatar) profAvatar.textContent = '🎮';
        } else if (key === 'teacher') {
            if (portalBadge) portalBadge.innerHTML = '<span class="pulse-dot" style="background: #8B5CF6;"></span> TEACHER PORTAL';
            const rekapNav = document.getElementById('nav-btn-rekap');
            if (rekapNav) rekapNav.classList.add('active');
            if (profName) profName.textContent = 'Ibu Guru / Admin';
            if (profRole) profRole.textContent = 'Guru Mata Pelajaran';
            if (profAvatar) profAvatar.textContent = '👩‍🏫';
        } else if (key === 'quiz') {
            if (portalBadge) portalBadge.innerHTML = '<span class="pulse-dot" style="background: #10B981;"></span> RUANG UJIAN';
            if (profName) profName.textContent = currentStudent.name || 'Siswa Ujian';
            if (profRole) profRole.textContent = currentStudent.kelas ? `Kelas ${currentStudent.kelas}` : 'Sedang Ujian';
        } else if (key === 'result') {
            if (portalBadge) portalBadge.innerHTML = '<span class="pulse-dot" style="background: #F59E0B;"></span> HASIL & REVIEW';
            if (profName) profName.textContent = currentStudent.name || 'Siswa Evaluasi';
            if (profRole) profRole.textContent = currentStudent.kelas ? `Kelas ${currentStudent.kelas}` : 'Selesai Ujian';
        }

        // ⏱️ Synchronize Header Live Timer (HANYA MUNCUL SAAT SISWA UJIAN)
        if (key === 'quiz') {
            if (typeof startHeaderSessionTimer === 'function') startHeaderSessionTimer();
            if (typeof toggleTeacherChatbot === 'function') toggleTeacherChatbot(false);
        } else {
            if (typeof stopHeaderSessionTimer === 'function') stopHeaderSessionTimer();
        }

        // 🤖 Synchronize AI Chatbot Role (Mode Guru vs Mode Siswa)
        if (typeof updateTeacherChatbotModeUi === 'function') {
            updateTeacherChatbotModeUi();
        }

        // 🎨 Pulihkan tema pilihan pengguna (cegah tema gelap tertinggal dari mini games)
        if (key !== 'games' && typeof setTheme === 'function') {
            const savedTheme = localStorage.getItem('quizmaster_theme') || 'light';
            setTheme(savedTheme, false);
        }
    }
    window.switchScreen = switchScreen;

    function goHome() {
        window.onbeforeunload = null;
        if (window.__deliveryRetryTimer) {
            clearInterval(window.__deliveryRetryTimer);
            window.__deliveryRetryTimer = null;
        }
        stopBGM();
        stopTimer();
        if (typeof stopTeacherApprovalPolling === 'function') stopTeacherApprovalPolling();
        const nameInp = document.getElementById('input-name');
        const classInp = document.getElementById('input-class');
        if (nameInp) {
            nameInp.value = '';
            nameInp.disabled = true;
            nameInp.innerHTML = '<option value="" disabled selected>— Silakan Pilih Kelas Terlebih Dahulu —</option>';
        }
        if (classInp) classInp.selectedIndex = 0;
        if (typeof currentStudent === 'object' && currentStudent) {
            currentStudent.name = '';
            currentStudent.kelas = '';
        }
        if (typeof updateHomeStudentDisplay === 'function') updateHomeStudentDisplay();
        if (typeof invalidateStudentCloudGuideCache === 'function') invalidateStudentCloudGuideCache();
        if (typeof refreshHomeStudentModuleGuide === 'function') refreshHomeStudentModuleGuide({ skipCloud: true });
        isRemedialSession = false;
        window.isRemedialSession = false;
        remedialSourceRecord = null;
        window.remedialSourceRecord = null;
        window.__remedialConfirmed = false;
        window.__pendingRemedialRec = null;
        window.isQuizFinishing = false;
        window.lastQuizResult = null;
        window.lastQuizScore = null;
        if (typeof reviewVisible !== 'undefined') reviewVisible = false;
        if (typeof isLockedForTeacherApproval !== 'undefined') isLockedForTeacherApproval = false;
        if (typeof _pendingApprovalContext !== 'undefined') _pendingApprovalContext = null;
        const remInd = document.getElementById('quiz-remedial-indicator');
        if (remInd) remInd.style.display = 'none';
        const autoNote = document.getElementById('result-auto-download-note');
        if (autoNote) autoNote.style.display = 'none';
        const warnCard = document.getElementById('unsent-result-warning-card');
        if (warnCard) warnCard.style.display = 'none';

        switchScreen('home');
        if (typeof refreshHomeUnsentWarningBanner === 'function') refreshHomeUnsentWarningBanner();
        document.querySelectorAll('.header-nav .nav-item').forEach(el => el.classList.remove('active'));
        const homeNav = document.getElementById('nav-btn-home');
        if (homeNav) homeNav.classList.add('active');
    }

    // ============================================================
    //  🥔 HP KENTANG / POTATO SMARTPHONE DETECTION & QUALITY BUDGET
    // ============================================================
    let isPotatoDevice = false;
    function detectPotatoDevice() {
        try {
            if (typeof window === 'undefined') return false;
            const ua = navigator.userAgent || '';
            const isMobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
            const isTouchDevice = ('ontouchstart' in window) ||
                (navigator.maxTouchPoints > 0) ||
                (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches);
            const lowRAM = (navigator.deviceMemory && navigator.deviceMemory <= 3);
            const lowCores = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
            const smallScreen = (window.innerWidth < 768 || (window.screen && window.screen.width < 768));

            const manualModeRingan = (typeof localStorage !== 'undefined') && (
                localStorage.getItem('skuad_mode_ringan') === 'true' ||
                localStorage.getItem('skuad_tier_override') === 'low'
            );

            isPotatoDevice = !!(manualModeRingan || isMobileUA || isTouchDevice || smallScreen || lowRAM || lowCores);

            if (isPotatoDevice && typeof document !== 'undefined' && document.documentElement) {
                document.documentElement.classList.add('hp-kentang');
            }
            return isPotatoDevice;
        } catch (e) {
            return false;
        }
    }
    detectPotatoDevice();

    // ============================================================
    //  🎵 ULTRA-LOW CPU STUDY-BEATS AUDIO SYNTHESIZER (ZERO LEAK)
    // ============================================================
    const ACConstructor = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    let actx = null;
    let isMuted = false;
    let bgmInterval = null;
    let bgmRunning = false;
    let bgmStep = 0;
    let nextNoteTime = 0.0;
    // 🧘 71 BPM Calming Alpha-Wave Study Tempo (210ms per 16th step)
    const BGM_STEP_DURATION = 0.21;
    const SCHEDULE_AHEAD_TIME = 0.15; // 150ms Lookahead buffer (prevents main thread stutter)

    let masterGain = null;
    let bgmGain = null;
    let sharedNoiseBuffer = null;

    function initAudio() {
        try {
            if (!actx) {
                if (window.actx && window.actx.state !== 'closed') {
                    actx = window.actx;
                } else if (window.audioCtx && window.audioCtx.state !== 'closed') {
                    actx = window.audioCtx;
                } else if (ACConstructor) {
                    actx = new ACConstructor();
                }
                if (actx) {
                    window.actx = actx;
                    window.audioCtx = actx;
                }
            }
            if (actx) {
                window.actx = actx;
                window.audioCtx = actx;
                if (!masterGain) {
                    masterGain = actx.createGain();
                    masterGain.gain.setValueAtTime(isMuted ? 0 : 1.0, actx.currentTime);
                    masterGain.connect(actx.destination);
                }
                if (!bgmGain) {
                    bgmGain = actx.createGain();
                    // 🎧 0.22 Master Volume: Peaceful, unobtrusive background study level
                    bgmGain.gain.setValueAtTime(0.22, actx.currentTime);
                    bgmGain.connect(masterGain);
                }
                if (!sharedNoiseBuffer) {
                    // Pre-generate 1 second white noise ONCE — zero runtime heap allocation
                    const len = Math.floor(actx.sampleRate * 1.0);
                    sharedNoiseBuffer = actx.createBuffer(1, len, actx.sampleRate);
                    const d = sharedNoiseBuffer.getChannelData(0);
                    for (let i = 0; i < len; i++) {
                        d[i] = Math.random() * 2 - 1;
                    }
                }
                if (actx.state === 'suspended') {
                    actx.resume().catch(() => { });
                }
            }
        } catch (e) {
            console.warn('initAudio unavailable:', e);
        }
    }

    function tone(freq, type, dur, vol, slide = null, delay = 0, filterFreq = null, targetDest = null) {
        if (isMuted || !actx) return;
        const t = actx.currentTime + delay;
        const osc = actx.createOscillator();
        const g = actx.createGain();
        let filter = null;

        osc.type = type;
        osc.frequency.setValueAtTime(freq, t);
        if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(10, slide), t + dur);

        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol, t + 0.02);
        g.gain.setValueAtTime(vol * 0.8, t + dur * 0.5);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

        if (filterFreq) {
            filter = actx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(filterFreq, t);
            osc.connect(filter);
            filter.connect(g);
        } else {
            osc.connect(g);
        }

        const destinationNode = targetDest || masterGain || actx.destination;
        g.connect(destinationNode);

        osc.start(t);
        const stopTime = t + dur + 0.05;
        osc.stop(stopTime);

        // 🛡️ CRITICAL GC CLEANUP: Disconnect all nodes immediately after playback
        osc.onended = () => {
            try {
                osc.disconnect();
                g.disconnect();
                if (filter) filter.disconnect();
            } catch (e) { }
        };
    }

    // Warm Rhodes bell tone (Single lightweight oscillator with soft filter for SFX)
    function playBellNote(freq, dur = 0.35, vol = 0.08, delay = 0, targetDest = null) {
        if (isMuted || !actx) return;
        tone(freq, 'sine', dur, vol, null, delay, 2200, targetDest || masterGain || actx.destination);
    }

    // 🎹 Soft Warm Electric Piano / Ambient Pad (Lo-Fi Study Aesthetic)
    function playWarmPadChord(notes, bassFreq, dur = 3.2, delay = 0, vol = 0.035) {
        if (isMuted || !actx || !bgmGain) return;
        const t = actx.currentTime + delay;

        // Pad Voice (warm notes filtered softly with gentle detune for analog warmth)
        notes.forEach((freq, idx) => {
            try {
                const osc = actx.createOscillator();
                const gain = actx.createGain();
                const filter = actx.createBiquadFilter();

                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, t);

                // Subtle tape wow/flutter pitch movement (< 0.2 Hz)
                const detuneCents = ((idx % 2 === 0 ? 1 : -1) * 2.5);
                osc.detune.setValueAtTime(detuneCents, t);

                filter.type = 'lowpass';
                filter.frequency.setValueAtTime(800, t);
                filter.Q.value = 0.7;

                // Silky smooth swell envelope (Zero click, zero harsh attack)
                gain.gain.setValueAtTime(0, t);
                gain.gain.linearRampToValueAtTime(vol, t + 0.35);
                gain.gain.setValueAtTime(vol * 0.8, t + dur * 0.6);
                gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

                osc.connect(filter);
                filter.connect(gain);
                gain.connect(bgmGain);

                osc.start(t);
                osc.stop(t + dur + 0.05);

                osc.onended = () => {
                    try {
                        osc.disconnect();
                        filter.disconnect();
                        gain.disconnect();
                    } catch (e) { }
                };
            } catch (e) { }
        });

        // Warm deep sub-bass (grounding, calm, non-boomy)
        if (bassFreq) {
            try {
                const bOsc = actx.createOscillator();
                const bGain = actx.createGain();
                const bFilter = actx.createBiquadFilter();

                bOsc.type = 'sine';
                bOsc.frequency.setValueAtTime(bassFreq, t);

                bFilter.type = 'lowpass';
                bFilter.frequency.setValueAtTime(180, t);

                const bVol = vol * 1.35;
                bGain.gain.setValueAtTime(0, t);
                bGain.gain.linearRampToValueAtTime(bVol, t + 0.22);
                bGain.gain.setValueAtTime(bVol * 0.75, t + dur * 0.5);
                bGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

                bOsc.connect(bFilter);
                bFilter.connect(bGain);
                bGain.connect(bgmGain);

                bOsc.start(t);
                bOsc.stop(t + dur + 0.05);

                bOsc.onended = () => {
                    try {
                        bOsc.disconnect();
                        bFilter.disconnect();
                        bGain.disconnect();
                    } catch (e) { }
                };
            } catch (e) { }
        }
    }

    // 🔔 Delicate Kalimba / Raindrop Chime (Sparse, Peaceful, Ambient)
    function playCalmChime(freq, dur = 0.6, vol = 0.022, delay = 0) {
        if (isMuted || !actx || !bgmGain) return;
        const t = actx.currentTime + delay;
        try {
            const osc = actx.createOscillator();
            const gain = actx.createGain();
            const filter = actx.createBiquadFilter();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, t);

            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(2400, t);

            gain.gain.setValueAtTime(0, t);
            gain.gain.linearRampToValueAtTime(vol, t + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(bgmGain);

            osc.start(t);
            osc.stop(t + dur + 0.05);

            osc.onended = () => {
                try {
                    osc.disconnect();
                    filter.disconnect();
                    gain.disconnect();
                } catch (e) { }
            };
        } catch (e) { }
    }

    // 💓 Velvet Heartbeat Pulse (Ultra-soft resting human rhythm ~68 BPM)
    function playGentlePulse(delay = 0, vol = 0.035) {
        if (isMuted || !actx || !bgmGain) return;
        const t = actx.currentTime + delay;
        try {
            const osc = actx.createOscillator();
            const gain = actx.createGain();
            const filter = actx.createBiquadFilter();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(52, t);
            osc.frequency.exponentialRampToValueAtTime(36, t + 0.16);

            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(100, t);

            gain.gain.setValueAtTime(0, t);
            gain.gain.linearRampToValueAtTime(vol, t + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(bgmGain);

            osc.start(t);
            osc.stop(t + 0.18);

            osc.onended = () => {
                try {
                    osc.disconnect();
                    filter.disconnect();
                    gain.disconnect();
                } catch (e) { }
            };
        } catch (e) { }
    }

    // Gentle Lo-Fi Kick (with automatic disconnect)
    function playKick(delay = 0, vol = 0.18) {
        if (isMuted || !actx) return;
        const now = actx.currentTime + delay;
        const osc = actx.createOscillator();
        const gain = actx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(110, now);
        osc.frequency.exponentialRampToValueAtTime(38, now + 0.12);
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(gain);
        gain.connect(bgmGain || masterGain || actx.destination);
        osc.start(now);
        osc.stop(now + 0.15);
        osc.onended = () => {
            try {
                osc.disconnect();
                gain.disconnect();
            } catch (e) { }
        };
    }

    // Soft Brushed Snare (Zero-allocation using shared static noise buffer)
    function playSnare(delay = 0, vol = 0.08) {
        if (isMuted || !actx) return;
        const now = actx.currentTime + delay;
        if (!sharedNoiseBuffer && actx) initAudio();
        if (sharedNoiseBuffer) {
            const noise = actx.createBufferSource();
            noise.buffer = sharedNoiseBuffer;
            const filter = actx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.value = 1800;
            const gain = actx.createGain();
            gain.gain.setValueAtTime(vol, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
            noise.connect(filter);
            filter.connect(gain);
            gain.connect(bgmGain || masterGain || actx.destination);
            noise.start(now);
            noise.stop(now + 0.1);
            noise.onended = () => {
                try {
                    noise.disconnect();
                    filter.disconnect();
                    gain.disconnect();
                } catch (e) { }
            };
        }
        tone(180, 'triangle', 0.06, vol * 0.5, 90, delay, null, bgmGain);
    }

    // Airy Hat (Zero-allocation using shared static noise buffer)
    function playHiHat(delay = 0, vol = 0.015) {
        if (isMuted || !actx) return;
        const now = actx.currentTime + delay;
        if (!sharedNoiseBuffer && actx) initAudio();
        if (sharedNoiseBuffer) {
            const noise = actx.createBufferSource();
            noise.buffer = sharedNoiseBuffer;
            const filter = actx.createBiquadFilter();
            filter.type = 'highpass';
            filter.frequency.value = 8500;
            const gain = actx.createGain();
            gain.gain.setValueAtTime(vol, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
            noise.connect(filter);
            filter.connect(gain);
            gain.connect(bgmGain || masterGain || actx.destination);
            noise.start(now);
            noise.stop(now + 0.03);
            noise.onended = () => {
                try {
                    noise.disconnect();
                    filter.disconnect();
                    gain.disconnect();
                } catch (e) { }
            };
        }
    }

    // ✨ Sophisticated, Pleasant Sound Effects
    function sfxClick() {
        playBellNote(659.25, 0.06, 0.08);
    }

    function sfxCorrect() {
        // Harmonious major chord chime arpeggio
        const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51];
        chord.forEach((n, i) => {
            playBellNote(n, 0.35, 0.14, i * 0.045);
        });
    }

    function sfxWrong() {
        // Gentle mellow pluck (friendly, not harsh)
        playBellNote(329.63, 0.18, 0.12, 0);
        playBellNote(277.18, 0.22, 0.10, 0.08);
    }

    function sfxCountdown() {
        playBellNote(440, 0.15, 0.16);
    }

    function sfxGo() {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, i) => playBellNote(n, 0.4, 0.18, i * 0.05));
    }

    function sfxVictory() {
        const notes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98];
        notes.forEach((n, i) => {
            playBellNote(n, 0.5, 0.16, i * 0.07);
        });
    }

    function sfxTimerWarn() {
        playBellNote(880, 0.09, 0.20);
        playBellNote(1174.66, 0.08, 0.15, 0.06);
    }

    function sfxNewData() {
        playBellNote(523.25, 0.18, 0.12, 0);
        playBellNote(783.99, 0.25, 0.14, 0.08);
    }

    function sfxStreakCombo(lvl) {
        const chords = [523.25, 659.25, 783.99, 1046.5, 1318.51];
        chords.slice(0, Math.min(chords.length, lvl + 2)).forEach((f, idx) => {
            playBellNote(f, 0.4, 0.16, idx * 0.04);
        });
    }

    // 🚨 Loud Siren Alarm Synthesizer for Anti-Cheat Violation (20 Detik)
    let alarmSirenTimer = null;
    function sfxAlarm(durationSec = 20) {
        if (!actx) initAudio();
        if (isMuted || !actx) return;
        if (alarmSirenTimer) clearInterval(alarmSirenTimer);
        let up = true;
        let freq = 700;

        // First burst
        tone(950, 'sawtooth', 0.5, 0.45, 450);
        const startTime = Date.now();
        alarmSirenTimer = setInterval(() => {
            if (Date.now() - startTime >= durationSec * 1000) {
                clearInterval(alarmSirenTimer);
                alarmSirenTimer = null;
                return;
            }
            if (freq >= 1400) up = false;
            if (freq <= 500) up = true;
            freq += up ? 200 : -200;
            tone(freq, 'sawtooth', 0.15, 0.38, null, 0, 3500);
        }, 110);
    }

    // 📳 Getar Kencang HP Android 20 Detik saat Terdeteksi Curang
    let cheatVibrationTimer = null;
    function startCheatVibration(durationSec = 20) {
        if ('vibrate' in navigator) {
            if (cheatVibrationTimer) clearInterval(cheatVibrationTimer);
            const startTime = Date.now();
            try { navigator.vibrate([600, 200, 600, 200, 600, 200]); } catch (e) { }
            cheatVibrationTimer = setInterval(() => {
                if (Date.now() - startTime >= durationSec * 1000) {
                    clearInterval(cheatVibrationTimer);
                    cheatVibrationTimer = null;
                    try { navigator.vibrate(0); } catch (e) { }
                    return;
                }
                try { navigator.vibrate([600, 200, 600, 200, 600, 200]); } catch (e) { }
            }, 1600);
        }
    }

    // 🎼 Deep-Focus Study Chords (Serene, Inspiring, Non-Intrusive Alpha-Wave Ambient)
    // Progression: Fmaj9 -> G6 -> Em7 -> Am9 (Calming Loop)
    const LOFI_STUDY_CHORDS = [
        // 1. Fmaj9 — Dreamy, tranquil, open (F - A - C - E - G)
        {
            name: 'Fmaj9',
            bass: 87.31, // F2 (Warm Sub-Bass)
            pad: [174.61, 261.63, 329.63, 392.00], // F3, C4, E4, G4
            chimes: [659.25, 783.99] // E5, G5 (Delicate Kalimba)
        },
        // 2. G6 — Gentle progression, reflective (G - B - D - E - A)
        {
            name: 'G6',
            bass: 98.00, // G2
            pad: [196.00, 293.66, 392.00, 440.00], // G3, D4, G4, A4
            chimes: [587.33, 880.00] // D5, A5
        },
        // 3. Em7 — Deep calm, cognitive focus (E - G - B - D)
        {
            name: 'Em7',
            bass: 82.41, // E2
            pad: [164.81, 246.94, 293.66, 392.00], // E3, B3, D4, G4
            chimes: [659.25, 783.99] // E5, G5
        },
        // 4. Am9 — Cozy, reassuring resolution (A - C - E - G - B)
        {
            name: 'Am9',
            bass: 110.00, // A2
            pad: [220.00, 261.63, 329.63, 493.88], // A3, C4, E4, B4
            chimes: [523.25, 659.25] // C5, E5
        }
    ];

    function scheduleBgmStep(stepIndex, noteTime) {
        if (!bgmRunning || isMuted || !actx) return;
        const step = stepIndex % 16;
        const chordIndex = Math.floor((stepIndex % 64) / 16);
        const chord = LOFI_STUDY_CHORDS[chordIndex];
        const offset = Math.max(0, noteTime - actx.currentTime);

        // 🥔 ULTRA-LIGHT ARRANGEMENT FOR POTATO PHONES:
        // Schedules 85% lighter audio nodes (single warm 2-note pad voice, zero chimes, zero pulse)
        if (isPotatoDevice) {
            if (step === 0) {
                playWarmPadChord(chord.pad.slice(0, 2), chord.bass, BGM_STEP_DURATION * 15.5, offset, 0.025);
            }
            return;
        }

        // 🌊 STEP 0: Warm Ambient Chord Swell & Grounding Sub-Bass
        if (step === 0) {
            // Pad breathes over 15.5 steps (~3.2 detik)
            playWarmPadChord(chord.pad, chord.bass, BGM_STEP_DURATION * 15.5, offset, 0.035);
            // Faint, velvety heartbeat pulse (ultra-soft resting tempo)
            playGentlePulse(offset, 0.032);
        }

        // 💓 STEP 8: Faint Second Heartbeat Pulse (Very subtle rhythmic anchor)
        if (step === 8) {
            playGentlePulse(offset, 0.022);
        }

        // 💧 STEP 6 & 12: Sparse, Delicate Raindrop Chimes (Float softly in the background)
        if (step === 6 && chord.chimes && chord.chimes[0]) {
            playCalmChime(chord.chimes[0], 0.7, 0.022, offset);
        } else if (step === 12 && chord.chimes && chord.chimes[1]) {
            playCalmChime(chord.chimes[1], 0.7, 0.020, offset);
        }
    }

    // ⏱️ HIGH-PRECISION WEB AUDIO SCHEDULER (ZERO DRIFT, JITTER-FREE)
    const POTATO_SCHEDULE_AHEAD = 0.22;
    function bgmScheduler() {
        if (!bgmRunning || !actx) return;
        // 🛡️ ANTI-SPIRAL & LAG GUARD: Jika audio tertinggal (misal layar mati, tab blur, atau GC pause), reset langsung ke waktu sekarang
        if (nextNoteTime < actx.currentTime) {
            nextNoteTime = actx.currentTime + 0.05;
        }
        const aheadTime = isPotatoDevice ? POTATO_SCHEDULE_AHEAD : SCHEDULE_AHEAD_TIME;
        let maxSteps = 4; // Batasi per-tick maksimal 4 step agar thread audio tetap ringan 0ms tanpa freeze/lag
        while (nextNoteTime < actx.currentTime + aheadTime && maxSteps > 0) {
            scheduleBgmStep(bgmStep, nextNoteTime);
            nextNoteTime += BGM_STEP_DURATION;
            bgmStep++;
            maxSteps--;
        }
    }

    function startBGM() {
        if (bgmRunning) return;
        initAudio();
        if (!actx) return;
        bgmRunning = true;
        bgmStep = 0;
        nextNoteTime = actx.currentTime + 0.05;

        // 🌸 Smooth Peaceful Fade-In (1.2 detik, zero shocking audio burst)
        if (bgmGain) {
            try {
                bgmGain.gain.cancelScheduledValues(actx.currentTime);
                bgmGain.gain.setValueAtTime(0.0001, actx.currentTime);
                bgmGain.gain.linearRampToValueAtTime(0.22, actx.currentTime + 1.2);
            } catch (e) { }
        }

        if (bgmInterval) clearInterval(bgmInterval);
        // Di HP kentang gunakan interval 60ms yang lebih santai (hemat baterai & CPU poller)
        const pollerMs = isPotatoDevice ? 65 : 40;
        bgmInterval = setInterval(bgmScheduler, pollerMs);
    }

    function stopBGM() {
        if (!bgmRunning) return;
        // 🍃 Smooth Peaceful Fade-Out (0.35 detik sebelum cutoff)
        if (bgmGain && actx) {
            try {
                bgmGain.gain.cancelScheduledValues(actx.currentTime);
                bgmGain.gain.linearRampToValueAtTime(0.0001, actx.currentTime + 0.35);
            } catch (e) { }
        }
        setTimeout(() => {
            bgmRunning = false;
            if (bgmInterval) {
                clearInterval(bgmInterval);
                bgmInterval = null;
            }
        }, 380);
    }

    function toggleSound() {
        isMuted = !isMuted;
        const btn = document.getElementById('btn-sound');
        if (isMuted) {
            if (btn) { btn.textContent = '🔇'; btn.classList.add('muted'); }
            stopBGM();
            if (masterGain && actx) {
                masterGain.gain.setValueAtTime(0, actx.currentTime);
            }
            if (typeof showToast === 'function') showToast('Suara Dinonaktifkan', '🔇');
        } else {
            if (btn) { btn.textContent = '🔊'; btn.classList.remove('muted'); }
            initAudio();
            if (masterGain && actx) {
                masterGain.gain.setValueAtTime(1.0, actx.currentTime);
            }
            if (screens && screens.quiz && screens.quiz.classList.contains('active')) {
                startBGM();
            }
            if (typeof showToast === 'function') showToast('Musik Santai Aktif 🎵', '🎧');
        }
    }

    // ============================================================
    // 🧹 KEBIJAKAN RETENSI PENYIMPANAN 7 HARI (STORAGE AUTO-PURGE)
    // ============================================================
    const STORAGE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // 7 Hari (604,800,000 milidetik)

    function cleanupExpiredStorageFiles() {
        try {
            const now = Date.now();
            let purgedCount = 0;
            let purgedBytes = 0;

            // 1. Periksa berkas modul materi ajar custom buatan guru
            const modulesKey = 'quizmaster_custom_modules_list';
            const rawModules = localStorage.getItem(modulesKey);
            if (rawModules) {
                try {
                    const modules = JSON.parse(rawModules);
                    if (Array.isArray(modules)) {
                        const remaining = [];
                        for (const m of modules) {
                            const createdTime = m.uploadedAt || (m.createdAt ? new Date(m.createdAt).getTime() : 0);
                            const isOlderThan7Days = (createdTime > 0) && (now - createdTime > STORAGE_RETENTION_MS);

                            // Modul default bawaan tidak boleh dihapus
                            const BUILTIN_MODULE_IDS = ['modul_detektif_fakta', 'modul_jaringan_keamanan', 'modul_keamanan_jaringan'];
                            const ALL_PROTECTED_MODULE_IDS = [...BUILTIN_MODULE_IDS, 'modul_hki_profesi_budaya', 'modul_etika_privasi_keamanan'];
                            if (isOlderThan7Days && !m.isDefault && !BUILTIN_MODULE_IDS.includes(m.id) && !ALL_PROTECTED_MODULE_IDS.includes(m.id)) {
                                const dataKey = 'quizmaster_quiz_data_' + m.id;
                                const dataVal = localStorage.getItem(dataKey);
                                if (dataVal) {
                                    purgedBytes += dataVal.length;
                                    localStorage.removeItem(dataKey);
                                }
                                purgedCount++;
                                console.log(`🧹 Auto-Purge: Modul materi kedaluwarsa (>7 hari) dibersihkan: ${m.title}`);
                            } else {
                                remaining.push(m);
                            }
                        }
                        if (purgedCount > 0) {
                            localStorage.setItem(modulesKey, JSON.stringify(remaining));
                        }
                    }
                } catch (e) { }
            }

            // 2. Periksa cache teks ekstrak dokumen sementara & draft yang belum diterbitkan
            const tempPrefixes = ['quizmaster_draft_', 'quizmaster_cached_file_', 'detektif_extracted_doc_', 'qm_temp_upload_'];
            for (let i = localStorage.length - 1; i >= 0; i--) {
                const key = localStorage.key(i);
                if (!key) continue;
                const matchesPrefix = tempPrefixes.some(p => key.startsWith(p));
                if (matchesPrefix) {
                    try {
                        const raw = localStorage.getItem(key);
                        const item = JSON.parse(raw);
                        const timestamp = item.uploadedAt || item.timestamp || 0;
                        if (timestamp > 0 && (now - timestamp > STORAGE_RETENTION_MS)) {
                            purgedBytes += (raw ? raw.length : 0);
                            localStorage.removeItem(key);
                            purgedCount++;
                        }
                    } catch (e) {
                        // Jika data string mentah tanpa struktur, tetap periksa
                    }
                }
            }

            if (purgedCount > 0) {
                console.log(`🛡️ Storage Retention: Berhasil membersihkan ${purgedCount} berkas/draft kedaluwarsa (>7 hari) senilai ~${Math.round(purgedBytes / 1024)} KB.`);
            }
            return { purgedCount, purgedBytes };
        } catch (err) {
            console.warn('Peringatan pembersihan storage:', err);
            return { purgedCount: 0, purgedBytes: 0 };
        }
    }

    function runManualStorageCleanup() {
        if (typeof sfxClick === 'function') sfxClick();
        const result = cleanupExpiredStorageFiles();
        if (result.purgedCount > 0) {
            if (typeof sfxVictory === 'function') sfxVictory();
            showToast(`🧹 Berhasil membersihkan ${result.purgedCount} berkas/draft kedaluwarsa (>7 hari) seluas ~${Math.round(result.purgedBytes / 1024)} KB!`, '✅');
            if (typeof renderBankSoalModules === 'function') renderBankSoalModules();
            if (typeof initModulesCatalog === 'function') initModulesCatalog();
        } else {
            showToast('Penyimpanan browser bersih! Tidak ada berkas/draft yang berumur lebih dari 7 hari. 🛡️', '✅');
        }
    }

    // 🛡️ SAFE STORAGE SETTER (ANTI-QUOTA EXCEEDED CRASH / CACHE MANAGEMENT)
    function safeLocalStorageSet(key, val) {
        try {
            localStorage.setItem(key, val);
            return true;
        } catch (e) {
            console.warn('⚠️ [Storage Quota Guard]: Menjalankan pembersihan darurat cache sementara...');
            try {
                cleanupExpiredStorageFiles();
                const nonEssentialPrefixes = ['quizmaster_cached_file_', 'detektif_extracted_doc_', 'qm_temp_upload_'];
                for (let i = localStorage.length - 1; i >= 0; i--) {
                    const k = localStorage.key(i);
                    if (k && nonEssentialPrefixes.some(p => k.startsWith(p))) {
                        localStorage.removeItem(k);
                    }
                }
                localStorage.setItem(key, val);
                return true;
            } catch (retryErr) {
                console.error('❌ [Storage Quota Critical]: Gagal menyimpan ke localStorage:', retryErr);
                if (typeof window !== 'undefined') {
                    if (!window._memStorageFallback) window._memStorageFallback = {};
                    window._memStorageFallback[key] = val;
                }
                return false;
            }
        }
    }

    window.safeLocalStorageSet = safeLocalStorageSet;
    window.cleanupExpiredStorageFiles = cleanupExpiredStorageFiles;
    window.runManualStorageCleanup = runManualStorageCleanup;

    // ============================================================
    // 💾 INDEXEDDB 50.000+ USER STORE (KAPASITAS RATUSAN MB TANPA BATAS 5MB)
    // ============================================================
    const IDB_NAME = 'quizmaster_50k_db';
    const IDB_STORE = 'kv';
    const IDB_RECORDS_KEY = 'records_v2';

    function openQuizMasterIDB() {
        return new Promise((resolve) => {
            try {
                if (typeof indexedDB === 'undefined') return resolve(null);
                const req = indexedDB.open(IDB_NAME, 1);
                req.onupgradeneeded = (e) => {
                    const db = e.target.result;
                    if (!db.objectStoreNames.contains(IDB_STORE)) {
                        db.createObjectStore(IDB_STORE);
                    }
                };
                req.onsuccess = (e) => resolve(e.target.result);
                req.onerror = () => resolve(null);
            } catch (e) {
                resolve(null);
            }
        });
    }

    async function saveRecordsToIDB(records) {
        if (!Array.isArray(records)) return false;
        const db = await openQuizMasterIDB();
        if (!db) return false;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(IDB_STORE, 'readwrite');
                const store = tx.objectStore(IDB_STORE);
                store.put(records, IDB_RECORDS_KEY);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
            } catch (e) {
                resolve(false);
            }
        });
    }
    window.saveRecordsToIDB = saveRecordsToIDB;

    async function loadRecordsFromIDB() {
        const db = await openQuizMasterIDB();
        if (!db) return null;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(IDB_STORE, 'readonly');
                const store = tx.objectStore(IDB_STORE);
                const req = store.get(IDB_RECORDS_KEY);
                req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : null);
                req.onerror = () => resolve(null);
            } catch (e) {
                resolve(null);
            }
        });
    }
    window.loadRecordsFromIDB = loadRecordsFromIDB;

    async function clearRecordsFromIDB() {
        const db = await openQuizMasterIDB();
        if (!db) return false;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(IDB_STORE, 'readwrite');
                const store = tx.objectStore(IDB_STORE);
                store.delete(IDB_RECORDS_KEY);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
            } catch (e) {
                resolve(false);
            }
        });
    }
    window.clearRecordsFromIDB = clearRecordsFromIDB;

    async function hydrateRecordsCacheFromIDB() {
        try {
            const idbRecords = await loadRecordsFromIDB();
            if (!Array.isArray(idbRecords) || idbRecords.length === 0) return null;
            const currentMem = Array.isArray(window.__quizRecordsMemCache) ? window.__quizRecordsMemCache : [];
            let merged = (typeof mergeRecordsList === 'function')
                ? mergeRecordsList(idbRecords, currentMem)
                : idbRecords;
            if (typeof purgeFakeJkiRecords === 'function') merged = purgeFakeJkiRecords(merged);
            if (typeof filterDeletedRecords === 'function') merged = filterDeletedRecords(merged);
            window.__quizRecordsMemCache = merged;
            return merged;
        } catch (e) {
            return null;
        }
    }
    window.hydrateRecordsCacheFromIDB = hydrateRecordsCacheFromIDB;

    /**
     * Sinkronisasi tunggal untuk localStorage + RAM Cache (__quizRecordsMemCache) + IndexedDB.
     * Mencegah data terhapus/diubah muncul kembali dari cache lama (ghost record).
     */
    function syncLocalRecordsCache(records, options) {
        const opts = (options && typeof options === 'object') ? options : {};
        if (typeof window !== 'undefined') {
            window._lastSyncedFingerprint = '';
            if (opts.clearAll || opts.resetDeltaCursor) {
                window._lastSupabaseMaxId = 0;
            }
        }
        if (opts.clearAll) {
            if (typeof window !== 'undefined') window.__quizRecordsMemCache = [];
            try {
                localStorage.removeItem(STORAGE_KEY);
                localStorage.removeItem('quizmaster_emergency_backup_records');
            } catch (e) { }
            clearRecordsFromIDB().catch(() => {});
            return [];
        }
        const cleanList = Array.isArray(records) ? records : [];
        if (typeof window !== 'undefined') window.__quizRecordsMemCache = cleanList;
        try {
            const payload = JSON.stringify(cleanList);
            if (typeof safeLocalStorageSet === 'function') {
                safeLocalStorageSet(STORAGE_KEY, payload);
            } else {
                localStorage.setItem(STORAGE_KEY, payload);
            }
        } catch (e) { }
        saveRecordsToIDB(cleanList).catch(() => {});
        return cleanList;
    }
    window.syncLocalRecordsCache = syncLocalRecordsCache;



