const fs = require('fs');
const assert = require('assert');
const root = fs.readFileSync('js/dashboard.js', 'utf8');
const mirror = fs.readFileSync('src/js/dashboard.js', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
const htmlMirror = fs.readFileSync('src/index.html', 'utf8');
assert.strictEqual(root, mirror, 'dashboard JS mirrors must match');
assert.strictEqual(html, htmlMirror, 'dashboard HTML mirrors must match');
assert(root.includes("localStorage.getItem('quizmaster_dashboard_module_filter') || 'all'"), 'all-module comparison is the default');
assert(root.includes('hasFakta || hasJaringan || hasPanduan || hasPrivasi || hasTryout'), 'all modules contribute to completion status');
assert(root.includes('attemptsFakta.length + attemptsJaringan.length + attemptsPanduan.length + attemptsPrivasi.length + attemptsTryout.length'), 'all module attempts are counted');
assert(root.includes('if (bestPanduan) completedScores.push(bestPanduan.score)') && root.includes('if (bestPrivasi) completedScores.push(bestPrivasi.score)'), 'all module scores contribute to average');
assert(html.includes('Komparasi Semua Modul'), 'UI clearly labels all-module comparison');
console.log('PASS: all-module comparison defaults, counts and average include all five modules; mirrors match.');


// Regression: dropdown options must not be rebuilt on every dashboard render.
assert(root.includes('!window._dashModuleOptionsInitStarted'), 'module options initialize only once');
assert(root.includes('const liveValue = filterModuleEl.value'), 'async option resolution reads current live selection');
assert(root.includes('if (currentSignature !== nextSignature)'), 'select DOM is only replaced when option list changes');
assert(root.includes(".sort((a, b) => a.label.localeCompare(b.label, 'id'))"), 'dynamic module options have deterministic alphabetical order');
assert(root.includes('filterModule = filterModuleEl.value || window.currentDashboardModuleFilter || \'all\';'), 'first render uses restored filter after options are installed');
console.log('PASS: module dropdown options remain stable across renders and async completion.');

// Regression: ai_studio.js must never revert filter-module option "all" back to "Komparasi 2 Modul",
// and status tabs + completion badges must cover all 4 PH + Tryout Terpadu including Belum Tryout filter.
const aiStudio = fs.readFileSync('js/ai_studio.js', 'utf8');
const aiStudioMirror = fs.readFileSync('src/js/ai_studio.js', 'utf8');
const guruHtml = fs.readFileSync('kuis_interaktif_dasbor_guru.html', 'utf8');
assert.strictEqual(aiStudio, aiStudioMirror, 'ai_studio JS mirrors must match');
assert(!aiStudio.includes('Komparasi 2 Modul'), 'ai_studio.js must NOT overwrite dropdown with stale "Komparasi 2 Modul" label');
assert(aiStudio.includes('Komparasi Semua Modul'), 'ai_studio.js must label option "all" as Komparasi Semua Modul');
assert(!guruHtml.includes('Komparasi 2 Modul'), 'kuis_interaktif_dasbor_guru.html must not contain stale "Komparasi 2 Modul"');
assert(html.includes('id="tab-status-no-tryout"'), 'index.html must provide Belum Tryout (TO) quick filter tab');
assert(guruHtml.includes('id="tab-status-no-tryout"'), 'kuis_interaktif_dasbor_guru.html must provide Belum Tryout (TO) quick filter tab');
assert(root.includes("currentRosterStatusFilter === 'missing_tryout'"), 'dashboard.js must filter !item.hasTryout for missing_tryout tab');
assert(root.includes('doneModCount === 5') || root.includes('completedModulesCount === 5'), 'dashboard.js must count completion across all 5 modules (4 PH + TO)');
console.log('PASS: all 4 PH + TO comparison labels, ai_studio dropdown preservation, and 5-module/TO status filters verified.');
