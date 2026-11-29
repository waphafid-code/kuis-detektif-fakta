const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

console.log('=== VERIFIKASI CACHE MANAGEMENT, DATABASE INTEGRITY & CI/CD ===');

function createStorage() {
    const store = new Map();
    return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
        get length() { return store.size; },
        key: (i) => Array.from(store.keys())[i] || null
    };
}

// 1. Uji perilaku syncLocalRecordsCache + clearRecordsFromIDB + filterDeletedRecords(__ALL__ timestamped)
{
    const localStorage = createStorage();
    const idbData = new Map();
    const windowObj = {
        OFFICIAL_EXAM_RESULTS: [],
        DEFAULT_DEMO_RECORDS: [],
        _lastSyncedFingerprint: 'stale-fp',
        _lastSupabaseMaxId: 99999,
        __quizRecordsMemCache: [{ id: 'old-1', name: 'Siswa Lama', class: 'X E.1', score: 70, moduleId: 'modul_detektif_fakta', timestamp: 1700000000000 }],
        addEventListener: () => {}
    };
    windowObj.window = windowObj;

    const ctx = vm.createContext({
        window: windowObj,
        document: { getElementById: () => null, addEventListener: () => {} },
        localStorage,
        sessionStorage: createStorage(),
        navigator: { onLine: true },
        fetch: async () => ({ ok: false, json: async () => null }),
        console,
        Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error,
        setTimeout, clearTimeout,
        indexedDB: {
            open: () => {
                const req = {};
                setTimeout(() => {
                    const db = {
                        objectStoreNames: { contains: () => true },
                        transaction: () => {
                            const tx = {
                                objectStore: () => ({
                                    put: (v, k) => idbData.set(k, v),
                                    delete: (k) => idbData.delete(k),
                                    get: (k) => {
                                        const g = {};
                                        setTimeout(() => { g.result = idbData.get(k); g.onsuccess && g.onsuccess(); }, 0);
                                        return g;
                                    }
                                })
                            };
                            setTimeout(() => tx.oncomplete && tx.oncomplete(), 0);
                            return tx;
                        }
                    };
                    req.result = db;
                    req.onsuccess && req.onsuccess({ target: req });
                }, 0);
                return req;
            }
        }
    });

    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8'), ctx);

    assert.strictEqual(typeof windowObj.syncLocalRecordsCache, 'function', 'syncLocalRecordsCache harus terdaftar');
    assert.strictEqual(typeof windowObj.clearRecordsFromIDB, 'function', 'clearRecordsFromIDB harus terdaftar');

    const sampleRec = {
        id: 'new-1',
        name: 'Putri Najla',
        class: 'X E.2',
        score: 95,
        correct: 19,
        total: 20,
        moduleId: 'modul_jaringan_keamanan',
        timestamp: 1795910000000,
        submittedAt: 1795910000000
    };
    windowObj.syncLocalRecordsCache([sampleRec]);
    assert.strictEqual(windowObj.__quizRecordsMemCache.length, 1, 'RAM cache harus terbarui saat syncLocalRecordsCache');
    assert.strictEqual(windowObj._lastSyncedFingerprint, '', 'Fingerprint harus di-reset saat mutasi lokal');
    assert.strictEqual(JSON.parse(localStorage.getItem('detektif_fakta_records_v2')).length, 1, 'localStorage harus terbarui');

    // Simulasi Reset All + Pengerjaan baru setelah reset
    const resetAt = 1795915000000;
    localStorage.setItem('quizmaster_deleted_records', JSON.stringify(['__ALL__']));
    windowObj.markDeletedAt(['__ALL__'], resetAt);
    const oldBeforeReset = { id: 'pre-1', name: 'Lama', class: 'X E.1', score: 60, moduleId: 'modul_detektif_fakta', timestamp: resetAt - 10000, submittedAt: resetAt - 10000 };
    const baselineNoTs = { id: 'pdf-1', name: 'Baseline', class: 'X E.1', score: 85, moduleId: 'modul_detektif_fakta' };
    const freshAfterReset = { id: 'post-1', name: 'Baru', class: 'X E.1', score: 90, moduleId: 'modul_detektif_fakta', timestamp: resetAt + 5000, submittedAt: resetAt + 5000 };
    const filtered = windowObj.filterDeletedRecords([oldBeforeReset, baselineNoTs, freshAfterReset]);
    assert.deepStrictEqual(filtered.map(r => r.id), ['post-1'], '__ALL__ bertimestamp harus menyembunyikan data sebelum reset tapi meloloskan nilai baru setelah reset');

    // Clear all cache helper
    windowObj.syncLocalRecordsCache([], { clearAll: true });
    assert.strictEqual(windowObj.__quizRecordsMemCache.length, 0, 'clearAll harus mengosongkan __quizRecordsMemCache');
    assert.strictEqual(windowObj._lastSupabaseMaxId, 0, 'clearAll harus me-reset _lastSupabaseMaxId');
    assert.strictEqual(localStorage.getItem('detektif_fakta_records_v2'), null, 'clearAll harus menghapus STORAGE_KEY');
    console.log('✅ Test 1 PASS: syncLocalRecordsCache & timestamped __ALL__ delete behavior verified.');
}

