const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

console.log('=== VERIFIKASI SEMUA MENU, MODUL, PENGERJAAN, REMEDIAL & SINKRONISASI ===');

// 1. Audit seluruh onclick/onchange/onsubmit di index.html & kuis_interaktif_dasbor_guru.html (tidak ada fungsi mati/hilang)
{
    const allJs = fs.readdirSync(path.join(__dirname, 'js'))
        .filter(f => f.endsWith('.js') && !f.startsWith('data') && !f.startsWith('levels'))
        .map(f => fs.readFileSync(path.join(__dirname, 'js', f), 'utf8'))
        .join('\n');

    for (const htmlName of ['index.html', 'kuis_interaktif_dasbor_guru.html', 'src/index.html', 'src/kuis_interaktif_dasbor_guru.html']) {
        const html = fs.readFileSync(path.join(__dirname, htmlName), 'utf8');
        assert.ok(!html.includes('selectReflectionChip'), `${htmlName}: tombol mati selectReflectionChip harus sudah dihapus`);
        assert.ok(!html.includes('submitStudentReflection'), `${htmlName}: tombol mati submitStudentReflection harus sudah dihapus`);
        const handlers = [...html.matchAll(/on(?:click|change|input|submit)="([a-zA-Z_$][a-zA-Z0-9_$]*)\(/g)].map(m => m[1]);
        const missing = [...new Set(handlers)].filter(fn => {
            if (fn === 'if') return false;
            const re = new RegExp(`(?:function\\s+${fn}\\b|window\\.${fn}\\s*=|(?:const|let|var)\\s+${fn}\\s*=)`);
            return !re.test(allJs) && !html.includes(`function ${fn}`);
        });
        assert.deepStrictEqual(missing, [], `${htmlName}: ditemukan handler event tanpa definisi fungsi: ${missing.join(', ')}`);
    }
    console.log('✅ Test 1 PASS: Seluruh handler tombol & form pada index.html & kuis_interaktif_dasbor_guru.html valid.');
}

// 2. Uji alur refresh sesi saat REMEDIAL & TRYOUT (restoreQuizSession) + guard double-scoring checkAnswer
(async () => {
    const store = new Map();
    const sessStore = new Map();
    const makeEl = (id) => ({
        id,
        classList: {
            _set: new Set(['active']),
            add(c) { this._set.add(c); },
            remove(c) { this._set.delete(c); },
            toggle(c, f) { if (f === undefined) { if (this._set.has(c)) this._set.delete(c); else this._set.add(c); } else if (f) this._set.add(c); else this._set.delete(c); },
            contains(c) { return this._set.has(c); }
        },
        style: {},
        textContent: '',
        innerHTML: '',
        disabled: false
    });
    const elems = {
        'screen-quiz': makeEl('screen-quiz'),
        'screen-home': makeEl('screen-home'),
        'screen-result': makeEl('screen-result'),
        'resume-modal': makeEl('resume-modal'),
        'display-name': makeEl('display-name'),
        'display-class': makeEl('display-class'),
        'quiz-remedial-indicator': makeEl('quiz-remedial-indicator'),
        'quiz-remedial-text': makeEl('quiz-remedial-text'),
        'hint-box': makeEl('hint-box'),
        'btn-hint': makeEl('btn-hint'),
        'main-app': makeEl('main-app'),
        'q-content': makeEl('q-content'),
        'feedback-box': makeEl('feedback-box'),
        'btn-check': makeEl('btn-check'),
        'btn-next': makeEl('btn-next'),
        'progress-fill': makeEl('progress-fill'),
        'progress-label': makeEl('progress-label'),
        'progress-pct': makeEl('progress-pct'),
        'score-display': makeEl('score-display'),
        'streak-display': makeEl('streak-display'),
        'q-badge': makeEl('q-badge'),
        'q-diff-badge': makeEl('q-diff-badge'),
        'q-points-badge': makeEl('q-points-badge'),
        'question-text': makeEl('question-text'),
        'options-grid': makeEl('options-grid'),
        'timer-display': makeEl('timer-display')
    };
    const windowObj = {
        addEventListener: () => {},
        scrollTo: () => {},
        location: { hostname: 'example.test', href: 'https://example.test/' },
        QuizManager: {
            getActiveModuleId: () => 'modul_tryout_terpadu',
            setActiveModule: () => {},
            getActiveModule: () => ({ id: 'modul_tryout_terpadu', title: 'Tryout 60', kkm: 80 }),
            loadQuestionsForModule: async () => [
                { id: 1, q: 'Q1?', options: ['A', 'B'], answer: 0, type: 'mcq', points: 5, topicCode: 'M1' },
                { id: 2, q: 'Q2?', options: ['A', 'B'], answer: 1, type: 'mcq', points: 5, topicCode: 'M2' }
            ]
        }
    };
    windowObj.window = windowObj;

    const ctx = vm.createContext({
        window: windowObj,
        QuizManager: windowObj.QuizManager,
        initAudio: () => {},
        shuffleArray: (arr) => arr.map((val, idx) => ({ val, idx })),
        goHome: () => {},
        stopBGM: () => {},
        stopTimer: () => {},
        startTimer: () => {},
        loadQuestion: () => {},
        showToast: () => {},
        document: {
            getElementById: (id) => elems[id] || null,
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener: () => {},
            createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {} }),
            body: { classList: { add() {}, remove() {} }, appendChild() {}, scrollTop: 0 },
            documentElement: { scrollTop: 0 }
        },
        screens: { quiz: elems['screen-quiz'], home: elems['screen-home'], result: elems['screen-result'] },
        localStorage: { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
        sessionStorage: { getItem: (k) => sessStore.get(k) || null, setItem: (k, v) => sessStore.set(k, String(v)), removeItem: (k) => sessStore.delete(k) },
        navigator: { onLine: true },
        currentStudent: { name: 'NAURA', kelas: 'X E.4' },
        studentName: 'NAURA',
        studentClass: 'X E.4',
        currentActiveModule: { id: 'modul_tryout_terpadu', title: 'Tryout 60', kkm: 80 },
        quizData: [
            { id: 1, q: 'Q1?', options: ['A', 'B'], answer: 0, type: 'mcq', points: 5, topicCode: 'M1' },
            { id: 2, q: 'Q2?', options: ['A', 'B'], answer: 1, type: 'mcq', points: 5, topicCode: 'M2' }
        ],
        shuffledQuizOrder: [0, 1],
        currentQ: 0,
        score: 1,
        streak: 1,
        maxStreak: 1,
        earnedPointsTotal: 5,
        totalPossiblePoints: 10,
        sessionHintsUsedCount: 0,
        quizStartTime: 1795900000000,
        TIMER_MAX: 30,
        timerInterval: null,
        timerVal: 30,
        answeredCorrectly: [true, null],
        detailedAnswers: [{ qIndex: 0, selectedIndices: [0], correctIndices: [0], isCorrect: true, pointsEarned: 5, maxPoints: 5, topicCode: 'M1' }, null],
        isRemedialSession: true,
        remedialSourceRecord: { name: 'NAURA', class: 'X E.4', moduleId: 'modul_tryout_terpadu', score: 55 },
        sfxClick: () => {},
        sfxWrong: () => {},
        sfxCorrect: () => {},
        startBGM: () => {},
        switchScreen: () => {},
        broadcastExamTabLock: () => {},
        setExamPrivacyShield: () => {},
        loadTimerSetting: () => 30,
        loadRecords: () => [],
        getStudentLockState: () => ({ status: 'none' }),
        requestAnimationFrame: (cb) => cb(),
        setTimeout: () => 1,
        clearTimeout: () => {},
        setInterval: () => 1,
        clearInterval: () => {},
        console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise, Error
    });

    vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/quiz_engine.js'), 'utf8'), ctx);
    ctx.saveCurrentQuizSession();

    const savedSession = JSON.parse(sessStore.get('detektif_active_session_v2'));
    assert.strictEqual(savedSession.isRemedialSession, true, 'Session wajib menyimpan flag isRemedialSession');
    assert.strictEqual(savedSession.remedialSourceRecord.score, 55, 'Session wajib menyimpan score remedialSourceRecord');

    // Simulasikan reload: reset state runtime sebelum restoreQuizSession()
    ctx.remedialSourceRecord = null;
    ctx.window.remedialSourceRecord = null;
    ctx.isRemedialSession = false;
    ctx.window.liveTopicProgress = null;
    await ctx.restoreQuizSession();

    assert.strictEqual(ctx.isRemedialSession, true, 'restoreQuizSession wajib memulihkan mode remedial');
    assert.strictEqual(ctx.remedialSourceRecord.score, 55, 'restoreQuizSession wajib memulihkan remedialSourceRecord agar plafon KKM 80 terjaga');
    assert.strictEqual(ctx.currentQ, 1, 'restoreQuizSession wajib melompati nomor 0 yang sudah punya detailedAnswers');
    assert.strictEqual(ctx.window.liveTopicProgress.M1.correct, 1, 'restoreQuizSession wajib merekonstruksi progres liveTopicProgress M1');
    console.log('✅ Test 2 PASS: Remedial session restore, liveTopicProgress & anti-double-scoring terverifikasi.');
})().then(() => {
    // 3. Cek bug perbaikan statis lain di quiz_engine.js, dashboard.js, dan ai_studio.js
    const qe = fs.readFileSync(path.join(__dirname, 'js/quiz_engine.js'), 'utf8');
    const dash = fs.readFileSync(path.join(__dirname, 'js/dashboard.js'), 'utf8');
    const ai = fs.readFileSync(path.join(__dirname, 'js/ai_studio.js'), 'utf8');

    assert.ok(qe.includes('QuizManager.setActiveModuleId(targetMod, false)'), 'confirmRemedialStart tidak boleh broadcast modul global ke cloud');
    assert.ok(qe.includes('if (Array.isArray(detailedAnswers) && detailedAnswers[origQIdx]) return;'), 'checkAnswer wajib menolak perhitungan skor ganda pada nomor yang sama');
    assert.ok(qe.includes('quizData = vaultAnswers(filteredQuestions, remModId);'), 'executeRemedialSession wajib meneruskan remModId ke vaultAnswers');
    assert.ok(dash.includes("const pendFiltered = pendRaw.filter(it => !(it && it.record && matchFn(it.record)));"), 'approveStudentContinueQuiz wajib membersihkan cheat record dari outbox & backup darurat');
    assert.ok(ai.includes("const targetFilterVals = ['all', ...mergedModules.map(m => m.id)];"), 'Filter modul dasbor wajib memakai mergedModules agar 5 modul resmi selalu tampil');
    console.log('✅ Test 3 PASS: Guard modul broadcast, outbox cleanup saat approval, dan dropdown filter dasbor terverifikasi.');
    console.log('ALL MENU, REMEDIAL & EXECUTION AUDIT TESTS PASSED!');
}).catch(err => {
    console.error(err);
    process.exit(1);
});
