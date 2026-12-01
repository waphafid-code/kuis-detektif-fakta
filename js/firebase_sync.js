// ============================================================
// 🔥 FIREBASE REALTIME DATABASE & CLOUD FIRESTORE MODULE
// ============================================================
// Modul sinkronisasi real-time Google Firebase untuk QuizMaster
// Beroperasi 24/7 nonstop di Google Cloud tanpa batas jeda waktu/pause,
// mendukung sinkronisasi offline, multi-device live stream, dan pencadangan redundan.

const FIREBASE_CONFIG_KEY = 'quizmaster_firebase_config_v1';
const FIRESTORE_COLLECTION = 'quiz_results';

let firebaseApp = null;
let firestoreDb = null;
let rtdbEventSource = null;

const DEFAULT_FIREBASE_CONFIG = {
    apiKey: "AIzaSyDF1bsT8NFwu5qc33UrHcFiECxH63-J9P0",
    authDomain: "kuis-informatika-c8781.firebaseapp.com",
    databaseURL: "https://kuis-informatika-c8781-default-rtdb.firebaseio.com",
    projectId: "kuis-informatika-c8781",
    storageBucket: "kuis-informatika-c8781.firebasestorage.app",
    messagingSenderId: "707112824956",
    appId: "1:707112824956:web:01c89af0c315927c3719f9",
    measurementId: "G-HM72HHWR7P"
};
window.DEFAULT_FIREBASE_CONFIG = DEFAULT_FIREBASE_CONFIG;

/**
 * Mengambil konfigurasi Firebase dari localStorage atau default resmi project kuis-informatika
 */
function getFirebaseConfig() {
    try {
        const saved = JSON.parse(localStorage.getItem(FIREBASE_CONFIG_KEY));
        if (saved && (saved.apiKey || saved.databaseURL)) {
            return {
                ...DEFAULT_FIREBASE_CONFIG,
                ...saved
            };
        }
    } catch (e) { }
    return { ...DEFAULT_FIREBASE_CONFIG };
}
window.getFirebaseConfig = getFirebaseConfig;

/**
 * Menyimpan konfigurasi Firebase ke localStorage dan menginisialisasi client
 */
function saveFirebaseConfig(cfg) {
    if (!cfg || typeof cfg !== 'object') {
        localStorage.removeItem(FIREBASE_CONFIG_KEY);
        firestoreDb = null;
        firebaseApp = null;
        return null;
    }
    const cleanCfg = {
        apiKey: (cfg.apiKey || DEFAULT_FIREBASE_CONFIG.apiKey).trim(),
        authDomain: (cfg.authDomain || DEFAULT_FIREBASE_CONFIG.authDomain).trim(),
        databaseURL: (cfg.databaseURL || DEFAULT_FIREBASE_CONFIG.databaseURL).trim(),
        projectId: (cfg.projectId || DEFAULT_FIREBASE_CONFIG.projectId).trim(),
        storageBucket: (cfg.storageBucket || DEFAULT_FIREBASE_CONFIG.storageBucket).trim(),
        messagingSenderId: (cfg.messagingSenderId || DEFAULT_FIREBASE_CONFIG.messagingSenderId).trim(),
        appId: (cfg.appId || DEFAULT_FIREBASE_CONFIG.appId).trim(),
        measurementId: (cfg.measurementId || DEFAULT_FIREBASE_CONFIG.measurementId).trim()
    };
    localStorage.setItem(FIREBASE_CONFIG_KEY, JSON.stringify(cleanCfg));
    return initFirebaseClient();
}
window.saveFirebaseConfig = saveFirebaseConfig;

/**
 * Parse teks konfigurasi Firebase yang ditempel (paste) oleh guru dari Firebase Console
 */
function parseFirebaseConfigSnippet(snippet) {
    if (!snippet || typeof snippet !== 'string') return null;
    let clean = snippet.trim();

    const match = clean.match(/\{[\s\S]*\}/);
    if (match) clean = match[0];

    try {
        return JSON.parse(clean);
    } catch (e) { }

    try {
        const extractField = (fieldName) => {
            const regex = new RegExp(`['"]?${fieldName}['"]?\\s*:\\s*['"]([^'"]+)['"]`, 'i');
            const found = clean.match(regex);
            return found ? found[1].trim() : '';
        };

        const parsed = {
            apiKey: extractField('apiKey'),
            authDomain: extractField('authDomain'),
            databaseURL: extractField('databaseURL'),
            projectId: extractField('projectId'),
            storageBucket: extractField('storageBucket'),
            messagingSenderId: extractField('messagingSenderId'),
            appId: extractField('appId'),
            measurementId: extractField('measurementId')
        };

        if (parsed.apiKey || parsed.projectId || parsed.databaseURL) {
            return parsed;
        }
    } catch (err) { }

    return null;
}
window.parseFirebaseConfigSnippet = parseFirebaseConfigSnippet;

/**
 * Inisialisasi Firebase App & Database
 */
function initFirebaseClient() {
    const cfg = getFirebaseConfig();
    if (!cfg) return null;

    if (typeof firebase !== 'undefined' && firebase.initializeApp) {
        try {
            const existingApp = firebase.apps && firebase.apps.find(a => a.name === '[DEFAULT]');
            if (existingApp) {
                firebaseApp = existingApp;
            } else {
                firebaseApp = firebase.initializeApp(cfg);
            }
            if (typeof firebase.firestore === 'function') {
                firestoreDb = firebaseApp.firestore();
                window.firestoreDb = firestoreDb;
            }
        } catch (e) {
            console.warn('Firebase SDK init warning:', e.message);
        }
    }

    console.log('🔥 Firebase Database Module aktif — Target RTDB:', cfg.databaseURL);
    return true;
}
window.initFirebaseClient = initFirebaseClient;

/**
 * Menyimpan satu hasil kuis ke Firebase Realtime Database & Cloud Firestore
 */