// 2. Uji kode mutasi cache di dashboard.js, export_reports.js, audio.js, firebase_sync.js
{
    const dashCode = fs.readFileSync(path.join(__dirname, 'js/dashboard.js'), 'utf8');
    const expCode = fs.readFileSync(path.join(__dirname, 'js/export_reports.js'), 'utf8');
    const audioCode = fs.readFileSync(path.join(__dirname, 'js/audio.js'), 'utf8');
    const fbCode = fs.readFileSync(path.join(__dirname, 'js/firebase_sync.js'), 'utf8');
    const storCode = fs.readFileSync(path.join(__dirname, 'js/storage.js'), 'utf8');
    const qmCode = fs.readFileSync(path.join(__dirname, 'js/quiz_manager.js'), 'utf8');
    const srvCode = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

    assert.ok(dashCode.includes('syncLocalRecordsCache(records)'), 'confirmDeleteSingle harus menyinkronkan cache RAM & IDB');
    assert.ok(dashCode.includes('syncLocalRecordsCache([], { clearAll: true })'), 'confirmClearData harus membersihkan cache RAM & IDB');
    assert.ok(dashCode.includes('syncLocalRecordsCache(updated)'), 'approveStudentContinueQuiz harus menyinkronkan cache RAM & IDB');
    assert.ok(dashCode.includes('syncLocalRecordsCache(cleaned)'), 'resetDemoRecords harus menyinkronkan cache RAM & IDB');
    assert.ok(expCode.includes('syncLocalRecordsCache(updated)'), 'handleExcelImport harus menyinkronkan cache RAM & IDB');
    assert.ok(audioCode.includes('syncLocalRecordsCache(merged, { resetDeltaCursor: true })'), 'restoreOfficialPdfRecords harus menyinkronkan cache RAM & IDB');
    assert.ok(fbCode.includes('syncLocalRecordsCache(saved)'), 'purgeStudentFromLocalStorage harus menyinkronkan cache RAM & IDB');
    assert.ok(fbCode.includes("k !== 'state_v1' && k !== '__SYSTEM_CONFIG__'"), 'deleteAllFirebaseRecords wajib menjaga konfigurasi guru state_v1');
    assert.ok(fbCode.includes("const shallowRes = await fetch(`${dbUrl}/quiz_results.json?shallow=true`);"), 'deleteFirebaseRecord wajib mendukung scan shallow/chunked 50k+');
    assert.ok(storCode.includes('teacherConfigHash !== window._lastSbTeacherConfigHash'), 'saveCloudSharedState wajib membedakan perubahan config guru dari heartbeat');

    // Dashboard single-module support & colSpan=11
    assert.ok(dashCode.includes("Panduan Generasi Digital"), 'Single module view harus mengenali modul Panduan Generasi Digital');
    assert.ok(dashCode.includes("Privasi & Keamanan Digital"), 'Single module view harus mengenali modul Etika & Privasi');
    assert.ok(dashCode.includes('colspan="${isTryoutView ? 13 : (isSingleModuleView ? 9 : 11)}"'), 'Empty state colSpan komparasi harus 11');
    assert.ok(dashCode.includes('const colSpan = isTryoutView ? 13 : (isSingleModuleView ? 9 : 11);'), 'Pagination colSpan komparasi harus 11');

    // Bank soal no-store fetch
    const bankFetches = qmCode.match(/fetch\('bank_soal\/[^']+'/g) || [];
    const noStoreFetches = qmCode.match(/fetch\('bank_soal\/[^']+',\s*\{\s*cache:\s*'no-store'\s*\}/g) || [];
    assert.strictEqual(bankFetches.length, 5, 'Harus ada 5 fetch bank_soal JSON');
    assert.strictEqual(noStoreFetches.length, 5, 'Semua 5 fetch bank_soal JSON wajib memakai cache: no-store');

    // Server targeted DELETE
    assert.ok(srvCode.includes('DELETE FROM quiz_results WHERE LOWER(TRIM(student_name))'), 'DELETE /api/scores harus mendukung hapus 1 siswa spesifik tanpa TRUNCATE');
    console.log('✅ Test 2 PASS: Cache invalidation, dashboard filters, no-store fetches & server DELETE verified.');
}

// 3. Uji CI/CD Workflows & Root-vs-Src Mirror Parity
{
    const staticYml = fs.readFileSync(path.join(__dirname, '.github/workflows/static.yml'), 'utf8');
    const verifyYml = fs.readFileSync(path.join(__dirname, '.github/workflows/verify-js.yml'), 'utf8');

    assert.ok(staticYml.includes('needs: verify'), 'static.yml wajib memblokir deploy Pages bila job verify gagal');
    assert.ok(staticYml.includes('cancel-in-progress: false'), 'static.yml tidak boleh membatalkan deploy Pages yang sedang berjalan');
    assert.ok(verifyYml.includes('JSON.parse'), 'verify-js.yml wajib memvalidasi seluruh file .json');
    assert.ok(verifyYml.includes('PARITY MISMATCH'), 'verify-js.yml wajib memeriksa paritas root vs src/');

    function walk(dir) {
        let out = [];
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, e.name);
            if (e.isDirectory()) out = out.concat(walk(p));
            else out.push(p);
        }
        return out;
    }
    const srcFiles = walk(path.join(__dirname, 'src'));
    for (const sf of srcFiles) {
        const rel = path.relative(path.join(__dirname, 'src'), sf);
        const rf = path.join(__dirname, rel);
        assert.ok(fs.existsSync(rf), `File root tidak ditemukan untuk ${rel}`);
        assert.strictEqual(
            fs.readFileSync(sf, 'utf8').replace(/\r\n/g, '\n'),
            fs.readFileSync(rf, 'utf8').replace(/\r\n/g, '\n'),
            `Parity mismatch root vs src: ${rel}`
        );
    }
    console.log(`✅ Test 3 PASS: CI/CD workflows & ${srcFiles.length} root-vs-src mirrored files verified.`);
}

console.log('ALL CACHE, DB INTEGRITY & CI/CD REGRESSION TESTS PASSED!');
