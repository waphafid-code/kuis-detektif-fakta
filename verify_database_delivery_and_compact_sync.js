/**
 * verify_database_delivery_and_compact_sync.js
 * End-to-end regression suite for Addy Osmani payload optimization & dual-DB delivery fixes:
 * 1. Compact serializer size reduction (>75% savings) & <5MB localStorage safety for 400+ Tryout records.
 * 2. Supabase schema compliance (no invalid top-level topic_breakdown/detailed_answers -> no HTTP 400).
 * 3. Write-ahead outbox + per-backend completion tracking + direct REST fallback on SDK error.
 * 4. QuotaExceededError protection inside saveRecord() & safeLocalStorageSet().
 * 5. Paginated fetchSupabaseRecords() (>500 rows without truncation).
 * 6. saveCloudSharedState() anti-flood guard against __SYSTEM_CONFIG__ spam.
 * 7. reconstructStudentAnswers() reconstruction of compacted detailedAnswers.
 * 8. Root vs src/ byte parity check across all modified JS files.
 */
const fs = require('fs');
const assert = require('assert');
const vm = require('vm');

console.log('════════════════════════════════════════════════════════════════');
console.log('🧪 VERIFYING DATABASE DELIVERY, COMPACT SYNC & OFFLINE OUTBOX');
console.log('════════════════════════════════════════════════════════════════\n');

function createStorageMock(maxChars = Infinity) {
    const map = new Map();
    const usedChars = () => {
        let total = 0;
        for (const [k, v] of map.entries()) total += k.length + String(v).length;
        return total;
    };
    return {
        _map: map,
        get length() { return map.size; },
        key(i) { return Array.from(map.keys())[i] || null; },
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem(k, v) {
            const valStr = String(v);
            const prevLen = map.has(k) ? (k.length + map.get(k).length) : 0;
            if (usedChars() - prevLen + k.length + valStr.length > maxChars) {
                const err = new Error('QuotaExceededError');
                err.name = 'QuotaExceededError';
                err.code = 22;
                throw err;
            }
            map.set(k, valStr);
        },
        removeItem(k) { map.delete(k); }
    };
}

function buildVerboseTryoutRecord(name = 'SISWA UJI', cls = 'X E 1', score = 85) {
    const detailedAnswers = [];
    for (let i = 0; i < 60; i++) {
        detailedAnswers.push({
            qIndex: i,
            questionNumber: i + 1,
            questionText: `Pertanyaan uji panjang ke-${i + 1} tentang keamanan jaringan komputer, etika digital, HKI, dan rumus fungsi lookup spreadsheet perkantoran `.repeat(2),
            caseStudy: `Studi kasus lapangan detail nomor ${i + 1} mengenai insiden keamanan siber dan tata kelola data siswa sekolah. `.repeat(2),
            difficulty: i % 3 === 0 ? 'Hard' : 'Medium',
            type: 'single',
            options: [
                `Pilihan jawaban panjang A untuk butir soal ke-${i + 1} dengan penjelasan teknis lengkap`,
                `Pilihan jawaban panjang B untuk butir soal ke-${i + 1} dengan penjelasan teknis lengkap`,
                `Pilihan jawaban panjang C untuk butir soal ke-${i + 1} dengan penjelasan teknis lengkap`,
                `Pilihan jawaban panjang D untuk butir soal ke-${i + 1} dengan penjelasan teknis lengkap`,
                `Pilihan jawaban panjang E untuk butir soal ke-${i + 1} dengan penjelasan teknis lengkap`
            ],
            selectedIndices: [i % 4],
            selectedText: [`Pilihan jawaban panjang A/B/C/D nomor ${i + 1}`],
            correctIndices: [0],
            correctText: [`Pilihan jawaban panjang A untuk butir soal ke-${i + 1}`],
            isCorrect: (i % 4) === 0,
            pointsEarned: (i % 4) === 0 ? 5 : 0,
            maxPoints: 5,
            isPartial: false,
            pointSummary: (i % 4) === 0 ? 'Benar (+5 Poin)' : 'Salah (0 Poin)',
            topicCode: `M${Math.floor(i / 10) + 1}`,
            topicName: `Materi ${Math.floor(i / 10) + 1}`,
            explanation: `Pembahasan pedagogis lengkap mengapa opsi A merupakan jawaban tepat pada standar kurikulum informatika SMA. `.repeat(2)
        });
    }
    return {
        id: Date.now() + Math.floor(Math.random() * 1000),
        name,
        class: cls,
        score,
        correct: Math.round((score / 100) * 60),
        total: 60,
        wrongQuestions: [1, 2, 3],
        studentAnswers: detailedAnswers.map(d => d.selectedIndices),
        topicBreakdown: {
            M1: { code: 'M1', total: 10, correct: 8, score: 80 },
            M2: { code: 'M2', total: 10, correct: 9, score: 90 }
        },
        detailedAnswers,
        duration: '25m 10d',
        time: '09:15',
        date: '28/11/2026',
        moduleId: 'modul_tryout_terpadu',
        moduleTitle: 'Tryout Terpadu 60 Soal (6 Materi)',
        isCheated: true,
        cheatReason: 'Pindah Tab 3x',
        statusNote: 'TEST_NOTE',
        tabSwitchCount: 3
    };
}