async function saveRecordToFirebase(record, proofCode) {
    if (!record) return false;
    const cfg = getFirebaseConfig();
    const dbUrl = (cfg && cfg.databaseURL) ? cfg.databaseURL.replace(/\/$/, '') : 'https://kuis-informatika-c8781-default-rtdb.firebaseio.com';

    const modId = (typeof normalizeModuleId === 'function')
        ? normalizeModuleId(record.moduleId || record.module_id, record.id, record.date)
        : (record.moduleId || 'modul_detektif_fakta');

    const proofId = proofCode || record.submissionProofId || '';
    const proofSuffix = proofId ? ('_' + String(proofId).replace(/[^A-Za-z0-9_-]/g, '_').slice(-16)) : '';
    const key = (record.id && String(record.id).startsWith('rec_'))
        ? String(record.id).replace(/[^A-Za-z0-9_-]/g, '_')
        : ('rec_' + (record.name || 'siswa') + '_' + (record.class || 'cls') + '_' + modId + '_' + (record.score || 0) + (record.isRemedial ? '_rem' : '') + proofSuffix).replace(/[^A-Za-z0-9_-]/g, '_');

    const payload = (typeof buildCloudRowPayload === 'function')
        ? buildCloudRowPayload(record, proofId, { forFirebase: true })
        : {
            student_name: record.name,
            student_class: record.class,
            score: Number(record.score) || 0,
            correct_count: Number(record.correct) || 0,
            total_questions: Number(record.total) || (modId === 'modul_tryout_terpadu' ? 60 : 20),
            wrong_questions: {
                list: Array.isArray(record.wrongQuestions) ? record.wrongQuestions : [],
                ans: Array.isArray(record.studentAnswers) ? record.studentAnswers : [],
                moduleId: modId,
                moduleTitle: record.moduleTitle || (typeof moduleTitleFor === 'function' ? moduleTitleFor(modId) : 'Misi Detektif Fakta'),
                proofId: proofId,
                isRemedial: !!record.isRemedial,
                originalScore: record.isRemedial ? (record.originalScore ?? null) : null,
                remedialScore: record.isRemedial ? (record.remedialScore ?? null) : null,
                ...(record.adjustedByTeacher ? { adjustedByTeacher: true, ...(record.adjustedScore != null ? { adjustedScore: Number(record.adjustedScore) } : {}), adjustmentNote: record.adjustmentNote || '' } : {}),
                ...(record.remedialDate ? { remedialDate: record.remedialDate } : {}),
                topicBreakdown: record.topicBreakdown || null,
                detailedAnswers: (typeof compactDetailedAnswersForCloud === 'function')
                    ? compactDetailedAnswersForCloud(record.detailedAnswers)
                    : (Array.isArray(record.detailedAnswers) ? record.detailedAnswers : null),
                isCheated: !!record.isCheated,
                cheatReason: record.cheatReason || null,
                statusNote: record.statusNote || null,
                tabSwitchCount: Number(record.tabSwitchCount) || 0
            },
            topic_breakdown: record.topicBreakdown || null,
            duration: record.duration || '0m',
            time_str: record.time || '00:00',
            quiz_date: record.date || new Date().toLocaleDateString('id-ID'),
            submission_proof_id: proofId,
            submitted_at: Number(record.submittedAt) || Date.now()
        };

    let rtdbSuccess = false;

    const rtdbBodyStr = JSON.stringify(payload);
    const canKeepAlive = rtdbBodyStr.length < 55000;

    // 1. Simpan ke Firebase Realtime Database via REST API.
    // Dicoba hingga 3x dengan jeda acak (jitter) agar lonjakan ratusan siswa yang selesai bersamaan tidak membuat nilai hilang.
    for (let attempt = 0; attempt < 3 && !rtdbSuccess; attempt++) {
        if (attempt > 0) await new Promise(r => setTimeout(r, 600 * attempt + Math.random() * 900));
        let tId = null;
        try {
            const controller = new AbortController();
            tId = setTimeout(() => controller.abort(), 7000);
            const res = await fetch(`${dbUrl}/quiz_results/${encodeURIComponent(key)}.json`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: rtdbBodyStr,
                ...(canKeepAlive ? { keepalive: true } : {}),
                signal: controller.signal
            });
            if (res.ok) {
                rtdbSuccess = true;
                console.log('🔥 [Firebase RTDB] Nilai siswa berhasil disimpan:', record.name, 'Key:', key);
            } else {
                console.warn('Firebase RTDB save HTTP', res.status, 'percobaan', attempt + 1);
                if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) break;
            }
        } catch (e) {
            console.warn('Firebase RTDB save warning:', e.message);
        } finally {
            if (tId) clearTimeout(tId);
        }
    }

    // 2. Simpan juga ke Cloud Firestore jika aktif (non-blocking)
    const db = window.firestoreDb;
    if (db) {
        try {
            db.collection(FIRESTORE_COLLECTION).doc(key).set(payload, { merge: true }).catch(() => { });
        } catch (err) { }
    }

    return rtdbSuccess;
}
window.saveRecordToFirebase = saveRecordToFirebase;

/**
 * Mengambil seluruh data nilai dari Firebase Realtime Database (atau Firestore)
 */
