// Verifikasi Mode Susulan: saklar guru, plafon nilai 80, pembukaan akses & remedial, sinkron cloud.
const fs = require('fs');
const vm = require('vm');
let pass = 0, total = 0;
function t(name, ok, extra) { total++; if (ok) pass++; console.log(`  ${ok ? '✓ [PASS]' : '✗ [FAIL]'} ${name}${ok ? '' : ' -> ' + (extra || '')}`); }

const dash = fs.readFileSync('js/dashboard.js', 'utf8');
const quiz = fs.readFileSync('js/quiz_engine.js', 'utf8');
const audio = fs.readFileSync('js/audio.js', 'utf8');

const store = {};
const ctx = {
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    document: { getElementById: () => null }, showToast() { }, sfxCorrect() { }, console, JSON, Date
};
ctx.window = ctx;
vm.createContext(ctx);
const a = dash.indexOf("const REMEDIAL_SETTING_KEY");
const b = dash.indexOf('function initRemedialSettingUi');
vm.runInContext(dash.slice(a, b), ctx);

console.log('🕒 VERIFIKASI MODE SUSULAN');
t('Default: susulan nonaktif & remedial nonaktif', ctx.loadSusulanSetting() === false && ctx.loadRemedialSetting() === false);
store.quizmaster_susulan_mode = 'enabled';
t('Susulan aktif membuka remedial otomatis', ctx.loadSusulanSetting() === true && ctx.loadRemedialSetting() === true);
t('Saklar remedial mentah tetap nonaktif (tampilan dasbor tidak berubah)', ctx.loadRemedialSettingRaw() === false);
t('Plafon susulan = 80', ctx.SUSULAN_MAX_SCORE === 80);
store.quizmaster_susulan_mode = 'disabled'; store.quizmaster_remedial_enabled = 'enabled';
t('Remedial manual tetap berfungsi tanpa susulan', ctx.loadRemedialSetting() === true && ctx.loadSusulanSetting() === false);

t('Gerbang akses: susulan dicek sebelum kunci kelas', /loadSusulanSetting\(\)\) \{[\s\S]{0,200}Mode Susulan aktif[\s\S]{0,400}classOverride === false/.test(dash));
t('Skor: plafon hanya untuk percobaan pertama non-remedial', /susulanActive && !isRemedialSession && !isSecondAttempt/.test(quiz));
t('Skor: nilai dipatok ke susulanCap dan nilai asli diarsipkan', /rawScoreBeforeCap = displayScore;\s*displayScore = susulanCap;/.test(quiz));
t('Record menyimpan isSusulan & rawScoreBeforeCap', /isSusulan: isSusulanAttempt \|\| undefined/.test(quiz) && /rawScoreBeforeCap: rawScoreBeforeCap/.test(quiz));
t('Cloud: payload membawa arsip nilai asli', /rawScoreBeforeCap: record\.rawScoreBeforeCap/.test(audio));
t('Cloud: state susulan diterapkan ke penyimpanan lokal', /state\.susulanEnabled !== undefined/.test(audio));
t('Dasbor menyimpan susulanEnabled ke cloud', /saveCloudSharedState\(\{ susulanEnabled/.test(dash));
for (const f of ['index.html', 'kuis_interaktif_dasbor_guru.html', 'src/index.html', 'src/kuis_interaktif_dasbor_guru.html']) {
    t(`UI saklar ada di ${f}`, fs.readFileSync(f, 'utf8').includes('id="setting-susulan-toggle"'));
}
for (const f of ['dashboard', 'audio', 'quiz_engine']) {
    t(`js/${f}.js identik dengan src/js/${f}.js`, fs.readFileSync(`js/${f}.js`, 'utf8') === fs.readFileSync(`src/js/${f}.js`, 'utf8'));
}
console.log(`\n📊 FINAL RESULT: ${pass} / ${total} TESTS PASSED`);
process.exit(pass === total ? 0 : 1);