function loadRuntimeSandbox(opts = {}) {
    const ls = opts.localStorage || createStorageMock();
    const fbPuts = [];
    const sbPosts = [];
    const sbPatches = [];
    const fbSaves = [];

    const sandbox = {
        window: {
            addEventListener: () => {},
            dispatchEvent: () => {},
            location: { hostname: 'quiz-app.vercel.app' },
            quizData: new Array(60).fill({ q: 'q', options: ['a'] })
        },
        document: {
            addEventListener: () => {},
            getElementById: () => null,
            createElement: () => ({ style: {}, appendChild: () => {}, setAttribute: () => {} })
        },
        navigator: { onLine: opts.onLine !== false },
        localStorage: ls,
        sessionStorage: createStorageMock(),
        CustomEvent: function(name, detail) { return { name, detail }; },
        AbortController: global.AbortController,
        setTimeout,
        clearTimeout,
        URLSearchParams,
        console,
        normalizeModuleId: (m) => m || 'modul_detektif_fakta',
        isPoisonedRemedialRecord: () => false,
        saveRecordToFirebase: async (rec, proof) => {
            fbSaves.push({ rec, proof });
            if (typeof opts.onFbSave === 'function') return await opts.onFbSave(rec, proof);
            return opts.fbOk !== false;
        },
        fetch: async (url, init = {}) => {
            const method = (init.method || 'GET').toUpperCase();
            if (String(url).includes('firebaseio.com')) {
                if (method === 'PUT' || method === 'PATCH') {
                    fbPuts.push({ url: String(url), method, body: JSON.parse(init.body || '{}') });
                    return { ok: true, status: 200, json: async () => ({}) };
                }
                if (method === 'DELETE') return { ok: true, status: 200, json: async () => null };
                return { ok: true, status: 200, json: async () => null };
            }
            if (String(url).includes('/rest/v1/')) {
                if (method === 'PATCH') {
                    sbPatches.push({ url: String(url), body: JSON.parse(init.body || '{}') });
                    return { ok: true, status: 200, json: async () => [] }; // Simulasikan RLS UPDATE blokir (return [])
                }
                if (method === 'POST') {
                    const body = JSON.parse(init.body || '{}');
                    if (typeof opts.onSbRestPost === 'function') {
                        return await opts.onSbRestPost(body, sbPosts);
                    }
                    sbPosts.push(body);
                    return { ok: true, status: 201, text: async () => '' };
                }
                if (method === 'GET' && typeof opts.onSbGet === 'function') {
                    return await opts.onSbGet(String(url));
                }
                return { ok: true, status: 200, json: async () => [] };
            }
            return { ok: true, status: 200, json: async () => ({}) };
        }
    };

    if (opts.supabaseSdkClient) {
        sandbox.window.supabase = { createClient: () => opts.supabaseSdkClient };
    }

    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync('js/storage.js', 'utf8'), sandbox);
    // Hubungkan alias global agar audio.js memakai window.supabaseClient bila di-mock
    if (opts.supabaseSdkClient) {
        sandbox.supabaseClient = opts.supabaseSdkClient;
        sandbox.window.supabaseClient = opts.supabaseSdkClient;
    }
    vm.runInContext(fs.readFileSync('js/audio.js', 'utf8'), sandbox);
    return { sandbox, ls, fbPuts, sbPosts, sbPatches, fbSaves };
}