function mapFirebaseRows(data) {
    const records = [];
    Object.entries(data).forEach(([key, r]) => {
        if (!r || typeof r !== 'object') return;
        const sName = String(r.student_name || '');
        const sClass = String(r.student_class || '');

        // 🗑️ Deteksi Tombstone Penghapusan oleh Guru (Sync penghapusan ke seluruh perangkat)
        if (sName === '__TOMBSTONE__' || (r.wrong_questions && r.wrong_questions.tombstone)) {
            try {
                const wq = r.wrong_questions || {};
                if (wq.deletedAll) {
                    localStorage.setItem('quizmaster_deleted_records', JSON.stringify(['__ALL__']));
                    if (typeof markDeletedAt === 'function') markDeletedAt(['__ALL__'], wq.timestamp || Date.now());
                    if (typeof syncLocalRecordsCache === 'function') {
                        syncLocalRecordsCache([], { clearAll: true });
                    } else {
                        localStorage.removeItem(STORAGE_KEY);
                        localStorage.removeItem('quizmaster_emergency_backup_records');
                        if (typeof window !== 'undefined') window.__quizRecordsMemCache = [];
                    }
                } else if (wq.deletedKey) {
                    let localDels = [];
                    try {
                        localDels = JSON.parse(localStorage.getItem('quizmaster_deleted_records') || '[]');
                    } catch (e) {
                        localDels = [];
                    }
                    if (!Array.isArray(localDels)) localDels = [];
                    if (!localDels.includes(wq.deletedKey)) {
                        localDels.push(wq.deletedKey);
                        localStorage.setItem('quizmaster_deleted_records', JSON.stringify(localDels));
                    }
                    const tombTs = Number(wq.timestamp || r.submitted_at) || undefined;
                    if (typeof markDeletedAt === 'function') markDeletedAt(wq.deletedKey, tombTs || Date.now());
                    if (typeof purgeStudentFromLocalStorage === 'function') {
                        purgeStudentFromLocalStorage(wq.deletedName, wq.deletedClass, wq.deletedModule, tombTs);
                    }
                }
            } catch (e) { }
            return;
        }

        if (sName.startsWith('__') || sClass === '__SYSTEM_CONFIG__') return;

        let extractedModId = null;
        let extractedModTitle = null;
        let extractedWrong = [];
        let extractedAns = [];
        let extractedTopicBreakdown = r.topic_breakdown || (r.wrong_questions && r.wrong_questions.topicBreakdown) || null;
        let extractedDetailedAnswers = r.detailed_answers || (r.wrong_questions && r.wrong_questions.detailedAnswers) || null;

        if (r.wrong_questions && typeof r.wrong_questions === 'object' && !Array.isArray(r.wrong_questions)) {
            extractedAns = Array.isArray(r.wrong_questions.ans) ? r.wrong_questions.ans : [];
            extractedModId = r.wrong_questions.moduleId;
            extractedModTitle = r.wrong_questions.moduleTitle;
            extractedWrong = Array.isArray(r.wrong_questions.list) ? r.wrong_questions.list : [];
            if (!extractedTopicBreakdown && r.wrong_questions.topicBreakdown) {
                extractedTopicBreakdown = r.wrong_questions.topicBreakdown;
            }
            if (!extractedDetailedAnswers && r.wrong_questions.detailedAnswers) {
                extractedDetailedAnswers = r.wrong_questions.detailedAnswers;
            }
        } else if (Array.isArray(r.wrong_questions)) {
            extractedWrong = r.wrong_questions;
        }

        const modId = (typeof normalizeModuleId === 'function')
            ? normalizeModuleId(extractedModId || r.moduleId, r.id || key, r.quiz_date)
            : (extractedModId || 'modul_detektif_fakta');

        const wqObj = (r.wrong_questions && typeof r.wrong_questions === 'object' && !Array.isArray(r.wrong_questions)) ? r.wrong_questions : {};
        records.push({
            id: key,
            submittedAt: Number(r.submitted_at) || 0,
            timestamp: Number(wqObj.timestamp) || Number(r.submitted_at) || 0,
            name: r.student_name || 'Siswa',
            class: r.student_class || '-',
            score: Number(r.score) || 0,
            correct: Number(r.correct_count) || 0,
            total: Number(r.total_questions) || (modId === 'modul_tryout_terpadu' ? 60 : 20),
            wrongQuestions: extractedWrong,
            studentAnswers: extractedAns,
            topicBreakdown: extractedTopicBreakdown,
            detailedAnswers: extractedDetailedAnswers,
            duration: r.duration || '0m',
            time: r.time_str || '00:00',
            date: r.quiz_date || '',
            moduleId: modId,
            moduleTitle: extractedModTitle || (typeof moduleTitleFor === 'function' ? moduleTitleFor(modId) : 'Misi Detektif Fakta'),
            submissionProofId: r.submission_proof_id || wqObj.proofId || key,
            isCheated: !!(r.is_cheated || r.isCheated || wqObj.isCheated || (Number(r.score) === 0 && r.duration === 'Diskualifikasi')),
            cheatReason: r.cheat_reason || r.cheatReason || wqObj.cheatReason || null,
            statusNote: r.status_note || r.statusNote || wqObj.statusNote || null,
            tabSwitchCount: Number(r.tab_switch_count ?? r.tabSwitchCount ?? wqObj.tabSwitchCount ?? 0) || 0,
            ...((wqObj.isRemedial || wqObj.adjustedByTeacher) ? {
                isRemedial: !!wqObj.isRemedial,
                originalScore: wqObj.originalScore,
                remedialScore: wqObj.remedialScore,
                ...(wqObj.adjustedByTeacher ? { adjustedByTeacher: true, ...(wqObj.adjustedScore != null ? { adjustedScore: Number(wqObj.adjustedScore) } : {}), adjustmentNote: wqObj.adjustmentNote || '' } : {}),
                ...(wqObj.remedialDate ? { remedialDate: wqObj.remedialDate } : {})
            } : {})
        });
    });

    return records;
}

// Ambil HANYA catatan satu siswa: daftar kunci (shallow, ringan) -> saring -> unduh kunci yang cocok.
// Menggantikan unduhan seluruh basis data di setiap HP siswa.
async function fetchFirebaseRecordsForStudent(name, cls) {
    const cfg = getFirebaseConfig();
    const dbUrl = (cfg && cfg.databaseURL) ? cfg.databaseURL.replace(/\/$/, '') : 'https://kuis-informatika-c8781-default-rtdb.firebaseio.com';
    const squash = v => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const nm = squash(name), cl = squash(cls);
    if (!nm) return [];
    const res = await fetch(`${dbUrl}/quiz_results.json?shallow=true`);
    if (!res.ok) return [];
    const keysObj = await res.json();
    if (!keysObj || typeof keysObj !== 'object') return [];
    const hits = Object.keys(keysObj).filter(k => {
        if (!k.startsWith('rec_')) return false;
        const sk = squash(k.slice(4));
        return sk.includes(nm) && (!cl || sk.includes(cl));
    }).slice(0, 40);
    const out = [];
    await Promise.all(hits.map(async key => {
        try {
            const r = await fetch(`${dbUrl}/quiz_results/${encodeURIComponent(key)}.json`);
            if (!r.ok) return;
            const d = await r.json();
            if (d && typeof d === 'object') out.push(...mapFirebaseRows({ [key]: d }));
        } catch (e) { }
    }));
    return out;
}
window.fetchFirebaseRecordsForStudent = fetchFirebaseRecordsForStudent;

async function fetchFirebaseRecords() {
    const cfg = getFirebaseConfig();
    const dbUrl = (cfg && cfg.databaseURL) ? cfg.databaseURL.replace(/\/$/, '') : 'https://kuis-informatika-c8781-default-rtdb.firebaseio.com';

    // 1. Ambil dari Realtime Database REST API (mendukung skala 50.000+ node secara bertahap)
    try {
        const shallowRes = await fetch(`${dbUrl}/quiz_results.json?shallow=true`);
        if (shallowRes.ok) {
            const shallowMap = await shallowRes.json();
            const allKeys = (shallowMap && typeof shallowMap === 'object') ? Object.keys(shallowMap).sort() : [];
            if (allKeys.length === 0) return [];

            // Untuk <= 2.500 kunci (~1-2 MB): sekali unduh super cepat
            if (allKeys.length <= 2500) {
                const res = await fetch(`${dbUrl}/quiz_results.json`);
                if (res.ok) {
                    const data = await res.json();
                    if (data && typeof data === 'object') {
                        const records = mapFirebaseRows(data);
                        console.log(`🔥 [Firebase RTDB] Berhasil memuat ${records.length} data siswa.`);
                        return records;
                    }
                }
            } else {
                // Untuk > 2.500 s.d 50.000+ kunci: unduh berhalaman via range kunci (anti-timeout & anti-OOM)
                const chunkSize = 1500;
                const ranges = [];
                for (let i = 0; i < allKeys.length; i += chunkSize) {
                    const startKey = allKeys[i];
                    const endKey = allKeys[Math.min(i + chunkSize - 1, allKeys.length - 1)];
                    ranges.push({ startKey, endKey });
                }
                const allRecords = [];
                for (let b = 0; b < ranges.length; b += 4) {
                    const batch = ranges.slice(b, b + 4);
                    const results = await Promise.all(batch.map(async ({ startKey, endKey }) => {
                        try {
                            const chunkUrl = `${dbUrl}/quiz_results.json?orderBy=%22$key%22&startAt=${encodeURIComponent(JSON.stringify(startKey))}&endAt=${encodeURIComponent(JSON.stringify(endKey))}`;
                            const cRes = await fetch(chunkUrl);
                            if (!cRes.ok) return [];
                            const cData = await cRes.json();
                            return (cData && typeof cData === 'object') ? mapFirebaseRows(cData) : [];
                        } catch (e) {
                            return [];
                        }
                    }));
                    results.forEach(arr => allRecords.push(...arr));
                }
                console.log(`🔥 [Firebase RTDB] Memuat ${allRecords.length} data siswa via chunked 50k stream (${ranges.length} batch).`);
                return allRecords;
            }
        }
    } catch (err) {
        console.warn('Firebase RTDB fetch warning:', err.message);
    }

    // 2. Fallback ke Firestore jika RTDB kosong
    const db = window.firestoreDb;
    if (db) {
        try {
            const snapshot = await db.collection(FIRESTORE_COLLECTION)
                .where('student_class', '!=', '__SYSTEM_CONFIG__')
                .get();

            const records = [];
            snapshot.forEach(doc => {
                const r = doc.data();
                records.push({
                    id: doc.id,
                    name: r.student_name || 'Siswa',
                    class: r.student_class || '-',
                    score: Number(r.score) || 0,
                    correct: Number(r.correct_count) || 0,
                    total: Number(r.total_questions) || 20,
                    wrongQuestions: r.wrong_questions?.list || [],
                    studentAnswers: Array.isArray(r.wrong_questions?.ans) ? r.wrong_questions.ans : [],
                    duration: r.duration || '0m',
                    time: r.time_str || '00:00',
                    date: r.quiz_date || '',
                    moduleId: r.wrong_questions?.moduleId || 'modul_detektif_fakta',
                    moduleTitle: r.wrong_questions?.moduleTitle || 'Misi Detektif Fakta',
                    submissionProofId: r.submission_proof_id || doc.id,
                    ...((r.wrong_questions && (r.wrong_questions.isRemedial || r.wrong_questions.adjustedByTeacher)) ? {
                        isRemedial: !!r.wrong_questions.isRemedial,
                        originalScore: r.wrong_questions.originalScore,
                        remedialScore: r.wrong_questions.remedialScore,
                        ...(r.wrong_questions.adjustedByTeacher ? { adjustedByTeacher: true, ...(r.wrong_questions.adjustedScore != null ? { adjustedScore: Number(r.wrong_questions.adjustedScore) } : {}), adjustmentNote: r.wrong_questions.adjustmentNote || '' } : {}),
                        ...(r.wrong_questions.remedialDate ? { remedialDate: r.wrong_questions.remedialDate } : {})
                    } : {})
                });
            });
            return records;
        } catch (fsErr) { }
    }

    return [];
}
window.fetchFirebaseRecords = fetchFirebaseRecords;

/**
 * Unggah massal seluruh data siswa ke Firebase Realtime Database
 */