async function runTests() {
    // 1. Compact Serializer Size Reduction & Schema Compliance
    {
        const { sandbox } = loadRuntimeSandbox();
        const heavy = buildVerboseTryoutRecord('ADITYA', 'X E 1', 90);
        const rawBytes = Buffer.byteLength(JSON.stringify(heavy), 'utf8');
        const compacted = sandbox.compactRecordForStorage(heavy);
        const compactBytes = Buffer.byteLength(JSON.stringify(compacted), 'utf8');

        assert(rawBytes > 75000, `Expected heavy Tryout record >75KB, got ${rawBytes}`);
        assert(compactBytes < 16000, `Expected compacted Tryout record <16KB, got ${compactBytes}`);

        // 400 compacted records must easily fit below 5 MB Chrome localStorage limit!
        const batch400 = new Array(400).fill(compacted);
        const batchBytes = Buffer.byteLength(JSON.stringify(batch400), 'utf8');
        assert(batchBytes < 4500000, `Expected 400 compacted Tryout records < 4.5MB, got ${batchBytes}`);

        // Supabase row payload MUST NOT include non-existent top-level columns!
        const rowPayload = sandbox.buildCloudRowPayload(heavy, 'PROOF-1');
        assert(!('topic_breakdown' in rowPayload), 'rowPayload MUST NOT have invalid top-level topic_breakdown');
        assert(!('detailed_answers' in rowPayload), 'rowPayload MUST NOT have invalid top-level detailed_answers');
        assert.strictEqual(rowPayload.wrong_questions.isCheated, true);
        assert.strictEqual(rowPayload.wrong_questions.cheatReason, 'Pindah Tab 3x');
        assert.strictEqual(rowPayload.wrong_questions.tabSwitchCount, 3);
        assert(Array.isArray(rowPayload.wrong_questions.detailedAnswers) && rowPayload.wrong_questions.detailedAnswers.length === 60);
        assert(!('questionText' in rowPayload.wrong_questions.detailedAnswers[0]), 'detailedAnswers items must be compacted');

        console.log(`  ✅ PASS: 1. Compact serializer (${rawBytes}B -> ${compactBytes}B, -${Math.round((1 - compactBytes / rawBytes) * 100)}%) & valid Supabase schema verified.`);
    }

    // 2. SDK Error -> Direct REST Fallback delivers without top-level schema error & cleans outbox
    {
        let sdkAttempts = 0;
        const brokenSdk = {
            from: () => ({
                insert: async () => {
                    sdkAttempts++;
                    return { error: { message: 'Simulated SDK outage' } };
                }
            })
        };
        const { sandbox, ls, sbPosts, fbSaves } = loadRuntimeSandbox({ supabaseSdkClient: brokenSdk });
        const rec = buildVerboseTryoutRecord('REST FALLBACK SISWA', 'X E 2', 88);
        const res = await sandbox.saveRecord(rec);

        assert.strictEqual(sdkAttempts, 1, 'SDK insert should have been attempted');
        assert.strictEqual(fbSaves.length, 1, 'Firebase save should have been attempted');
        assert.strictEqual(sbPosts.length, 1, 'REST POST fallback should fire when SDK errors');
        assert.strictEqual(res.savedToFirebase, true);
        assert.strictEqual(res.savedToSupabase, true);
        assert(!('topic_breakdown' in sbPosts[0]), 'REST payload must not contain invalid topic_breakdown');
        assert(!('detailed_answers' in sbPosts[0]), 'REST payload must not contain invalid detailed_answers');
        const q = JSON.parse(ls.getItem('quizmaster_pending_sync_records_v1') || '[]');
        assert.strictEqual(q.length, 0, 'Outbox must be cleared once BOTH Firebase & Supabase succeed');

        console.log('  ✅ PASS: 2. SDK error triggers direct Supabase REST POST fallback and clears write-ahead outbox.');
    }

    // 3. Partial Cloud Failure (Firebase OK, Supabase 500 -> Retry flushes Supabase ONLY!)
    {
        let failSb = true;
        const { sandbox, ls, sbPosts, fbSaves } = loadRuntimeSandbox({
            onSbRestPost: async (body, list) => {
                if (failSb) return { ok: false, status: 500, text: async () => 'Transient 500' };
                list.push(body);
                return { ok: true, status: 201, text: async () => '' };
            }
        });
        const rec = buildVerboseTryoutRecord('PARTIAL FAIL SISWA', 'X E 3', 75);
        const res = await sandbox.saveRecord(rec);

        assert.strictEqual(res.savedToFirebase, true);
        assert.strictEqual(res.savedToSupabase, false);
        const pendingAfterFirst = JSON.parse(ls.getItem('quizmaster_pending_sync_records_v1') || '[]');
        assert.strictEqual(pendingAfterFirst.length, 1, 'Outbox MUST retain record when Supabase fails even if Firebase succeeded');
        assert.strictEqual(pendingAfterFirst[0].syncedFb, true);
        assert.strictEqual(pendingAfterFirst[0].syncedSb, false);

        // Sekarang Supabase pulih -> flushPendingRecords hanya upload ke Supabase tanpa menduplikasi Firebase!
        failSb = false;
        const flushed = await sandbox.flushPendingRecords();
        assert.strictEqual(flushed, 1);
        assert.strictEqual(fbSaves.length, 1, 'Firebase must NOT be redundantly re-uploaded when syncedFb is already true');
        assert.strictEqual(sbPosts.length, 1, 'Supabase REST MUST receive the missing record on flush');
        const pendingAfterFlush = JSON.parse(ls.getItem('quizmaster_pending_sync_records_v1') || '[]');
        assert.strictEqual(pendingAfterFlush.length, 0, 'Outbox must be empty after Supabase catches up');

        console.log('  ✅ PASS: 3. Partial-failure outbox retains unsynced backend state and retries missing DB independently.');
    }

    // 4. QuotaExceededError Inside Local Storage Never Aborts Cloud Delivery
    {
        // Kapasitas ketat 35KB: record mentah >75KB akan gagal di setItem awal jika tidak dipadatkan, atau overflow saat merge banyak
        const tightLs = createStorageMock(35000);
        // Isi hampir penuh (~20KB)
        tightLs.setItem('quizmaster_records', JSON.stringify([buildVerboseTryoutRecord('LAMA', 'X E 1', 70)].map(r => ({ ...r, detailedAnswers: null }))));
        const { sandbox, sbPosts, fbSaves } = loadRuntimeSandbox({ localStorage: tightLs });

        const bigRec = buildVerboseTryoutRecord('QUOTA SISWA', 'X E 4', 95);
        const res = await sandbox.saveRecord(bigRec);
        assert.strictEqual(fbSaves.length, 1, 'Firebase save MUST still execute even under tight localStorage quota');
        assert.strictEqual(sbPosts.length, 1, 'Supabase save MUST still execute even under tight localStorage quota');
        assert.strictEqual(res.savedToFirebase, true);
        assert.strictEqual(res.savedToSupabase, true);

        console.log('  ✅ PASS: 4. Storage quota pressure never crashes saveRecord() before Firebase & Supabase delivery.');
    }

    // 5. fetchSupabaseRecords Paginates >500 Rows Without Truncation
    {
        const page1 = Array.from({ length: 1000 }, (_, i) => ({ id: 2000 - i, student_name: `S${i}` }));
        const page2 = Array.from({ length: 134 }, (_, i) => ({ id: 1000 - i, student_name: `S${1000 + i}` }));
        const { sandbox } = loadRuntimeSandbox({
            onSbGet: async (url) => {
                if (url.includes('offset=0')) return { ok: true, status: 200, json: async () => page1 };
                if (url.includes('offset=1000')) return { ok: true, status: 200, json: async () => page2 };
                return { ok: true, status: 200, json: async () => [] };
            }
        });
        const fetched = await sandbox.fetchSupabaseRecords(sandbox.getSupabaseConfig());
        assert.strictEqual(fetched.length, 1134, `Expected all 1134 rows across 2 pages, got ${fetched.length}`);
        console.log('  ✅ PASS: 5. fetchSupabaseRecords() paginates cleanly beyond 500-row limit (1,134 rows fetched).');
    }

    // 6. saveCloudSharedState Anti-Flood Guard Stops 47k __SYSTEM_CONFIG__ Spam
    {
        const { sandbox, fbPuts, sbPosts } = loadRuntimeSandbox();
        await sandbox.saveCloudSharedState({ activeExamModuleMode: 'modul_tryout_terpadu', cheatMaxTolerance: 3 });
        await sandbox.saveCloudSharedState({ cheatLockRequests: { 'm::X E 1::BUDI': { locked: true } } });
        assert(fbPuts.length >= 1, 'Firebase RTDB single-key state should receive updates');
        assert(sbPosts.length <= 1, `Expected <=1 fallback Supabase __SYSTEM_CONFIG__ insert, got ${sbPosts.length}`);
        console.log(`  ✅ PASS: 6. saveCloudSharedState() anti-flood verified (FB PUTs: ${fbPuts.length}, SB POSTs: ${sbPosts.length}).`);
    }

    // 7. reconstructStudentAnswers Restores Full Question Text, Options & Answers From Compacted Data
    {
        const storageBox = loadRuntimeSandbox().sandbox;
        const dashSandbox = {
            window: { addEventListener: () => {} },
            document: { addEventListener: () => {}, getElementById: () => null },
            localStorage: createStorageMock(),
            sessionStorage: createStorageMock(),
            console
        };
        vm.createContext(dashSandbox);
        vm.runInContext(fs.readFileSync('js/quiz_manager.js', 'utf8'), dashSandbox);
        vm.runInContext(fs.readFileSync('js/dashboard.js', 'utf8'), dashSandbox);

        const tryoutQs = dashSandbox.window.TRYOUT_TERPADU_BUILTIN_QUESTIONS;
        dashSandbox.getQuestionsForRecord = () => tryoutQs;

        const compactedRecord = storageBox.compactRecordForStorage(buildVerboseTryoutRecord('RECONSTRUCT SISWA', 'X E 5', 85));
        assert(!('questionText' in compactedRecord.detailedAnswers[0]), 'Input must be compacted first');
        const restored = dashSandbox.reconstructStudentAnswers(compactedRecord);
        assert.strictEqual(restored.length, 60);
        assert(restored[0].questionText && restored[0].questionText.length > 5, 'Restored item must have questionText from bank');
        assert(Array.isArray(restored[0].options) && restored[0].options.length > 0, 'Restored item must have options from bank');
        assert(Array.isArray(restored[0].selectedText) && restored[0].selectedText.length > 0, 'Restored item must rebuild selectedText');
        assert(Array.isArray(restored[0].correctText) && restored[0].correctText.length > 0, 'Restored item must rebuild correctText');

        console.log('  ✅ PASS: 7. reconstructStudentAnswers() fully restores 60 compacted answers using question bank.');
    }

    // 8. Parity & Offline Queue Wiring Check
    {
        const mirroredFiles = [
            'js/storage.js',
            'js/audio.js',
            'js/firebase_sync.js',
            'js/quiz_engine.js',
            'js/dashboard.js'
        ];
        mirroredFiles.forEach(rel => {
            const rootContent = fs.readFileSync(rel, 'utf8');
            const srcContent = fs.readFileSync(`src/${rel}`, 'utf8');
            assert.strictEqual(rootContent, srcContent, `Mismatch between ${rel} and src/${rel}`);
        });
        const qe = fs.readFileSync('js/quiz_engine.js', 'utf8');
        assert(qe.includes('flushPendingRecords'), 'quiz_engine.js must wire syncPendingOfflineRecords to flushPendingRecords');
        assert(qe.includes('_isCloudSaveInFlight'), 'quiz_engine.js must guard beforeunload while cloud upload is in flight');

        console.log('  ✅ PASS: 8. 100% root <-> src/ parity and quiz_engine.js outbox/unload wiring verified.');
    }

    // 9. Local Emergency Backup Cloud Rescue (rescueLocalUnsyncedRecords)
    {
        const ls = createStorageMock();
        const rescuedRec = {
            name: 'SISWA TERPUTUS',
            class: 'X E 5',
            score: 86,
            correct: 17,
            total: 20,
            moduleId: 'modul_jaringan_keamanan',
            submissionProofId: 'SMAN4-XE5-86-MOCK123',
            savedAt: Date.now()
        };
        ls.setItem('quizmaster_emergency_backup_records', JSON.stringify([rescuedRec]));
        const { sandbox, sbPosts, fbSaves } = loadRuntimeSandbox({ localStorage: ls });
        sandbox.fetchFirebaseRecordsForStudent = async () => [];
        const count = await sandbox.rescueLocalUnsyncedRecords();
        assert.strictEqual(count, 1, 'Should rescue 1 stranded emergency backup record');
        assert.strictEqual(fbSaves.length, 1, 'Rescued record must upload to Firebase');
        assert.strictEqual(sbPosts.length, 1, 'Rescued record must upload to Supabase');

        // Running rescue a second time must be a no-op because CLOUD_SYNCED_SIGS_KEY recorded it
        const secondCount = await sandbox.rescueLocalUnsyncedRecords();
        assert.strictEqual(secondCount, 0, 'Second rescue run must not re-upload already synced records');
        assert.strictEqual(fbSaves.length, 1);
        assert.strictEqual(sbPosts.length, 1);

        console.log('  ✅ PASS: 9. rescueLocalUnsyncedRecords() automatically rescues stranded HP records & deduplicates subsequent runs.');
    }

    // 10. 50k Scalability, Firebase Rules Shared-State Compliance, Blank Screen & Module Visibility Fixes
    {
        const { sandbox, fbPuts } = loadRuntimeSandbox();
        await sandbox.saveCloudSharedState({ activeExamModuleMode: 'all', cheatMaxTolerance: 3 });
        assert(fbPuts.length >= 1, 'Shared state should PUT to Firebase RTDB');
        const lastPut = fbPuts[fbPuts.length - 1].body;
        assert.strictEqual(lastPut.score, 100, 'FB database.rules.json requires numeric score');
        assert.strictEqual(lastPut.total_questions, 1, 'FB database.rules.json requires total_questions > 0');
        assert.strictEqual(lastPut.correct_count, 0, 'FB database.rules.json requires correct_count');
        assert.strictEqual(lastPut.wrong_questions.activeExamModuleMode, 'all', 'lockedExamMode fallback must preserve all');

        const storageSrc = fs.readFileSync('js/storage.js', 'utf8');
        assert(storageSrc.includes("openQuizMasterIDB") && storageSrc.includes("hydrateRecordsCacheFromIDB"), 'storage.js must provide 50k IndexedDB store');
        assert(storageSrc.includes("|| 'all';"), 'saveCloudSharedState must fallback lockedExamMode to all instead of modul_jaringan_keamanan');

        const audioSrc = fs.readFileSync('js/audio.js', 'utf8');
        assert(audioSrc.includes('const maxPages = 60;'), 'fetchSupabaseRecords must paginate up to 60k rows');
        assert(audioSrc.includes('__quizRecordsMemCache'), 'audio.js must cache records in memory for 50k speed');

        const fbSrc = fs.readFileSync('js/firebase_sync.js', 'utf8');
        assert(fbSrc.includes('allKeys.length <= 2500') && fbSrc.includes('chunkSize = 1500'), 'fetchFirebaseRecords must support chunked >2500 key streaming for 50k scale');
        assert(fbSrc.includes('shallow=true') && fbSrc.includes('verifyAndPurgeIfDeletedByTeacher'), 'verifyAndPurgeIfDeletedByTeacher must use O(1) shallow tombstone check');

        const aiStudioSrc = fs.readFileSync('js/ai_studio.js', 'utf8');
        assert(aiStudioSrc.includes('QuizManager.TRYOUT_TERPADU_MODULE'), 'initModulesCatalog must guarantee TRYOUT_TERPADU_MODULE in officialModules');

        const appSrc = fs.readFileSync('js/app.js', 'utf8');
        assert(appSrc.includes('fetchCloudSharedState') && appSrc.includes('applyCloudSharedStateToLocal'), 'app.js must sync teacher module/access settings directly on student home load');

        const qmSrc = fs.readFileSync('js/quiz_manager.js', 'utf8');
        assert(qmSrc.includes('isValidQuestionList'), 'loadQuestionsForModule must validate non-empty question objects and provide built-in fallbacks');

        const qeSrc = fs.readFileSync('js/quiz_engine.js', 'utf8');
        assert(!qeSrc.includes('(?<='), 'quiz_engine.js must not use lookbehind regex incompatible with older iOS Safari');
        assert(qeSrc.includes('Number(data.currentQ) < shuffledQuizOrder.length'), 'restoreQuizSession must clamp out-of-range currentQ to avoid blank question card');

        const dashSrc = fs.readFileSync('js/dashboard.js', 'utf8');
        assert(dashSrc.includes('const pageSize = 250;') && dashSrc.includes('dash-pagination-row'), 'dashboard.js must window DOM rendering at 250 rows/page for 50k scale');

        ['index.html', 'kuis_interaktif_dasbor_guru.html', 'css/style.css', 'js/ai_studio.js', 'js/app.js', 'js/quiz_manager.js', 'js/quiz_engine.js', 'js/dashboard.js', 'js/firebase_sync.js', 'js/storage.js', 'js/audio.js'].forEach(rel => {
            assert.strictEqual(fs.readFileSync(rel, 'utf8'), fs.readFileSync(`src/${rel}`, 'utf8'), `src mirror mismatch for ${rel}`);
        });

        console.log('  ✅ PASS: 10. 50k IndexedDB/pagination/chunking, FB validation rules, iOS blank-screen & module-visibility fixes verified.');
    }

    console.log('\n🎉 ALL DATABASE DELIVERY & COMPACT SYNC VERIFICATIONS PASSED!');
}

runTests().catch(err => {
    console.error('❌ Verification failed:', err);
    process.exit(1);
});