async function uploadAllRecordsToFirebase(recordsToUpload = null) {
    const cfg = getFirebaseConfig();
    const dbUrl = (cfg && cfg.databaseURL) ? cfg.databaseURL.replace(/\/$/, '') : 'https://kuis-informatika-c8781-default-rtdb.firebaseio.com';
    const records = recordsToUpload || (typeof loadRecords === 'function' ? loadRecords() : []);
    if (!Array.isArray(records) || records.length === 0) {
        throw new Error('Tidak ada data kuis untuk diunggah.');
    }

    console.log(`🔥 Memulai sinkronisasi massal ${records.length} data ke Firebase Realtime Database...`);

    const payload = {};
    records.forEach(r => {
        const modId = (typeof normalizeModuleId === 'function')
            ? normalizeModuleId(r.moduleId || r.module_id, r.id, r.date)
            : (r.moduleId || 'modul_detektif_fakta');

        const proofCode = r.submissionProofId || `SMAN4-${(r.class || 'XE').replace(/[^A-Za-z0-9]/g, '').toUpperCase()}-${r.score}-${Date.now().toString(36).toUpperCase()}`;
        const proofSuffix = proofCode ? ('_' + String(proofCode).replace(/[^A-Za-z0-9_-]/g, '_').slice(-16)) : '';
        const key = (r.id && String(r.id).startsWith('rec_'))
            ? String(r.id).replace(/[^A-Za-z0-9_-]/g, '_')
            : ('rec_' + (r.name || 'siswa') + '_' + (r.class || 'cls') + '_' + modId + '_' + (r.score || 0) + (r.isRemedial ? '_rem' : '') + proofSuffix).replace(/[^A-Za-z0-9_-]/g, '_');

        const basePayload = (typeof buildCloudRowPayload === 'function')
            ? buildCloudRowPayload(r, proofCode, { forFirebase: true })
            : {
                student_name: r.name,
                student_class: r.class,
                score: Number(r.score) || 0,
                correct_count: Number(r.correct) || 0,
                total_questions: Number(r.total) || (modId === 'modul_tryout_terpadu' ? 60 : 20),
                wrong_questions: {
                    list: Array.isArray(r.wrongQuestions) ? r.wrongQuestions : [],
                    ans: Array.isArray(r.studentAnswers) ? r.studentAnswers : [],
                    moduleId: modId,
                    moduleTitle: r.moduleTitle || (typeof moduleTitleFor === 'function' ? moduleTitleFor(modId) : 'Misi Detektif Fakta'),
                    proofId: proofCode,
                    topicBreakdown: r.topicBreakdown || null,
                    detailedAnswers: (typeof compactDetailedAnswersForCloud === 'function')
                        ? compactDetailedAnswersForCloud(r.detailedAnswers)
                        : (Array.isArray(r.detailedAnswers) ? r.detailedAnswers : null),
                    isCheated: !!r.isCheated,
                    cheatReason: r.cheatReason || null,
                    statusNote: r.statusNote || null,
                    tabSwitchCount: Number(r.tabSwitchCount) || 0
                },
                duration: r.duration || '0m',
                time_str: r.time || '00:00',
                quiz_date: r.date || '',
                submission_proof_id: proofCode
            };
        payload[key] = { ...basePayload, synced_at: Date.now() };
    });

    const res = await fetch(`${dbUrl}/quiz_results.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });

    if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    }

    console.log(`🔥 Berhasil mengunggah ${records.length} data ke Firebase Realtime Database!`);
    return records.length;
}
window.uploadAllRecordsToFirebase = uploadAllRecordsToFirebase;

/**
 * Berlangganan Live Stream Real-Time (Server-Sent Events) dari Firebase RTDB
 * Saat siswa menyelesaikan kuis di HP/laptop lain, dasbor guru seketika terupdate tanpa refresh
 */
let _rtdbSubscribedUrl = null;
let _rtdbSyncDebounceTimer = null;

function initFirebaseRealtime() {
    // Stream realtime seluruh node hanya untuk perangkat guru (batas koneksi simultan Firebase & beban unduh)
    if (typeof isTeacherSyncContext !== 'function' || !isTeacherSyncContext()) return;
    const cfg = getFirebaseConfig();
    const dbUrl = (cfg && cfg.databaseURL) ? cfg.databaseURL.replace(/\/$/, '') : 'https://kuis-informatika-c8781-default-rtdb.firebaseio.com';

    // 🛡️ SINGLETON GUARD: Jangan tutup & buka ulang EventSource jika URL sama dan koneksi masih aktif/connecting!
    // Pembukaan ulang EventSource memicu Firebase mengirim event 'put' penuh -> syncWithBackend -> loop tak berujung (lag).
    if (rtdbEventSource && rtdbEventSource.readyState !== 2 && _rtdbSubscribedUrl === dbUrl) {
        return;
    }

    if (rtdbEventSource) {
        try { rtdbEventSource.close(); } catch (e) { }
        rtdbEventSource = null;
    }

    try {
        if (typeof EventSource !== 'undefined') {
            const openedAt = Date.now();
            _rtdbSubscribedUrl = dbUrl;
            rtdbEventSource = new EventSource(`${dbUrl}/quiz_results.json`);
            const scheduleRealtimeSync = (isInitialPut) => {
                // Abaikan snapshot awal 'put' sesaat setelah EventSource terhubung karena sync awal sudah berjalan
                if (isInitialPut && (Date.now() - openedAt) < 2000) return;
                if (_rtdbSyncDebounceTimer) clearTimeout(_rtdbSyncDebounceTimer);
                _rtdbSyncDebounceTimer = setTimeout(() => {
                    _rtdbSyncDebounceTimer = null;
                    if (typeof syncWithBackend === 'function') {
                        syncWithBackend(false);
                    }
                }, 4000);
            };
            rtdbEventSource.addEventListener('put', () => scheduleRealtimeSync(true));
            rtdbEventSource.addEventListener('patch', () => scheduleRealtimeSync(false));
            console.log('📡 [Firebase RTDB SSE] Live stream listener aktif 24/7.');
        }
    } catch (e) {
        console.warn('Firebase RTDB SSE warning:', e.message);
    }
}
window.initFirebaseRealtime = initFirebaseRealtime;

/**
 * Tes koneksi ke Firebase Realtime Database
 */
async function testFirebaseConnection() {
    const cfg = getFirebaseConfig();
    const dbUrl = (cfg && cfg.databaseURL) ? cfg.databaseURL.replace(/\/$/, '') : 'https://kuis-informatika-c8781-default-rtdb.firebaseio.com';

    try {
        const res = await fetch(`${dbUrl}/quiz_results.json?shallow=true`);
        if (res.ok) {
            const data = await res.json();
            const count = data ? Object.keys(data).length : 0;
            return {
                success: true,
                message: `Terhubung Aktif ke Firebase Realtime Database (${count} siswa tercatat)!`
            };
        } else {
            return { success: false, message: `HTTP ${res.status}: ${res.statusText}` };
        }
    } catch (err) {
        return { success: false, message: `Gagal terhubung: ${err.message}` };
    }
}
/**
 * Menghapus satu data nilai siswa dari Firebase Realtime Database (& Firestore)
 */
/**
 * Menghapus satu data nilai siswa dari Firebase Realtime Database (& Firestore)
 * serta mendaftarkan Tombstone agar perangkat siswa dapat mengetahui izin retake
 */
async function deleteFirebaseRecord(studentName, studentClass, moduleId) {
    if (!studentName) return false;
    const cfg = getFirebaseConfig();
    const dbUrl = (cfg && cfg.databaseURL) ? cfg.databaseURL.replace(/\/$/, '') : 'https://kuis-informatika-c8781-default-rtdb.firebaseio.com';

    let deletedAny = false;
    const targetName = String(studentName).trim().toLowerCase();
    const targetClass = studentClass ? String(studentClass).replace(/\s+/g, '').toUpperCase() : null;

    try {
        const nameMatch = (rName) => (typeof isNameEquivalent === 'function')
            ? isNameEquivalent(rName, targetName)
            : (rName === targetName);
        const classMatch = (rClass) => (typeof isClassEquivalent === 'function')
            ? (!targetClass || targetClass === '-' || isClassEquivalent(rClass, targetClass))
            : (!targetClass || targetClass === '-' || rClass === targetClass);

        const processChunk = async (data) => {
            if (!data || typeof data !== 'object') return;
            const deleteKeys = [];
            for (const [key, r] of Object.entries(data)) {
                if (!r || typeof r !== 'object') continue;
                if (key === 'state_v1' || key.startsWith('del_') || String(r.student_class || '') === '__SYSTEM_CONFIG__') continue;
                const rName = String(r.student_name || '').trim().toLowerCase();
                const rClass = String(r.student_class || '').replace(/\s+/g, '').toUpperCase();
                let rModId = null;
                if (r.wrong_questions && typeof r.wrong_questions === 'object' && !Array.isArray(r.wrong_questions)) {
                    rModId = r.wrong_questions.moduleId;
                }
                const itemMod = (typeof normalizeModuleId === 'function')
                    ? normalizeModuleId(rModId || r.moduleId, r.id || key, r.quiz_date)
                    : (rModId || r.moduleId || 'modul_detektif_fakta');
                const modMatch = (!moduleId || moduleId === 'all' || itemMod === moduleId);
                if (nameMatch(rName) && classMatch(rClass) && modMatch) {
                    deleteKeys.push(key);
                }
            }
            if (deleteKeys.length > 0) {
                await Promise.all(deleteKeys.map(async (key) => {
                    try {
                        const delRes = await fetch(`${dbUrl}/quiz_results/${encodeURIComponent(key)}.json`, { method: 'DELETE' });
                        if (delRes.ok) {
                            deletedAny = true;
                            console.log('🔥 [Firebase RTDB] Berhasil menghapus baris:', key);
                        }
                    } catch (e) {
                        console.warn('Firebase RTDB delete error for key:', key, e);
                    }
                    const db = window.firestoreDb;
                    if (db) {
                        try { await db.collection(FIRESTORE_COLLECTION).doc(key).delete(); } catch (e) { }
                    }
                }));
            }
        };

        const shallowRes = await fetch(`${dbUrl}/quiz_results.json?shallow=true`);
        if (shallowRes.ok) {
            const shallowMap = await shallowRes.json();
            const allKeys = (shallowMap && typeof shallowMap === 'object')
                ? Object.keys(shallowMap).filter(k => k && k !== 'state_v1' && !k.startsWith('del_')).sort()
                : [];
            if (allKeys.length <= 2500) {
                const res = await fetch(`${dbUrl}/quiz_results.json`);
                if (res.ok) await processChunk(await res.json());
            } else {
                // Skala 50k+: cek kandidat kunci nama siswa dahulu secara O(1), lalu stream chunk 1500 kunci bila perlu
                const nameTokens = targetName.split(/\s+/).filter(t => t.length >= 3);
                const candidateKeys = nameTokens.length > 0
                    ? allKeys.filter(k => nameTokens.every(tok => k.toLowerCase().includes(tok)))
                    : [];
                if (candidateKeys.length > 0 && candidateKeys.length <= 50) {
                    const candEntries = await Promise.all(candidateKeys.map(async (ck) => {
                        try {
                            const r = await fetch(`${dbUrl}/quiz_results/${encodeURIComponent(ck)}.json`);
                            return r.ok ? [ck, await r.json()] : null;
                        } catch (e) { return null; }
                    }));
                    const candMap = {};
                    candEntries.forEach(pair => { if (pair && pair[1]) candMap[pair[0]] = pair[1]; });
                    await processChunk(candMap);
                }
                if (!deletedAny) {
                    const chunkSize = 1500;
                    for (let i = 0; i < allKeys.length; i += chunkSize) {
                        const startKey = allKeys[i];
                        const endKey = allKeys[Math.min(i + chunkSize - 1, allKeys.length - 1)];
                        try {
                            const cRes = await fetch(`${dbUrl}/quiz_results.json?orderBy=%22$key%22&startAt=${encodeURIComponent(JSON.stringify(startKey))}&endAt=${encodeURIComponent(JSON.stringify(endKey))}`);
                            if (cRes.ok) await processChunk(await cRes.json());
                        } catch (e) { }
                    }
                }
            }
        }
    } catch (err) {
        console.warn('Firebase delete fetch warning:', err.message);
    }

    // 🛡️ Tulis Tombstone ke Firebase RTDB agar siswa di perangkat mereka tahu bahwa nilai ini telah resmi dihapus guru
    try {
        const normCls = targetClass || 'ALL';
        const targetMod = moduleId || 'all';
        const safeKey = `del_${encodeURIComponent(targetName).replace(/[^a-zA-Z0-9]/g, '_')}_${encodeURIComponent(normCls).replace(/[^a-zA-Z0-9]/g, '_')}_${encodeURIComponent(targetMod).replace(/[^a-zA-Z0-9]/g, '_')}`;

        await fetch(`${dbUrl}/quiz_results/${safeKey}.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                student_name: '__TOMBSTONE__',
                student_class: '__SYSTEM_CONFIG__',
                score: 0,
                total_questions: 1,
                correct_count: 0,
                quiz_date: new Date().toLocaleDateString('id-ID'),
                wrong_questions: {
                    tombstone: true,
                    deletedName: studentName,
                    deletedClass: studentClass,
                    deletedModule: targetMod,
                    deletedKey: `${targetName}|${normCls}|${targetMod}`,
                    timestamp: Date.now()
                }
            })
        });
        deletedAny = true;
        console.log('🔥 [Firebase RTDB] Tombstone terdaftar untuk:', studentName, safeKey);
    } catch (tombErr) {
        console.warn('Firebase RTDB tombstone warning:', tombErr.message);
    }

    return deletedAny;
}
window.deleteFirebaseRecord = deleteFirebaseRecord;

/**
 * Menghapus seluruh data nilai dari Firebase Realtime Database (& Firestore)
 */
async function deleteAllFirebaseRecords() {
    const cfg = getFirebaseConfig();
    const dbUrl = (cfg && cfg.databaseURL) ? cfg.databaseURL.replace(/\/$/, '') : 'https://kuis-informatika-c8781-default-rtdb.firebaseio.com';

    let count = 0;
    try {
        const res = await fetch(`${dbUrl}/quiz_results.json?shallow=true`);
        if (res.ok) {
            const keysObj = await res.json();
            if (keysObj && typeof keysObj === 'object') {
                // Pertahankan node konfigurasi guru (state_v1 / __SYSTEM_CONFIG__) saat membersihkan nilai siswa
                const keysToDelete = Object.keys(keysObj).filter(k =>
                    k && k !== 'state_v1' && k !== '__SYSTEM_CONFIG__' && !k.startsWith('__SYSTEM')
                );
                const BATCH_SIZE = 25;
                for (let i = 0; i < keysToDelete.length; i += BATCH_SIZE) {
                    const batch = keysToDelete.slice(i, i + BATCH_SIZE);
                    await Promise.all(batch.map(async (key) => {
                        try {
                            const delRes = await fetch(`${dbUrl}/quiz_results/${encodeURIComponent(key)}.json`, {
                                method: 'DELETE'
                            });
                            if (delRes.ok) count++;
                        } catch (e) { }

                        const db = window.firestoreDb;
                        if (db) {
                            try {
                                await db.collection(FIRESTORE_COLLECTION).doc(key).delete();
                            } catch (e) { }
                        }
                    }));
                }
                console.log(`🔥 [Firebase RTDB] Berhasil menghapus total ${count} data record.`);
            }
        }

        // Tulis tombstone reset total ke Firebase RTDB
        await fetch(`${dbUrl}/quiz_results/del_all.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                student_name: '__TOMBSTONE__',
                student_class: '__SYSTEM_CONFIG__',
                score: 0,
                total_questions: 1,
                correct_count: 0,
                quiz_date: new Date().toLocaleDateString('id-ID'),
                wrong_questions: {
                    tombstone: true,
                    deletedAll: true,
                    timestamp: Date.now()
                }
            })
        });
    } catch (err) {
        console.warn('Firebase deleteAll error:', err.message);
    }
    return count;
}
window.deleteAllFirebaseRecords = deleteAllFirebaseRecords;

/**
 * Membersihkan catatan siswa dari localStorage (STORAGE_KEY & Emergency Backup)
 * agar siswa dapat langsung memulai ujian kembali tanpa terblokir.
 */
function purgeStudentFromLocalStorage(studentName, studentClass, targetModuleId, deletedTimestamp) {
    if (!studentName) return;
    const normName = String(studentName).trim().toLowerCase();
    const normCls = studentClass ? String(studentClass).replace(/\s+/g, '').toUpperCase() : '';
    const modId = targetModuleId || 'modul_detektif_fakta';
    const hasExplicitTs = (typeof deletedTimestamp === 'number' && deletedTimestamp > 0);
    const effectiveTs = hasExplicitTs ? deletedTimestamp : Date.now();

    const nameMatches = (typeof isNameEquivalent === 'function')
        ? (n) => isNameEquivalent(n, normName)
        : (n) => String(n || '').trim().toLowerCase() === normName;
    const classMatches = (typeof isClassEquivalent === 'function')
        ? (c) => isClassEquivalent(c, normCls)
        : (c) => String(c || '').replace(/\s+/g, '').toUpperCase() === normCls;
    const isNewerThanTombstone = (rec) => {
        if (!hasExplicitTs) return false;
        const rTime = (typeof getRecordSubmitTime === 'function') ? getRecordSubmitTime(rec) : (Number(rec.submittedAt || rec.timestamp) || 0);
        return rTime > deletedTimestamp;
    };

    // 1. Hapus dari STORAGE_KEY + RAM Cache + IndexedDB
    try {
        let saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        if (Array.isArray(saved)) {
            saved = saved.filter(r => {
                if (!r) return false;
                if (!nameMatches(r.name) || !classMatches(r.class)) return true;
                if (isNewerThanTombstone(r)) return true;
                const rMod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || 'modul_detektif_fakta');
                if (modId === 'all' || rMod === modId) return false;
                return true;
            });
            if (typeof syncLocalRecordsCache === 'function') {
                syncLocalRecordsCache(saved);
            } else {
                if (typeof window !== 'undefined') window.__quizRecordsMemCache = saved;
                localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
            }
        }
    } catch (e) { }

    // 2. Hapus dari emergency backup
    try {
        let emergency = JSON.parse(localStorage.getItem('quizmaster_emergency_backup_records') || '[]');
        if (Array.isArray(emergency)) {
            emergency = emergency.filter(r => {
                if (!r) return false;
                if (!nameMatches(r.name) || !classMatches(r.class)) return true;
                if (isNewerThanTombstone(r)) return true;
                const rMod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || 'modul_detektif_fakta');
                if (modId === 'all' || rMod === modId) return false;
                return true;
            });
            localStorage.setItem('quizmaster_emergency_backup_records', JSON.stringify(emergency));
        }
    } catch (e) { }

    // 3. Tambahkan ke quizmaster_deleted_records
    try {
        let delList = JSON.parse(localStorage.getItem('quizmaster_deleted_records') || '[]');
        if (!Array.isArray(delList)) delList = [];
        const key = `${normName}|${normCls}|${modId}`;
        const keyAll = `${normName}|${normCls}|all`;
        if (!delList.includes(key)) delList.push(key);
        if (modId === 'all' && !delList.includes(keyAll)) delList.push(keyAll);
        localStorage.setItem('quizmaster_deleted_records', JSON.stringify(delList));
        if (typeof markDeletedAt === 'function') markDeletedAt(modId === 'all' ? [key, keyAll] : [key], effectiveTs);
    } catch (e) { }

    // 4. Hapus sesi kuis aktif jika ada
    try {
        sessionStorage.removeItem('detektif_active_session_v2');
        localStorage.removeItem('quizmaster_active_exam_session_backup');
        sessionStorage.removeItem('quizmaster_active_session');
    } catch (e) { }
}
window.purgeStudentFromLocalStorage = purgeStudentFromLocalStorage;

/**
 * Memverifikasi ke Cloud Firebase apakah nilai siswa ini telah dihapus oleh Guru di Dasbor.
 * Jika di server Firebase nilai ini TIDAK LAGI DITEMUKAN (atau ditandai tombstone),
 * maka memori lokal (localStorage) siswa akan otomatis dibersihkan sehingga siswa BISA IKUT UJIAN LAGI.
 */
async function verifyAndPurgeIfDeletedByTeacher(studentName, studentClass, targetModuleId) {
    if (!studentName) return false;
    const cfg = getFirebaseConfig();
    const dbUrl = (cfg && cfg.databaseURL) ? cfg.databaseURL.replace(/\/$/, '') : 'https://kuis-informatika-c8781-default-rtdb.firebaseio.com';

    const normName = String(studentName).trim().toLowerCase();
    const normCls = studentClass ? String(studentClass).replace(/\s+/g, '').toUpperCase() : '';
    const modId = targetModuleId || 'modul_detektif_fakta';

    try {
        // Skala 50.000+ user: O(1) cek langsung key tombstone siswa & ?shallow=true del_* (tidak pernah mengunduh seluruh database!)
        const safeModKey = `del_${encodeURIComponent(normName).replace(/[^a-zA-Z0-9]/g, '_')}_${encodeURIComponent(normCls || 'ALL').replace(/[^a-zA-Z0-9]/g, '_')}_${encodeURIComponent(modId).replace(/[^a-zA-Z0-9]/g, '_')}`;
        const safeAllKey = `del_${encodeURIComponent(normName).replace(/[^a-zA-Z0-9]/g, '_')}_${encodeURIComponent(normCls || 'ALL').replace(/[^a-zA-Z0-9]/g, '_')}_all`;
        const shallowController = new AbortController();
        const shallowTimeout = setTimeout(() => shallowController.abort(), 5000);
        const shallowRes = await fetch(`${dbUrl}/quiz_results.json?shallow=true`, { signal: shallowController.signal });
        clearTimeout(shallowTimeout);

        const shallowKeys = (shallowRes.ok ? Object.keys((await shallowRes.json()) || {}) : []);
        const candidateKeys = new Set(['del_all', safeModKey, safeAllKey]);
        shallowKeys.forEach(k => {
            if (k.startsWith('del_') || k.includes('TOMBSTONE')) candidateKeys.add(k);
        });

        let latestLocalSubmitTs = 0;
        try {
            const localRecs = (typeof loadRecords === 'function') ? (loadRecords() || []) : [];
            localRecs.forEach(lr => {
                if (!lr) return;
                const lrMod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(lr.moduleId, lr.id, lr.date) : (lr.moduleId || 'modul_detektif_fakta');
                if (lrMod !== modId) return;
                const lrName = String(lr.name || '').trim().toLowerCase();
                const lrCls = String(lr.class || '').replace(/\s+/g, '').toUpperCase();
                const nOk = (typeof isNameEquivalent === 'function') ? isNameEquivalent(lrName, normName) : (lrName === normName);
                const cOk = (!normCls || (typeof isClassEquivalent === 'function' ? isClassEquivalent(lrCls, normCls) : lrCls === normCls));
                if (nOk && cOk) {
                    const subT = (typeof getRecordSubmitTime === 'function') ? getRecordSubmitTime(lr) : (Number(lr.submittedAt || lr.timestamp) || 0);
                    if (subT > latestLocalSubmitTs) latestLocalSubmitTs = subT;
                }
            });
        } catch (e) { }

        let hasExplicitTombstone = false;
        let matchedTombTs = 0;
        const hits = await Promise.all(Array.from(candidateKeys).slice(0, 30).map(async k => {
            try {
                const r = await fetch(`${dbUrl}/quiz_results/${encodeURIComponent(k)}.json`);
                return r.ok ? await r.json() : null;
            } catch (e) { return null; }
        }));

        for (const r of hits) {
            if (!r || typeof r !== 'object') continue;
            const sName = String(r.student_name || '').trim().toLowerCase();
            if (sName === '__TOMBSTONE__' || (r.wrong_questions && r.wrong_questions.tombstone)) {
                const wq = r.wrong_questions || {};
                const tombTs = Number(wq.timestamp || r.submitted_at) || 0;
                if (latestLocalSubmitTs > 0 && tombTs > 0 && latestLocalSubmitTs > tombTs) {
                    continue; // Nilai lokal baru dikirim SETELAH tombstone dibuat -> jangan hapus!
                }
                if (wq.deletedAll) {
                    hasExplicitTombstone = true;
                    matchedTombTs = tombTs;
                    break;
                }
                const delName = String(wq.deletedName || '').trim().toLowerCase();
                const delClass = String(wq.deletedClass || '').replace(/\s+/g, '').toUpperCase();
                const delMod = wq.deletedModule || 'all';

                const nameMatch = (typeof isNameEquivalent === 'function')
                    ? isNameEquivalent(delName, normName)
                    : (delName === normName);
                const classMatch = (!delClass || delClass === 'ALL' || (typeof isClassEquivalent === 'function' ? isClassEquivalent(delClass, normCls) : delClass === normCls));
                const modMatch = (delMod === 'all' || delMod === modId);

                if (nameMatch && classMatch && modMatch) {
                    hasExplicitTombstone = true;
                    matchedTombTs = tombTs;
                    break;
                }
            }
        }

        // KELULUSAN RETAKE:
        // HANYA jika guru telah menerbitkan tombstone penghapusan resmi untuk siswa ini atau reset total
        if (hasExplicitTombstone) {
            console.log(`✨ [Cloud Verification] Guru telah menghapus nilai siswa ${studentName} (${studentClass}): izin retake diberikan.`);
            purgeStudentFromLocalStorage(studentName, studentClass, modId, matchedTombTs || undefined);
            return true;
        }

        return false;
    } catch (err) {
        console.warn('verifyAndPurgeIfDeletedByTeacher warning:', err.message);
        return false;
    }
}
window.verifyAndPurgeIfDeletedByTeacher = verifyAndPurgeIfDeletedByTeacher;

/**
 * Aksi tombol pada dialog modal 'Respon Sudah Tercatat'
 * Siswa dapat mengecek ulang apakah guru sudah menghapus nilainya di dasbor.
 */
async function recheckStudentSubmissionPermission() {
    const clsSelect = document.getElementById('input-class');
    const nameSelect = document.getElementById('input-name');
    const moduleSelect = document.getElementById('input-module');
    const cls = clsSelect ? clsSelect.value : '';
    const name = nameSelect ? nameSelect.value.trim() : '';
    const moduleId = moduleSelect ? moduleSelect.value : (window.QuizManager ? QuizManager.getActiveModuleId() : 'modul_detektif_fakta');

    const btn = document.getElementById('btn-recheck-permission');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '⏳ Menghubungi Dasbor Guru...';
    }

    try {
        const isDeleted = await verifyAndPurgeIfDeletedByTeacher(name, cls, moduleId);
        if (isDeleted) {
            if (typeof closeAlreadySubmittedModal === 'function') closeAlreadySubmittedModal();
            if (typeof showToast === 'function') {
                showToast('🎉 Izin Ujian Terbuka! Guru telah menghapus nilai Anda. Memulai kuis...', '✅');
            }
            if (typeof initiateQuiz === 'function') {
                setTimeout(() => initiateQuiz(), 300);
            }
        } else {
            if (typeof sfxWrong === 'function') sfxWrong();
            if (typeof showToast === 'function') {
                showToast('⚠️ Nilai Anda masih tercatat di server. Pastikan Guru sudah menekan tombol Hapus Nilai di dasbor.', '🔒');
            }
        }
    } catch (e) {
        if (typeof showToast === 'function') {
            showToast('Gagal memverifikasi ke server. Pastikan Anda terhubung ke internet.', '⚠️');
        }
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '🔄 Cek Ulang Izin Guru';
        }
    }
}
window.recheckStudentSubmissionPermission = recheckStudentSubmissionPermission;

// Jalankan inisialisasi awal saat skrip dimuat
if (typeof window !== 'undefined') {
    initFirebaseClient();
    initFirebaseRealtime();
}
