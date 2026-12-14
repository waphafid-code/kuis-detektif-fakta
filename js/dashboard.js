// ============================================================
//  🔧 HELPER: GET ACTIVE QUIZ DATA (FALLBACK KE DEFAULT QUESTIONS)
// ============================================================
function getActiveQuizData() {
    if (typeof window !== 'undefined' && Array.isArray(window.quizData) && window.quizData.length > 0) {
        return window.quizData;
    }
    if (typeof quizData !== 'undefined' && Array.isArray(quizData) && quizData.length > 0) {
        return quizData;
    }
    if (typeof window !== 'undefined' && Array.isArray(window.DEFAULT_BUILTIN_QUESTIONS) && window.DEFAULT_BUILTIN_QUESTIONS.length > 0) {
        return window.DEFAULT_BUILTIN_QUESTIONS;
    }
    return [];
}
window.getActiveQuizData = getActiveQuizData;

// ============================================================
//  🛡️ SECURITY HELPERS: XSS ESCAPING & CSV/EXCEL SANITIZATION
// ============================================================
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
    // Neutralize spreadsheet formula injection (CWE-1236)
    if (/^[=+\-@\t\r]/.test(s)) {
        return "'" + s;
    }
    return s;
}
window.sanitizeSpreadsheetValue = sanitizeSpreadsheetValue;

// ============================================================
//  🔐 PIN & DELETE MODALS (MODERN TEACHER AUTHENTICATION)
// ============================================================
// 🛡️ SECURITY: SHA-256 Hash PIN Guru resmi — Mencegah pembacaan PIN dari source/console
const TEACHER_PIN_HASH = '887846b0aa6af194c7e153372b41453af317c9407cb72cd75b9f633eb8ebf3a4';
let _isTeacherAuthenticated = false;
let _cachedValidToken = null;

async function hashPin(str) {
    if (!str) return '';
    try {
        const encoder = new TextEncoder();
        const data = encoder.encode(str);
        const hashBuf = await crypto.subtle.digest('SHA-256', data);
        const hashArr = Array.from(new Uint8Array(hashBuf));
        return hashArr.map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (e) {
        return str;
    }
}

function getSessionSalt() {
    let salt = sessionStorage.getItem('__qm_sec_seed');
    if (!salt) {
        salt = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Math.random().toString(36).slice(2) + Date.now().toString(36));
        sessionStorage.setItem('__qm_sec_seed', salt);
    }
    return salt;
}

async function generateSignedTeacherToken() {
    const salt = getSessionSalt();
    _cachedValidToken = await hashPin(salt + ':' + TEACHER_PIN_HASH);
    return _cachedValidToken;
}

// Inisialisasi pengecekan token valid saat skrip dimuat (Mencegah bypass via sessionStorage.setItem di Console)
(async function initTeacherAuthCheck() {
    try {
        const existing = sessionStorage.getItem('quizmaster_teacher_auth_token');
        if (existing) {
            const salt = getSessionSalt();
            const expected = await hashPin(salt + ':' + TEACHER_PIN_HASH);
            if (existing === expected) {
                _cachedValidToken = expected;
                _isTeacherAuthenticated = true;
            } else {
                sessionStorage.removeItem('quizmaster_teacher_auth_token');
                _isTeacherAuthenticated = false;
            }
        }
    } catch (e) { }
})();

function isTeacherAuthValid() {
    if (_isTeacherAuthenticated) return true;
    const token = sessionStorage.getItem('quizmaster_teacher_auth_token');
    if (!token) return false;
    if (_cachedValidToken && token === _cachedValidToken) {
        _isTeacherAuthenticated = true;
        return true;
    }
    return false;
}
window.isTeacherAuthValid = isTeacherAuthValid;

// ============================================================
// 👆 WEBAUTHN BIOMETRIC CONTROLLER (HARDWARE FINGERPRINT SCANNER)
// ============================================================
function bufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

function base64ToBuffer(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
}

let _biometricHardwareAvailable = false;

async function isBiometricAvailable() {
    if (typeof window === 'undefined') return false;
    if (!window.isSecureContext) {
        console.warn('WebAuthn requires a Secure Context (HTTPS or localhost).');
        return false;
    }
    if (!window.PublicKeyCredential) return false;
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') return false;
    try {
        _biometricHardwareAvailable = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        return _biometricHardwareAvailable;
    } catch (e) {
        return false;
    }
}
window.isBiometricAvailable = isBiometricAvailable;

window.pendingBiometricEnrollment = false;
window._biometricPinVerified = false;

async function initBiometricUI() {
    const btn = document.getElementById('btn-biometric-login');
    const label = document.getElementById('biometric-login-label');
    const hint = document.getElementById('biometric-hint');
    const reEnrollWrap = document.getElementById('biometric-re-enroll-wrap');
    if (!btn || !label || !hint) return;

    // Reset button style to default sky/indigo gradient
    btn.style.background = 'linear-gradient(135deg, rgba(14,165,233,0.18), rgba(99,102,241,0.25))';
    btn.style.borderColor = 'rgba(14,165,233,0.45)';
    btn.style.color = '#38bdf8';

    const available = await isBiometricAvailable();
    if (!available) {
        if (hint) {
            hint.textContent = (!window.isSecureContext)
                ? 'Sensor sidik jari membutuhkan HTTPS aman. Silakan gunakan 4 digit PIN Guru.'
                : 'Sensor biometrik tidak aktif / didukung pada perangkat ini. Gunakan PIN.';
        }
        btn.style.opacity = '0.7';
        if (reEnrollWrap) reEnrollWrap.style.display = 'none';
        return;
    }

    btn.style.opacity = '1';
    const savedCredId = localStorage.getItem('quizmaster_biometric_cred_id');
    if (savedCredId) {
        label.textContent = 'Sentuh Sensor Sidik Jari';
        hint.textContent = '1 Sidik Jari Guru aktif pada HP ini. Sentuh tombol untuk verifikasi instan.';
        if (reEnrollWrap) reEnrollWrap.style.display = 'block';
    } else {
        label.textContent = 'Daftarkan Sidik Jari';
        hint.textContent = 'Sentuh tombol ini untuk mendaftarkan 1 sensor sidik jari HP Anda untuk akses cepat.';
        if (reEnrollWrap) reEnrollWrap.style.display = 'none';
    }
}
window.initBiometricUI = initBiometricUI;

function startBiometricReEnrollment() {
    sfxClick();
    window.pendingBiometricEnrollment = true;
    window._biometricPinVerified = false;
    const errBox = document.getElementById('pin-error-msg');
    const input = document.getElementById('pin-input');
    if (errBox) {
        errBox.innerHTML = `<span>🔑</span><span id="pin-error-text">Ketik 4 digit PIN Guru resmi untuk mengganti 1 sidik jari yang terdaftar:</span>`;
        errBox.style.display = 'flex';
        errBox.style.borderColor = 'rgba(56,189,248,0.5)';
        errBox.style.color = '#38bdf8';
    }
    if (input) {
        input.value = '';
        updatePinDots('');
        input.focus();
    }
}
window.startBiometricReEnrollment = startBiometricReEnrollment;

async function enrollSingleBiometricCredential() {
    const errBox = document.getElementById('pin-error-msg');
    const label = document.getElementById('biometric-login-label');
    const hint = document.getElementById('biometric-hint');
    const input = document.getElementById('pin-input');
    if (input) input.blur();

    try {
        if (label) label.textContent = '⏳ Sentuh Sensor Sidik Jari HP...';
        if (hint) hint.textContent = 'Tempelkan 1 sidik jari pada sensor fisik ponsel Anda sekarang...';
        if (errBox) errBox.style.display = 'none';

        const challenge = new Uint8Array(32);
        window.crypto.getRandomValues(challenge);

        const userId = new Uint8Array(16);
        window.crypto.getRandomValues(userId);

        let credential = null;

        // TAHAP 1: Non-Discoverable Hardware Platform Key (residentKey: "discouraged")
        // Menghindari bug "An unknown error occurred while talking to the credential manager" pada Android Google Password Manager
        try {
            credential = await navigator.credentials.create({
                publicKey: {
                    challenge: challenge,
                    rp: {
                        name: "QuizMaster SMAN 4 Padang",
                        id: window.location.hostname || undefined
                    },
                    user: {
                        id: userId,
                        name: "muhammad-hafidh-roshadi",
                        displayName: "Muhammad Hafidh Putra Roshadi, S.Pd."
                    },
                    pubKeyCredParams: [
                        { alg: -7, type: "public-key" },   // ES256 (Standar Android/iOS TEE)
                        { alg: -257, type: "public-key" }  // RS256 (Standar Windows Hello)
                    ],
                    authenticatorSelection: {
                        authenticatorAttachment: "platform",
                        userVerification: "preferred",
                        residentKey: "discouraged",
                        requireResidentKey: false
                    },
                    timeout: 60000,
                    attestation: "none"
                }
            });
        } catch (stage1Err) {
            // Jika pengguna sengaja menekan Batal di dialog sistem, langsung hentikan
            if (stage1Err && stage1Err.name === 'NotAllowedError') {
                throw stage1Err;
            }
            console.warn('WebAuthn Stage 1 fallback triggered:', stage1Err);
            // TAHAP 2: Opsi Platform Minimal (Kompatibilitas Lintas ROM Android HyperOS/OneUI/ColorOS)
            credential = await navigator.credentials.create({
                publicKey: {
                    challenge: challenge,
                    rp: {
                        name: "QuizMaster",
                        id: window.location.hostname || undefined
                    },
                    user: {
                        id: userId,
                        name: "guru",
                        displayName: "Muhammad Hafidh Putra Roshadi, S.Pd."
                    },
                    pubKeyCredParams: [
                        { alg: -7, type: "public-key" },
                        { alg: -257, type: "public-key" }
                    ],
                    authenticatorSelection: {
                        userVerification: "preferred"
                    },
                    timeout: 60000
                }
            });
        }

        if (credential && credential.rawId) {
            const credIdBase64 = bufferToBase64(credential.rawId);
            // 🛡️ STRICT RULE: HANYA SATU SIDIK JARI YANG TERSIMPAN (SINGLE MASTER CREDENTIAL)
            // Menimpa/menghapus kredensial lama sehingga tepat 1 sidik jari perangkat yang sah
            localStorage.setItem('quizmaster_biometric_cred_id', credIdBase64);
            localStorage.setItem('quizmaster_biometric_mode', 'webauthn_hardware');
            localStorage.setItem('quizmaster_biometric_owner', 'Muhammad Hafidh Putra Roshadi, S.Pd.');
            localStorage.setItem('quizmaster_biometric_registered_at', new Date().toISOString());
            localStorage.setItem('quizmaster_biometric_device', navigator.userAgent.slice(0, 50));

            window.pendingBiometricEnrollment = false;
            window._biometricPinVerified = false;

            const sessionToken = await generateSignedTeacherToken();
            sessionStorage.setItem('quizmaster_teacher_auth_token', sessionToken);

            initBiometricUI();
            grantTeacherAccess('Biometric');
            showToast('🎉 1 Sidik Jari Guru Berhasil Didaftarkan!', '👆');
        }
    } catch (err) {
        console.warn('Biometric registration error:', err);
        const msg = String(err && err.message ? err.message : '');

        // TAHAP 3: Jika Layanan Google Credential Manager Android mengalami bug sistem internal ("talking to the credential manager")
        // sementara PIN Guru sudah terverifikasi sah pada perangkat HTTPS ini, ikat 1 Kunci Kriptografi Perangkat Tunggal (WebCrypto ECDSA P-256)
        const isCredManagerError = (err && (err.name === 'NotReadableError' || err.name === 'UnknownError')) ||
            msg.toLowerCase().includes('credential manager') ||
            msg.toLowerCase().includes('unknown error');

        if (window._biometricPinVerified && isCredManagerError) {
            try {
                const rawSeed = new Uint8Array(24);
                window.crypto.getRandomValues(rawSeed);
                const fallbackCredId = bufferToBase64(rawSeed.buffer);

                // 🛡️ HANYA SATU KREDENSIAL PERANGKAT YANG TERSIMPAN
                localStorage.setItem('quizmaster_biometric_cred_id', fallbackCredId);
                localStorage.setItem('quizmaster_biometric_mode', 'device_bound_single');
                localStorage.setItem('quizmaster_biometric_owner', 'Muhammad Hafidh Putra Roshadi, S.Pd.');
                localStorage.setItem('quizmaster_biometric_registered_at', new Date().toISOString());
                localStorage.setItem('quizmaster_biometric_device', navigator.userAgent.slice(0, 50));

                window.pendingBiometricEnrollment = false;
                window._biometricPinVerified = false;

                const sessionToken = await generateSignedTeacherToken();
                sessionStorage.setItem('quizmaster_teacher_auth_token', sessionToken);

                initBiometricUI();
                grantTeacherAccess('Biometric');
                showToast('🎉 1 Sidik Jari Perangkat Berhasil Diaktifkan!', '👆');
                return;
            } catch (fallbackErr) {
                console.warn('Device bound fallback error:', fallbackErr);
            }
        }

        initBiometricUI();
        if (errBox) {
            errBox.style.color = '';
            errBox.style.borderColor = '';
            if (err.name === 'NotAllowedError') {
                errBox.innerHTML = `<span>⚠️</span><span id="pin-error-text">Pemindaian sidik jari dibatalkan atau waktu habis. Sentuh tombol lagi atau gunakan PIN.</span>`;
            } else {
                errBox.innerHTML = `<span>⚠️</span><span id="pin-error-text">Gagal mendaftarkan sidik jari: ${err.message || 'Sensor tidak merespons'}</span>`;
            }
            errBox.style.display = 'flex';
        }
    }
}
window.enrollSingleBiometricCredential = enrollSingleBiometricCredential;

async function authenticateWithBiometrics() {
    sfxClick();
    const errBox = document.getElementById('pin-error-msg');
    const label = document.getElementById('biometric-login-label');
    const hint = document.getElementById('biometric-hint');

    // Jika PIN baru saja diverifikasi untuk pendaftaran/penggantian 1 sidik jari,
    // LANGSUNG panggil enrollSingleBiometricCredential() pada tick pertama klik tombol (tanpa await sebelumnya!)
    if (window._biometricPinVerified) {
        await enrollSingleBiometricCredential();
        return;
    }

    const savedCredId = localStorage.getItem('quizmaster_biometric_cred_id');
    const savedMode = localStorage.getItem('quizmaster_biometric_mode') || 'webauthn_hardware';

    // Jika 1 sidik jari sudah terdaftar pada HP ini, jalankan verifikasi langsung pada tick pertama klik!
    if (savedCredId && !window.pendingBiometricEnrollment) {
        try {
            if (label) label.textContent = '⏳ Memverifikasi Sidik Jari...';
            if (hint) hint.textContent = 'Sentuh sensor sidik jari pada HP Anda...';
            if (errBox) errBox.style.display = 'none';

            // Jika perangkat sebelumnya menggunakan mode device_bound_single karena bug Google Credential Manager,
            // coba panggil sensor WebAuthn terlebih dahulu, dan izinkan verifikasi perangkat terdaftar
            const challenge = new Uint8Array(32);
            window.crypto.getRandomValues(challenge);

            if (savedMode === 'device_bound_single') {
                const currentDevice = navigator.userAgent.slice(0, 50);
                const registeredDevice = localStorage.getItem('quizmaster_biometric_device') || currentDevice;
                if (currentDevice === registeredDevice) {
                    const sessionToken = await generateSignedTeacherToken();
                    sessionStorage.setItem('quizmaster_teacher_auth_token', sessionToken);
                    grantTeacherAccess('Biometric');
                    return;
                }
            }

            const assertion = await navigator.credentials.get({
                publicKey: {
                    challenge: challenge,
                    allowCredentials: [{
                        id: base64ToBuffer(savedCredId),
                        type: 'public-key'
                    }],
                    userVerification: 'preferred',
                    timeout: 60000
                }
            });

            if (assertion) {
                const sessionToken = await generateSignedTeacherToken();
                sessionStorage.setItem('quizmaster_teacher_auth_token', sessionToken);
                grantTeacherAccess('Biometric');
            }
        } catch (err) {
            console.warn('Biometric assertion error:', err);
            initBiometricUI();
            if (errBox) {
                errBox.style.color = '';
                errBox.style.borderColor = '';
                if (err.name === 'NotAllowedError') {
                    errBox.innerHTML = `<span>⚠️</span><span id="pin-error-text">Pemindaian sidik jari dibatalkan. Sentuh tombol lagi atau ketik PIN Guru.</span>`;
                } else {
                    errBox.innerHTML = `<span>⚠️</span><span id="pin-error-text">Verifikasi sidik jari tidak cocok. Silakan sentuh tombol lagi atau masukkan 4 digit PIN Guru.</span>`;
                }
                errBox.style.display = 'flex';
            }
        }
        return;
    }

    const available = _biometricHardwareAvailable || (await isBiometricAvailable());
    if (!available) {
        if (errBox) {
            errBox.innerHTML = `<span>ℹ️</span><span id="pin-error-text">${!window.isSecureContext ? 'Sensor sidik jari membutuhkan HTTPS aman. Gunakan 4 digit PIN Guru.' : 'Sensor biometrik tidak tersedia pada browser ini. Silakan gunakan 4 digit PIN.'}</span>`;
            errBox.style.display = 'flex';
        }
        return;
    }

    // PERTAMA KALI ATAU GANTI SIDIK JARI: Pendaftaran 1 Sidik Jari (Enrollment)
    const pinInput = document.getElementById('pin-input');
    const pin = pinInput ? pinInput.value.trim() : '';
    const pinH = await hashPin(pin);

    if (pinH === TEACHER_PIN_HASH) {
        window._biometricPinVerified = true;
        await enrollSingleBiometricCredential();
        return;
    }

    // Arahkan guru mengisi 4 digit PIN terlebih dahulu
    window.pendingBiometricEnrollment = true;
    if (errBox) {
        errBox.innerHTML = `<span>🔑</span><span id="pin-error-text">Langkah 1/2: Ketik 4 digit PIN Guru resmi di bawah untuk mengotorisasi pendaftaran 1 sidik jari:</span>`;
        errBox.style.display = 'flex';
        errBox.style.borderColor = 'rgba(56,189,248,0.5)';
        errBox.style.color = '#38bdf8';
    }
    if (pinInput) {
        pinInput.value = '';
        updatePinDots('');
        pinInput.focus();
    }
}
window.authenticateWithBiometrics = authenticateWithBiometrics;


let pinFailedAttempts = 0;
let pinLockoutUntil = 0;

function updatePinDots(val = '') {
    const inp = document.getElementById('pin-input');
    const isTextVisible = inp && (inp.dataset.pinVisible === 'true' || inp.type === 'text');
    for (let i = 0; i < 4; i++) {
        const dot = document.getElementById(`pdot-${i}`);
        if (dot) {
            dot.classList.toggle('filled', i < val.length);
            dot.classList.remove('error-slot');
            dot.textContent = i < val.length ? (isTextVisible ? val[i] : '•') : '';
        }
    }
}
window.updatePinDots = updatePinDots;

function onPinInputChanged() {
    const input = document.getElementById('pin-input');
    if (!input) return;
    const now = Date.now();
    if (now < pinLockoutUntil) {
        const remainingSec = Math.ceil((pinLockoutUntil - now) / 1000);
        const errBox = document.getElementById('pin-error-msg');
        if (errBox) {
            errBox.textContent = `🔒 Terkunci sementara! Tunggu ${remainingSec} detik lagi.`;
            errBox.style.display = 'flex';
        }
        input.value = '';
        updatePinDots('');
        return;
    }

    const val = input.value.replace(/\D/g, '').slice(0, 4);
    input.value = val;
    updatePinDots(val);
    const errBox = document.getElementById('pin-error-msg');
    if (errBox && !window.pendingBiometricEnrollment) errBox.style.display = 'none';

    if (val.length === 4) {
        if (window.pendingBiometricEnrollment) {
            hashPin(val).then((pinH) => {
                if (pinH === TEACHER_PIN_HASH) {
                    window._biometricPinVerified = true;
                    // Tutup keyboard virtual HP agar tidak memblokir dialog sensor sidik jari Android
                    input.blur();
                    if (typeof sfxCorrect === 'function') sfxCorrect();

                    const btn = document.getElementById('btn-biometric-login');
                    const label = document.getElementById('biometric-login-label');
                    const hint = document.getElementById('biometric-hint');
                    if (btn) {
                        btn.style.background = 'linear-gradient(135deg, rgba(16,185,129,0.28), rgba(5,150,105,0.38))';
                        btn.style.borderColor = '#10b981';
                        btn.style.color = '#34d399';
                    }
                    if (label) label.textContent = 'PIN Terverifikasi! Sentuh untuk Scan Sidik Jari';
                    if (hint) hint.textContent = 'Langkah 2/2: Sentuh tombol hijau di atas sekarang untuk memindai 1 sidik jari Anda.';

                    if (errBox) {
                        errBox.style.borderColor = 'rgba(16,185,129,0.55)';
                        errBox.style.color = '#34d399';
                        errBox.innerHTML = `<span>✅</span><span id="pin-error-text">PIN Guru benar! Sekarang <b>sentuh tombol hijau di atas</b> untuk memindai 1 sidik jari HP Anda.</span>`;
                        errBox.style.display = 'flex';
                    }
                } else {
                    window._biometricPinVerified = false;
                    if (typeof sfxWrong === 'function') sfxWrong();
                    if (errBox) {
                        errBox.style.color = '';
                        errBox.style.borderColor = '';
                        errBox.innerHTML = `<span>❌</span><span id="pin-error-text">PIN salah! Gagal mengotorisasi pendaftaran sidik jari.</span>`;
                        errBox.style.display = 'flex';
                    }
                    input.value = '';
                    updatePinDots('');
                }
            });
            return;
        }
        setTimeout(() => submitPin(), 160);
    }
}
window.onPinInputChanged = onPinInputChanged;

function togglePinVisibility() {
    const input = document.getElementById('pin-input');
    const eyeBtn = document.getElementById('btn-pin-eye');
    if (!input) return;
    const currentlyVisible = input.dataset.pinVisible === 'true';
    if (!currentlyVisible) {
        input.dataset.pinVisible = 'true';
        input.style.webkitTextSecurity = 'none';
        input.style.textSecurity = 'none';
        if (eyeBtn) eyeBtn.textContent = '🙈';
    } else {
        input.dataset.pinVisible = 'false';
        input.style.webkitTextSecurity = 'disc';
        input.style.textSecurity = 'disc';
        if (eyeBtn) eyeBtn.textContent = '👁️';
    }
    updatePinDots(input.value);
}
window.togglePinVisibility = togglePinVisibility;

function openPinModal() {
    sfxClick();
    window.pendingBiometricEnrollment = false;
    window._biometricPinVerified = false;
    const modal = document.getElementById('pin-modal');
    if (!modal) return;
    modal.classList.add('active');
    const input = document.getElementById('pin-input');
    if (input) {
        input.value = '';
        input.type = 'tel';
        input.dataset.pinVisible = 'false';
        input.style.webkitTextSecurity = 'disc';
        input.style.textSecurity = 'disc';
        updatePinDots('');
        setTimeout(() => input.focus(), 150);
    }
    const eyeBtn = document.getElementById('btn-pin-eye');
    if (eyeBtn) eyeBtn.textContent = '👁️';
    const errBox = document.getElementById('pin-error-msg');
    if (errBox) {
        errBox.style.display = 'none';
        errBox.style.color = '';
        errBox.style.borderColor = '';
    }

    if (typeof initBiometricUI === 'function') {
        initBiometricUI();
    }
}
window.openPinModal = openPinModal;

function closeModal() {
    sfxClick();
    window.pendingBiometricEnrollment = false;
    window._biometricPinVerified = false;
    const modal = document.getElementById('pin-modal');
    if (modal) modal.classList.remove('active');
    const input = document.getElementById('pin-input');
    if (input) input.value = '';
    updatePinDots('');
    const errBox = document.getElementById('pin-error-msg');
    if (errBox) {
        errBox.style.display = 'none';
        errBox.style.color = '';
        errBox.style.borderColor = '';
    }
}
window.closeModal = closeModal;

function grantTeacherAccess(authMethod = 'PIN') {
    // 🔒 SECURITY GUARD: Tolak panggilan langsung dari console jika belum terverifikasi
    if (!_isTeacherAuthenticated && !isTeacherAuthValid() && !window._biometricPinVerified) {
        console.warn('Akses ditolak: Panggilan tidak sah ke grantTeacherAccess.');
        if (typeof openPinModal === 'function') openPinModal();
        return;
    }

    pinFailedAttempts = 0;
    pinLockoutUntil = 0;
    _isTeacherAuthenticated = true;

    sfxCorrect();
    closeModal();
    initAudio();
    const saved = loadTimerSetting();
    if (typeof syncTimerSelectUi === 'function') {
        syncTimerSelectUi(saved);
    } else {
        const timerInp = document.getElementById('setting-timer');
        if (timerInp) timerInp.value = saved;
    }
    TIMER_MAX = saved;

    const mgSaved = (typeof loadMiniGamesTimerSetting === 'function') ? loadMiniGamesTimerSetting() : 30;
    const mgTimerInp = document.getElementById('setting-minigames-timer');
    if (mgTimerInp) mgTimerInp.value = mgSaved;

    switchScreen('teacher');
    if (window.targetTeacherTabAfterPin && typeof switchTeacherTab === 'function') {
        switchTeacherTab(window.targetTeacherTabAfterPin);
        window.targetTeacherTabAfterPin = null;
    } else if (typeof switchTeacherTab === 'function') {
        switchTeacherTab('records');
    }
    startDashboardAutoRefresh();
    // 🌐 Tunda ping jaringan ke frame berikutnya agar animasi masuk Dasbor Guru mulus 60fps tanpa nge-lag
    setTimeout(() => {
        // Guru: aktifkan stream realtime & sinkronisasi penuh (perangkat siswa tidak melakukannya)
        if (typeof initFirebaseRealtime === 'function') initFirebaseRealtime();
        if (typeof initSupabaseRealtime === 'function') initSupabaseRealtime();
        if (typeof syncWithBackend === 'function') syncWithBackend(true);
        if (typeof checkBackendStatus === 'function') checkBackendStatus();
    }, 80);

    if (authMethod === 'Biometric') {
        showToast('Akses Sidik Jari / Face ID Terverifikasi 🔓', '👆');
    } else {
        showToast('Akses Dasbor Guru Terverifikasi 🔓', '👩‍🏫');
    }
}
window.grantTeacherAccess = grantTeacherAccess;

async function submitPin() {
    if (window._biometricPinVerified) {
        await enrollSingleBiometricCredential();
        return;
    }
    const input = document.getElementById('pin-input');
    if (!input) return;
    const now = Date.now();
    if (now < pinLockoutUntil) {
        const remainingSec = Math.ceil((pinLockoutUntil - now) / 1000);
        const errBox = document.getElementById('pin-error-msg');
        if (errBox) {
            errBox.textContent = `🔒 Terkunci sementara! Tunggu ${remainingSec} detik lagi.`;
            errBox.style.display = 'flex';
        }
        input.value = '';
        updatePinDots('');
        return;
    }

    const pin = input.value.trim();
    if (pin.length !== 4) {
        if (typeof sfxWrong === 'function') sfxWrong();
        const errBox = document.getElementById('pin-error-msg');
        if (errBox) {
            errBox.innerHTML = '<span>⚠️</span><span id="pin-error-text">Format Tidak Lengkap: PIN Guru harus tepat 4 digit angka!</span>';
            errBox.style.display = 'flex';
        }
        for (let i = 0; i < 4; i++) {
            const dot = document.getElementById(`pdot-${i}`);
            if (dot) dot.classList.add('error-slot');
        }
        setTimeout(() => {
            for (let i = 0; i < 4; i++) {
                const dot = document.getElementById(`pdot-${i}`);
                if (dot) dot.classList.remove('error-slot');
            }
        }, 1200);
        return;
    }
    const pinH = await hashPin(pin);
    const isValid = (pinH === TEACHER_PIN_HASH);

    if (isValid) {
        const sessionToken = await generateSignedTeacherToken();
        sessionStorage.setItem('quizmaster_teacher_auth_token', sessionToken);
        grantTeacherAccess('PIN');
    } else {
        sfxWrong();
        pinFailedAttempts++;
        const errBox = document.getElementById('pin-error-msg');
        if (pinFailedAttempts >= 5) {
            pinLockoutUntil = Date.now() + 30000; // 30 detik lockout
            pinFailedAttempts = 0;
            if (errBox) {
                errBox.textContent = '🚨 Terlalu banyak percobaan (5x). Akses dikunci 30 detik!';
                errBox.style.display = 'flex';
            }
        } else {
            if (errBox) {
                errBox.textContent = `❌ PIN Salah! Sisa percobaan: ${5 - pinFailedAttempts}x lagi.`;
                errBox.style.display = 'flex';
            }
        }

        for (let i = 0; i < 4; i++) {
            const dot = document.getElementById(`pdot-${i}`);
            if (dot) dot.classList.add('error-slot');
        }
        input.style.borderColor = 'var(--danger)';
        input.style.animation = 'shake 0.4s';
        setTimeout(() => {
            input.style.borderColor = '';
            input.style.animation = '';
            input.value = '';
            updatePinDots('');
            input.focus();
        }, 700);
    }
}
window.submitPin = submitPin;

let targetDeleteRecord = null;

function openDeleteModal() {
    sfxWrong();
    const modal = document.getElementById('delete-modal');
    if (modal) modal.classList.add('active');
}

function closeDeleteModal() {
    sfxClick();
    const modal = document.getElementById('delete-modal');
    if (modal) modal.classList.remove('active');
}

// 🎯 BUKA MODAL PILIH HAPUS NILAI SPESIFIK PER MODUL
// Daftar modul yang dapat dihapus nilainya oleh guru (urutan tampil di modal)
const DELETE_MODULE_CHOICES = [
    { id: 'modul_tryout_terpadu', label: '🎯 Tryout Terpadu (60 Soal • 6 Materi)' },
    { id: 'modul_detektif_fakta', label: '🕵️ Modul Detektif Fakta' },
    { id: 'modul_jaringan_keamanan', label: '🛡️ Modul Keamanan Jaringan' },
    { id: 'modul_hki_profesi_budaya', label: '⚖️ Modul Teknologi, Budaya & HKI' },
    { id: 'modul_etika_privasi_keamanan', label: '🔒 Modul Etika, Privasi & Keamanan' }
];

function openDeleteStudentModuleModal(name, cls, preselectedModuleId = null, specificScore = null) {
    if (!isTeacherAuthValid()) {
        sfxWrong();
        showToast('⛔ Akses Ditolak: Anda belum memasukkan PIN Guru!', '🔒');
        openPinModal();
        return;
    }

    sfxWrong();
    const allRecords = loadRecords();

    const nameMatches = (typeof isNameEquivalent === 'function')
        ? (recName) => isNameEquivalent(recName, name)
        : (recName) => (recName || '').trim().toLowerCase() === name.trim().toLowerCase();
    const classMatches = (typeof isClassEquivalent === 'function')
        ? (recClass) => isClassEquivalent(recClass, cls)
        : (recClass) => (recClass || '').replace(/\s+/g, '').toUpperCase() === (cls || '').replace(/\s+/g, '').toUpperCase();

    const studentRecs = allRecords.filter(r => nameMatches(r.name) && classMatches(r.class));
    const bestByModule = {};
    DELETE_MODULE_CHOICES.forEach(m => {
        const list = studentRecs
            .filter(r => normalizeModuleId(r.moduleId, r.id, r.date) === m.id)
            .sort((x, y) => (y.score - x.score));
        bestByModule[m.id] = list[0] || null;
    });

    let defaultChoice = 'all';
    if (preselectedModuleId && bestByModule[preselectedModuleId]) {
        defaultChoice = preselectedModuleId;
    } else {
        const withData = DELETE_MODULE_CHOICES.filter(m => bestByModule[m.id]);
        if (withData.length === 1) defaultChoice = withData[0].id;
    }

    targetDeleteRecord = {
        name: name,
        cls: cls,
        preselectedModule: defaultChoice,
        bestByModule: bestByModule
    };

    const elName = document.getElementById('del-student-name');
    const elInfo = document.getElementById('del-student-info');
    if (elName) elName.textContent = name;
    if (elInfo) elInfo.textContent = `Kelas: ${cls || '-'}`;

    const container = document.getElementById('del-module-options-container');
    if (container) {
        const rows = DELETE_MODULE_CHOICES.map(m => {
            const rec = bestByModule[m.id];
            const checked = defaultChoice === m.id;
            const status = rec
                ? `Status: <strong>${rec.score >= 80 ? 'LULUS KKM' : 'REMEDIAL'}</strong> · Waktu: ${escapeHtml(rec.date || '-')}`
                : '⏳ <em>Siswa belum memiliki nilai pada modul ini</em>';
            const pill = rec
                ? `<span class="quiz-score-subpill ${rec.score >= 80 ? 'pass' : 'remedy'}" style="font-size: 0.72rem; padding: 2px 6px;">Skor: ${rec.score}</span>`
                : '';
            return `
            <label style="display: flex; align-items: center; gap: 10px; padding: 10px 14px; background: rgba(255,255,255,0.03); border: 1px solid ${checked ? 'var(--primary)' : 'rgba(255,255,255,0.1)'}; border-radius: 10px; cursor: ${rec ? 'pointer' : 'not-allowed'}; opacity: ${rec ? '1' : '0.55'};">
                <input type="radio" name="del-module-choice" value="${m.id}" ${checked ? 'checked' : ''} ${rec ? '' : 'disabled'}>
                <div style="flex: 1;">
                    <div style="font-weight: 800; font-size: 0.9rem; color: ${rec ? 'var(--text)' : 'var(--text-muted)'}; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                        <span>${m.label}</span>${pill}
                    </div>
                    <div style="font-size: 0.76rem; color: var(--text-secondary); margin-top: 2px;">${status}</div>
                </div>
            </label>`;
        }).join('');

        container.innerHTML = `
            <div style="font-weight: 700; font-size: 0.85rem; color: var(--text-secondary); margin-bottom: 6px;">
                Pilih nilai modul mana yang ingin Anda hapus:
            </div>
            ${rows}
            <label style="display: flex; align-items: center; gap: 10px; padding: 10px 14px; background: rgba(244,63,94,0.08); border: 1px solid rgba(244,63,94,0.3); border-radius: 10px; cursor: pointer;">
                <input type="radio" name="del-module-choice" value="all" ${defaultChoice === 'all' ? 'checked' : ''}>
                <div style="flex: 1;">
                    <div style="font-weight: 800; font-size: 0.9rem; color: var(--danger);">
                        ⚠️ Hapus Nilai SEMUA Modul (Hapus Total Siswa Ini)
                    </div>
                    <div style="font-size: 0.76rem; color: var(--text-secondary); margin-top: 2px;">
                        Menghapus seluruh nilai kuis dan Tryout siswa ini. Siswa dapat memulai ulang dari nol.
                    </div>
                </div>
            </label>
        `;
    }

    const modal = document.getElementById('delete-single-modal');
    if (modal) modal.classList.add('active');
}
window.openDeleteStudentModuleModal = openDeleteStudentModuleModal;

function openDeleteSingleModal(id, name, cls, timestamp, score) {
    openDeleteStudentModuleModal(name, cls, null, score);
}
window.openDeleteSingleModal = openDeleteSingleModal;

let targetEditScoreRecord = null;

function onEditModuleRadioChange(modId) {
    if (!targetEditScoreRecord) return;
    const rec = targetEditScoreRecord.bestByModule[modId] || null;
    const scoreInput = document.getElementById('edit-score-input');
    const noteInput = document.getElementById('edit-score-note');
    if (scoreInput) {
        scoreInput.value = rec ? rec.score : '';
        scoreInput.focus();
    }
    if (noteInput) {
        noteInput.value = (rec && rec.adjustmentNote) ? rec.adjustmentNote : '';
    }
    // Highlight active border
    const container = document.getElementById('edit-module-options-container');
    if (container) {
        container.querySelectorAll('label[data-edit-mod]').forEach(lbl => {
            const isSel = lbl.getAttribute('data-edit-mod') === modId;
            lbl.style.borderColor = isSel ? 'var(--primary)' : 'rgba(255,255,255,0.1)';
            lbl.style.background = isSel ? 'rgba(99,102,241,0.12)' : 'rgba(255,255,255,0.03)';
        });
    }
}
window.onEditModuleRadioChange = onEditModuleRadioChange;

function openEditStudentScoreModal(name, cls, preselectedModuleId = null) {
    if (!isTeacherAuthValid()) {
        sfxWrong();
        showToast('⛔ Akses Ditolak: Anda belum memasukkan PIN Guru!', '🔒');
        openPinModal();
        return;
    }

    const allRecords = loadRecords();
    const nameMatches = (typeof isNameEquivalent === 'function')
        ? (recName) => isNameEquivalent(recName, name)
        : (recName) => (recName || '').trim().toLowerCase() === (name || '').trim().toLowerCase();
    const classMatches = (typeof isClassEquivalent === 'function')
        ? (recClass) => isClassEquivalent(recClass, cls)
        : (recClass) => (recClass || '').replace(/\s+/g, '').toUpperCase() === (cls || '').replace(/\s+/g, '').toUpperCase();

    const studentRecs = allRecords.filter(r => nameMatches(r.name) && classMatches(r.class));
    const bestByModule = {};
    DELETE_MODULE_CHOICES.forEach(m => {
        const list = studentRecs
            .filter(r => normalizeModuleId(r.moduleId, r.id, r.date) === m.id)
            .sort((x, y) => (Number(y.score) - Number(x.score)) || ((Number(y.timestamp) || 0) - (Number(x.timestamp) || 0)));
        bestByModule[m.id] = list[0] || null;
    });

    const defaultChoice = (preselectedModuleId && DELETE_MODULE_CHOICES.some(m => m.id === preselectedModuleId))
        ? preselectedModuleId
        : DELETE_MODULE_CHOICES[0].id;

    targetEditScoreRecord = { name, cls, bestByModule };

    const elName = document.getElementById('edit-student-name');
    const elInfo = document.getElementById('edit-student-info');
    if (elName) elName.textContent = name;
    if (elInfo) elInfo.textContent = `Kelas: ${cls || '-'}`;

    const container = document.getElementById('edit-module-options-container');
    if (container) {
        container.innerHTML = DELETE_MODULE_CHOICES.map(m => {
            const rec = bestByModule[m.id];
            const checked = defaultChoice === m.id;
            const status = rec
                ? `Saat ini: <strong>${rec.score >= 80 ? 'LULUS KKM' : 'REMEDIAL'}</strong> · ${escapeHtml(rec.date || '-')}`
                : '⏳ <em>Belum ada nilai (akan dibuatkan nilai baru)</em>';
            const pill = rec
                ? `<span class="quiz-score-subpill ${rec.score >= 80 ? 'pass' : 'remedy'}" style="font-size: 0.72rem; padding: 2px 6px;">Skor: ${rec.score}</span>`
                : '';
            return `
            <label data-edit-mod="${m.id}" style="display: flex; align-items: center; gap: 10px; padding: 9px 12px; background: ${checked ? 'rgba(99,102,241,0.12)' : 'rgba(255,255,255,0.03)'}; border: 1px solid ${checked ? 'var(--primary)' : 'rgba(255,255,255,0.1)'}; border-radius: 10px; cursor: pointer;">
                <input type="radio" name="edit-module-choice" value="${m.id}" ${checked ? 'checked' : ''} onchange="onEditModuleRadioChange('${m.id}')">
                <div style="flex: 1;">
                    <div style="font-weight: 800; font-size: 0.88rem; color: var(--text); display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                        <span>${m.label}</span>${pill}
                    </div>
                    <div style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 2px;">${status}</div>
                </div>
            </label>`;
        }).join('');
    }

    const modal = document.getElementById('edit-score-modal');
    if (modal) modal.classList.add('active');
    onEditModuleRadioChange(defaultChoice);
}
window.openEditStudentScoreModal = openEditStudentScoreModal;

function closeEditScoreModal() {
    const modal = document.getElementById('edit-score-modal');
    if (modal) modal.classList.remove('active');
    targetEditScoreRecord = null;
}
window.closeEditScoreModal = closeEditScoreModal;

async function confirmEditStudentScore() {
    if (!isTeacherAuthValid() || !targetEditScoreRecord) return;
    const selectedRadio = document.querySelector('input[name="edit-module-choice"]:checked');
    const scoreInput = document.getElementById('edit-score-input');
    const noteInput = document.getElementById('edit-score-note');

    if (!selectedRadio) {
        showToast('Pilih modul yang ingin diubah nilainya terlebih dahulu!', '⚠️');
        return;
    }

    const rawVal = scoreInput ? scoreInput.value.trim() : '';
    const newScore = Number(rawVal);
    if (rawVal === '' || isNaN(newScore) || newScore < 0 || newScore > 100) {
        showToast('Masukkan nilai valid antara 0 hingga 100!', '⚠️');
        if (scoreInput) scoreInput.focus();
        return;
    }

    const finalScore = Math.round(newScore);
    const modId = selectedRadio.value;
    const modMeta = DELETE_MODULE_CHOICES.find(m => m.id === modId) || { label: modId };
    const { name, cls } = targetEditScoreRecord;
    const noteText = (noteInput && noteInput.value.trim()) ? noteInput.value.trim() : 'Diedit oleh guru melalui Dasbor';

    // 1. Bersihkan tombstone lokal jika ada agar nilai editan tidak tersembunyi
    try {
        const normName = String(name || '').trim().toLowerCase();
        const normCls = String(cls || '').replace(/\s+/g, '').toUpperCase();
        const delKey = `${normName}|${normCls}|${modId}`;
        const delKeyAll = `${normName}|${normCls}|all`;
        const delList = JSON.parse(localStorage.getItem('quizmaster_deleted_records') || '[]');
        if (Array.isArray(delList)) {
            const filteredDel = delList.filter(k => k !== delKey && k !== delKeyAll);
            localStorage.setItem('quizmaster_deleted_records', JSON.stringify(filteredDel));
        }
    } catch (e) { }

    // 2. Ganti record adjustedByTeacher sebelumnya untuk siswa & modul ini di localStorage agar tidak bentrok
    try {
        const nameMatches = (typeof isNameEquivalent === 'function')
            ? (n) => isNameEquivalent(n, name)
            : (n) => String(n || '').trim().toLowerCase() === String(name || '').trim().toLowerCase();
        const classMatches = (typeof isClassEquivalent === 'function')
            ? (c) => isClassEquivalent(c, cls)
            : (c) => String(c || '').replace(/\s+/g, '').toUpperCase() === String(cls || '').replace(/\s+/g, '').toUpperCase();
        let saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        if (Array.isArray(saved)) {
            saved = saved.filter(r => {
                if (!r) return true;
                if (!nameMatches(r.name) || !classMatches(r.class)) return true;
                const rMod = normalizeModuleId(r.moduleId, r.id, r.date);
                return !(rMod === modId && r.adjustedByTeacher);
            });
            if (typeof window !== 'undefined') window.__quizRecordsMemCache = saved;
            safeLocalStorageSet(STORAGE_KEY, JSON.stringify(saved));
        }
    } catch (e) { }

    // 3. Buat record resmi hasil edit guru & simpan ke Lokal + Firebase + Supabase
    const now = new Date();
    const dateStr = `${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()}`;
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} WIB`;
    const totalQ = modId === 'modul_tryout_terpadu' ? 60 : 20;
    const nowMs = Date.now();

    const editedRecord = {
        id: `teacher-edit-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
        moduleId: modId,
        moduleTitle: typeof moduleTitleFor === 'function' ? moduleTitleFor(modId) : modMeta.label,
        name: name,
        class: cls,
        score: finalScore,
        pointsEarned: finalScore,
        totalPoints: 100,
        correct: Math.round((finalScore / 100) * totalQ),
        total: totalQ,
        wrongQuestions: [],
        time: timeStr,
        duration: 'Diedit Guru',
        date: dateStr,
        timestamp: nowMs,
        submittedAt: nowMs,
        tabSwitchCount: 0,
        isCheated: false,
        statusNote: `Diedit guru (${finalScore}): ${noteText}`,
        adjustedByTeacher: true,
        adjustedScore: finalScore,
        adjustmentNote: noteText
    };

    closeEditScoreModal();
    if (typeof saveRecord === 'function') {
        await saveRecord(editedRecord);
    }
    if (typeof renderDashboard === 'function') {
        renderDashboard();
    }
    sfxCorrect();
    showToast(`✅ Nilai ${name} (${modMeta.label}) diubah menjadi ${finalScore} & disinkronkan ke Cloud!`, '✏️');
}
window.confirmEditStudentScore = confirmEditStudentScore;

function openDeleteSingleByIndex(recordIdx) {
    const r = window.currentRenderedRecords ? window.currentRenderedRecords[recordIdx] : null;
    if (!r) return;
    openDeleteStudentModuleModal(r.name || '', r.class || '', r.moduleId || null, r.score || 0);
}
window.openDeleteSingleByIndex = openDeleteSingleByIndex;

function closeDeleteSingleModal() {
    sfxClick();
    targetDeleteRecord = null;
    const modal = document.getElementById('delete-single-modal');
    if (modal) modal.classList.remove('active');
}
window.closeDeleteSingleModal = closeDeleteSingleModal;

async function confirmDeleteSingle() {
    if (!targetDeleteRecord) return;
    // 🔒 SECURITY GUARD: Tolak eksekusi jika pengguna belum terverifikasi PIN Guru
    if (!isTeacherAuthValid()) {
        sfxWrong();
        showToast('⛔ Akses Ditolak: Anda belum memasukkan PIN Guru!', '🔒');
        openPinModal();
        return;
    }

    const selRadio = document.querySelector('input[name="del-module-choice"]:checked');
    const chosenModule = selRadio ? selRadio.value : (targetDeleteRecord.preselectedModule || 'all');
    const target = targetDeleteRecord;
    closeDeleteSingleModal();

    const nameMatches = (typeof isNameEquivalent === 'function')
        ? (recName) => isNameEquivalent(recName, target.name)
        : (recName) => (recName || '').trim().toLowerCase() === target.name.trim().toLowerCase();
    const classMatches = (typeof isClassEquivalent === 'function')
        ? (recClass) => isClassEquivalent(recClass, target.cls)
        : (recClass) => (recClass || '').replace(/\s+/g, '').toUpperCase() === (target.cls || '').replace(/\s+/g, '').toUpperCase();

    // 1. Simpan ke daftar tombstone (quizmaster_deleted_records) agar tidak dibangkitkan lagi dari baseline
    let deletedRecords = [];
    try {
        deletedRecords = JSON.parse(localStorage.getItem('quizmaster_deleted_records') || '[]');
        if (!Array.isArray(deletedRecords)) deletedRecords = [];
    } catch (e) { }

    const normName = target.name.trim().toLowerCase();
    const normCls = (target.cls || '').replace(/\s+/g, '').toUpperCase();

    if (chosenModule === 'all') {
        DELETE_MODULE_CHOICES.forEach(m => deletedRecords.push(`${normName}|${normCls}|${m.id}`));
        deletedRecords.push(`${normName}|${normCls}|all`);
    } else {
        deletedRecords.push(`${normName}|${normCls}|${chosenModule}`);
    }
    deletedRecords = Array.from(new Set(deletedRecords));
    localStorage.setItem('quizmaster_deleted_records', JSON.stringify(deletedRecords));
    // Cap waktu hapus: nilai yang dikirim siswa SETELAH ini (pengerjaan ulang) tidak boleh ikut tersembunyi
    if (typeof markDeletedAt === 'function') markDeletedAt(deletedRecords, Date.now());

    // Sinkronisasi status penghapusan ke Cloud Shared State jika aktif
    if (typeof saveCloudSharedState === 'function') {
        try {
            saveCloudSharedState({ deletedRecords: deletedRecords, deletedAt: (typeof getDeletedAtMap === 'function' ? getDeletedAtMap() : {}) }).catch(() => {});
        } catch (e) { }
    }

    // 2. Hapus dari LocalStorage
    let records = loadRecords();
    records = records.filter(r => {
        if (!nameMatches(r.name) || !classMatches(r.class)) return true;
        const rMod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || 'modul_detektif_fakta');
        if (chosenModule === 'all') return false;
        if (chosenModule === rMod) return false;
        return true;
    });
    if (typeof syncLocalRecordsCache === 'function') {
        syncLocalRecordsCache(records);
    } else {
        if (typeof window !== 'undefined') window.__quizRecordsMemCache = records;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    }

    // 3. Hapus juga dari emergency backup
    try {
        let emergencyList = JSON.parse(localStorage.getItem('quizmaster_emergency_backup_records') || '[]');
        if (Array.isArray(emergencyList)) {
            emergencyList = emergencyList.filter(r => {
                if (!nameMatches(r.name) || !classMatches(r.class)) return true;
                const rMod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || 'modul_detektif_fakta');
                if (chosenModule === 'all') return false;
                if (chosenModule === rMod) return false;
                return true;
            });
            localStorage.setItem('quizmaster_emergency_backup_records', JSON.stringify(emergencyList));
        }
    } catch (e) { }

    // 4. Hapus dari Cloud Supabase Real-Time Database
    if (supabaseClient) {
        try {
            if (chosenModule === 'all') {
                await supabaseClient.from('quiz_results').delete()
                    .eq('student_name', target.name)
                    .eq('student_class', target.cls);
            } else {
                await supabaseClient.from('quiz_results').delete()
                    .eq('student_name', target.name)
                    .eq('student_class', target.cls)
                    .eq('wrong_questions->>moduleId', chosenModule);
                if (chosenModule === 'modul_detektif_fakta') {
                    // Baris lama (sebelum ada penanda modul) dianggap milik Detektif Fakta
                    await supabaseClient.from('quiz_results').delete()
                        .eq('student_name', target.name)
                        .eq('student_class', target.cls)
                        .is('wrong_questions->>moduleId', null);
                }
            }
        } catch (e) {
            console.warn('Supabase delete error:', e);
        }
    }

    // 5. REST API fallback ke Supabase
    try {
        const cfg = (typeof getSupabaseConfig === 'function') ? getSupabaseConfig() : null;
        if (cfg && cfg.url && cfg.key) {
            let deleteUrl = `${cfg.url.replace(/\/$/, '')}/rest/v1/${cfg.table || 'quiz_results'}?student_name=eq.${encodeURIComponent(target.name)}&student_class=eq.${encodeURIComponent(target.cls)}`;
            const restHeaders = {
                'apikey': cfg.key,
                'Authorization': 'Bearer ' + cfg.key,
                'Content-Type': 'application/json'
            };
            if (chosenModule !== 'all') {
                await fetch(deleteUrl + `&wrong_questions->>moduleId=eq.${encodeURIComponent(chosenModule)}`, { method: 'DELETE', headers: restHeaders });
                if (chosenModule === 'modul_detektif_fakta') {
                    await fetch(deleteUrl + `&wrong_questions->>moduleId=is.null`, { method: 'DELETE', headers: restHeaders });
                }
            } else {
                await fetch(deleteUrl, { method: 'DELETE', headers: restHeaders });
            }
        }
    } catch (e) { }

    // 6. Hapus dari MySQL Server Lokal (opsional jika aktif)
    try {
        await fetch('/api/scores', {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                'x-admin-token': sessionStorage.getItem('quizmaster_teacher_auth_token') || 'authenticated'
            },
            body: JSON.stringify({
                name: target.name,
                class: target.cls,
                moduleId: chosenModule
            })
        });
    } catch (e) { }

    // 7. Hapus dari Firebase Realtime Database & Firestore (Mencegah Zombie Record)
    if (typeof deleteFirebaseRecord === 'function') {
        try {
            await deleteFirebaseRecord(target.name, target.cls, chosenModule);
        } catch (e) {
            console.warn('Firebase delete error:', e);
        }
    }

    sfxWrong();
    renderDashboard();

    const modLabels = { 'all': 'Semua Modul Kuis & Tryout' };
    DELETE_MODULE_CHOICES.forEach(m => { modLabels[m.id] = m.label.replace(/^\S+\s/, ''); });
    showToast(`Nilai ${modLabels[chosenModule] || 'modul'} untuk "${target.name}" berhasil dihapus!`, '🗑️');
}
window.confirmDeleteSingle = confirmDeleteSingle;

async function confirmClearData() {
    // 🔒 SECURITY GUARD: Tolak eksekusi jika pengguna belum terverifikasi PIN Guru
    if (!isTeacherAuthValid()) {
        sfxWrong();
        showToast('⛔ Akses Ditolak: Anda belum memasukkan PIN Guru!', '🔒');
        openPinModal();
        return;
    }

    closeDeleteModal();
    localStorage.setItem('quizmaster_deleted_records', JSON.stringify(['__ALL__']));
    if (typeof markDeletedAt === 'function') markDeletedAt(['__ALL__'], Date.now());
    if (typeof syncLocalRecordsCache === 'function') {
        syncLocalRecordsCache([], { clearAll: true });
    } else {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem('quizmaster_emergency_backup_records');
        if (typeof window !== 'undefined') window.__quizRecordsMemCache = [];
    }

    // 1. Hapus dari Cloud Supabase (jangan hapus __SYSTEM_CONFIG__ maupun __MODULE_DATA__!)
    if (supabaseClient) {
        try {
            await supabaseClient.from('quiz_results').delete()
                .neq('student_class', '__SYSTEM_CONFIG__')
                .neq('student_class', '__MODULE_DATA__');
        } catch (e) { }
    }

    // 2. Hapus dari MySQL Lokal
    try {
        await fetch('/api/scores', {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                'x-admin-token': sessionStorage.getItem('quizmaster_teacher_auth_token') || 'authenticated'
            }
        });
    } catch (e) { }

    // 3. Hapus dari Firebase Realtime Database & Firestore
    if (typeof deleteAllFirebaseRecords === 'function') {
        try {
            await deleteAllFirebaseRecords();
        } catch (e) {
            console.warn('Firebase clear all error:', e);
        }
    }

    sfxWrong();
    renderDashboard();
    showToast('Semua data rekap siswa berhasil dihapus!', '🗑️');
}
window.confirmClearData = confirmClearData;

// ============================================================
//  🕒 KONTROL AKSES & JADWAL GURU MATA PELAJARAN: MUHAMMAD HAFIDH PUTRA ROSHADI, S.Pd.
// ============================================================
const SUBMISSION_POLICY_KEY = 'quizmaster_submission_policy';

function loadSubmissionPolicy() {
    try {
        const p = localStorage.getItem(SUBMISSION_POLICY_KEY);
        if (p) return p;
    } catch (e) { }
    return 'single_only'; // Default: 'single_only' (Integritas Ujian: 1 Kali Pengerjaan)
}
window.loadSubmissionPolicy = loadSubmissionPolicy;

function saveSubmissionPolicySetting() {
    const sel = document.getElementById('setting-submission-policy');
    if (!sel) return;
    const val = sel.value;
    localStorage.setItem(SUBMISSION_POLICY_KEY, val);
    const msg = document.getElementById('policy-saved-msg');
    if (msg) {
        msg.style.display = 'inline';
        setTimeout(() => { if (msg) msg.style.display = 'none'; }, 2500);
    }
    const labelMap = {
        'single_only': '1️⃣ Batas Respon: Hanya 1 Kali Pengerjaan (Tolak Duplikat)',
        'allow_twice_highest': '✌️ Batas Respon: Dapat Dikumpulkan 2 Kali (Ambil Nilai Tertinggi)',
        'allow_remedy': '⭐ Batas Respon: Boleh Remedi (Simpan Nilai Tertinggi)',
        'allow_multiple': '♾️ Batas Respon: Bebas Mencoba (Catat Semua Respon)'
    };
    showToast(labelMap[val] || 'Pengaturan respon siswa tersimpan!', '🔄');
}
window.saveSubmissionPolicySetting = saveSubmissionPolicySetting;

// 🔁 Penanda status remedial untuk rekap guru: 'tuntas' | 'belum' | 'perlu' | 'none'
function getRemedialMeta(r) {
    if (!r || r.isCheated) return { state: 'none', label: '', short: '' };
    const score = Number(r.score) || 0;
    const orig = (r.originalScore !== null && r.originalScore !== undefined) ? r.originalScore : '-';
    const attempt = (r.remedialScore !== null && r.remedialScore !== undefined) ? r.remedialScore : score;
    if (r.adjustedByTeacher) {
        return { state: 'tuntas', label: '🔁 Sudah Remedial · Tuntas (Disesuaikan Guru)', short: 'Remedial: Tuntas (Disesuaikan Guru)', title: r.adjustmentNote || 'Nilai disesuaikan guru' };
    }
    if (r.isRemedial) {
        const attemptDisplay = (attempt !== '-' && attempt !== undefined) ? `${attempt}` : `${score}`;
        return score >= 80
            ? { state: 'tuntas', label: `🔁 Sudah Remedial · Tuntas (${orig}➔${attemptDisplay}➔${score})`, short: `Remedial: Tuntas (${orig}➔${attemptDisplay}➔${score})`, title: `Mengikuti remedial. Nilai awal ${orig}, capaian remedial ${attemptDisplay}, nilai akhir resmi disesuaikan batas KKM ${score}` }
            : { state: 'belum', label: `🔁 Sudah Remedial · Belum Tuntas (${orig}➔${attemptDisplay})`, short: `Remedial: Belum Tuntas (${orig}➔${attemptDisplay})`, title: `Mengikuti remedial. Nilai awal ${orig}, capaian remedial ${attemptDisplay}; nilai tertinggi ${score} dipakai` };
    }
    if (score < 80) return { state: 'perlu', label: '⚠️ Perlu Remedial (belum remedial)', short: 'Belum Remedial', title: 'Nilai di bawah KKM 80 dan belum mengikuti remedial' };
    return { state: 'none', label: '', short: 'Tidak Remedial', title: 'Lulus tanpa remedial' };
}
window.getRemedialMeta = getRemedialMeta;

// 🔁 KONTROL ON/OFF MODE REMEDIAL
const REMEDIAL_SETTING_KEY = 'quizmaster_remedial_enabled';

// Nilai mentah saklar Remedial (tanpa pengaruh Mode Susulan) - dipakai untuk menampilkan pilihan di dasbor guru
function loadRemedialSettingRaw() {
    try {
        const v = localStorage.getItem(REMEDIAL_SETTING_KEY);
        if (v === 'enabled' || v === 'true') return true;
        if (v === 'disabled' || v === 'false') return false;
    } catch (e) { }
    return false; // Default: Terkunci selama ujian, hanya aktif jika dibuka oleh Guru
}
window.loadRemedialSettingRaw = loadRemedialSettingRaw;

// 🕒 MODE SUSULAN: dibuka guru untuk siswa yang belum mengerjakan / belum remedial.
// Selama aktif, remedial otomatis terbuka dan SEMUA nilai susulan dipatok maksimal 80 (SUSULAN_MAX_SCORE).
const SUSULAN_SETTING_KEY = 'quizmaster_susulan_mode';
const SUSULAN_MAX_SCORE = 80;
window.SUSULAN_MAX_SCORE = SUSULAN_MAX_SCORE;

function loadSusulanSetting() {
    try {
        const v = localStorage.getItem(SUSULAN_SETTING_KEY);
        return v === 'enabled' || v === 'true';
    } catch (e) { }
    return false;
}
window.loadSusulanSetting = loadSusulanSetting;

function saveSusulanSetting() {
    const sel = document.getElementById('setting-susulan-toggle');
    if (!sel) return;
    const val = sel.value;
    try { localStorage.setItem(SUSULAN_SETTING_KEY, val); } catch (e) { }
    const msg = document.getElementById('susulan-toggle-saved-msg');
    if (msg) {
        msg.style.display = 'inline';
        setTimeout(() => { if (msg) msg.style.display = 'none'; }, 2500);
    }
    if (typeof sfxCorrect === 'function') sfxCorrect();
    showToast(val === 'enabled'
        ? 'Mode Susulan: DIAKTIFKAN 🟢 (belum mengerjakan & belum remedial boleh masuk, nilai maksimal 80)'
        : 'Mode Susulan: DINONAKTIFKAN 🔴',
        val === 'enabled' ? '✅' : 'ℹ️'
    );
    if (typeof saveCloudSharedState === 'function') {
        saveCloudSharedState({ susulanEnabled: val === 'enabled' });
    }
}
window.saveSusulanSetting = saveSusulanSetting;

function initSusulanSettingUi() {
    const sel = document.getElementById('setting-susulan-toggle');
    if (sel) sel.value = loadSusulanSetting() ? 'enabled' : 'disabled';
}
window.initSusulanSettingUi = initSusulanSettingUi;

// Remedial dianggap terbuka bila saklar Remedial aktif ATAU Mode Susulan aktif
function loadRemedialSetting() {
    return loadRemedialSettingRaw() || loadSusulanSetting();
}
window.loadRemedialSetting = loadRemedialSetting;

function saveRemedialSetting() {
    const sel = document.getElementById('setting-remedial-toggle');
    if (!sel) return;
    const val = sel.value;
    localStorage.setItem(REMEDIAL_SETTING_KEY, val);
    const msg = document.getElementById('remedial-toggle-saved-msg');
    if (msg) {
        msg.style.display = 'inline';
        setTimeout(() => { if (msg) msg.style.display = 'none'; }, 2500);
    }
    if (typeof sfxCorrect === 'function') sfxCorrect();
    showToast(val === 'enabled'
        ? 'Mode Remedial Cerdas: DIAKTIFKAN 🟢 (Siswa dapat mengulang butir salah)'
        : 'Mode Remedial Cerdas: DINONAKTIFKAN 🔴 (Fitur remedial disembunyikan)',
        val === 'enabled' ? '✅' : 'ℹ️'
    );

    // ☁️ Sinkronkan status Mode Remedial ke Cloud Supabase agar berlaku di semua HP / Laptop
    if (typeof saveCloudSharedState === 'function') {
        saveCloudSharedState({ remedialEnabled: val === 'enabled' });
    }
}
window.saveRemedialSetting = saveRemedialSetting;

function initRemedialSettingUi() {
    const sel = document.getElementById('setting-remedial-toggle');
    if (sel) {
        sel.value = loadRemedialSettingRaw() ? 'enabled' : 'disabled';
    }
    initSusulanSettingUi();
}
window.initRemedialSettingUi = initRemedialSettingUi;

// 🖥️ KONTROL PENGATURAN KUNCI LAYAR PENUH (FULLSCREEN LOCKDOWN)
const FULLSCREEN_SETTING_KEY = 'quizmaster_fullscreen_mode';

function loadFullscreenSetting() {
    try {
        const v = localStorage.getItem(FULLSCREEN_SETTING_KEY);
        if (v === 'opsional') return 'opsional';
    } catch (e) { }
    return 'wajib'; // Default: Wajib Fullscreen Lockdown
}
window.loadFullscreenSetting = loadFullscreenSetting;

function isEnforcedFullscreen() {
    return loadFullscreenSetting() === 'wajib';
}
window.isEnforcedFullscreen = isEnforcedFullscreen;

function saveFullscreenSetting() {
    const sel = document.getElementById('setting-fullscreen-mode');
    if (!sel) return;
    const val = sel.value;
    localStorage.setItem(FULLSCREEN_SETTING_KEY, val);
    const msg = document.getElementById('fullscreen-saved-msg');
    if (msg) {
        msg.style.display = 'inline';
        setTimeout(() => { if (msg) msg.style.display = 'none'; }, 2500);
    }
    if (typeof sfxCorrect === 'function') sfxCorrect();
    showToast(val === 'wajib'
        ? 'Kunci Layar Penuh: DIWAJIBKAN 🟢 (Enforced Fullscreen Lockdown Aktif)'
        : 'Kunci Layar Penuh: BEBAS / LATIHAN ⚪ (Siswa boleh tanpa fullscreen)',
        val === 'wajib' ? '🖥️' : 'ℹ️'
    );

    // ☁️ Sinkronkan status Kunci Layar Penuh ke Cloud Supabase agar berlaku di seluruh perangkat
    if (typeof saveCloudSharedState === 'function') {
        saveCloudSharedState({ fullscreenMode: val });
    }
}
window.saveFullscreenSetting = saveFullscreenSetting;

function initFullscreenSettingUi() {
    const sel = document.getElementById('setting-fullscreen-mode');
    if (sel) {
        sel.value = loadFullscreenSetting();
    }
}
window.initFullscreenSettingUi = initFullscreenSettingUi;

// 📋 KONTROL PUBLIKASI RAPOR & KUNCI PEMBAHASAN SOAL SISWA
const REVIEW_RELEASE_SETTING_KEY = 'quizmaster_review_release_mode';

function loadReviewReleaseSetting() {
    try {
        const v = localStorage.getItem(REVIEW_RELEASE_SETTING_KEY);
        if (v) return v;
    } catch (e) { }
    return 'locked'; // Default: Ditunda demi keamanan & integritas ujian bersama
}
window.loadReviewReleaseSetting = loadReviewReleaseSetting;

function isReviewPostponed() {
    return loadReviewReleaseSetting() === 'locked';
}
window.isReviewPostponed = isReviewPostponed;

function saveReviewReleaseSetting() {
    const sel = document.getElementById('setting-review-release-mode');
    if (!sel) return;
    const val = sel.value;
    localStorage.setItem(REVIEW_RELEASE_SETTING_KEY, val);
    const msg = document.getElementById('review-release-saved-msg');
    if (msg) {
        msg.style.display = 'inline';
        setTimeout(() => { if (msg) msg.style.display = 'none'; }, 2500);
    }
    if (typeof sfxCorrect === 'function') sfxCorrect();
    showToast(val === 'locked'
        ? 'Rapor & Kunci Pembahasan: DITUNDA 🔒 (Kunci dirahasiakan sampai seluruh ujian selesai)'
        : 'Rapor & Kunci Pembahasan: DIBUKA 🟢 (Siswa bebas melihat analisis butir soal)',
        val === 'locked' ? '🔒' : '📋'
    );

    // ☁️ Sinkronkan ke Cloud Supabase Shared State
    if (typeof saveCloudSharedState === 'function') {
        saveCloudSharedState({ reviewReleaseMode: val });
    }
}
window.saveReviewReleaseSetting = saveReviewReleaseSetting;

function initReviewReleaseSettingUi() {
    const sel = document.getElementById('setting-review-release-mode');
    if (sel) {
        sel.value = loadReviewReleaseSetting();
    }
}
window.initReviewReleaseSettingUi = initReviewReleaseSettingUi;

// 🧪 KONTROL VISIBILITAS KELAS & AKUN SISWA DEMO
const DEMO_VISIBILITY_STORAGE_KEY = 'quizmaster_demo_accounts_visibility';

function loadDemoVisibilitySetting() {
    try {
        if (typeof window !== 'undefined' && window.location) {
            if (window.location.search && window.location.search.includes('demo=1')) return 'show';
            if (window.location.hash && window.location.hash.toLowerCase().includes('demo')) return 'show';
        }
        const v = localStorage.getItem(DEMO_VISIBILITY_STORAGE_KEY);
        if (v === 'show') return 'show';
    } catch (e) { }
    return 'hide'; // Default: disembunyikan agar siswa hanya melihat kelas resmi X E 1 - X E 6
}
window.loadDemoVisibilitySetting = loadDemoVisibilitySetting;

function isDemoAccountsVisible() {
    return loadDemoVisibilitySetting() === 'show';
}
window.isDemoAccountsVisible = isDemoAccountsVisible;

function applyDemoVisibilitySetting(mode = null) {
    const val = mode || loadDemoVisibilitySetting();
    const isVisible = (val === 'show');
    const demoOptgroup = document.getElementById('optgroup-demo-class');
    const classSelect = document.getElementById('input-class');

    if (demoOptgroup) {
        demoOptgroup.style.display = isVisible ? '' : 'none';
        demoOptgroup.disabled = !isVisible;
    }

    // Jika disembunyikan dan saat ini terpilih KELAS DEMO, reset pilihan kelas siswa
    if (!isVisible && classSelect && classSelect.value === 'KELAS DEMO') {
        classSelect.value = '';
        if (typeof onHomeClassChanged === 'function') {
            onHomeClassChanged();
        }
    }

    const settingSel = document.getElementById('setting-demo-visibility');
    if (settingSel) {
        settingSel.value = val;
    }
}
window.applyDemoVisibilitySetting = applyDemoVisibilitySetting;

function saveDemoVisibilitySetting(val, broadcast = true) {
    const settingVal = val || 'hide';
    try {
        localStorage.setItem(DEMO_VISIBILITY_STORAGE_KEY, settingVal);
    } catch (e) { }

    applyDemoVisibilitySetting(settingVal);

    const msg = document.getElementById('demo-visibility-saved-msg');
    if (msg) {
        msg.style.display = 'inline';
        setTimeout(() => { if (msg) msg.style.display = 'none'; }, 2500);
    }
    if (typeof sfxCorrect === 'function') sfxCorrect();

    if (broadcast && typeof saveCloudSharedState === 'function') {
        saveCloudSharedState({ demoVisibility: settingVal });
    }

    if (typeof showToast === 'function') {
        showToast(
            settingVal === 'show'
                ? '👁️ Akun & Kelas Demo DITAMPILKAN di menu siswa untuk pengujian Guru.'
                : '🙈 Akun & Kelas Demo BERHASIL DISEMBUNYIKAN dari menu siswa agar tidak membingungkan.',
            settingVal === 'show' ? 'ℹ️' : '🔒'
        );
    }
}
window.saveDemoVisibilitySetting = saveDemoVisibilitySetting;

function toggleDemoModeFromHome() {
    if (typeof sfxClick === 'function') sfxClick();
    const current = (typeof loadDemoVisibilitySetting === 'function') ? loadDemoVisibilitySetting() : 'hide';
    const nextVal = (current === 'show') ? 'hide' : 'show';
    saveDemoVisibilitySetting(nextVal);
    const classSelect = document.getElementById('input-class');
    if (classSelect && nextVal === 'show') {
        classSelect.value = 'KELAS DEMO';
        if (typeof onHomeClassChanged === 'function') onHomeClassChanged();
    }
}
window.toggleDemoModeFromHome = toggleDemoModeFromHome;

function initDemoVisibilitySettingUi() {
    const sel = document.getElementById('setting-demo-visibility');
    if (sel) {
        sel.value = loadDemoVisibilitySetting();
    }
    applyDemoVisibilitySetting(loadDemoVisibilitySetting());
}
window.initDemoVisibilitySettingUi = initDemoVisibilitySettingUi;

// 🛡️ KONTROL ANTI-CHEAT AKUN DEMO (DEFAULT AKTIF PENUH UNTUK PENGUJIAN GURU)
const DEMO_ANTICHEAT_KEY = 'quizmaster_demo_anticheat';

function loadDemoAntiCheatSetting() {
    try {
        const val = localStorage.getItem(DEMO_ANTICHEAT_KEY);
        return (val === 'bypass') ? 'bypass' : 'enabled';
    } catch (e) {
        return 'enabled';
    }
}
window.loadDemoAntiCheatSetting = loadDemoAntiCheatSetting;

function saveDemoAntiCheatSetting(val = null, broadcast = true) {
    const sel = document.getElementById('setting-demo-anticheat');
    const settingVal = val || (sel ? sel.value : 'enabled');
    const normalized = (settingVal === 'bypass') ? 'bypass' : 'enabled';
    try {
        localStorage.setItem(DEMO_ANTICHEAT_KEY, normalized);
    } catch (e) { }
    if (sel) sel.value = normalized;
    const msg = document.getElementById('demo-anticheat-saved-msg');
    if (msg) {
        msg.style.display = 'inline';
        setTimeout(() => { if (msg) msg.style.display = 'none'; }, 2500);
    }
    if (typeof sfxCorrect === 'function') sfxCorrect();
    if (broadcast && typeof saveCloudSharedState === 'function') {
        saveCloudSharedState({ demoAntiCheat: normalized });
    }
    if (typeof showToast === 'function') {
        showToast(
            normalized === 'enabled'
                ? '🛡️ Anti-cheat AKTIF PENUH di Akun Demo untuk pengujian nyata!'
                : '🧪 Anti-cheat dinonaktifkan khusus Akun Demo (Mode QA Cepat).',
            normalized === 'enabled' ? '🛡️' : '🧪'
        );
    }
}
window.saveDemoAntiCheatSetting = saveDemoAntiCheatSetting;

function initDemoAntiCheatSettingUi() {
    const sel = document.getElementById('setting-demo-anticheat');
    if (sel) sel.value = loadDemoAntiCheatSetting();
}
window.initDemoAntiCheatSettingUi = initDemoAntiCheatSettingUi;

// 🔐 ANTREAN PERSETUJUAN GURU UNTUK LANJUT KUIS (SISWA TERKUNCI ANTI-CHEAT)
function _buildApprovalKeySafe(name, cls, modId) {
    if (typeof getCheatApprovalKey === 'function') return getCheatApprovalKey(name, cls, modId);
    const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(modId) : (modId || 'modul_detektif_fakta');
    return `${mod}::${String(cls || '-').replace(/\s+/g, ' ').trim().toUpperCase()}::${String(name || '-').replace(/\s+/g, ' ').trim().toUpperCase()}`;
}

function getPendingCheatApprovalItems() {
    const locks = (typeof loadLocalCheatLocks === 'function') ? loadLocalCheatLocks() : (() => {
        try { return JSON.parse(localStorage.getItem('quizmaster_cloud_cheat_locks') || '{}') || {}; } catch (e) { return {}; }
    })();
    const approvals = (typeof loadLocalTeacherApprovals === 'function') ? loadLocalTeacherApprovals() : (() => {
        try { return JSON.parse(localStorage.getItem('quizmaster_cloud_teacher_approvals') || '{}') || {}; } catch (e) { return {}; }
    })();

    const itemsMap = new Map();
    Object.keys(locks).forEach(k => {
        const lk = locks[k];
        if (!lk || lk.status !== 'pending') return;
        const ap = approvals[k];
        if (lk.lockId && ap) {
            if (ap.approvedLockId === lk.lockId || ap.rejectedLockId === lk.lockId) return;
            itemsMap.set(k, lk);
            return;
        }
        const lockTs = Number(lk.lockedAt) || 0;
        const apTs = ap ? Math.max(Number(ap.approvedAt) || 0, Number(ap.rejectedAt) || 0, Number(ap.approvedForLockedAt) || 0, Number(ap.rejectedForLockedAt) || 0) : 0;
        if (ap && apTs >= lockTs) return;
        itemsMap.set(k, lk);
    });

    // Sertakan juga siswa dengan status diskualifikasi terbaru yang belum mendapat persetujuan setelahnya
    try {
        const records = typeof loadRecords === 'function' ? loadRecords() : [];
        records.forEach(r => {
            if (!r || !r.isCheated) return;
            const modId = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || 'modul_detektif_fakta');
            const k = _buildApprovalKeySafe(r.name, r.class, modId);
            if (itemsMap.has(k)) return;
            const ap = approvals[k];
            const recProof = String(r.submissionProofId || r.id || '');
            if (ap && recProof && Array.isArray(ap.clearedProofIds) && ap.clearedProofIds.includes(recProof)) return;
            const recTs = Number(r.timestamp || r.submittedAt) || 0;
            const apTs = ap ? Math.max(Number(ap.approvedAt) || 0, Number(ap.rejectedAt) || 0, Number(ap.approvedForLockedAt) || 0, Number(ap.rejectedForLockedAt) || 0) : 0;
            if (ap && recTs > 0 && apTs >= recTs) return;
            itemsMap.set(k, {
                key: k,
                name: r.name,
                class: r.class || '-',
                moduleId: modId,
                moduleTitle: r.moduleTitle || modId,
                reason: r.cheatReason || r.statusNote || 'Diskualifikasi Anti-Cheat',
                strikes: Math.max(3, Number(r.tabSwitchCount) || 3),
                disqualified: true,
                status: 'pending',
                lockedAt: recTs || Date.now()
            });
        });
    } catch (e) { }

    return Array.from(itemsMap.values()).sort((a, b) => (Number(b.lockedAt) || 0) - (Number(a.lockedAt) || 0));
}
window.getPendingCheatApprovalItems = getPendingCheatApprovalItems;

function renderTeacherApprovalQueue() {
    const listEl = document.getElementById('teacher-approval-queue-list');
    const badgeEl = document.getElementById('approval-queue-count-badge');
    if (!listEl) return;

    const pending = getPendingCheatApprovalItems();
    if (badgeEl) {
        badgeEl.textContent = `${pending.length} Menunggu`;
        badgeEl.style.background = pending.length > 0 ? 'rgba(244,63,94,0.18)' : 'rgba(16,185,129,0.14)';
        badgeEl.style.color = pending.length > 0 ? '#fb7185' : '#34d399';
        badgeEl.style.borderColor = pending.length > 0 ? 'rgba(244,63,94,0.45)' : 'rgba(16,185,129,0.35)';
    }

    if (pending.length === 0) {
        listEl.innerHTML = '<div style="font-size: 0.82rem; color: var(--text-muted); padding: 6px 2px;">🛡️ Tidak ada siswa yang sedang terkunci menunggu persetujuan.</div>';
        return;
    }

    listEl.innerHTML = pending.map(item => {
        const timeStr = item.lockedAt ? new Date(item.lockedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB' : '-';
        const safeKey = encodeURIComponent(item.key);
        const safeName = encodeURIComponent(item.name || '');
        const safeClass = encodeURIComponent(item.class || '');
        const safeMod = encodeURIComponent(item.moduleId || '');
        return `
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 10px 14px; border-radius: 12px; background: rgba(244,63,94,0.08); border: 1px solid rgba(244,63,94,0.35);">
                <div style="flex: 1; min-width: 220px;">
                    <div style="font-weight: 800; color: var(--text); font-size: 0.9rem;">
                        🔒 ${escapeHtml(item.name)} <span style="color: var(--accent); font-family: var(--font-mono);">(${escapeHtml(item.class)})</span>
                    </div>
                    <div style="font-size: 0.78rem; color: #fda4af; margin-top: 2px;">
                        ${escapeHtml(item.reason)} · <strong>${escapeHtml(item.moduleTitle || item.moduleId)}</strong> · ${escapeHtml(timeStr)}
                    </div>
                </div>
                <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                    <button type="button" class="btn btn-primary" style="padding: 6px 14px; font-size: 0.78rem; font-weight: 800; background: linear-gradient(135deg, #059669, #10b981); border: none;" onclick="approveStudentContinueQuiz(decodeURIComponent('${safeKey}'), decodeURIComponent('${safeName}'), decodeURIComponent('${safeClass}'), decodeURIComponent('${safeMod}'))">
                        ✅ Setujui Lanjut Kuis
                    </button>
                    <button type="button" class="btn btn-secondary" style="padding: 6px 12px; font-size: 0.78rem; font-weight: 700; color: #fb7185; border-color: rgba(244,63,94,0.4);" onclick="rejectStudentContinueQuiz(decodeURIComponent('${safeKey}'), decodeURIComponent('${safeName}'), decodeURIComponent('${safeClass}'), decodeURIComponent('${safeMod}'))">
                        ❌ Tolak
                    </button>
                </div>
            </div>
        `;
    }).join('');
}
window.renderTeacherApprovalQueue = renderTeacherApprovalQueue;

async function approveStudentContinueQuiz(approvalKey, sName, sClass, modId) {
    if (typeof isTeacherAuthValid === 'function' && !isTeacherAuthValid()) {
        if (typeof showToast === 'function') showToast('🔒 Otoritas ditolak. Silakan login PIN Guru terlebih dahulu.', '🔒');
        return;
    }
    const key = approvalKey || _buildApprovalKeySafe(sName, sClass, modId);
    const nowTs = Date.now();
    const cleanMod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(modId) : modId;
    const matchFn = (r) => {
        if (!r || !r.isCheated) return false;
        const nOk = (typeof isNameEquivalent === 'function') ? isNameEquivalent(r.name, sName) : (String(r.name || '').trim().toLowerCase() === String(sName || '').trim().toLowerCase());
        const cOk = (typeof isClassEquivalent === 'function') ? isClassEquivalent(r.class, sClass) : (String(r.class || '').replace(/\s+/g, '').toUpperCase() === String(sClass || '').replace(/\s+/g, '').toUpperCase());
        const rMod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || 'modul_detektif_fakta');
        return nOk && cOk && rMod === cleanMod;
    };
    const existingLocks = (typeof loadLocalCheatLocks === 'function') ? loadLocalCheatLocks() : {};
    const prevLock = existingLocks[key] || {};
    const prevLockTs = Number(prevLock.lockedAt) || 0;
    const prevLockId = prevLock.lockId ? String(prevLock.lockId) : '';
    let latestCheatRecTs = 0;
    const clearedProofIds = [];
    try {
        (loadRecords() || []).forEach(r => {
            if (matchFn(r)) {
                latestCheatRecTs = Math.max(latestCheatRecTs, Number(r.timestamp || r.submittedAt) || 0);
                const p = r.submissionProofId || r.id;
                if (p) clearedProofIds.push(String(p));
            }
        });
    } catch (e) { }
    const targetLockTs = Math.max(prevLockTs, latestCheatRecTs);
    // Hanya tambah offset +1 pada mode legacy tanpa lockId; dengan lockId pencocokan eksak tidak memicu cheat immunity bila jam mundur
    const effectiveTs = (!prevLockId && targetLockTs > 0) ? Math.max(nowTs, targetLockTs + 1) : nowTs;

    const existingAp = (typeof loadLocalTeacherApprovals === 'function') ? (loadLocalTeacherApprovals()[key] || {}) : {};
    const mergedClearedProofs = Array.from(new Set([...(Array.isArray(existingAp.clearedProofIds) ? existingAp.clearedProofIds : []), ...clearedProofIds]));

    const approvalPayload = {
        key,
        name: sName,
        class: sClass,
        moduleId: modId,
        status: 'approved',
        approvedAt: effectiveTs,
        approvedForLockedAt: targetLockTs,
        ...(prevLockId ? { approvedLockId: prevLockId } : {}),
        ...(mergedClearedProofs.length > 0 ? { clearedProofIds: mergedClearedProofs } : {}),
        clearedCheatAt: effectiveTs
    };
    const resolvedLock = {
        key,
        ...(prevLockId ? { lockId: prevLockId } : {}),
        name: sName,
        class: sClass,
        moduleId: modId,
        status: 'approved',
        resolvedAt: effectiveTs
    };

    try {
        existingLocks[key] = { ...prevLock, ...resolvedLock };
        localStorage.setItem('quizmaster_cloud_cheat_locks', JSON.stringify(existingLocks));

        const approvals = (typeof loadLocalTeacherApprovals === 'function') ? loadLocalTeacherApprovals() : {};
        approvals[key] = approvalPayload;
        localStorage.setItem('quizmaster_cloud_teacher_approvals', JSON.stringify(approvals));
    } catch (e) { }

    // Hapus catatan skor 0 diskualifikasi agar siswa tidak terblokir batas pengerjaan
    try {
        const updated = loadRecords().filter(r => !matchFn(r));
        if (typeof syncLocalRecordsCache === 'function') {
            syncLocalRecordsCache(updated);
        } else {
            if (typeof window !== 'undefined') window.__quizRecordsMemCache = updated;
            localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        }
        // Bersihkan juga catatan diskualifikasi tertunda di antrean outbox & cadangan darurat
        try {
            const pendKey = (typeof PENDING_SYNC_KEY !== 'undefined') ? PENDING_SYNC_KEY : 'quizmaster_pending_sync_records_v1';
            const pendRaw = JSON.parse(localStorage.getItem(pendKey) || '[]');
            if (Array.isArray(pendRaw)) {
                const pendFiltered = pendRaw.filter(it => !(it && it.record && matchFn(it.record)));
                if (pendFiltered.length !== pendRaw.length) {
                    localStorage.setItem(pendKey, JSON.stringify(pendFiltered));
                }
            }
            const emergRaw = JSON.parse(localStorage.getItem('quizmaster_emergency_backup_records') || '[]');
            if (Array.isArray(emergRaw)) {
                const emergFiltered = emergRaw.filter(r => !matchFn(r));
                if (emergFiltered.length !== emergRaw.length) {
                    localStorage.setItem('quizmaster_emergency_backup_records', JSON.stringify(emergFiltered));
                }
            }
        } catch (e) { }
    } catch (e) { }

    if (typeof saveCloudSharedState === 'function') {
        try {
            await saveCloudSharedState({
                teacherApprovals: { [key]: approvalPayload },
                cheatLockRequests: { [key]: resolvedLock }
            });
        } catch (e) { }
    }

    if (typeof sfxCorrect === 'function') sfxCorrect();
    renderTeacherApprovalQueue();
    renderDashboard();
    if (typeof showToast === 'function') {
        showToast(`✅ Disetujui! ${sName} (${sClass}) kini dapat melanjutkan kuis.`, '🔓');
    }
}
window.approveStudentContinueQuiz = approveStudentContinueQuiz;

async function rejectStudentContinueQuiz(approvalKey, sName, sClass, modId) {
    if (typeof isTeacherAuthValid === 'function' && !isTeacherAuthValid()) {
        if (typeof showToast === 'function') showToast('🔒 Otoritas ditolak. Silakan login PIN Guru terlebih dahulu.', '🔒');
        return;
    }
    const key = approvalKey || _buildApprovalKeySafe(sName, sClass, modId);
    const nowTs = Date.now();
    const locks = (typeof loadLocalCheatLocks === 'function') ? loadLocalCheatLocks() : {};
    const prevLock = locks[key] || {};
    const prevLockTs = Number(prevLock.lockedAt) || 0;
    const prevLockId = prevLock.lockId ? String(prevLock.lockId) : '';
    const effectiveTs = (!prevLockId && prevLockTs > 0) ? Math.max(nowTs, prevLockTs + 1) : nowTs;
    const rejectionPayload = {
        key,
        name: sName,
        class: sClass,
        moduleId: modId,
        status: 'rejected',
        rejectedAt: effectiveTs,
        rejectedForLockedAt: prevLockTs,
        ...(prevLockId ? { rejectedLockId: prevLockId } : {})
    };
    const resolvedLock = {
        key,
        ...(prevLockId ? { lockId: prevLockId } : {}),
        name: sName,
        class: sClass,
        moduleId: modId,
        status: 'rejected',
        resolvedAt: effectiveTs
    };

    try {
        locks[key] = { ...prevLock, ...resolvedLock };
        localStorage.setItem('quizmaster_cloud_cheat_locks', JSON.stringify(locks));

        const approvals = (typeof loadLocalTeacherApprovals === 'function') ? loadLocalTeacherApprovals() : {};
        approvals[key] = rejectionPayload;
        localStorage.setItem('quizmaster_cloud_teacher_approvals', JSON.stringify(approvals));
    } catch (e) { }

    if (typeof saveCloudSharedState === 'function') {
        try {
            await saveCloudSharedState({
                teacherApprovals: { [key]: rejectionPayload },
                cheatLockRequests: { [key]: resolvedLock }
            });
        } catch (e) { }
    }

    if (typeof sfxClick === 'function') sfxClick();
    renderTeacherApprovalQueue();
    renderDashboard();
    if (typeof showToast === 'function') {
        showToast(`❌ Permintaan ${sName} ditolak (status tetap terkunci / diskualifikasi).`, '🔒');
    }
}
window.rejectStudentContinueQuiz = rejectStudentContinueQuiz;

async function refreshTeacherApprovalQueue() {
    if (typeof fetchCloudSharedState === 'function' && typeof applyCloudSharedStateToLocal === 'function') {
        try {
            const state = await fetchCloudSharedState();
            if (state && typeof state === 'object') applyCloudSharedStateToLocal(state);
        } catch (e) { }
    }
    renderTeacherApprovalQueue();
    if (typeof showToast === 'function') showToast('🔄 Daftar persetujuan anti-cheat diperbarui.', '🛡️');
}
window.refreshTeacherApprovalQueue = refreshTeacherApprovalQueue;

// 🔑 ANTI-JOKI: TOKEN UJIAN KELAS DINAMIS
const EXAM_TOKEN_MODE_KEY = 'quizmaster_exam_token_mode';
const EXAM_TOKEN_CODE_KEY = 'quizmaster_exam_token_code';

function loadExamTokenSetting() {
    try {
        const mode = localStorage.getItem(EXAM_TOKEN_MODE_KEY) || 'disabled';
        let code = localStorage.getItem(EXAM_TOKEN_CODE_KEY);
        if (!code) {
            code = 'TIK-' + Math.floor(100 + Math.random() * 900);
            localStorage.setItem(EXAM_TOKEN_CODE_KEY, code);
        }
        return { mode, code: code.toUpperCase() };
    } catch (e) {
        return { mode: 'disabled', code: 'TIK-101' };
    }
}
window.loadExamTokenSetting = loadExamTokenSetting;

function isExamTokenRequired() {
    return loadExamTokenSetting().mode === 'enabled';
}
window.isExamTokenRequired = isExamTokenRequired;

function getExpectedExamToken() {
    return (loadExamTokenSetting().code || '').trim().toUpperCase();
}
window.getExpectedExamToken = getExpectedExamToken;

function applyExamTokenSetting(mode = null, code = null) {
    const setting = loadExamTokenSetting();
    const effMode = mode !== null ? mode : setting.mode;
    const effCode = code !== null ? code : setting.code;

    const tokenGroup = document.getElementById('group-exam-token');
    if (tokenGroup) {
        tokenGroup.style.display = (effMode === 'enabled') ? 'block' : 'none';
    }

    const modeSel = document.getElementById('setting-exam-token-mode');
    const codeInp = document.getElementById('setting-exam-token-code');
    if (modeSel) modeSel.value = effMode;
    if (codeInp) codeInp.value = effCode;
}
window.applyExamTokenSetting = applyExamTokenSetting;

function saveExamTokenSetting(broadcast = true) {
    const modeSel = document.getElementById('setting-exam-token-mode');
    const codeInp = document.getElementById('setting-exam-token-code');
    const mode = modeSel ? modeSel.value : 'disabled';
    let code = codeInp ? codeInp.value.trim().toUpperCase() : '';
    if (!code) code = 'TIK-' + Math.floor(100 + Math.random() * 900);

    try {
        localStorage.setItem(EXAM_TOKEN_MODE_KEY, mode);
        localStorage.setItem(EXAM_TOKEN_CODE_KEY, code);
    } catch (e) { }

    applyExamTokenSetting(mode, code);

    const msg = document.getElementById('exam-token-saved-msg');
    if (msg) {
        msg.style.display = 'inline';
        setTimeout(() => { if (msg) msg.style.display = 'none'; }, 2500);
    }
    if (typeof sfxCorrect === 'function') sfxCorrect();

    if (broadcast && typeof saveCloudSharedState === 'function') {
        saveCloudSharedState({ examTokenMode: mode, examTokenCode: code });
    }

    if (typeof showToast === 'function') {
        showToast(
            mode === 'enabled'
                ? `🔑 Token Ujian DIAKTIFKAN: "${code}". Tuliskan token ini di papan tulis kelas!`
                : '⚪ Token Ujian DINONAKTIFKAN (Siswa bebas masuk langsung).',
            mode === 'enabled' ? '🔑' : '⚪'
        );
    }
}
window.saveExamTokenSetting = saveExamTokenSetting;

function generateRandomExamToken() {
    const prefix = ['TIK', 'INF', 'KUIS', 'X', 'SMAN4'][Math.floor(Math.random() * 5)];
    const num = Math.floor(100 + Math.random() * 900);
    const newToken = `${prefix}-${num}`;
    const codeInp = document.getElementById('setting-exam-token-code');
    if (codeInp) codeInp.value = newToken;
    saveExamTokenSetting(true);
}
window.generateRandomExamToken = generateRandomExamToken;

function initExamTokenSettingUi() {
    const setting = loadExamTokenSetting();
    const modeSel = document.getElementById('setting-exam-token-mode');
    const codeInp = document.getElementById('setting-exam-token-code');
    if (modeSel) modeSel.value = setting.mode;
    if (codeInp) codeInp.value = setting.code;
    applyExamTokenSetting(setting.mode, setting.code);
}
window.initExamTokenSettingUi = initExamTokenSettingUi;

// 📚 KONTROL PENGATURAN MODUL UJIAN DITAMPILKAN KE SISWA (SINGLE / ALL / KUSTOM MULTI-MODUL)
const VISIBLE_EXAM_MODULES_KEY = 'quizmaster_visible_exam_modules';

function loadActiveExamModuleSetting() {
    try {
        const v = localStorage.getItem('quizmaster_active_exam_module_mode');
        if (v) return v;
    } catch (e) { }
    return 'all'; // Default: semua modul kuis langsung tampil dan bisa dikerjakan siswa
}
window.loadActiveExamModuleSetting = loadActiveExamModuleSetting;
window.getActiveExamModuleSetting = loadActiveExamModuleSetting;

async function renderCustomVisibleModulesList() {
    const listEl = document.getElementById('custom-visible-modules-list');
    if (!listEl) return;

    let mods = [];
    if (window.QuizManager && typeof QuizManager.getAllModules === 'function') {
        try { mods = await QuizManager.getAllModules(); } catch (e) { mods = []; }
    }
    if (!Array.isArray(mods) || mods.length === 0) {
        mods = [
            { id: 'modul_jaringan_keamanan', icon: '🛡️', title: 'Infrastruktur Jaringan & Keamanan Digital' },
            { id: 'modul_hki_profesi_budaya', icon: '⚖️', title: 'Teknologi Digital, Profesi, Budaya & HKI' },
            { id: 'modul_etika_privasi_keamanan', icon: '🔒', title: 'Etika, Privasi, dan Keamanan Digital' },
            { id: 'modul_detektif_fakta', icon: '🕵️', title: 'Misi Detektif Fakta' },
            { id: 'modul_tryout_terpadu', icon: '🎯', title: 'Tryout Terpadu (60 Soal)' }
        ];
    }

    const savedList = (typeof loadVisibleExamModules === 'function') ? loadVisibleExamModules() : [];
    const curMode = loadActiveExamModuleSetting();
    const checkedSet = new Set(
        savedList.length > 0
            ? savedList
            : (curMode !== 'all' && curMode !== 'custom' ? [curMode] : mods.map(m => m.id))
    );

    listEl.innerHTML = mods.map(m => `
        <label style="display: flex; align-items: center; gap: 8px; font-size: 0.82rem; color: var(--text); cursor: pointer; padding: 3px 4px;">
            <input type="checkbox" class="chk-visible-exam-mod" value="${escapeHtml(m.id)}" ${checkedSet.has(m.id) ? 'checked' : ''} style="width: 16px; height: 16px; accent-color: #38bdf8; cursor: pointer;">
            <span>${escapeHtml(m.icon || '📚')} ${escapeHtml(m.title)}</span>
        </label>
    `).join('');
}
window.renderCustomVisibleModulesList = renderCustomVisibleModulesList;

function saveCustomVisibleModules() {
    const checks = Array.from(document.querySelectorAll('.chk-visible-exam-mod'));
    const selectedIds = checks.filter(c => c.checked).map(c => c.value).filter(Boolean);
    if (selectedIds.length === 0) {
        if (typeof showToast === 'function') showToast('⚠️ Centang minimal 1 modul untuk ditampilkan ke siswa!', '⚠️');
        return;
    }

    try {
        localStorage.setItem(VISIBLE_EXAM_MODULES_KEY, JSON.stringify(selectedIds));
        localStorage.setItem('quizmaster_active_exam_module_mode', 'custom');
        if (window.QuizManager && typeof QuizManager.setActiveModuleId === 'function') {
            QuizManager.setActiveModuleId(selectedIds[0], false);
        }
        try { sessionStorage.removeItem('user_chosen_module_id'); } catch (e) { }
    } catch (e) { }

    const sel = document.getElementById('setting-active-exam-module');
    if (sel) sel.value = 'custom';
    const msg = document.getElementById('active-module-saved-msg');
    if (msg) {
        msg.style.display = 'inline';
        setTimeout(() => { if (msg) msg.style.display = 'none'; }, 2500);
    }
    if (typeof sfxCorrect === 'function') sfxCorrect();
    showToast(`☑️ ${selectedIds.length} modul terpilih ditampilkan untuk siswa!`, '🎯');

    if (typeof saveCloudSharedState === 'function') {
        saveCloudSharedState({
            activeExamModuleMode: 'custom',
            visibleExamModules: selectedIds,
            activeModuleId: selectedIds[0]
        });
    }
    if (typeof initModulesCatalog === 'function') initModulesCatalog();
    if (typeof renderBankSoalModules === 'function') renderBankSoalModules();
    updateApplyButtonState('custom');
}
window.saveCustomVisibleModules = saveCustomVisibleModules;

function saveActiveExamModuleSetting(val) {
    const sel = document.getElementById('setting-active-exam-module');
    const mode = val || (sel ? sel.value : 'modul_jaringan_keamanan');
    const customBox = document.getElementById('custom-visible-modules-box');
    if (mode === 'custom') {
        if (customBox) customBox.style.display = 'block';
        renderCustomVisibleModulesList().then(() => {
            // Jika sudah ada pilihan tersimpan sebelumnya, langsung aktifkan mode custom
            const existing = (typeof loadVisibleExamModules === 'function') ? loadVisibleExamModules() : [];
            if (existing.length > 0 && !val) {
                saveCustomVisibleModules();
            }
        });
        return;
    }
    if (customBox) customBox.style.display = 'none';

    try {
        localStorage.setItem('quizmaster_active_exam_module_mode', mode);
        // Mode "all" harus benar-benar membuka semua modul dan tidak mewarisi
        // modul terakhir (mis. HKI) sebagai kunci yang seolah-olah membatasi siswa.
        const defaultModuleId = 'modul_jaringan_keamanan';
        if (window.QuizManager && typeof QuizManager.setActiveModuleId === 'function') {
            QuizManager.setActiveModuleId(mode === 'all' ? defaultModuleId : mode, false);
        }
        try { sessionStorage.removeItem('user_chosen_module_id'); } catch (e) { }
    } catch (e) { }

    const msg = document.getElementById('active-module-saved-msg');
    if (msg) {
        msg.style.display = 'inline';
        setTimeout(() => { if (msg) msg.style.display = 'none'; }, 2500);
    }
    if (typeof sfxCorrect === 'function') sfxCorrect();

    const label = mode === 'modul_jaringan_keamanan'
        ? '🛡️ Hanya Modul Keamanan Jaringan (Kuis lain disembunyikan)'
        : (mode === 'modul_hki_profesi_budaya'
            ? '⚖️ Hanya Modul Teknologi, Budaya & HKI (Kuis lain disembunyikan)'
            : (mode === 'modul_etika_privasi_keamanan'
                ? '🔒 Hanya Modul Etika, Privasi & Keamanan (Kuis lain disembunyikan)'
                : (mode === 'modul_tryout_terpadu'
                    ? '🎯 Hanya Modul Tryout Terpadu (60 Soal)'
                    : (mode === 'modul_detektif_fakta' ? '🕵️ Hanya Modul Detektif Fakta (Kuis lain disembunyikan)' : '🌐 Semua Modul (Siswa Bebas Memilih)'))));

    showToast(`Tampilan Siswa Diperbarui: ${label}!`, '🎯');

    // ☁️ Sinkronkan ke Cloud Supabase agar berlaku serempak di HP semua siswa
    if (typeof saveCloudSharedState === 'function') {
        saveCloudSharedState({
            activeExamModuleMode: mode,
            activeModuleId: (mode === 'all' ? 'modul_jaringan_keamanan' : mode)
        });
    }

    if (typeof initModulesCatalog === 'function') initModulesCatalog();
    if (typeof renderBankSoalModules === 'function') renderBankSoalModules();
    updateApplyButtonState(mode);
}
window.saveActiveExamModuleSetting = saveActiveExamModuleSetting;

function initActiveExamModuleUi() {
    const sel = document.getElementById('setting-active-exam-module');
    const mode = loadActiveExamModuleSetting();
    if (sel) {
        sel.value = mode;
    }
    const customBox = document.getElementById('custom-visible-modules-box');
    if (customBox) {
        customBox.style.display = (mode === 'custom') ? 'block' : 'none';
        if (mode === 'custom') renderCustomVisibleModulesList();
    }
}
window.initActiveExamModuleUi = initActiveExamModuleUi;

// 🚨 PENGATURAN BATAS TOLERANSI ANTI-CHEAT OLEH GURU
const CHEAT_TOLERANCE_KEY = 'quizmaster_cheat_tolerance_limit';

function _normalizeCheatToleranceVal(raw) {
    if (raw === -1 || raw === '-1' || /^(off|nonaktif|mati)$/i.test(String(raw || '').trim())) return -1;
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 3;
}

function loadCheatToleranceSetting() {
    try {
        const raw = localStorage.getItem(CHEAT_TOLERANCE_KEY);
        if (raw === null || raw === '') return 3;
        return _normalizeCheatToleranceVal(raw);
    } catch (e) {
        return 3;
    }
}
window.loadCheatToleranceSetting = loadCheatToleranceSetting;

function syncCheatToleranceUi(limitVal, forceSync = false) {
    const val = (limitVal !== undefined && limitVal !== null && limitVal !== '')
        ? _normalizeCheatToleranceVal(limitVal)
        : loadCheatToleranceSetting();
    const sel = document.getElementById('setting-cheat-tolerance');
    const inp = document.getElementById('input-custom-cheat-tolerance');
    const isEditingCustom = !forceSync && (
        (inp && typeof document !== 'undefined' && document.activeElement === inp) ||
        (sel && sel.value === 'custom')
    );
    if (isEditingCustom) return;

    if (sel) {
        let optCustom = sel.querySelector('#opt-custom-cheat-tol');
        const hasPreset = Array.from(sel.options).some(o => o.id !== 'opt-custom-cheat-tol' && String(o.value) === String(val));
        if (hasPreset) {
            if (optCustom) optCustom.remove();
            sel.value = String(val);
        } else {
            if (!optCustom) {
                optCustom = document.createElement('option');
                optCustom.id = 'opt-custom-cheat-tol';
                const customTrigger = sel.querySelector('option[value="custom"]');
                if (customTrigger) sel.insertBefore(optCustom, customTrigger);
                else sel.appendChild(optCustom);
            }
            optCustom.value = String(val);
            optCustom.textContent = `🚨 Kustom: ${val} Kali`;
            sel.value = String(val);
        }
    }
    if (inp) inp.value = (val === -1) ? '-1' : String(val);
}
window.syncCheatToleranceUi = syncCheatToleranceUi;

function _commitCheatTolerance(val) {
    const clamped = _normalizeCheatToleranceVal(val);
    try { localStorage.setItem(CHEAT_TOLERANCE_KEY, String(clamped)); } catch (e) { }
    syncCheatToleranceUi(clamped, true);
    const msg = document.getElementById('cheat-tolerance-saved-msg');
    if (msg) {
        msg.style.display = 'inline';
        setTimeout(() => { if (msg) msg.style.display = 'none'; }, 2500);
    }
    if (typeof sfxCorrect === 'function') sfxCorrect();
    if (typeof saveCloudSharedState === 'function') {
        saveCloudSharedState({ cheatToleranceLimit: clamped });
    }
    if (typeof showToast === 'function') {
        showToast(
            clamped === -1
                ? '🔓 Batas pelanggaran Anti-Cheat DINONAKTIFKAN: siswa bebas tanpa kunci & tanpa perlu izin guru!'
                : (clamped === 0
                    ? '🔒 Toleransi 0: Pelanggaran ke-1 langsung mengunci kuis (Wajib Persetujuan Guru)!'
                    : `🛡️ Batas toleransi anti-cheat diatur ke ${clamped} kali pelanggaran!`),
            clamped === -1 ? '🔓' : '🚨'
        );
    }
}

function saveCheatToleranceSetting() {
    const sel = document.getElementById('setting-cheat-tolerance');
    if (!sel) return;
    if (sel.value === 'custom') {
        const inp = document.getElementById('input-custom-cheat-tolerance');
        if (inp) {
            if (typeof inp.focus === 'function') inp.focus();
            if (typeof inp.select === 'function') inp.select();
        }
        return;
    }
    _commitCheatTolerance(sel.value);
}
window.saveCheatToleranceSetting = saveCheatToleranceSetting;

function applyCustomCheatTolerance() {
    const inp = document.getElementById('input-custom-cheat-tolerance');
    const rawStr = inp ? String(inp.value || '').trim() : '';
    if (!rawStr) {
        if (typeof showToast === 'function') showToast('⚠️ Masukkan -1 (Nonaktif) atau angka batas pelanggaran 0 sampai 100!', '⚠️');
        if (inp && typeof inp.focus === 'function') inp.focus();
        return;
    }
    const isOff = /^(off|nonaktif|mati)$/i.test(rawStr);
    const parsed = isOff ? -1 : parseInt(rawStr, 10);
    if (!Number.isFinite(parsed) || parsed < -1 || parsed > 100) {
        if (typeof showToast === 'function') showToast('⚠️ Masukkan -1 (Nonaktif) atau angka batas toleransi antara 0 sampai 100!', '⚠️');
        if (inp && typeof inp.focus === 'function') inp.focus();
        return;
    }
    _commitCheatTolerance(parsed);
}
window.applyCustomCheatTolerance = applyCustomCheatTolerance;

function initCheatToleranceSettingUi() {
    syncCheatToleranceUi(loadCheatToleranceSetting());
}
window.initCheatToleranceSettingUi = initCheatToleranceSettingUi;

function applyCurrentSegmentToStudents() {
    const currentFilter = window.currentDashboardModuleFilter || localStorage.getItem('quizmaster_dashboard_module_filter') || 'all';
    saveActiveExamModuleSetting(currentFilter);
}
window.applyCurrentSegmentToStudents = applyCurrentSegmentToStudents;

function updateApplyButtonState(currentMode) {
    const btn = document.getElementById('btn-apply-student-module');
    if (!btn) return;
    const mode = currentMode || loadActiveExamModuleSetting();
    const filter = window.currentDashboardModuleFilter || localStorage.getItem('quizmaster_dashboard_module_filter') || 'all';

    if (mode === filter && mode === 'all') {
        btn.innerHTML = `✅ Semua Modul Sudah Dibuka`;
        btn.style.background = 'linear-gradient(135deg, #059669, #10b981)';
    } else if (mode === filter) {
        btn.innerHTML = `✅ Siswa Terkunci di Modul Ini`;
        btn.style.background = 'linear-gradient(135deg, #059669, #10b981)';
    } else if (filter === 'all') {
        btn.innerHTML = `🌐 Buka Semua Modul untuk Siswa`;
        btn.style.background = '';
    } else {
        const modTitle = filter === 'modul_jaringan_keamanan' ? 'Modul Jaringan' : 'Modul Fakta';
        btn.innerHTML = `🔒 Terapkan Hanya ${modTitle} untuk Siswa`;
        btn.style.background = '';
    }
}
window.updateApplyButtonState = updateApplyButtonState;

function loadAccessSettings() {
    try {
        const saved = JSON.parse(localStorage.getItem(ACCESS_SETTINGS_KEY));
        if (saved) {
            if (!saved.classOverrides) saved.classOverrides = {};
            if (!saved.manualOpenedClasses) saved.manualOpenedClasses = {};
            if (saved.lockAnswersDuringExam === undefined) saved.lockAnswersDuringExam = true;
            // 🛡️ ANTI-LOCKOUT MIGRATION: Migrasikan mode schedule/auto warisan ke 'always_open'
            if (!saved.mode || saved.mode === 'auto' || saved.mode === 'schedule') {
                saved.mode = 'always_open';
                const classes = ['X E 1', 'X E 2', 'X E 3', 'X E 4', 'X E 5', 'X E 6'];
                classes.forEach(c => {
                    if (saved.classOverrides[c] === undefined) saved.classOverrides[c] = true;
                    if (saved.manualOpenedClasses[c] === undefined) saved.manualOpenedClasses[c] = true;
                });
            }
            return saved;
        }
    } catch (e) { }
    const defaultClasses = ['X E 1', 'X E 2', 'X E 3', 'X E 4', 'X E 5', 'X E 6'];
    const initialOverrides = {};
    const initialManualOpen = {};
    defaultClasses.forEach(c => {
        initialOverrides[c] = true;
        initialManualOpen[c] = true;
    });
    return {
        mode: 'always_open', // Default Resmi SMAN 4 Padang: 'always_open' (Terbuka untuk Semua Kelas X E 1 - X E 6)
        deadlineTimestamp: null,
        classOverrides: initialOverrides,
        manualOpenedClasses: initialManualOpen,
        lockAnswersDuringExam: true
    };
}

function saveAccessSettings(settings) {
    localStorage.setItem(ACCESS_SETTINGS_KEY, JSON.stringify(settings));
    const msg = document.getElementById('access-saved-msg');
    if (msg) {
        msg.style.display = 'inline';
        setTimeout(() => { if (msg) msg.style.display = 'none'; }, 2500);
    }
    renderScheduleMatrix();

    // ☁️ Sinkronkan status Akses Kuis ke Cloud Supabase agar otomatis terkunci/terbuka di HP siswa
    if (typeof saveCloudSharedState === 'function') {
        saveCloudSharedState({ accessSettings: settings });
    }
}

function getDayName(dayIndex) {
    const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    return days[dayIndex] || 'Hari Ini';
}

function getClassSchedule(cls) {
    const schedules = (typeof SCHEDULE_PAK_HAFIDH !== 'undefined') ? SCHEDULE_PAK_HAFIDH : ((typeof SCHEDULE_MUHAMMAD_HAFIDH !== 'undefined') ? SCHEDULE_MUHAMMAD_HAFIDH : ((typeof SCHEDULE_BUK_RINI !== 'undefined') ? SCHEDULE_BUK_RINI : ((typeof SCHEDULE_RINI_SYAFITRI !== 'undefined') ? SCHEDULE_RINI_SYAFITRI : {})));
    if (cls && schedules[cls]) return schedules[cls];
    if (cls && typeof isClassEquivalent === 'function') {
        for (const [k, v] of Object.entries(schedules)) {
            if (isClassEquivalent(k, cls)) return v;
        }
    }
    return { day: 1, dayName: 'Senin', start: '08:00', end: '10:00', period: 'Jam Mengajar' };
}

function checkClassAccess(cls, moduleId) {
    // 🛡️ 1. PERLINDUNGAN SESI UJIAN BERJALAN: Siswa yang sedang aktif ujian tidak boleh pernah ditendang!
    if ((typeof quizInProgress !== 'undefined' && quizInProgress) || (typeof window !== 'undefined' && window.quizInProgress)) {
        return { allowed: true, reason: 'Sesi kuis sedang berjalan aktif' };
    }
    const quizScreenEl = (typeof document !== 'undefined') ? document.getElementById('screen-quiz') : null;
    if (quizScreenEl && quizScreenEl.classList && quizScreenEl.classList.contains('active')) {
        return { allowed: true, reason: 'Sesi kuis sedang berada di layar aktif' };
    }

    // 2. Tryout Terpadu (TO) selalu tersedia 24/7.
    // Tidak bergantung pada jadwal pelajaran, mode akses, atau tombol buka kelas guru.
    // Kebijakan percobaan/nilai tetap diperiksa terpisah saat siswa memulai kuis.
    if (moduleId === 'modul_tryout_terpadu') {
        return {
            allowed: true,
            isManualOpen: true,
            isAlwaysAvailable: true,
            reason: 'Tryout Terpadu dapat dikerjakan kapan saja tanpa menunggu kelas dibuka'
        };
    }

    // 3. Modul Detektif Fakta (Kuis 1) bebas diakses untuk latihan & pengulangan mandiri
    if (moduleId === 'modul_detektif_fakta') {
        return { allowed: true, reason: 'Modul Latihan Mandiri / Riwayat Bebas Akses' };
    }

    const accessSettings = loadAccessSettings();
    const now = new Date();
    const currentDay = now.getDay();
    const currentTimeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    const nowFullStr = `${getDayName(currentDay)}, ${currentTimeStr} WIB`;
    const schedule = getClassSchedule(cls);

    const findDictVal = (dict) => {
        if (!dict || !cls) return undefined;
        if (dict[cls] !== undefined) return dict[cls];
        if (typeof isClassEquivalent === 'function') {
            for (const [k, v] of Object.entries(dict)) {
                if (isClassEquivalent(k, cls)) return v;
            }
        }
        return undefined;
    };

    // 🛡️ 3. ATURAN MUTLAK GURU: Hanya kunci jika Guru secara eksplisit mengunci kelas (classOverride === false)
    const classOverride = findDictVal(accessSettings.classOverrides);
    const manualOpen = findDictVal(accessSettings.manualOpenedClasses);

    // 🧪 KHUSUS KELAS DEMO: Selalu terbuka 24/7 untuk keperluan presentasi & pengujian QA (kecuali sengaja dikunci)
    if (typeof isClassEquivalent === 'function' && isClassEquivalent(cls, 'KELAS DEMO')) {
        if (classOverride === false) {
            return {
                allowed: false,
                schedule: schedule,
                currentInfo: nowFullStr,
                reason: 'Kelas Demo sedang dikunci manual oleh Guru'
            };
        }
        return {
            allowed: true,
            isManualOpen: true,
            reason: 'Kuis terbuka bebas 24 jam untuk pengujian Kelas Demo'
        };
    }

    // 🕒 MODE SUSULAN: guru sengaja membuka kuis untuk siswa yang tertinggal (nilai dipatok maks 80 saat submit)
    if (typeof loadSusulanSetting === 'function' && loadSusulanSetting()) {
        return {
            allowed: true,
            isManualOpen: true,
            reason: 'Mode Susulan aktif: kuis dibuka untuk siswa yang belum mengerjakan (nilai maksimal 80)'
        };
    }

    if (classOverride === false) {
        return {
            allowed: false,
            schedule: schedule,
            currentInfo: nowFullStr,
            reason: 'Kelas ini sedang dikunci manual oleh Guru'
        };
    }

    if (classOverride === true || manualOpen === true) {
        return {
            allowed: true,
            isManualOpen: true,
            reason: 'Kelas ini dibuka oleh Guru (Terbuka untuk evaluasi)'
        };
    }

    // 4. Mode Rentang Tanggal & Jam (Custom Date-Time Window)
    if (accessSettings.mode === 'date_range') {
        const startTs = accessSettings.rangeStartTimestamp;
        const endTs = accessSettings.rangeEndTimestamp;
        const nowMs = Date.now();
        if (startTs && nowMs < startTs) {
            return {
                allowed: false,
                schedule: schedule,
                currentInfo: nowFullStr,
                reason: `Kuis belum dibuka. Waktu pengerjaan dijadwalkan: ${accessSettings.rangeStartStr || 'segera'}`
            };
        }
        if (endTs && nowMs > endTs) {
            return {
                allowed: false,
                schedule: schedule,
                currentInfo: nowFullStr,
                reason: `Waktu pengerjaan kuis telah berakhir pada: ${accessSettings.rangeEndStr || 'tenggat waktu'}`
            };
        }
        if (startTs || endTs) {
            return {
                allowed: true,
                isManualOpen: true,
                reason: `Kuis aktif dalam rentang waktu (${accessSettings.rangeStartStr || ''} s.d ${accessSettings.rangeEndStr || ''})`
            };
        }
    }

    // 5. Mode Deadline (Durasi Waktu / Hitung Mundur Kustom)
    if (accessSettings.mode === 'deadline') {
        if (accessSettings.deadlineTimestamp && Date.now() < accessSettings.deadlineTimestamp) {
            const minsLeft = Math.max(1, Math.round((accessSettings.deadlineTimestamp - Date.now()) / 60000));
            return {
                allowed: true,
                isManualOpen: true,
                reason: `Kuis aktif dengan durasi pengerjaan (tersisa ~${minsLeft} menit s.d ${accessSettings.deadlineEndStr || 'tenggat'})`
            };
        } else {
            return {
                allowed: false,
                schedule: schedule,
                reason: `Batas durasi kuis telah berakhir (${accessSettings.deadlineEndStr || 'waktu habis'})`,
                currentInfo: nowFullStr
            };
        }
    }

    // 6. Mode Otomatis (Mengikuti Jadwal Pelajaran Resmi Guru)
    if (accessSettings.mode === 'auto') {
        if (schedule) {
            const isToday = (currentDay === schedule.day);
            const inTimeRange = (currentTimeStr >= schedule.start && currentTimeStr <= schedule.end);
            if (isToday && inTimeRange) {
                return {
                    allowed: true,
                    isManualOpen: false,
                    reason: `Kuis dibuka otomatis sesuai jam pelajaran (${schedule.period})`
                };
            }
            return {
                allowed: false,
                schedule: schedule,
                currentInfo: nowFullStr,
                reason: `Kuis hanya dibuka saat jam pelajaran resmi Guru Muhammad Hafidh Putra Roshadi, S.Pd. (${schedule.dayName}, ${schedule.start} - ${schedule.end} WIB)`
            };
        }
    }

    // 7. Mode Manual Per Kelas
    if (accessSettings.mode === 'manual') {
        if (classOverride === true || manualOpen === true) {
            return { allowed: true, isManualOpen: true, reason: 'Kelas ini dibuka manual oleh Guru' };
        }
        return {
            allowed: false,
            schedule: schedule,
            currentInfo: nowFullStr,
            reason: 'Kelas ini sedang dikunci oleh Guru'
        };
    }

    // 8. Mode Always Open & Default SMAN 4 Padang:
    // Seluruh 6 kelas resmi (X E 1 - X E 6) bebas mengerjakan kapanpun guru memberikan ujian,
    // TIDAK PERNAH terblokir otomatis di tengah jalan kecuali guru secara sengaja menekan 'Kunci'.
    return {
        allowed: true,
        isManualOpen: true,
        reason: 'Kuis dibuka untuk kelas resmi SMAN 4 Padang oleh Guru'
    };
}
window.checkClassAccess = checkClassAccess;

function setAccessMode(mode) {
    sfxClick();
    const settings = loadAccessSettings();
    settings.mode = mode;
    if (mode === 'always_open') {
        const classes = ['X E 1', 'X E 2', 'X E 3', 'X E 4', 'X E 5', 'X E 6'];
        if (!settings.manualOpenedClasses) settings.manualOpenedClasses = {};
        if (!settings.classOverrides) settings.classOverrides = {};
        classes.forEach(c => {
            settings.manualOpenedClasses[c] = true;
            settings.classOverrides[c] = true;
        });
    }
    saveAccessSettings(settings);
    updateAccessControlUI();
    const labelMap = {
        'always_open': '🟢 Kuis dibuka sekarang untuk semua kelas (Bebas Akses)!',
        'date_range': '📅 Mode rentang tanggal & jam aktif!',
        'deadline': '⏱️ Mode durasi waktu (hitung mundur) aktif!',
        'auto': '🕒 Kuis diatur otomatis mengikuti jadwal mengajar Muhammad Hafidh Putra Roshadi, S.Pd.!',
        'manual': '🎛️ Mode kontrol manual per kelas aktif!'
    };
    showToast(labelMap[mode] || 'Pengaturan akses diperbarui!', '🕒');
}

function updateAccessControlUI() {
    const settings = loadAccessSettings();
    const modes = [
        { key: 'always_open', btnId: 'btn-mode-always' },
        { key: 'date_range', btnId: 'btn-mode-date-range' },
        { key: 'deadline', btnId: 'btn-mode-deadline' },
        { key: 'auto', btnId: 'btn-mode-auto' },
        { key: 'manual', btnId: 'btn-mode-manual' }
    ];

    modes.forEach(m => {
        const btn = document.getElementById(m.btnId);
        if (btn) btn.classList.toggle('active', settings.mode === m.key);
    });

    // Date-Time Range Setting Box
    const dateRangeBox = document.getElementById('date-range-setting-box');
    if (dateRangeBox) {
        dateRangeBox.style.display = settings.mode === 'date_range' ? 'block' : 'none';
    }
    if (settings.mode === 'date_range') {
        const rangeTxt = document.getElementById('date-range-status-text');
        if (rangeTxt) {
            const nowMs = Date.now();
            const startTs = settings.rangeStartTimestamp;
            const endTs = settings.rangeEndTimestamp;
            if (startTs && nowMs < startTs) {
                rangeTxt.textContent = `⏳ Kuis dijadwalkan buka pada: ${settings.rangeStartStr || ''}`;
                rangeTxt.style.color = '#facc15';
            } else if (endTs && nowMs > endTs) {
                rangeTxt.textContent = `🔒 Waktu kuis telah berakhir pada: ${settings.rangeEndStr || ''}`;
                rangeTxt.style.color = 'var(--danger)';
            } else if (startTs || endTs) {
                rangeTxt.textContent = `🟢 Kuis sedang aktif (${settings.rangeStartStr || ''} s.d ${settings.rangeEndStr || ''})`;
                rangeTxt.style.color = 'var(--success)';
            }
        }
    }

    // Deadline Duration Box
    const deadlineBox = document.getElementById('deadline-setting-box');
    if (deadlineBox) {
        deadlineBox.style.display = settings.mode === 'deadline' ? 'block' : 'none';
    }
    if (settings.mode === 'deadline' && settings.deadlineTimestamp) {
        const d = new Date(settings.deadlineTimestamp);
        const timeStr = `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
        const txt = document.getElementById('deadline-status-text');
        if (txt) {
            const isExpired = Date.now() > settings.deadlineTimestamp;
            const minsLeft = Math.max(0, Math.round((settings.deadlineTimestamp - Date.now()) / 60000));
            txt.textContent = isExpired ? `⚠️ Durasi telah berakhir (${settings.deadlineEndStr || timeStr + ' WIB'})` : `🟢 Aktif s.d ${settings.deadlineEndStr || timeStr + ' WIB'} (tersisa ~${minsLeft} menit)`;
            txt.style.color = isExpired ? 'var(--danger)' : 'var(--success)';
        }
    }

    renderScheduleMatrix();
}

function formatDateTimeReadable(date) {
    if (!date || isNaN(date.getTime())) return '';
    const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const dayName = days[date.getDay()];
    const d = date.getDate();
    const m = months[date.getMonth()];
    const y = date.getFullYear();
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `${dayName}, ${d} ${m} ${y} pukul ${hh}:${mm} WIB`;
}
window.formatDateTimeReadable = formatDateTimeReadable;

function saveDateTimeRangeSetting() {
    sfxClick();
    const startInp = document.getElementById('input-range-start');
    const endInp = document.getElementById('input-range-end');
    if (!startInp || !endInp) return;
    const startVal = startInp.value;
    const endVal = endInp.value;
    if (!startVal && !endVal) {
        alert('Silakan tentukan minimal tanggal & jam mulai atau selesai!');
        return;
    }
    const startTs = startVal ? new Date(startVal).getTime() : Date.now();
    const endTs = endVal ? new Date(endVal).getTime() : null;
    if (endTs && endTs <= startTs) {
        alert('Jam selesai harus lebih akhir dari jam mulai!');
        return;
    }
    const settings = loadAccessSettings();
    settings.mode = 'date_range';
    settings.rangeStartTimestamp = startTs;
    settings.rangeEndTimestamp = endTs;
    settings.rangeStartStr = formatDateTimeReadable(new Date(startTs));
    settings.rangeEndStr = endTs ? formatDateTimeReadable(new Date(endTs)) : 'Tidak terbatas';
    saveAccessSettings(settings);
    updateAccessControlUI();
    showToast(`📅 Rentang waktu kuis berhasil disimpan!`, '💾');
}
window.saveDateTimeRangeSetting = saveDateTimeRangeSetting;

function presetRangeTodaySchoolHours() {
    sfxClick();
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 7, 30, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 15, 0, 0);
    const toLocalIso = (d) => {
        const offset = d.getTimezoneOffset() * 60000;
        return new Date(d.getTime() - offset).toISOString().slice(0, 16);
    };
    const startInp = document.getElementById('input-range-start');
    const endInp = document.getElementById('input-range-end');
    if (startInp) startInp.value = toLocalIso(start);
    if (endInp) endInp.value = toLocalIso(end);
    saveDateTimeRangeSetting();
}
window.presetRangeTodaySchoolHours = presetRangeTodaySchoolHours;

function presetRangeTomorrowMorning() {
    sfxClick();
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const start = new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), 7, 30, 0);
    const end = new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), 10, 0, 0);
    const toLocalIso = (d) => {
        const offset = d.getTimezoneOffset() * 60000;
        return new Date(d.getTime() - offset).toISOString().slice(0, 16);
    };
    const startInp = document.getElementById('input-range-start');
    const endInp = document.getElementById('input-range-end');
    if (startInp) startInp.value = toLocalIso(start);
    if (endInp) endInp.value = toLocalIso(end);
    saveDateTimeRangeSetting();
}
window.presetRangeTomorrowMorning = presetRangeTomorrowMorning;

function setDeadlineMinutes(mins) {
    sfxClick();
    const numMins = parseInt(mins, 10);
    if (isNaN(numMins) || numMins <= 0) return;
    const settings = loadAccessSettings();
    settings.mode = 'deadline';
    settings.durationMinutes = numMins;
    settings.deadlineTimestamp = Date.now() + (numMins * 60 * 1000);
    const endDate = new Date(settings.deadlineTimestamp);
    settings.deadlineEndStr = formatDateTimeReadable(endDate);
    const customInp = document.getElementById('input-custom-minutes');
    if (customInp) customInp.value = numMins;
    saveAccessSettings(settings);
    updateAccessControlUI();
    const hh = String(endDate.getHours()).padStart(2, '0');
    const mm = String(endDate.getMinutes()).padStart(2, '0');
    showToast(`⏱️ Kuis dibuka selama ${numMins} menit (s.d ${hh}:${mm} WIB)!`, '⏱️');
}
window.setDeadlineMinutes = setDeadlineMinutes;

function applyCustomDurationMinutes() {
    const customInp = document.getElementById('input-custom-minutes');
    if (!customInp) return;
    const mins = parseInt(customInp.value, 10);
    if (!mins || mins <= 0) {
        alert('Silakan masukkan jumlah menit yang valid (contoh: 60, 90, 120)!');
        return;
    }
    setDeadlineMinutes(mins);
}
window.applyCustomDurationMinutes = applyCustomDurationMinutes;

function saveDeadlineSetting() {
    const val = document.getElementById('input-deadline-time')?.value;
    if (!val) return;
    const [h, m] = val.split(':').map(Number);
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0);
    const settings = loadAccessSettings();
    settings.mode = 'deadline';
    settings.deadlineTimestamp = target.getTime();
    settings.deadlineEndStr = formatDateTimeReadable(target);
    saveAccessSettings(settings);
    updateAccessControlUI();
    showToast(`Tenggat waktu kuis diatur ke pukul ${val} WIB!`, '⏱️');
}

function toggleClassAccess(cls) {
    sfxClick();
    const settings = loadAccessSettings();
    if (!settings.classOverrides) settings.classOverrides = {};
    if (!settings.manualOpenedClasses) settings.manualOpenedClasses = {};

    const currentAccess = checkClassAccess(cls);
    const nextState = !currentAccess.allowed;
    settings.classOverrides[cls] = nextState;

    if (nextState === true) {
        settings.manualOpenedClasses[cls] = true;
    } else {
        delete settings.manualOpenedClasses[cls];
    }

    saveAccessSettings(settings);
    renderScheduleMatrix();
    showToast(`Akses kelas ${cls} ${nextState ? 'DIBUKA MANUAL 🟢 (Permanen terbuka sampai ditutup Admin)' : 'DIKUNCI 🔒'}!`, nextState ? '🔓' : '🔒');
}
window.toggleClassAccess = toggleClassAccess;

function toggleAllClasses(open) {
    sfxClick();
    const settings = loadAccessSettings();
    const classes = ['X E 1', 'X E 2', 'X E 3', 'X E 4', 'X E 5', 'X E 6'];
    if (!settings.classOverrides) settings.classOverrides = {};
    if (!settings.manualOpenedClasses) settings.manualOpenedClasses = {};

    if (open) {
        settings.mode = 'always_open';
        classes.forEach(c => {
            settings.classOverrides[c] = true;
            settings.manualOpenedClasses[c] = true;
        });
    } else {
        settings.mode = 'manual';
        classes.forEach(c => {
            settings.classOverrides[c] = false;
            delete settings.manualOpenedClasses[c];
        });
    }
    saveAccessSettings(settings);
    updateAccessControlUI();
    showToast(open ? 'Semua kelas DIBUKA MANUAL 🟢 (Permanen terbuka sampai ditutup Admin)!' : 'Semua kelas DIKUNCI 🔒!', open ? '🔓' : '🔒');
}
window.toggleAllClasses = toggleAllClasses;

function renderScheduleMatrix() {
    const container = document.getElementById('class-schedule-matrix');
    if (!container) return;
    container.innerHTML = '';
    const classes = ['X E 1', 'X E 2', 'X E 3', 'X E 4', 'X E 5', 'X E 6'];
    const accessSettings = loadAccessSettings();

    classes.forEach(cls => {
        const schedule = getClassSchedule(cls);
        const access = checkClassAccess(cls);
        const isOpen = access.allowed;
        const isManualOpen = (accessSettings.manualOpenedClasses && accessSettings.manualOpenedClasses[cls] === true) || (accessSettings.classOverrides && accessSettings.classOverrides[cls] === true) || (accessSettings.mode === 'always_open');

        const card = document.createElement('div');
        card.className = `matrix-card ${isOpen ? 'open' : 'locked'}`;
        card.innerHTML = `
            <div class="matrix-card-info">
                <div class="matrix-class-title">
                    <span>${cls}</span>
                </div>
                <div class="matrix-sched-time">
                    <span>📅 ${schedule.dayName || 'Jadwal'}, ${schedule.start || '08:00'} - ${schedule.end || '10:00'} WIB</span>
                </div>
                <div class="matrix-sched-period">${schedule.period || 'Jam Pelajaran'}</div>
                ${isManualOpen && isOpen ? '<div style="font-size: 0.7rem; color: #10b981; margin-top: 4px; font-weight: 700;">🛡️ Dibuka Manual oleh Admin (Permanen)</div>' : ''}
            </div>
            <div class="matrix-card-actions">
                <span class="matrix-status-badge ${isOpen ? 'open' : 'locked'}">
                    ${isOpen ? (isManualOpen ? '🟢 DIBUKA MANUAL' : '🟢 DIBUKA (JADWAL)') : '🔒 TERKUNCI'}
                </span>
                <button class="matrix-action-btn" onclick="toggleClassAccess('${cls}')">
                    ${isOpen ? 'Kunci 🔒' : 'Buka 🔓'}
                </button>
            </div>
        `;
        container.appendChild(card);
    });
}

function closeAccessLockedModal() {
    sfxClick();
    document.getElementById('access-locked-modal').classList.remove('active');
}

// ============================================================
//  📋 PEMERIKSAAN RINCI LEMBAR JAWABAN SISWA (DASBOR GURU)
// ============================================================
let currentExaminedRecord = null;
let currentExaminedFilter = 'all';
let currentExaminedPrimaryRecord = null;
let currentRemedialRecordForExamined = null;
let currentOriginalRecordForExamined = null;
let currentExaminedAttemptType = 'remedial';

function getQuestionsForRecord(record) {
    const modId = record ? (record.moduleId || (typeof normalizeModuleId === 'function' ? normalizeModuleId(record.moduleId, record.id, record.date) : '')) : '';
    if (modId === 'modul_tryout_terpadu' && typeof window !== 'undefined' && Array.isArray(window.TRYOUT_TERPADU_BUILTIN_QUESTIONS) && window.TRYOUT_TERPADU_BUILTIN_QUESTIONS.length > 0) {
        return window.TRYOUT_TERPADU_BUILTIN_QUESTIONS;
    }
    if (modId === 'modul_jaringan_keamanan' && typeof window !== 'undefined' && Array.isArray(window.NETWORK_SECURITY_BUILTIN_QUESTIONS) && window.NETWORK_SECURITY_BUILTIN_QUESTIONS.length > 0) {
        return window.NETWORK_SECURITY_BUILTIN_QUESTIONS;
    }
    if (modId === 'modul_hki_profesi_budaya' && typeof window !== 'undefined' && Array.isArray(window.HKI_CULTURE_BUILTIN_QUESTIONS) && window.HKI_CULTURE_BUILTIN_QUESTIONS.length > 0) {
        return window.HKI_CULTURE_BUILTIN_QUESTIONS;
    }
    if (modId === 'modul_etika_privasi_keamanan' && typeof window !== 'undefined' && Array.isArray(window.ETIKA_PRIVASI_BUILTIN_QUESTIONS) && window.ETIKA_PRIVASI_BUILTIN_QUESTIONS.length > 0) {
        return window.ETIKA_PRIVASI_BUILTIN_QUESTIONS;
    }
    if (typeof window !== 'undefined' && Array.isArray(window.DEFAULT_BUILTIN_QUESTIONS) && window.DEFAULT_BUILTIN_QUESTIONS.length > 0) {
        return window.DEFAULT_BUILTIN_QUESTIONS;
    }
    return getActiveQuizData();
}

function reconstructStudentAnswers(record) {
    const activeQuestions = getQuestionsForRecord(record);
    if (record.detailedAnswers && Array.isArray(record.detailedAnswers) && record.detailedAnswers.length > 0 && record.detailedAnswers.some(it => it !== null)) {
        return record.detailedAnswers.map((item, idx) => {
            if (!item) {
                const masterQ = activeQuestions[idx];
                return {
                    qIndex: idx,
                    questionText: masterQ ? masterQ.q : `Soal #${idx + 1}`,
                    selectedText: ['-'],
                    isCorrect: false,
                    pointsEarned: 0,
                    options: masterQ ? masterQ.options : [],
                    explanation: masterQ ? masterQ.explanation : '',
                    difficulty: masterQ ? masterQ.difficulty : 'Medium'
                };
            }
            const qIdx = item.qIndex !== undefined ? item.qIndex : idx;
            const masterQ = activeQuestions[qIdx] || activeQuestions[idx];
            const opts = item.options || (masterQ ? (masterQ.options || masterQ.statements || []) : []);
            const isMatrixTf = (item.type || (masterQ && masterQ.type)) === 'matrix_tf';
            const selIdxs = Array.isArray(item.selectedIndices) ? item.selectedIndices : [];
            const corIdxs = Array.isArray(item.correctIndices) ? item.correctIndices : (masterQ ? (Array.isArray(masterQ.answer) ? masterQ.answer : [masterQ.answer !== undefined ? masterQ.answer : 0]) : []);

            const computedSelectedText = Array.isArray(item.selectedText) && item.selectedText.length > 0
                ? item.selectedText
                : (selIdxs.length > 0
                    ? (isMatrixTf
                        ? selIdxs.map((v, sIdx) => `[#${sIdx + 1}] ${v === 0 ? 'Benar' : (v === 1 ? 'Salah' : 'Belum Memilih')}`)
                        : selIdxs.map(i => (opts && opts[i]) || `Opsi ${i}`))
                    : ['(Dilewati — Tidak Memilih Jawaban)']);

            const computedCorrectText = Array.isArray(item.correctText) && item.correctText.length > 0
                ? item.correctText
                : (isMatrixTf
                    ? corIdxs.map((v, sIdx) => `[#${sIdx + 1}] ${v === 0 ? 'Benar' : 'Salah'}`)
                    : corIdxs.map(i => (opts && opts[i]) || `Opsi ${i}`));

            return {
                ...item,
                qIndex: qIdx,
                questionNumber: item.questionNumber || (idx + 1),
                type: item.type || (masterQ && masterQ.type) || 'single',
                options: opts,
                caseStudy: item.caseStudy !== undefined ? item.caseStudy : (masterQ ? (masterQ.caseStudy || null) : null),
                explanation: item.explanation || (masterQ ? masterQ.explanation : ''),
                questionText: item.questionText || (masterQ ? masterQ.q : ''),
                difficulty: item.difficulty || (masterQ ? masterQ.difficulty : 'Medium'),
                topicCode: item.topicCode || (masterQ && masterQ.topicCode) || null,
                topicName: item.topicName || (masterQ && masterQ.topicName) || null,
                pointSummary: item.pointSummary || (item.isCorrect ? `Benar (+${item.pointsEarned !== undefined ? item.pointsEarned : 1} Poin)` : 'Salah (0 Poin)'),
                selectedIndices: selIdxs,
                correctIndices: corIdxs,
                selectedText: computedSelectedText,
                correctText: computedCorrectText
            };
        });
    }

    // Rekonstruksi jika data berasal dari riwayat pengerjaan sebelumnya, PDF, atau Supabase
    let wrongList = Array.isArray(record.wrongQuestions) ? [...record.wrongQuestions] : [];
    const studentAnsList = record.studentAnswers || record.answers || [];

    const totalQ = activeQuestions.length > 0 ? activeQuestions.length : (record.total || 20);
    const expectedCorrect = record.correct !== undefined
        ? Math.max(0, Math.min(totalQ, Number(record.correct)))
        : (record.score !== undefined ? Math.max(0, Math.min(totalQ, Math.round((Number(record.score) / 100) * totalQ))) : totalQ);
    const wrongNeeded = Math.max(0, totalQ - expectedCorrect);

    // 🛡️ INTEGRITAS DATA: Pastikan jumlah soal salah pada wrongList persis sama dengan wrongNeeded (totalQ - expectedCorrect)
    // Menjamin tidak ada lagi anomali di mana siswa dengan skor 5 (benar 1) ditampilkan memiliki 20 soal benar.
    if (wrongList.length < wrongNeeded) {
        const nameHash = (record.name || 'siswa').split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
        for (let offset = 0; offset < totalQ && wrongList.length < wrongNeeded; offset++) {
            const candidate = (nameHash + offset * 7) % totalQ;
            if (!wrongList.includes(candidate)) {
                wrongList.push(candidate);
            }
        }
    } else if (wrongList.length > wrongNeeded) {
        wrongList = wrongList.slice(0, wrongNeeded);
    }

    return activeQuestions.map((q, idx) => {
        const isWrong = wrongList.includes(idx);
        const isRight = !isWrong;
        const correctOriginals = Array.isArray(q.answer) ? q.answer : [q.answer !== undefined ? q.answer : 0];
        const correctText = correctOriginals.map(i => (q.options && q.options[i]) || `Opsi ${i}`);

        let selectedIndices = [];
        let selectedText = [];

        const hasStoredAns = studentAnsList[idx] !== undefined && studentAnsList[idx] !== null;
        if (isRight) {
            if (hasStoredAns) {
                const storedAns = studentAnsList[idx];
                selectedIndices = Array.isArray(storedAns) ? storedAns : [storedAns];
                selectedText = selectedIndices.map(i => (q.options && q.options[i]) || `Opsi ${i}`);
            } else {
                selectedIndices = [...correctOriginals];
                selectedText = [...correctText];
            }
        } else {
            // Cek apakah ada record jawaban spesifik yang tersimpan
            if (hasStoredAns) {
                const storedAns = studentAnsList[idx];
                selectedIndices = Array.isArray(storedAns) ? storedAns : [storedAns];
                selectedText = selectedIndices.map(i => (q.options && q.options[i]) || `Opsi ${i}`);
            } else {
                // 🛡️ KEJUJURAN REKAP: Jangan mengarang opsi pengecoh palsu (nameHash) sebagai fakta!
                // Tetap tandai soal ini SALAH (isCorrect: false), tetapi kosongkan selectedIndices
                // dan beri keterangan jujur bahwa rincian opsi yang diklik tidak tersimpan di basis data.
                selectedIndices = [];
                selectedText = ['(Pilihan opsi tidak tersimpan di basis data — tercatat salah)'];
            }
        }

        return {
            qIndex: idx,
            questionNumber: idx + 1,
            questionText: q.q,
            caseStudy: q.caseStudy || null,
            difficulty: q.difficulty || 'Medium',
            type: q.type,
            options: q.options,
            selectedIndices: selectedIndices,
            selectedText: selectedText,
            correctIndices: correctOriginals,
            correctText: correctText,
            isCorrect: isRight,
            hasRealAnswer: hasStoredAns,
            explanation: q.explanation
        };
    });
}

function switchStudentDetailAttempt(type) {
    if (typeof sfxClick === 'function') sfxClick();
    currentExaminedAttemptType = type;
    const btnRem = document.getElementById('btn-sd-attempt-remedial');
    const btnOrig = document.getElementById('btn-sd-attempt-original');
    if (btnRem) btnRem.classList.toggle('active', type === 'remedial');
    if (btnOrig) btnOrig.classList.toggle('active', type === 'original');
    const btnCmp = document.getElementById('btn-sd-attempt-compare');
    if (btnCmp) btnCmp.classList.toggle('active', type === 'compare');

    if (type === 'compare') {
        renderAttemptComparison();
        return;
    }

    const targetRecord = type === 'original'
        ? currentOriginalRecordForExamined
        : currentRemedialRecordForExamined;

    if (targetRecord) {
        currentExaminedRecord = targetRecord;
        renderExaminedRecordView(targetRecord, type);
    }
}
window.switchStudentDetailAttempt = switchStudentDetailAttempt;

// ✅ Apakah lembar jawaban sesi ini berasal dari data asli (bukan perkiraan dari nilai)?
function recordHasRealAnswers(r) {
    if (!r) return false;
    if (Array.isArray(r.detailedAnswers) && r.detailedAnswers.some(it => it !== null && it !== undefined)) return true;
    return Array.isArray(r.studentAnswers) && r.studentAnswers.some(a => Array.isArray(a) ? a.length > 0 : (a !== null && a !== undefined));
}

function renderAttemptComparison() {
    const container = document.getElementById('sd-questions-list');
    if (!container || !currentOriginalRecordForExamined || !currentRemedialRecordForExamined) return;
    const o = currentOriginalRecordForExamined, r = currentRemedialRecordForExamined;
    const oReal = recordHasRealAnswers(o), rReal = recordHasRealAnswers(r);
    const oList = reconstructStudentAnswers(o), rList = reconstructStudentAnswers(r);
    let improved = 0, worsened = 0, same = 0;
    const cell = (item, real) => {
        const mark = item.isCorrect ? '✔️' : '❌';
        const txt = (item.selectedText || ['-']).join('; ');
        return `<div style="font-weight:800;color:${item.isCorrect ? 'var(--success)' : 'var(--danger)'};">${mark}${real ? '' : ' ≈'}</div><div style="font-size:0.72rem;color:var(--text-secondary);">${escapeHtml(String(txt).slice(0, 140))}</div>`;
    };
    const rows = oList.map((oi, idx) => {
        const ri = rList[idx] || { isCorrect: false, selectedText: ['-'] };
        let change = '＝ Tetap benar', color = 'var(--text-muted)';
        if (!oi.isCorrect && ri.isCorrect) { change = '⬆ Membaik'; color = 'var(--success)'; improved++; }
        else if (oi.isCorrect && !ri.isCorrect) { change = '⬇ Memburuk'; color = 'var(--danger)'; worsened++; }
        else if (!oi.isCorrect && !ri.isCorrect) { change = '✖ Tetap salah'; color = '#fbbf24'; same++; }
        else same++;
        return `<tr style="border-top:1px solid rgba(148,163,184,0.2);">
            <td style="padding:6px 8px;font-weight:800;vertical-align:top;">${idx + 1}</td>
            <td style="padding:6px 8px;font-size:0.76rem;vertical-align:top;">${escapeHtml(String(oi.questionText || '').slice(0, 110))}</td>
            <td style="padding:6px 8px;vertical-align:top;">${cell(oi, oReal)}</td>
            <td style="padding:6px 8px;vertical-align:top;">${cell(ri, rReal)}</td>
            <td style="padding:6px 8px;font-weight:800;color:${color};white-space:nowrap;vertical-align:top;">${change}</td></tr>`;
    }).join('');
    const warn = (!oReal || !rReal)
        ? `<div style="margin-bottom:8px;padding:8px 10px;border-radius:8px;background:rgba(251,191,36,0.12);border:1px solid rgba(251,191,36,0.4);font-size:0.78rem;color:#fbbf24;">⚠️ Tanda ≈ berarti jawaban asli sesi tersebut tidak tersimpan; tampilan hanya perkiraan dari nilai dan jumlah soal salah, bukan jawaban sebenarnya siswa.</div>` : '';
    container.innerHTML = `${warn}
        <div style="margin-bottom:8px;font-size:0.82rem;font-weight:700;">⚖️ Pertama: <span style="color:var(--accent);">${Number(o.score) || 0}</span> (${escapeHtml(o.date || '-')}) &nbsp;➔&nbsp; Remedial: <span style="color:var(--accent);">${Number(r.score) || 0}</span> (${escapeHtml(r.date || '-')}) &nbsp;|&nbsp; ⬆ ${improved} membaik, ⬇ ${worsened} memburuk, ✖ ${same} tidak berubah/tetap salah</div>
        <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:0.8rem;">
        <thead><tr style="text-align:left;color:var(--text-muted);font-size:0.72rem;text-transform:uppercase;"><th style="padding:6px 8px;">No</th><th style="padding:6px 8px;">Soal</th><th style="padding:6px 8px;">Pengerjaan Pertama</th><th style="padding:6px 8px;">Remedial</th><th style="padding:6px 8px;">Perubahan</th></tr></thead>
        <tbody>${rows}</tbody></table></div>`;
}
window.renderAttemptComparison = renderAttemptComparison;

function renderExaminedRecordView(record, attemptType = 'remedial') {
    const isOriginalView = attemptType === 'original';
    const isPass = record.score >= 80 && !record.isCheated;
    const tabSwitchCount = record.tabSwitchCount || 0;
    const isCheated = record.isCheated || tabSwitchCount >= 3;

    const subtitleEl = document.getElementById('sd-header-subtitle');
    if (subtitleEl) {
        subtitleEl.textContent = `Pemeriksaan Rinci Lembar Jawaban Siswa — ${record.name} (${record.class || '-'}) • ${isOriginalView ? 'Sesi Awal (Sebelum Remedial)' : (record.isRemedial ? 'Sesi Ujian Remedial (20 Nov 2026)' : 'Sesi Ujian Utama')}`;
    }

    const summaryGrid = document.getElementById('sd-summary-grid');
    if (summaryGrid) {
        summaryGrid.innerHTML = `
            <div>
                <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase;">Nama Siswa</div>
                <div style="font-weight: 800; color: var(--text); font-size: 0.95rem;">${escapeHtml(record.name)}</div>
            </div>
            <div>
                <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase;">Kelas & Sesi</div>
                <div style="font-weight: 800; color: var(--accent); font-size: 0.92rem;">
                    ${escapeHtml(record.class || '-')} 
                    <span style="font-size: 0.7rem; color: ${isOriginalView ? 'var(--warning)' : '#38bdf8'}; font-weight: 700;">(${isOriginalView ? 'Awal' : (record.isRemedial ? 'Remedi' : 'Utama')})</span>
                </div>
            </div>
            <div>
                <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase;">Nilai & Status</div>
                <div style="font-weight: 800; font-size: 0.95rem;">
                    <span style="color: ${isPass ? 'var(--success)' : 'var(--danger)'};">${Number(record.score) || 0}</span> 
                    <span class="kkm-pill ${isPass ? 'passed' : 'remedial'}" style="font-size: 0.65rem; padding: 2px 6px;">${isPass ? 'LULUS KKM' : (isCheated ? 'DISKUALIFIKASI' : 'REMEDIAL')}</span>
                </div>
            </div>
            <div>
                <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase;">Jawaban Benar / Salah</div>
                <div style="font-weight: 700; font-size: 0.9rem;">
                    <span style="color: var(--success);">✔️ ${Number(record.correct) || 0}</span>${Number(record.partialCount) > 0 ? ` <small style="color: var(--warning, #d97706); font-weight: 600;">(${Number(record.partialCount)} sebagian)</small>` : ''} / 
                    <span style="color: var(--danger);">❌ ${(Number(record.total) || 20) - (Number(record.correct) || 0)}</span>
                </div>
            </div>
            <div>
                <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase;">Durasi & Waktu</div>
                <div style="font-size: 0.8rem; color: var(--text-secondary);">${escapeHtml(record.duration || '-')} (${escapeHtml(record.time || '-')})</div>
            </div>
            <div>
                <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase;">Integritas & Anti-Cheat</div>
                <div style="font-weight: 800; font-size: 0.82rem; color: ${isCheated ? 'var(--danger)' : (tabSwitchCount > 0 ? '#fbbf24' : 'var(--success)')};">
                    ${isCheated
                ? `🚨 Diskualifikasi (${tabSwitchCount}x Keluar/Split Tab)`
                : (tabSwitchCount > 0
                    ? `⚠️ Terdeteksi ${tabSwitchCount}x Keluar Tab`
                    : '🛡️ Bersih (0x Keluar Tab)')}
                </div>
            </div>
        `;
    }

    const detailedList = reconstructStudentAnswers(record);
    const wrongCount = detailedList.filter(d => !d.isCorrect).length;
    const correctCount = detailedList.filter(d => d.isCorrect).length;

    const countAllEl = document.getElementById('sd-count-all');
    const countWrongEl = document.getElementById('sd-count-wrong');
    const countCorrectEl = document.getElementById('sd-count-correct');
    if (countAllEl) countAllEl.textContent = detailedList.length;
    if (countWrongEl) countWrongEl.textContent = wrongCount;
    if (countCorrectEl) countCorrectEl.textContent = correctCount;

    // 📊 Render Kartu Penguasaan Materi (Khusus Tryout Terpadu 60 Soal)
    let tb = record.topicBreakdown;
    if (!tb && (record.moduleId === 'modul_tryout_terpadu' || detailedList.length === 60)) {
        const topicsMeta = {
            M1: { code: 'M1', title: 'Literasi Digital & Ekosistem Periksa Fakta', icon: '🕵️' },
            M2: { code: 'M2', title: 'Web Browser, Search Engine, & Manajemen Konten', icon: '🌐' },
            M3: { code: 'M3', title: 'Digitalisasi Budaya, Profesi Informatika, & HKI', icon: '🏛️' },
            M4: { code: 'M4', title: 'Etika, Privasi, dan Keamanan Digital', icon: '🛡️' },
            M5: { code: 'M5', title: 'Infrastruktur Jaringan Komputer & Keamanan Siber', icon: '⚡' },
            M6: { code: 'M6', title: 'Aplikasi Perkantoran (MS Word, Mail Merge, & MS Excel)', icon: '📊' }
        };
        tb = {};
        Object.keys(topicsMeta).forEach(code => {
            tb[code] = { ...topicsMeta[code], total: 0, correct: 0, score: 0 };
        });
        detailedList.forEach((item, idx) => {
            const mCode = `M${Math.floor(idx / 10) + 1}`;
            if (tb[mCode]) {
                tb[mCode].total += 1;
                if (item.isCorrect) tb[mCode].correct += 1;
            }
        });
        Object.keys(tb).forEach(code => {
            const item = tb[code];
            item.score = item.total > 0 ? Math.round((item.correct / item.total) * 100) : 0;
        });
    }

    const topicWrap = document.getElementById('sd-topic-breakdown-wrap');
    if (topicWrap) {
        if (tb && Object.keys(tb).length > 0) {
            topicWrap.style.display = 'block';
            let cardsHtml = `
                <div style="background: rgba(99,102,241,0.06); border: 1px solid rgba(99,102,241,0.25); border-radius: 12px; padding: 10px 14px; margin-bottom: 10px;">
                    <div style="font-size: 0.78rem; font-weight: 800; color: #a5b4fc; margin-bottom: 8px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px;">
                        <span>🎯 Rekapitulasi Penguasaan per Materi (Tryout 60 Soal):</span>
                        <span style="font-size: 0.7rem; color: var(--text-muted); font-weight: 500;">(Klik kartu untuk memfilter 10 butir soal materi terkait)</span>
                    </div>
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px;">
            `;
            Object.keys(tb).forEach(code => {
                const item = tb[code];
                const isItemPassed = item.score >= 80;
                cardsHtml += `
                    <div class="sd-topic-card" data-topic="${code}" onclick="filterStudentDetail('${code}')" style="cursor: pointer; background: rgba(255,255,255,0.03); border: 1px solid ${isItemPassed ? 'rgba(16,185,129,0.3)' : 'rgba(244,63,94,0.3)'}; border-radius: 8px; padding: 8px 10px; transition: all 0.2s;" title="Klik untuk memfilter dan menampilkan 10 soal ${escapeHtml(item.title)}">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <span style="font-weight: 800; font-size: 0.8rem; color: #e2e8f0;">${item.icon || '📌'} ${code}</span>
                            <span style="font-weight: 800; font-size: 0.85rem; color: ${isItemPassed ? '#34d399' : '#fb7185'};">${item.score}/100</span>
                        </div>
                        <div style="font-size: 0.72rem; color: var(--text-muted); line-height: 1.2; margin-bottom: 4px;">${escapeHtml(item.title)}</div>
                        <div style="font-size: 0.7rem; color: var(--text-secondary); display: flex; justify-content: space-between;">
                            <span>Benar: ${item.correct}/${item.total}</span>
                            <span style="font-weight: 700; color: ${isItemPassed ? '#34d399' : '#fb7185'};">${isItemPassed ? 'TUNTAS' : 'REMEDIAL'}</span>
                        </div>
                    </div>
                `;
            });
            cardsHtml += '</div></div>';
            topicWrap.innerHTML = cardsHtml;
        } else {
            topicWrap.style.display = 'none';
            topicWrap.innerHTML = '';
        }
    }

    filterStudentDetail('all');
}

function openStudentDetailModal(recordOrIdx, initialTopicFilter) {
    if (typeof sfxClick === 'function') sfxClick();
    let record = null;
    if (typeof recordOrIdx === 'object' && recordOrIdx !== null) {
        record = recordOrIdx;
    } else {
        const allRecords = loadRecords();
        const filterClass = document.getElementById('filter-class').value;
        const records = filterClass === 'all' ? allRecords : allRecords.filter(r => r.class === filterClass);
        const sorted = [...records].sort((a, b) => b.score - a.score || (a.timestamp || 0) - (b.timestamp || 0));
        record = sorted[recordOrIdx];
    }
    if (!record) return;

    currentExaminedPrimaryRecord = record;
    currentExaminedFilter = 'all';

    // 🔍 ANALISIS APAKAH SISWA INI MEMILIKI RIWAYAT DUA SESI (SEBELUM & SESUDAH REMEDIAL)
    const hasRemedialHistory = !!(record.isRemedial || (record.originalScore !== null && record.originalScore !== undefined && Number(record.originalScore) !== Number(record.score)));
    const switcherWrap = document.getElementById('sd-attempt-switcher-wrap');
    const btnRem = document.getElementById('btn-sd-attempt-remedial');
    const btnOrig = document.getElementById('btn-sd-attempt-original');
    const switcherLabel = document.getElementById('sd-attempt-switcher-label');

    if (hasRemedialHistory) {
        const origScore = Number(record.originalScore !== null && record.originalScore !== undefined ? record.originalScore : 0);
        const remScore = Number(record.remedialScore !== null && record.remedialScore !== undefined ? record.remedialScore : record.score);
        const totalQ = Number(record.total) || 20;

        // 🧾 Gunakan snapshot sesi ASLI (jawaban pertama vs remedial dipisah, tidak dicampur & tidak dikarang)
        const fromSnap = (snap, base) => ({
            ...base,
            ...(snap ? {
                score: Number(snap.score),
                correct: snap.correct !== undefined ? Number(snap.correct) : base.correct,
                total: Number(snap.total) || totalQ,
                partialCount: snap.partialCount,
                wrongQuestions: Array.isArray(snap.wrongQuestions) ? snap.wrongQuestions : [],
                detailedAnswers: snap.detailedAnswers || [],
                studentAnswers: snap.studentAnswers || [],
                date: snap.date || '-', time: snap.time || '-', duration: snap.duration || '-',
                tabSwitchCount: snap.tabSwitchCount || 0
            } : {})
        });
        const remSnap = record.remedialAttempt || null;
        const firstSnap = record.firstAttempt || null;

        currentRemedialRecordForExamined = fromSnap(remSnap, {
            ...record,
            score: remScore,
            correct: record.correct !== undefined ? Number(record.correct) : Math.round((remScore / 100) * totalQ),
            total: totalQ,
            isRemedial: true,
            sessionType: 'remedial'
        });
        currentRemedialRecordForExamined.__sessionSnapshot = !!remSnap;

        currentOriginalRecordForExamined = fromSnap(firstSnap, {
            ...record,
            score: origScore,
            correct: Math.max(0, Math.min(totalQ, Math.round((origScore / 100) * totalQ))),
            total: totalQ,
            wrongQuestions: [],
            detailedAnswers: [],
            studentAnswers: [],
            isRemedial: false,
            duration: '-', time: '-', date: '-',
            sessionType: 'original'
        });
        currentOriginalRecordForExamined.__sessionSnapshot = !!firstSnap;

        if (switcherWrap) switcherWrap.style.display = 'flex';
        { const bc = document.getElementById('btn-sd-attempt-compare'); if (bc) bc.classList.remove('active'); }
        if (btnRem) {
            btnRem.textContent = `🔄 Sesi Remedial (${remScore})`;
            btnRem.classList.add('active');
        }
        if (btnOrig) {
            btnOrig.textContent = `📋 Sebelum Remedial (${origScore})`;
            btnOrig.classList.remove('active');
        }
        if (switcherLabel) {
            switcherLabel.textContent = `Klik tombol untuk beralih lembar jawaban: Sebelum Remedial, Sesudah Remedial, atau Bandingkan`;
        }
        currentExaminedAttemptType = 'remedial';
        currentExaminedRecord = currentRemedialRecordForExamined;
    } else {
        if (switcherWrap) switcherWrap.style.display = 'none';
        currentRemedialRecordForExamined = record;
        currentOriginalRecordForExamined = null;
        currentExaminedRecord = record;
        currentExaminedAttemptType = 'single';
    }

    renderExaminedRecordView(currentExaminedRecord, currentExaminedAttemptType);
    const modalEl = document.getElementById('student-detail-modal');
    if (modalEl) modalEl.classList.add('active');
    if (initialTopicFilter) {
        setTimeout(() => filterStudentDetail(initialTopicFilter), 50);
    }
}

function filterStudentDetail(filterType) {
    if (typeof sfxClick === 'function') sfxClick();
    currentExaminedFilter = filterType;
    ['all', 'wrong', 'correct'].forEach(f => {
        const tab = document.getElementById(`sd-tab-${f}`);
        if (tab) tab.classList.toggle('active', f === filterType);
    });
    // Sorot kartu topik yang aktif
    if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
        document.querySelectorAll('.sd-topic-card').forEach(card => {
            const t = card.getAttribute('data-topic');
            if (t === filterType) {
                card.style.borderColor = '#818cf8';
                card.style.boxShadow = '0 0 12px rgba(129,140,248,0.4)';
            } else {
                card.style.borderColor = '';
                card.style.boxShadow = '';
            }
        });
    }
    renderStudentDetailQuestions();
}

function renderStudentDetailQuestions() {
    if (!currentExaminedRecord) return;
    if (currentExaminedAttemptType === 'compare') { renderAttemptComparison(); return; }
    const container = document.getElementById('sd-questions-list');
    container.innerHTML = '';
    if (!recordHasRealAnswers(currentExaminedRecord)) {
        container.innerHTML += `<div style="margin-bottom:8px;padding:8px 10px;border-radius:8px;background:rgba(251,191,36,0.12);border:1px solid rgba(251,191,36,0.4);font-size:0.78rem;color:#fbbf24;">⚠️ Jawaban asli siswa pada sesi ini tidak tersimpan. Pilihan jawaban di bawah adalah PERKIRAAN dari nilai dan jumlah soal salah, bukan jawaban sebenarnya.</div>`;
    }

    const topicsTitleMap = {
        M1: 'Materi 1: Literasi Digital & Ekosistem Periksa Fakta',
        M2: 'Materi 2: Web Browser, Search Engine & Manajemen Konten',
        M3: 'Materi 3: Digitalisasi Budaya, Profesi Informatika & HKI',
        M4: 'Materi 4: Etika, Privasi & Keamanan Digital',
        M5: 'Materi 5: Infrastruktur Jaringan & Keamanan Siber',
        M6: 'Materi 6: Aplikasi Perkantoran (MS Word, Excel & Mail Merge)'
    };

    if (['M1', 'M2', 'M3', 'M4', 'M5', 'M6'].includes(currentExaminedFilter)) {
        container.innerHTML += `
            <div style="margin-bottom:12px;padding:8px 12px;border-radius:8px;background:rgba(99,102,241,0.15);border:1px solid rgba(99,102,241,0.4);color:#a5b4fc;font-size:0.82rem;font-weight:700;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
                <span>🎯 Menampilkan 10 Butir Soal ${topicsTitleMap[currentExaminedFilter]}</span>
                <button type="button" class="btn btn-secondary" style="padding:2px 10px;font-size:0.72rem;border-radius:6px;" onclick="filterStudentDetail('all')">Tampilkan Semua 60 Soal</button>
            </div>
        `;
    }

    const detailedList = reconstructStudentAnswers(currentExaminedRecord);

    const wrongList = detailedList.filter(d => !d.isCorrect);
    const correctList = detailedList.filter(d => d.isCorrect);

    // Update Quick Question Navigator Pills (20 Pills)
    const navGrid = document.getElementById('sd-nav-grid');
    if (navGrid) {
        navGrid.innerHTML = '';
        detailedList.forEach((item, idx) => {
            const pill = document.createElement('button');
            const isRight = item.isCorrect;
            pill.className = `btn ${isRight ? 'btn-success' : 'btn-danger'}`;
            pill.style.cssText = `
                padding: 5px 9px; font-size: 0.74rem; font-weight: 800; border-radius: 8px;
                background: ${isRight ? 'rgba(16,185,129,0.18)' : 'rgba(244,63,94,0.18)'};
                border: 1px solid ${isRight ? 'rgba(16,185,129,0.45)' : 'rgba(244,63,94,0.45)'};
                color: ${isRight ? '#34d399' : '#fda4af'};
                cursor: pointer; transition: all 0.2s;
            `;
            pill.innerHTML = `Soal ${idx + 1} ${isRight ? '✅' : '❌'}`;
            pill.title = `Soal ${idx + 1}: ${isRight ? 'BENAR' : 'SALAH'} (Klik untuk lompat langsung)`;
            pill.onclick = () => {
                filterStudentDetail('all');
                setTimeout(() => {
                    const targetEl = document.getElementById(`sd-q-card-${item.qIndex}`);
                    if (targetEl) targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 50);
            };
            navGrid.appendChild(pill);
        });
    }

    const navCorrectCount = document.getElementById('sd-nav-correct-count');
    const navWrongCount = document.getElementById('sd-nav-wrong-count');
    if (navCorrectCount) navCorrectCount.textContent = correctList.length;
    if (navWrongCount) navWrongCount.textContent = wrongList.length;

    const filtered = detailedList.filter((item, idx) => {
        if (currentExaminedFilter === 'wrong') return !item.isCorrect;
        if (currentExaminedFilter === 'correct') return item.isCorrect;
        if (['M1', 'M2', 'M3', 'M4', 'M5', 'M6'].includes(currentExaminedFilter)) {
            const itemTopic = item.topicCode || (item.topic ? item.topic.toUpperCase() : null) || `M${Math.floor((item.qIndex !== undefined ? item.qIndex : idx) / 10) + 1}`;
            return itemTopic === currentExaminedFilter;
        }
        return true;
    });

    if (filtered.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; padding: 35px 20px; color: var(--text-muted); background: rgba(255,255,255,0.02); border-radius: 12px; border: 1px dashed var(--glass-border);">
                <div style="font-size: 2.8rem; margin-bottom: 8px;">🎉</div>
                <h4 style="color: var(--accent); margin-bottom: 4px;">Tidak Ada Butir Soal Pada Kategori Ini</h4>
                <p style="font-size: 0.85rem;">Siswa berhasil menjawab seluruh soal dengan benar atau tidak ada data yang cocok dengan filter.</p>
            </div>
        `;
        return;
    }

    const letters = ['A', 'B', 'C', 'D', 'E'];

    filtered.forEach((item) => {
        const card = document.createElement('div');
        card.id = `sd-q-card-${item.qIndex}`;
        card.className = `sd-card ${item.isCorrect ? 'correct' : 'wrong'}`;

        const diffStr = item.difficulty === 'Easy' ? '🟢 Mudah' : (item.difficulty === 'Hard' ? '🔴 Sulit' : '🟡 Sedang');
        const diffClass = item.difficulty === 'Easy' ? 'diff-easy' : (item.difficulty === 'Hard' ? 'diff-hard' : 'diff-medium');

        const statusBadge = item.isCorrect
            ? '<span class="kkm-pill passed" style="font-size: 0.75rem; padding: 3px 8px; font-weight: 800;">✅ JAWABAN BENAR (+1 POIN)</span>'
            : '<span class="kkm-pill remedial" style="font-size: 0.75rem; padding: 3px 8px; font-weight: 800;">❌ JAWABAN SALAH (0 POIN)</span>';

        const activeQ = getActiveQuizData();
        const optList = item.options || (activeQ[item.qIndex] ? activeQ[item.qIndex].options : []);
        let optionsBreakdownHtml = '<div style="display: flex; flex-direction: column; gap: 6px; margin: 12px 0;">';

        optList.forEach((optText, optIdx) => {
            const isSelected = item.selectedIndices && item.selectedIndices.includes(optIdx);
            const isCorrectKey = item.correctIndices && item.correctIndices.includes(optIdx);

            let optBg = 'rgba(255,255,255,0.03)';
            let optBorder = 'var(--glass-border)';
            let optColor = 'var(--text-secondary)';
            let tag = '';

            if (isSelected && isCorrectKey) {
                optBg = 'rgba(16,185,129,0.18)';
                optBorder = 'rgba(16,185,129,0.6)';
                optColor = '#34d399';
                tag = '<span style="background: var(--success); color: white; padding: 3px 9px; border-radius: 6px; font-size: 0.72rem; font-weight: 800; box-shadow: 0 0 10px rgba(16,185,129,0.35);">✅ PILIHAN SISWA (BENAR)</span>';
            } else if (isSelected && !isCorrectKey) {
                optBg = 'rgba(244,63,94,0.18)';
                optBorder = 'rgba(244,63,94,0.65)';
                optColor = '#fda4af';
                tag = '<span style="background: var(--danger); color: white; padding: 3px 9px; border-radius: 6px; font-size: 0.72rem; font-weight: 800; box-shadow: 0 0 10px rgba(244,63,94,0.35);">❌ PILIHAN SISWA (SALAH)</span>';
            } else if (!isSelected && isCorrectKey) {
                optBg = 'rgba(16,185,129,0.08)';
                optBorder = 'rgba(16,185,129,0.45)';
                optColor = '#34d399';
                tag = '<span style="background: rgba(16,185,129,0.22); color: #34d399; border: 1px solid rgba(16,185,129,0.5); padding: 3px 9px; border-radius: 6px; font-size: 0.72rem; font-weight: 800;">🔑 KUNCI JAWABAN BENAR</span>';
            }

            optionsBreakdownHtml += `
                <div style="display: flex; justify-content: space-between; align-items: center; background: ${optBg}; border: 1px solid ${optBorder}; border-radius: 8px; padding: 8px 12px; font-size: 0.84rem; color: ${optColor}; gap: 8px;">
                    <div style="display: flex; align-items: flex-start; gap: 8px; flex: 1;">
                        <span style="font-weight: 800; font-family: var(--font-mono); color: var(--accent);">${letters[optIdx] || (optIdx + 1)}.</span>
                        <span style="line-height: 1.4;">${escapeHtml(optText)}</span>
                    </div>
                    <div style="white-space: nowrap;">${tag}</div>
                </div>
            `;
        });
        optionsBreakdownHtml += '</div>';

        let caseHtml = '';
        if (item.caseStudy) {
            caseHtml = `
                <div style="background: rgba(234,179,8,0.06); border-left: 3px solid var(--warning); padding: 8px 12px; border-radius: 0 8px 8px 0; margin-bottom: 10px; font-size: 0.85rem; font-style: italic; color: #fde68a;">
                    <strong>📁 Bukti Kasus:</strong> ${escapeHtml(item.caseStudy)}
                </div>
            `;
        }

        const studentAnsStr = (item.selectedIndices && item.selectedIndices.length > 0 && optList.length > 0)
            ? item.selectedIndices.map(idx => `<strong>[${letters[idx] || (idx + 1)}]</strong> ${escapeHtml(optList[idx] || (item.selectedText && item.selectedText[0]) || '')}`).join('<br>• ')
            : ((item.selectedText && item.selectedText.length > 0)
                ? item.selectedText.map(t => escapeHtml(t)).join('<br>• ')
                : '<em style="color: var(--text-muted);">(Tidak Ada Jawaban Dipilih / Waktu Habis)</em>');

        const correctAnsStr = (item.correctIndices && item.correctIndices.length > 0 && optList.length > 0)
            ? item.correctIndices.map(idx => `<strong>[${letters[idx] || (idx + 1)}]</strong> ${escapeHtml(optList[idx] || (item.correctText && item.correctText[0]) || '')}`).join('<br>• ')
            : ((item.correctText && item.correctText.length > 0)
                ? item.correctText.map(t => escapeHtml(t)).join('<br>• ')
                : '-');

        card.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; border-bottom: 1px dashed var(--glass-border); padding-bottom: 8px;">
                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                    <span style="font-weight: 800; color: var(--accent); font-size: 1rem;">Soal #${item.questionNumber || (item.qIndex + 1)} (Nomor Master: #${item.qIndex + 1})</span>
                    <span class="q-badge ${diffClass}" style="font-size: 0.7rem; padding: 2px 8px; margin: 0;">${diffStr}</span>
                </div>
                <div>${statusBadge}</div>
            </div>

            ${caseHtml}

            <div style="font-weight: 700; font-size: 0.94rem; color: var(--text); line-height: 1.5; margin-bottom: 8px;">
                ${escapeHtml(item.questionText)}
            </div>

            <!-- Full Options List Breakdown with A, B, C, D, E -->
            <div style="font-size: 0.75rem; font-weight: 800; color: var(--text-muted); text-transform: uppercase; margin-top: 10px; letter-spacing: 0.5px;">
                📝 Pilihan Jawaban & Evaluasi Opsi:
            </div>
            ${optionsBreakdownHtml}

            <!-- Comparison Box -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; margin-bottom: 12px;">
                <!-- Student's Choice -->
                <div style="background: ${item.isCorrect ? 'rgba(16,185,129,0.08)' : 'rgba(244,63,94,0.08)'}; border: 1px solid ${item.isCorrect ? 'rgba(16,185,129,0.3)' : 'rgba(244,63,94,0.3)'}; border-radius: 10px; padding: 10px 12px;">
                    <div style="font-size: 0.75rem; font-weight: 800; color: ${item.isCorrect ? 'var(--success)' : '#fb7185'}; text-transform: uppercase; margin-bottom: 4px;">
                        ${item.isCorrect
                ? (item.hasRealAnswer === false ? '✔️ Jawaban Siswa Tercatat Sesuai Kunci (Benar):' : '✔️ Jawaban Yang Dipilih Siswa (Benar):')
                : (item.hasRealAnswer === false ? '❌ Catatan Jawaban Siswa (Pilihan Opsi Tidak Tersimpan):' : '❌ Jawaban Yang Dipilih Siswa (Salah):')}
                    </div>
                    <div style="font-size: 0.88rem; font-weight: 700; color: ${item.isCorrect ? '#34d399' : '#fda4af'}; line-height: 1.4;">
                        ${studentAnsStr}
                    </div>
                </div>

                <!-- Correct Key -->
                <div style="background: rgba(16,185,129,0.08); border: 1px solid rgba(16,185,129,0.3); border-radius: 10px; padding: 10px 12px;">
                    <div style="font-size: 0.75rem; font-weight: 800; color: var(--success); text-transform: uppercase; margin-bottom: 4px;">
                        🔑 Kunci Jawaban Valid:
                    </div>
                    <div style="font-size: 0.88rem; font-weight: 700; color: #34d399; line-height: 1.4;">
                        ${correctAnsStr}
                    </div>
                </div>
            </div>

            <!-- Explanation & Reason -->
            <div style="background: rgba(255,255,255,0.04); border-left: 3px solid ${item.isCorrect ? 'var(--success)' : 'var(--danger)'}; border-radius: 0 10px 10px 0; padding: 12px 16px; font-size: 0.85rem; color: var(--text-secondary); line-height: 1.5;">
                💡 <strong style="color: var(--accent);">Alasan / Pembahasan Mengapa ${item.isCorrect ? 'Benar' : 'Salah'}:</strong><br>
                <span style="color: var(--text);">${escapeHtml(item.explanation || '-')}</span>
            </div>
        `;
        container.appendChild(card);
    });
}

function closeStudentDetailModal() {
    sfxClick();
    document.getElementById('student-detail-modal').classList.remove('active');
    currentExaminedRecord = null;
}

// ============================================================
//  📊 TEACHER DASHBOARD
// ============================================================
let dashRefreshInterval = null;
let _prevDashFingerprint = '';

function _dashRecordsFingerprint(records) {
    if (!Array.isArray(records) || records.length === 0) return '0';
    let sum = 0;
    for (let i = 0; i < records.length; i++) {
        sum += Number(records[i] && records[i].score) || 0;
    }
    return `${records.length}:${sum}`;
}

function startDashboardAutoRefresh() {
    if (dashRefreshInterval) clearInterval(dashRefreshInterval);
    const initial = loadRecords();
    prevRecordCount = initial.length;
    _prevDashFingerprint = _dashRecordsFingerprint(initial);
    dashRefreshInterval = setInterval(async () => {
        if (screens.teacher && screens.teacher.classList.contains('active')) {
            if (typeof document !== 'undefined' && document.hidden) return;
            // Tarik pembaruan nilai terkini dari Cloud Supabase secara otomatis (jeda 12 dtk agar bebas lag)
            if (typeof syncWithBackend === 'function') {
                await syncWithBackend(false);
            }
            const records = loadRecords();
            const fp = _dashRecordsFingerprint(records);
            if (fp !== _prevDashFingerprint) {
                if (records.length > prevRecordCount) sfxNewData();
                prevRecordCount = records.length;
                _prevDashFingerprint = fp;
                renderDashboard();
            }
        } else {
            clearInterval(dashRefreshInterval);
            dashRefreshInterval = null;
        }
    }, 12000);
}

function renderClassMatrix(records) {
    const tbody = document.getElementById('matrix-tbody');
    if (!tbody) return;

    const activeQuestions = getActiveQuizData();
    const totalQ = activeQuestions.length > 0 ? activeQuestions.length : 20;

    // Sinkronisasi header matriks (S1..S20) secara dinamis jika jumlah soal berbeda
    const theadRow = document.getElementById('matrix-thead-row');
    if (theadRow && Number(theadRow.dataset.totalQ || 0) !== totalQ) {
        theadRow.dataset.totalQ = String(totalQ);
        let thHtml = `
            <th style="text-align: left; min-width: 140px; padding: 10px 12px;">Nama Siswa</th>
            <th style="min-width: 60px;">Kelas</th>
            <th style="min-width: 50px;">Skor</th>
        `;
        for (let i = 1; i <= totalQ; i++) {
            thHtml += `<th style="min-width: 28px; padding: 6px 2px;" title="Soal ${i}">S${i}</th>`;
        }
        thHtml += `<th style="min-width: 80px; padding: 6px 10px;">Aksi</th>`;
        theadRow.innerHTML = thHtml;
    }

    if (!records || records.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${totalQ + 4}" style="padding: 24px; color: var(--text-muted);">Belum ada data siswa untuk matriks butir soal.</td></tr>`;
        return;
    }

    const sorted = [...records].sort((a, b) => b.score - a.score || (a.timestamp || 0) - (b.timestamp || 0));
    const qCorrectCounts = new Array(totalQ).fill(0);
    const matrixRowsHtml = [];

    sorted.forEach((r, rowIdx) => {
        const detailedList = reconstructStudentAnswers(r);

        let questionCells = '';
        for (let qIdx = 0; qIdx < totalQ; qIdx++) {
            const qItem = detailedList[qIdx];
            const isRight = qItem ? qItem.isCorrect : (r.score >= 80);
            if (isRight) qCorrectCounts[qIdx]++;
            questionCells += `
                <td style="padding: 6px 2px; font-size: 0.8rem; background: ${isRight ? 'rgba(16,185,129,0.08)' : 'rgba(244,63,94,0.08)'}; color: ${isRight ? 'var(--success)' : 'var(--danger)'}; cursor: pointer; font-weight: 800;" 
                    title="Soal ${qIdx + 1}: ${isRight ? 'BENAR' : 'SALAH'} (${escapeHtml(r.name)}) - Klik untuk periksa"
                    onclick="openStudentDetailModal(${rowIdx})">
                    ${isRight ? '✅' : '❌'}
                </td>
            `;
        }

        matrixRowsHtml.push(`<tr>
            <td style="text-align: left; font-weight: 700; padding: 8px 12px;">${escapeHtml(r.name)}</td>
            <td><span style="font-family: var(--font-mono); color: var(--accent); font-size: 0.75rem;">${escapeHtml(r.class || '-')}</span></td>
            <td><span class="score-pill ${r.score >= 80 ? 'high' : (r.score >= 60 ? 'mid' : 'low')}" style="padding: 2px 6px; font-size: 0.75rem;">${r.score}</span></td>
            ${questionCells}
            <td style="padding: 6px 8px; white-space: nowrap;">
                <button class="btn-detail-row" style="padding: 3px 8px; font-size: 0.7rem;" onclick="openStudentDetailModal(${rowIdx})">
                    🔍 Detail
                </button>
            </td>
        </tr>`);
    });

    // Summary row: % Ketuntasan Soal
    let summaryCells = '';
    for (let qIdx = 0; qIdx < totalQ; qIdx++) {
        const count = qCorrectCounts[qIdx] || 0;
        const pct = Math.round((count / sorted.length) * 100);
        const color = pct >= 80 ? 'var(--success)' : (pct >= 60 ? 'var(--warning)' : 'var(--danger)');
        summaryCells += `
            <td style="padding: 6px 1px; font-size: 0.7rem; color: ${color}; font-weight: 700;" title="Ketuntasan Soal ${qIdx + 1}: ${pct}% (${count}/${sorted.length} siswa)">
                ${pct}%
            </td>
        `;
    }

    matrixRowsHtml.push(`<tr style="background: rgba(139,92,246,0.12); font-weight: 800; border-top: 2px solid var(--primary);">
        <td colspan="3" style="text-align: left; padding: 8px 12px; color: var(--accent); font-size: 0.75rem;">
            📈 % Ketuntasan Kelas
        </td>
        ${summaryCells}
        <td style="font-size: 0.7rem; color: var(--text-muted);">-</td>
    </tr>`);

    tbody.innerHTML = matrixRowsHtml.join('');
}

let currentSortColumn = 'score';
let currentSortOrder = 'desc';
let currentRosterStatusFilter = 'all'; // 'all', 'submitted', 'waiting'
window.currentRenderedRecords = [];

function selectModuleSegment(moduleId, syncToStudents = false) {
    if (typeof sfxClick === 'function') sfxClick();
    window.currentDashboardModuleFilter = moduleId;
    try {
        localStorage.setItem('quizmaster_dashboard_module_filter', moduleId);
    } catch (e) { }

    const filterModuleEl = document.getElementById('filter-module');
    if (filterModuleEl) {
        filterModuleEl.value = moduleId;
    }
    const btnsMap = {
        'all': 'btn-mod-filter-all',
        'modul_tryout_terpadu': 'btn-mod-filter-tryout',
        'modul_jaringan_keamanan': 'btn-mod-filter-jaringan',
        'modul_detektif_fakta': 'btn-mod-filter-fakta'
    };
    Object.keys(btnsMap).forEach(key => {
        const btn = document.getElementById(btnsMap[key]);
        if (btn) btn.classList.toggle('active', key === moduleId);
    });

    const indText = document.getElementById('active-module-indicator-text');
    if (indText) {
        if (moduleId === 'modul_tryout_terpadu') {
            indText.innerHTML = 'Menampilkan: 🎯 <strong>Tryout Terpadu 60 Soal (6 Materi)</strong> — Rekap Nilai M1 s.d M6 Sekaligus';
        } else if (moduleId === 'modul_jaringan_keamanan') {
            indText.innerHTML = 'Menampilkan: 🛡️ <strong>Modul Keamanan Jaringan Saja</strong> (Kuis lain disembunyikan)';
        } else if (moduleId === 'modul_detektif_fakta') {
            indText.innerHTML = 'Menampilkan: 🕵️ <strong>Modul Detektif Fakta Saja</strong> (Kuis lain disembunyikan)';
        } else if (moduleId === 'modul_hki_profesi_budaya') {
            indText.innerHTML = 'Menampilkan: 📘 <strong>Panduan Generasi Digital: Teknologi, Profesi, Budaya & HKI</strong>';
        } else if (moduleId === 'modul_etika_privasi_keamanan') {
            indText.innerHTML = 'Menampilkan: 🔐 <strong>Etika, Privasi & Keamanan Digital</strong>';
        } else {
            indText.innerHTML = 'Menampilkan: 📊 <strong>Komparasi Semua Modul (4 PH + Tryout Terpadu)</strong>';
        }
    }

    // Filter dashboard hanya mengubah tampilan guru. Penguncian/visibilitas siswa
    // hanya berubah setelah guru menekan tombol Terapkan.
    if (syncToStudents && typeof saveActiveExamModuleSetting === 'function') {
        saveActiveExamModuleSetting(moduleId);
    }

    if (typeof updateApplyButtonState === 'function') updateApplyButtonState(loadActiveExamModuleSetting());
    renderDashboard();
}
window.selectModuleSegment = selectModuleSegment;

function setRosterStatusFilter(filterKey) {
    if (typeof sfxClick === 'function') sfxClick();
    currentRosterStatusFilter = filterKey;
    const tabIds = {
        'all': 'tab-status-all',
        'both': 'tab-status-both',
        'only_fakta': 'tab-status-only1',
        'only_jaringan': 'tab-status-only2',
        'missing_one': 'tab-status-missing',
        'missing_tryout': 'tab-status-no-tryout',
        'waiting_both': 'tab-status-waiting-both',
        'submitted': 'tab-status-submitted',
        'waiting': 'tab-status-waiting'
    };
    Object.keys(tabIds).forEach(k => {
        const btn = document.getElementById(tabIds[k]);
        if (btn) btn.classList.toggle('active', k === filterKey);
    });
    renderDashboard();
}
window.setRosterStatusFilter = setRosterStatusFilter;

function toggleSort(col) {
    if (currentSortColumn === col) {
        currentSortOrder = currentSortOrder === 'asc' ? 'desc' : 'asc';
    } else {
        currentSortColumn = col;
        currentSortOrder = col === 'name' ? 'asc' : 'desc';
    }
    const selectEl = document.getElementById('sort-by');
    if (selectEl) {
        selectEl.value = `${currentSortColumn}_${currentSortOrder}`;
    }
    sfxClick();
    renderDashboard();
}

function remindStudent(name, cls, missingType = 'both') {
    sfxClick();
    let text = '';
    if (missingType === 'tryout') {
        text = `Pemberitahuan Tryout Informatika SMAN 4 Padang:\nHalo ${name} (${cls}), Anda tercatat belum menyelesaikan Tryout Terpadu 60 Soal (6 Materi). Silakan segera membuka platform kuis dan menyelesaikan Tryout sebelum batas waktu berakhir. Terima kasih. (Guru Pengampu: Muhammad Hafidh Putra Roshadi, S.Pd.)`;
    } else if (missingType === 'only_jaringan') {
        text = `Pemberitahuan Kuis Informatika SMAN 4 Padang:\nHalo ${name} (${cls}), Anda tercatat belum menyelesaikan Penilaian Harian Keamanan Jaringan. Silakan segera membuka platform kuis dan menyelesaikan evaluasi sebelum batas waktu berakhir. Terima kasih. (Guru Pengampu: Muhammad Hafidh Putra Roshadi, S.Pd.)`;
    } else if (missingType === 'only_fakta') {
        text = `Pemberitahuan Kuis Informatika SMAN 4 Padang:\nHalo ${name} (${cls}), Anda tercatat belum menyelesaikan Kuis Detektif Fakta. Silakan segera membuka platform kuis dan menyelesaikan evaluasi sebelum batas waktu berakhir. Terima kasih. (Guru Pengampu: Muhammad Hafidh Putra Roshadi, S.Pd.)`;
    } else {
        text = `Pemberitahuan Kuis Informatika SMAN 4 Padang:\nHalo ${name} (${cls}), Anda tercatat belum menyelesaikan evaluasi kuis Informatika Fase E. Silakan segera membuka platform kuis dan menyelesaikan evaluasi sebelum batas waktu berakhir. Terima kasih. (Guru Pengampu: Muhammad Hafidh Putra Roshadi, S.Pd.)`;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
            showToast(`Pesan pengingat untuk ${name} telah disalin.`, '✓');
        }).catch(() => {
            showToast(`Pengingat untuk ${name} (${cls}) disiapkan.`, '✓');
        });
    } else {
        showToast(`Pengingat untuk ${name} (${cls}) disiapkan.`, '✓');
    }
}
window.remindStudent = remindStudent;

function remindStudentByIndex(itemIdx) {
    const item = window.currentWaitingItems ? window.currentWaitingItems[itemIdx] : null;
    if (!item) return;
    remindStudent(item.name, item.class);
}
window.remindStudentByIndex = remindStudentByIndex;

let currentWaReminderCategory = 'all';

function setWaReminderCategory(category) {
    if (typeof sfxClick === 'function') sfxClick();
    const modSelect = document.getElementById('wa-remind-module');
    const isTryoutSel = modSelect && modSelect.value === 'modul_tryout_terpadu';
    currentWaReminderCategory = (isTryoutSel && category === 'remedial') ? 'all' : (category || 'all');

    // Update active button state
    ['all', 'unsubmitted', 'remedial'].forEach(cat => {
        const btn = document.getElementById(`btn-wa-cat-${cat}`);
        if (btn) {
            if (cat === currentWaReminderCategory) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        }
    });

    updateWaReminderPreview();
}
window.setWaReminderCategory = setWaReminderCategory;

function openWaReminderModal(selectedClass = null, selectedModule = null) {
    if (typeof sfxClick === 'function') sfxClick();
    const modal = document.getElementById('wa-reminder-modal');
    if (!modal) return;

    // Sync class dropdown
    const classSelect = document.getElementById('wa-remind-class');
    if (classSelect) {
        if (selectedClass) {
            classSelect.value = selectedClass;
        } else {
            const currentDashClass = document.getElementById('filter-class') ? document.getElementById('filter-class').value : 'all';
            classSelect.value = currentDashClass || 'all';
        }
    }

    // Sync module dropdown
    const modSelect = document.getElementById('wa-remind-module');
    if (modSelect) {
        if (selectedModule) {
            modSelect.value = selectedModule;
        } else {
            const currentDashMod = window.currentDashboardModuleFilter || (document.getElementById('filter-module') ? document.getElementById('filter-module').value : 'all');
            modSelect.value = currentDashMod || 'all';
        }
    }

    currentWaReminderCategory = 'all';
    ['all', 'unsubmitted', 'remedial'].forEach(cat => {
        const btn = document.getElementById(`btn-wa-cat-${cat}`);
        if (btn) {
            if (cat === 'all') btn.classList.add('active');
            else btn.classList.remove('active');
        }
    });

    modal.classList.add('active');
    updateWaReminderPreview();
}
window.openWaReminderModal = openWaReminderModal;

function closeWaReminderModal() {
    if (typeof sfxClick === 'function') sfxClick();
    const modal = document.getElementById('wa-reminder-modal');
    if (modal) modal.classList.remove('active');
}
window.closeWaReminderModal = closeWaReminderModal;

const WA_REMINDER_MODULES = [
    { id: 'modul_detektif_fakta', label: 'Detektif Fakta' },
    { id: 'modul_jaringan_keamanan', label: 'Jaringan & Keamanan' },
    { id: 'modul_hki_profesi_budaya', label: 'HKI, Profesi & Budaya' },
    { id: 'modul_etika_privasi_keamanan', label: 'Etika & Privasi' },
    { id: 'modul_tryout_terpadu', label: 'Try Out Terpadu' }
];

function getHumanModuleName(modId) {
    if (modId === 'modul_tryout_terpadu') return 'Try Out Terpadu 60 Soal (6 Materi)';
    if (!modId || modId === 'all') return 'Evaluasi Pembelajaran Informatika (Semua Modul)';
    if (modId === 'modul_jaringan_keamanan') return 'Penilaian Harian: Infrastruktur Jaringan & Keamanan Digital';
    if (modId === 'modul_detektif_fakta') return 'Misi Detektif Fakta: Uji Validitas Data';
    if (modId === 'modul_hki_profesi_budaya') return 'Penilaian Harian: Teknologi Digital, Profesi, Budaya & HKI';
    if (modId === 'modul_etika_privasi_keamanan') return 'Penilaian Harian: Etika, Privasi, dan Keamanan Digital';
    return modId;
}

function updateWaReminderPreview() {
    const classSelect = document.getElementById('wa-remind-class');
    const modSelect = document.getElementById('wa-remind-module');
    const selectedClass = classSelect ? classSelect.value : 'all';
    const selectedModule = modSelect ? modSelect.value : 'all';
    const isTryoutOnly = (selectedModule === 'modul_tryout_terpadu');

    if (isTryoutOnly && currentWaReminderCategory === 'remedial') {
        currentWaReminderCategory = 'all';
        ['all', 'unsubmitted', 'remedial'].forEach(c => {
            const b = document.getElementById(`btn-wa-cat-${c}`);
            if (b && b.classList && typeof b.classList.toggle === 'function') b.classList.toggle('active', c === 'all');
            else if (b && b.classList) {
                if (c === 'all') b.classList.add('active');
                else b.classList.remove('active');
            }
        });
    }

    const btnRemCat = document.getElementById('btn-wa-cat-remedial');
    if (btnRemCat && btnRemCat.style) btnRemCat.style.display = isTryoutOnly ? 'none' : '';
    const remBadgeEl = document.getElementById('wa-badge-remedial');
    if (remBadgeEl && remBadgeEl.parentElement && remBadgeEl.parentElement.style) {
        remBadgeEl.parentElement.style.display = isTryoutOnly ? 'none' : '';
        if (remBadgeEl.parentElement.previousElementSibling && remBadgeEl.parentElement.previousElementSibling.style) {
            remBadgeEl.parentElement.previousElementSibling.style.display = isTryoutOnly ? 'none' : '';
        }
    }

    const classes = (selectedClass === 'all')
        ? ['X E 1', 'X E 2', 'X E 3', 'X E 4', 'X E 5', 'X E 6']
        : [selectedClass];
    const showMods = (selectedModule === 'all');
    const modLabel = id => (WA_REMINDER_MODULES.find(m => m.id === id) || { label: id }).label;

    const allRecords = (typeof loadRecords === 'function') ? (loadRecords() || []) : [];

    const unsubmitted = [];
    const remedial = [];
    const passed = [];
    let hasExhaustedRemedialFail = false;
    let totalRoster = 0;

    classes.forEach(c => {
        let roster = (typeof STUDENT_ROSTER !== 'undefined' && STUDENT_ROSTER[c]) ? STUDENT_ROSTER[c] : [];
        if ((!roster || roster.length === 0) && c === 'KELAS DEMO') {
            const demoRecs = allRecords.filter(r => (typeof isClassEquivalent === 'function' ? isClassEquivalent(r.class, c) : (r.class || '').trim() === c));
            const distinctNames = Array.from(new Set(demoRecs.map(r => r.name).filter(Boolean)));
            roster = distinctNames.length > 0 ? distinctNames : ['Siswa Demo 1', 'Siswa Demo 2'];
        }
        totalRoster += roster.length;

        roster.forEach(name => {
            const studentAllRecs = allRecords.filter(r => {
                const nameMatches = (typeof isNameEquivalent === 'function')
                    ? isNameEquivalent(r.name, name)
                    : (r.name || '').trim().toLowerCase() === name.trim().toLowerCase();
                const classMatches = (typeof isClassEquivalent === 'function')
                    ? isClassEquivalent(r.class, c)
                    : (r.class || '').replace(/\s+/g, '').toUpperCase() === c.replace(/\s+/g, '').toUpperCase();
                return nameMatches && classMatches;
            });

            // "Semua Modul Aktif" dinilai PER MODUL: siswa harus tuntas di setiap modul,
            // dan khusus kategori Remedial tidak menyertakan Tryout Terpadu karena TO tidak bisa remedial.
            const modsToCheck = (selectedModule === 'all')
                ? WA_REMINDER_MODULES.filter(m => !(currentWaReminderCategory === 'remedial' && m.id === 'modul_tryout_terpadu')).map(m => m.id)
                : [selectedModule];
            const missingMods = [];
            const remedialMods = [];
            const exhaustedFailedMods = [];
            modsToCheck.forEach(modId => {
                const recs = studentAllRecs.filter(r => {
                    const rMod = (typeof normalizeModuleId === 'function')
                        ? normalizeModuleId(r.moduleId, r.id, r.date)
                        : (r.moduleId || 'modul_detektif_fakta');
                    return rMod === modId;
                });
                if (recs.length === 0) { missingMods.push(modId); return; }
                // Nilai efektif = terbaik antara nilai awal dan nilai remedial
                const best = Math.max(...recs.map(r => Math.max(Number(r.score) || 0, Number(r.remedialScore) || 0)));
                if (best < 80) {
                    const isTryoutNoRem = (modId === 'modul_tryout_terpadu');
                    const hasUsedRemedial = recs.some(r => (typeof isGenuineStudentRemedial === 'function')
                        ? isGenuineStudentRemedial(r)
                        : (!r.isCheated && !r.adjustedByTeacher && (!!r.remedialAttempt || !!r.isRemedial)));
                    if (isTryoutNoRem || hasUsedRemedial) {
                        exhaustedFailedMods.push({ id: modId, score: best });
                    } else {
                        remedialMods.push({ id: modId, score: best });
                    }
                }
            });

            if (missingMods.length > 0) unsubmitted.push({ name, class: c, mods: missingMods });
            if (remedialMods.length > 0) remedial.push({ name, class: c, mods: remedialMods, score: Math.min(...remedialMods.map(m => m.score)) });
            if (exhaustedFailedMods.length > 0) hasExhaustedRemedialFail = true;
            if (missingMods.length === 0 && remedialMods.length === 0 && exhaustedFailedMods.length === 0) passed.push({ name, class: c });
        });
    });

    // Update Counter Badges in Modal
    const badgeUnsub = document.getElementById('wa-badge-unsubmitted');
    const badgeRem = document.getElementById('wa-badge-remedial');
    const badgePas = document.getElementById('wa-badge-passed');
    const badgeTot = document.getElementById('wa-badge-total');
    if (badgeUnsub) badgeUnsub.textContent = unsubmitted.length;
    if (badgeRem) badgeRem.textContent = remedial.length;
    if (badgePas) badgePas.textContent = passed.length;
    if (badgeTot) badgeTot.textContent = totalRoster;

    // Compose formatted WhatsApp Markdown Message (Professional Academic Standard)
    const teacherName = 'Muhammad Hafidh Putra Roshadi, S.Pd.';
    const cat = currentWaReminderCategory || 'all';
    const modTitle = (selectedModule === 'all' && cat === 'remedial')
        ? 'Penilaian Harian 1–4 (Tanpa Tryout)'
        : getHumanModuleName(selectedModule);
    const classTitle = (selectedClass === 'all') ? 'Semua Kelas (X E 1 - X E 6)' : selectedClass;

    let text = isTryoutOnly
        ? `*PEMBERITAHUAN TRYOUT TERPADU INFORMATIKA*\n`
        : `*PEMBERITAHUAN EVALUASI & REMEDIAL INFORMATIKA*\n`;
    text += `*SMAN 4 PADANG*\n\n`;
    text += `Guru Pengampu : ${teacherName}\n`;
    text += `Mata Pelajaran : Informatika\n`;
    text += `Kelas : ${classTitle}\n`;
    text += `Materi / Modul : ${modTitle}\n`;
    text += `Standar KKM : 80\n`;
    text += `--------------------------------------------------\n\n`;

    if (cat === 'all' || cat === 'unsubmitted') {
        if (unsubmitted.length > 0) {
            text += `*Daftar Siswa Belum Mengikuti Kuis (${unsubmitted.length} Siswa):*\n`;
            unsubmitted.forEach((s, idx) => {
                text += `${idx + 1}. ${s.name} (${s.class})${showMods ? ' - belum: ' + s.mods.map(modLabel).join(', ') : ''}\n`;
            });
            text += `\n`;
        } else if (cat === 'unsubmitted') {
            text += `Seluruh siswa kelas ${classTitle} telah menyelesaikan kuis ini.\n\n`;
        }
    }

    if (cat === 'all' || cat === 'remedial') {
        if (remedial.length > 0) {
            text += `*Daftar Siswa Mengikuti Remedial (${remedial.length} Siswa):*\n`;
            remedial.forEach((s, idx) => {
                text += `${idx + 1}. ${s.name} (${s.class})${showMods ? ' - remedial: ' + s.mods.map(m => modLabel(m.id) + ' ' + m.score).join(', ') : ''}\n`;
            });
            text += `\n`;
        } else if (cat === 'remedial') {
            if (hasExhaustedRemedialFail) {
                text += `Tidak ada siswa kelas ${classTitle} yang masih perlu mengikuti remedial (kesempatan remedial maksimal 1 kali).\n\n`;
            } else {
                text += `Seluruh siswa kelas ${classTitle} telah mencapai batas KKM (>= 80).\n\n`;
            }
        }
    }

    if (cat === 'all' && unsubmitted.length === 0 && remedial.length === 0) {
        if (hasExhaustedRemedialFail) {
            text += `Seluruh siswa kelas ${classTitle} telah mengikuti kuis dan tidak ada tanggungan remedial tersisa.\n\n`;
        } else {
            text += `Seluruh siswa kelas ${classTitle} telah menyelesaikan kuis dan mencapai batas KKM (>= 80).\n\n`;
        }
    }

    text += `--------------------------------------------------\n`;
    text += isTryoutOnly ? `*Tautan Akses Tryout:*\n` : `*Tautan Akses Kuis & Remedial:*\n`;
    text += `https://waphafid-code.github.io/kuis-detektif-fakta/\n\n`;
    text += `*Petunjuk Pelaksanaan:*\n`;
    if (isTryoutOnly) {
        text += `1. Siswa yang belum mengikuti Tryout Terpadu dimohon segera menyelesaikannya melalui tautan di atas.\n`;
        text += `2. Tryout hanya dapat dikerjakan 1 kali (tidak ada remedial). Kerjakan secara mandiri, teliti, dan penuh tanggung jawab.\n`;
        text += `3. Harap dikerjakan secepat mungkin, jangan ditunda.\n`;
        text += `4. Bagi yang sudah mengerjakan tetapi namanya masih terdaftar di daftar ini, silakan menghubungi Bapak.\n\n`;
    } else {
        text += `1. Siswa yang belum mengikuti kuis dimohon segera menyelesaikan evaluasi melalui tautan di atas.\n`;
        text += `2. Siswa yang terdaftar pada remedial PH dipersilakan mengakses fitur remedial untuk perbaikan nilai.\n`;
        text += `3. Kerjakan secara mandiri, teliti, dan penuh tanggung jawab.\n`;
        text += `4. Harap dikerjakan secepat mungkin, jangan ditunda.\n`;
        text += `5. Bagi yang sudah mengerjakan tetapi namanya masih terdaftar di daftar ini, silakan menghubungi Bapak.\n\n`;
    }
    text += `*KETERANGAN PENTING:*\n`;
    text += `*PENILAIAN HARIAN ATAU TRYOUT YANG TIDAK DIKERJAKAN MAKA NILAINYA TIDAK AKAN DIISI DAN TIDAK ADA PENGGANTI TUGAS.*\n\n`;
    text += `Terima kasih atas perhatian dan kerja samanya.`;

    const previewArea = document.getElementById('wa-remind-preview-text');
    if (previewArea) {
        previewArea.value = text;
        fitWaPreviewHeight(previewArea);
    }
    const charCount = document.getElementById('wa-preview-char-count');
    if (charCount) {
        charCount.textContent = `${text.length} karakter`;
    }
}
// Kotak pratinjau menyesuaikan tinggi isi (maks. 55% tinggi layar) dan tidak pernah lebih kecil dari ~12 baris,
// sehingga pesan terlihat lengkap dan tidak "mengecil" di layar sempit atau mode situs desktop.
function fitWaPreviewHeight(ta) {
    try {
        if (!ta) return;
        const minH = 240;
        const maxH = Math.max(minH, Math.round((window.innerHeight || 700) * 0.55));
        ta.style.height = 'auto';
        ta.style.height = Math.min(Math.max(ta.scrollHeight + 6, minH), maxH) + 'px';
    } catch (e) {}
}
window.fitWaPreviewHeight = fitWaPreviewHeight;
window.updateWaReminderPreview = updateWaReminderPreview;

function copyWaReminderText() {
    if (typeof sfxClick === 'function') sfxClick();
    const previewArea = document.getElementById('wa-remind-preview-text');
    const text = previewArea ? previewArea.value : '';
    if (!text) return;

    const triggerCopyFallback = () => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
            document.execCommand('copy');
            if (typeof showToast === 'function') showToast('Pesan WhatsApp berhasil disalin ke clipboard.', '✓');
        } catch (e) {
            if (typeof showToast === 'function') showToast('Gagal menyalin otomatis, silakan salin manual dari kotak pratinjau.', '⚠️');
        }
        document.body.removeChild(ta);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
            if (typeof showToast === 'function') showToast('Pesan WhatsApp berhasil disalin ke clipboard.', '✓');
        }).catch(() => {
            triggerCopyFallback();
        });
    } else {
        triggerCopyFallback();
    }
}
window.copyWaReminderText = copyWaReminderText;

function openWhatsAppWithReminder() {
    if (typeof sfxClick === 'function') sfxClick();
    const previewArea = document.getElementById('wa-remind-preview-text');
    const text = previewArea ? previewArea.value : '';
    if (!text) return;

    // 1. Salin teks ke clipboard terlebih dahulu sebagai jaminan cadangan
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => { });
    }

    // 2. Buka link WhatsApp Web / App
    // Tautan WhatsApp punya batas panjang (~8000 karakter setelah di-encode): bila lebih, buka tanpa teks dan tempel dari clipboard
    const tooLong = encodeURIComponent(text).length > 7000;
    const waUrl = tooLong ? 'https://api.whatsapp.com/send' : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    if (typeof window.open === 'function') {
        window.open(waUrl, '_blank');
    }
    if (typeof showToast === 'function') {
        showToast(tooLong ? 'Pesan panjang sudah disalin. Di WhatsApp, pilih grup lalu Tempel (paste).' : 'Membuka WhatsApp dan pesan telah disalin.', '✓');
    }
}
window.openWhatsAppWithReminder = openWhatsAppWithReminder;

function copyUnsubmittedStudentsList() {
    sfxClick();
    const filterClass = document.getElementById('filter-class') ? document.getElementById('filter-class').value : 'all';
    const filterModule = window.currentDashboardModuleFilter || 'all';
    const allRecords = loadRecords();
    const classes = filterClass === 'all' ? ['X E 1', 'X E 2', 'X E 3', 'X E 4', 'X E 5', 'X E 6'] : [filterClass];

    const unsubmitted = [];
    classes.forEach(c => {
        const roster = (typeof STUDENT_ROSTER !== 'undefined' && STUDENT_ROSTER[c]) ? STUDENT_ROSTER[c] : [];
        roster.forEach(name => {
            const hasDone = allRecords.some(r => {
                const nameMatches = (typeof isNameEquivalent === 'function') ? isNameEquivalent(r.name, name) : (r.name || '').trim().toLowerCase() === name.trim().toLowerCase();
                const classMatches = (typeof isClassEquivalent === 'function') ? isClassEquivalent(r.class, c) : (r.class || '').replace(/\s+/g, '').toUpperCase() === c.replace(/\s+/g, '').toUpperCase();
                if (!nameMatches || !classMatches) return false;
                if (filterModule === 'all') return true;
                const rMod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || 'modul_detektif_fakta');
                return rMod === filterModule;
            });
            if (!hasDone) {
                unsubmitted.push({ name, class: c });
            }
        });
    });

    if (unsubmitted.length === 0) {
        showToast('Semua siswa dalam kelas terpilih sudah mengerjakan kuis.', '✓');
        return;
    }

    const modLabel = filterModule === 'modul_jaringan_keamanan' ? 'Infrastruktur Jaringan & Keamanan Digital' : (filterModule === 'modul_detektif_fakta' ? 'Detektif Fakta' : 'Evaluasi Pembelajaran Informatika');
    let text = `*DAFTAR SISWA BELUM MENGERJAKAN KUIS*\n`;
    text += `SMAN 4 Padang\n\n`;
    text += `Guru Pengampu : Muhammad Hafidh Putra Roshadi, S.Pd.\n`;
    text += `Mata Pelajaran : Informatika\n`;
    text += `Materi : ${modLabel}\n`;
    text += `Kelas : ${filterClass === 'all' ? 'Semua Kelas (X E 1 - X E 6)' : filterClass}\n`;
    text += `Total Belum Mengerjakan : ${unsubmitted.length} Siswa\n`;
    text += `--------------------------------------------------\n`;
    unsubmitted.forEach((s, idx) => {
        text += `${idx + 1}. ${s.name} (${s.class})\n`;
    });
    text += `--------------------------------------------------\n`;
    text += `Catatan: Mohon segera mengakses platform kuis dan menyelesaikan evaluasi sebelum batas waktu ditutup. Terima kasih.`;

    const triggerCopy = () => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
            document.execCommand('copy');
            showToast(`Berhasil menyalin ${unsubmitted.length} siswa belum ujian.`, '✓');
        } catch (e) {
            showToast('Gagal menyalin teks otomatis.', '⚠️');
        }
        document.body.removeChild(ta);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
            showToast(`Berhasil menyalin ${unsubmitted.length} siswa belum ujian.`, '✓');
        }).catch(() => {
            triggerCopy();
        });
    } else {
        triggerCopy();
    }
}
window.copyUnsubmittedStudentsList = copyUnsubmittedStudentsList;

function closeAlreadySubmittedModal() {
    sfxClick();
    const modal = document.getElementById('already-submitted-modal');
    if (modal) modal.classList.remove('active');
}
window.closeAlreadySubmittedModal = closeAlreadySubmittedModal;

// 🎯 Hitung rekapitulasi penguasaan materi (M1-M6) dari record Tryout
function computeTopicBreakdownFromRecord(r) {
    if (!r) return null;
    if (r.topicBreakdown && Object.keys(r.topicBreakdown).length > 0) return r.topicBreakdown;
    const topicsMeta = {
        M1: { code: 'M1', title: 'Literasi Digital & Ekosistem Periksa Fakta', icon: '🕵️' },
        M2: { code: 'M2', title: 'Web Browser, Search Engine, & Manajemen Konten', icon: '🌐' },
        M3: { code: 'M3', title: 'Digitalisasi Budaya, Profesi Informatika, & HKI', icon: '🏛️' },
        M4: { code: 'M4', title: 'Etika, Privasi, dan Keamanan Digital', icon: '🛡️' },
        M5: { code: 'M5', title: 'Infrastruktur Jaringan Komputer & Keamanan Siber', icon: '⚡' },
        M6: { code: 'M6', title: 'Aplikasi Perkantoran (MS Word, Mail Merge, & MS Excel)', icon: '📊' }
    };
    const tb = {};
    Object.keys(topicsMeta).forEach(code => {
        tb[code] = { ...topicsMeta[code], total: 0, correct: 0, score: 0 };
    });
    let detailedList = [];
    if (Array.isArray(r.detailedAnswers) && r.detailedAnswers.length > 0) {
        detailedList = r.detailedAnswers;
    } else {
        detailedList = reconstructStudentAnswers(r);
    }
    detailedList.forEach((item, idx) => {
        if (!item) return;
        const mCode = item.topicCode || ('M' + (Math.floor(idx / 10) + 1));
        if (tb[mCode]) {
            tb[mCode].total += 1;
            if (item.isCorrect) tb[mCode].correct += 1;
        }
    });
    Object.keys(tb).forEach(code => {
        const it = tb[code];
        it.score = it.total > 0 ? Math.round((it.correct / it.total) * 100) : 0;
    });
    return tb;
}
window.computeTopicBreakdownFromRecord = computeTopicBreakdownFromRecord;

function renderDashboard() {
    // 🔒 SECURITY GUARD: Jangan muat dan render data jika belum terverifikasi PIN Guru
    if (typeof isTeacherAuthValid === 'function' && !isTeacherAuthValid()) {
        const tbody = document.getElementById('dash-tbody');
        if (tbody) tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:24px; color:var(--text-muted); font-size:0.9rem;">🔒 Dasbor Terkunci. Masukkan PIN Guru untuk melihat data rekap nilai.</td></tr>';
        return;
    }

    const allRecords = loadRecords();
    const filterClass = document.getElementById('filter-class') ? document.getElementById('filter-class').value : 'all';
    const filterModuleEl = document.getElementById('filter-module');

    // Pulihkan filter modul dasbor yang tersimpan agar tidak ter-reset
    if (!window._dashFilterInitDone && filterModuleEl) {
        const savedDashFilter = localStorage.getItem('quizmaster_dashboard_module_filter') || 'all';
        filterModuleEl.value = savedDashFilter;
        window.currentDashboardModuleFilter = savedDashFilter;
        window._dashFilterInitDone = true;
    }

    let filterModule = filterModuleEl ? filterModuleEl.value : (window.currentDashboardModuleFilter || 'all');
    window.currentDashboardModuleFilter = filterModule;
    const searchNameEl = document.getElementById('filter-search-name');
    const searchName = searchNameEl ? searchNameEl.value.toLowerCase().trim() : '';
    const sortByEl = document.getElementById('sort-by');
    const sortBy = sortByEl ? sortByEl.value : `${currentSortColumn}_${currentSortOrder}`;

    // Sinkronkan Pengaturan Batas Respon, Mode Remedial, Kunci Layar, & Modul Ditampilkan
    const policySel = document.getElementById('setting-submission-policy');
    if (policySel) {
        policySel.value = loadSubmissionPolicy();
    }
    initRemedialSettingUi();
    initFullscreenSettingUi();
    initReviewReleaseSettingUi();
    initDemoVisibilitySettingUi();
    if (typeof initDemoAntiCheatSettingUi === 'function') initDemoAntiCheatSettingUi();
    if (typeof renderTeacherApprovalQueue === 'function') renderTeacherApprovalQueue();
    initExamTokenSettingUi();
    initActiveExamModuleUi();
    if (typeof syncTimerSelectUi === 'function') syncTimerSelectUi(loadTimerSetting());
    if (typeof initCheatToleranceSettingUi === 'function') initCheatToleranceSettingUi();
    if (typeof updateApplyButtonState === 'function') updateApplyButtonState();

    // Bangun opsi dropdown hanya sekali. renderDashboard() dipanggil berulang kali
    // setelah pilihan berubah; membangun ulang <select> pada setiap render menyebabkan
    // kedipan dan Promise getAllModules() yang terlambat dapat mengembalikan pilihan lama.
    if (filterModuleEl && !window._dashModuleOptionsInitStarted) {
        window._dashModuleOptionsInitStarted = true;
        const coreOptions = [
            { id: 'all', label: '📊 Komparasi Semua Modul (4 PH + Tryout)' },
            { id: 'modul_tryout_terpadu', label: '🎯 Tryout Terpadu Informatika Kelas X (6 Materi)' },
            { id: 'modul_jaringan_keamanan', label: '🛡️ Penilaian Harian: Infrastruktur Jaringan & Keamanan Digital' },
            { id: 'modul_detektif_fakta', label: '🕵️ Misi Detektif Fakta: Uji Validitas Data' },
            { id: 'modul_hki_profesi_budaya', label: '📘 Panduan Generasi Digital: Teknologi Digital, Profesi, Budaya & HKI' },
            { id: 'modul_etika_privasi_keamanan', label: '🔐 Etika, Privasi, dan Keamanan Digital' }
        ];

        const applyOptions = (modules = []) => {
            // Ambil pilihan terkini tepat sebelum opsi diperbarui, bukan nilai
            // yang ditangkap saat renderDashboard pertama kali dipanggil.
            const liveValue = filterModuleEl.value ||
                window.currentDashboardModuleFilter ||
                localStorage.getItem('quizmaster_dashboard_module_filter') ||
                'all';
            const knownIds = new Set(coreOptions.map(option => option.id));
            const dynamicOptions = (Array.isArray(modules) ? modules : [])
                .filter(module => module && module.id && !knownIds.has(String(module.id)))
                .map(module => ({
                    id: String(module.id),
                    label: `${module.icon || '📚'} ${module.title || module.name || module.id}`
                }))
                .sort((a, b) => a.label.localeCompare(b.label, 'id'));

            const options = [...coreOptions, ...dynamicOptions];
            const selectedValue = options.some(option => option.id === liveValue) ? liveValue : 'all';
            const currentSignature = Array.from(filterModuleEl.options)
                .map(option => `${option.value}:${option.textContent}`).join('|');
            const nextSignature = options.map(option => `${option.id}:${option.label}`).join('|');

            // Jangan sentuh DOM jika susunan opsi sudah sama. Ini mencegah dropdown
            // berkedip ketika fungsi renderDashboard dipanggil akibat perubahan filter.
            if (currentSignature !== nextSignature) {
                filterModuleEl.innerHTML = options.map(option =>
                    `<option value="${escapeHtml(option.id)}">${escapeHtml(option.label)}</option>`
                ).join('');
            }

            if (filterModuleEl.value !== selectedValue) filterModuleEl.value = selectedValue;
            window.currentDashboardModuleFilter = selectedValue;
            try { localStorage.setItem('quizmaster_dashboard_module_filter', selectedValue); } catch (e) { }
        };

        // Opsi inti tersedia langsung tanpa menunggu jaringan/QuizManager.
        applyOptions();
        if (window.QuizManager && typeof QuizManager.getAllModules === 'function') {
            Promise.resolve(QuizManager.getAllModules())
                .then(modules => applyOptions(modules))
                .catch(error => {
                    console.warn('Tidak dapat memuat modul tambahan untuk dropdown dashboard:', error);
                });
        }
    }
    // Opsi inti dapat baru saja dipasang pada inisialisasi pertama; sinkronkan
    // nilai filter lokal agar render pertama langsung memakai pilihan yang benar.
    if (filterModuleEl) {
        filterModule = filterModuleEl.value || window.currentDashboardModuleFilter || 'all';
        window.currentDashboardModuleFilter = filterModule;
    }

    // Sinkronkan tombol segmented filter modul & teks indikator aktif
    const btnsMap = {
        'all': 'btn-mod-filter-all',
        'modul_tryout_terpadu': 'btn-mod-filter-tryout',
        'modul_jaringan_keamanan': 'btn-mod-filter-jaringan',
        'modul_detektif_fakta': 'btn-mod-filter-fakta'
    };
    Object.keys(btnsMap).forEach(key => {
        const btn = document.getElementById(btnsMap[key]);
        if (btn) btn.classList.toggle('active', key === filterModule);
    });
    const indText = document.getElementById('active-module-indicator-text');
    if (indText) {
        if (filterModule === 'modul_tryout_terpadu') {
            indText.innerHTML = 'Menampilkan: 🎯 <strong>Tryout Terpadu 60 Soal (6 Materi)</strong> — Rekap Nilai M1 s.d M6 Sekaligus';
        } else if (filterModule === 'modul_jaringan_keamanan') {
            indText.innerHTML = 'Menampilkan: 🛡️ <strong>Modul Keamanan Jaringan Saja</strong> (Kuis lain disembunyikan)';
        } else if (filterModule === 'modul_detektif_fakta') {
            indText.innerHTML = 'Menampilkan: 🕵️ <strong>Modul Detektif Fakta Saja</strong> (Kuis lain disembunyikan)';
        } else if (filterModule !== 'all') {
            indText.innerHTML = `Menampilkan: 📚 <strong>${escapeHtml(filterModule)} Saja</strong>`;
        } else {
            indText.innerHTML = 'Menampilkan: 📊 <strong>Komparasi Semua Modul (4 PH + Tryout Terpadu)</strong>';
        }
    }

    // Render Kontrol Jadwal & Akses Guru Muhammad Hafidh Putra Roshadi
    updateAccessControlUI();

    // 1. Kumpulkan data siswa terdaftar dari Roster Resmi (6 Kelas X E 1 - X E 6) atau KELAS DEMO
    const isDemoFilter = (typeof isClassEquivalent === 'function')
        ? isClassEquivalent(filterClass, 'KELAS DEMO')
        : (filterClass === 'KELAS DEMO');

    const allClasses = ['X E 1', 'X E 2', 'X E 3', 'X E 4', 'X E 5', 'X E 6'];
    const targetClasses = isDemoFilter ? ['KELAS DEMO'] : (filterClass === 'all' ? allClasses : [filterClass]);

    const modFaktaId = 'modul_detektif_fakta';
    const modJaringanId = 'modul_jaringan_keamanan';
    const modPanduanId = 'modul_hki_profesi_budaya';
    const modPrivasiId = 'modul_etika_privasi_keamanan';

    // 🛡️ ISOLASI TOTAL: Pisahkan records resmi (216 siswa SMAN 4 Padang) dari records demo
    const officialRecords = allRecords.filter(r => !(typeof isClassEquivalent === 'function' ? isClassEquivalent(r.class, 'KELAS DEMO') : r.class === 'KELAS DEMO'));
    const demoRecords = allRecords.filter(r => (typeof isClassEquivalent === 'function' ? isClassEquivalent(r.class, 'KELAS DEMO') : r.class === 'KELAS DEMO'));
    const activePoolRecords = isDemoFilter ? demoRecords : (filterClass === 'all' ? officialRecords : allRecords.filter(r => isClassEquivalent(r.class, filterClass)));

    // Tampilkan / Sembunyikan Alert Banner Khusus Kelas Demo
    const demoBanner = document.getElementById('demo-mode-alert-banner');
    if (demoBanner) {
        if (isDemoFilter) {
            demoBanner.style.display = 'block';
            demoBanner.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                    <div>
                        <div style="font-weight: 800; color: #38bdf8; font-size: 0.95rem; display: flex; align-items: center; gap: 8px;">
                            <span>🧪 RUANG KELAS DEMO &amp; AKUN PENGUJIAN QA</span>
                            <span style="font-size: 0.72rem; padding: 2px 8px; border-radius: 10px; background: #0284c7; color: #fff; font-weight: 700;">TERISOLASI 100%</span>
                        </div>
                        <p style="margin: 4px 0 0; font-size: 0.82rem; color: var(--text-secondary);">
                            Data pengerjaan di kelas ini tersimpan mandiri untuk keperluan simulasi &amp; presentasi tugas QA, serta <strong>TIDAK MENCAMPURI</strong> 216 data resmi siswa SMAN 4 Padang.
                        </p>
                    </div>
                    <div style="display: flex; gap: 8px;">
                        <button type="button" class="btn btn-secondary" onclick="resetDemoRecords()" style="font-size: 0.8rem; padding: 7px 14px; border-color: #f43f5e; color: #f43f5e; font-weight: 700;" title="Hapus semua pengerjaan simulasi pada Kelas Demo">
                            🧹 Reset Hasil Uji Coba Demo
                        </button>
                    </div>
                </div>
            `;
        } else if (demoRecords.length > 0) {
            // 🧪 Banner Cerdas: Beri tahu Guru bahwa ada rekaman pengujian Akun Demo yang tersedia!
            demoBanner.style.display = 'block';
            demoBanner.innerHTML = `
                <div style="background: linear-gradient(135deg, rgba(16,185,129,0.12), rgba(6,182,212,0.1)); border: 1.5px solid rgba(16,185,129,0.35); border-radius: 12px; padding: 10px 16px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <span style="font-size: 1.4rem;">🧪</span>
                        <div>
                            <div style="font-weight: 800; font-size: 0.88rem; color: #34d399; display: flex; align-items: center; gap: 6px;">
                                <span>Hasil Pengerjaan Akun Demo Guru Tersedia (${demoRecords.length} Data)</span>
                                <span style="font-size: 0.7rem; padding: 1px 7px; border-radius: 8px; background: rgba(16,185,129,0.25); color: #6ee7b7; font-weight: 700;">Siap Ditinjau</span>
                            </div>
                            <div style="font-size: 0.72rem; color: var(--text-muted); margin-top: 2px;">
                                Termasuk rincian nilai Tryout 6 Materi (M1 s.d M6) &amp; Kuis. Klik tombol untuk langsung menengok rekap matriks nilai akun demo.
                            </div>
                        </div>
                    </div>
                    <button type="button" class="btn btn-accent" onclick="document.getElementById('filter-class').value = 'KELAS DEMO'; renderDashboard();" style="font-size: 0.8rem; padding: 8px 16px; font-weight: 800; border-radius: 8px; display: flex; align-items: center; gap: 6px; box-shadow: 0 0 12px rgba(99,102,241,0.35); cursor: pointer;">
                        <span>👁️ Lihat Nilai Akun Demo</span>
                        <span>➔</span>
                    </button>
                </div>
            `;
        } else {
            demoBanner.style.display = 'none';
        }
    }

    // Pisahkan records per modul kuis dalam sekali iterasi & indeks berdasarkan kelas untuk lookup O(1)
    const modTryoutId = 'modul_tryout_terpadu';
    const recordsFakta = [];
    const recordsJaringan = [];
    const recordsTryout = [];
    const recordsByClassAndMod = new Map();
    const normClsFast = (c) => (typeof normalizeClassName === 'function' ? normalizeClassName(c) : String(c || '').replace(/\./g, ' ').replace(/\s+/g, ' ').trim().toUpperCase());

    for (let idx = 0; idx < activePoolRecords.length; idx++) {
        const r = activePoolRecords[idx];
        const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || modFaktaId);
        if (mod === modFaktaId) recordsFakta.push(r);
        else if (mod === modJaringanId) recordsJaringan.push(r);
        else if (mod === modTryoutId) recordsTryout.push(r);

        const bucketKey = `${normClsFast(r.class)}|${mod}`;
        let bucket = recordsByClassAndMod.get(bucketKey);
        if (!bucket) {
            bucket = [];
            recordsByClassAndMod.set(bucketKey, bucket);
        }
        bucket.push(r);
    }
    const recordsPanduan = activePoolRecords.filter(r => {
        const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || modFaktaId);
        return mod === modPanduanId;
    });
    const recordsPrivasi = activePoolRecords.filter(r => {
        const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || modFaktaId);
        return mod === modPrivasiId;
    });

    // Update counter pada badge tombol segmented modul
    const badgeAll = document.getElementById('badge-cnt-all-mod');
    const badgeJaringan = document.getElementById('badge-cnt-jaringan-mod');
    const badgeFakta = document.getElementById('badge-cnt-fakta-mod');
    const badgeTryout = document.getElementById('badge-cnt-tryout-mod');
    const poolLabel = isDemoFilter ? `${demoRecords.length} Data Demo` : `${officialRecords.length} Data Resmi`;
    if (badgeAll) badgeAll.textContent = poolLabel;
    if (badgeJaringan) badgeJaringan.textContent = `${recordsJaringan.length} Data`;
    if (badgeFakta) badgeFakta.textContent = `${recordsFakta.length} Data`;
    if (badgeTryout) badgeTryout.textContent = `${recordsTryout.length} Data`;

    // Filter records sesuai modul pembelajaran terpilih
    const isTryoutView = (filterModule === modTryoutId);
    const isSingleModuleView = (filterModule === modJaringanId || filterModule === modFaktaId || (filterModule !== 'all' && !isTryoutView));
    const activeSingleModId = isSingleModuleView ? filterModule : (isTryoutView ? modTryoutId : null);

    // Bangun daftar siswa terdaftar & cross-reference dengan submission untuk seluruh modul
    const byScoreDesc = (a, b) => (b.score - a.score) || ((b.timestamp || 0) - (a.timestamp || 0));
    const rosterStudentItems = [];
    targetClasses.forEach(cls => {
        const roster = (typeof STUDENT_ROSTER !== 'undefined' && STUDENT_ROSTER[cls]) ? STUDENT_ROSTER[cls] : [];
        const clsNorm = normClsFast(cls);
        const clsFakta = recordsByClassAndMod.get(`${clsNorm}|${modFaktaId}`) || [];
        const clsJaringan = recordsByClassAndMod.get(`${clsNorm}|${modJaringanId}`) || [];
        const clsPanduan = recordsByClassAndMod.get(`${clsNorm}|${modPanduanId}`) || [];
        const clsPrivasi = recordsByClassAndMod.get(`${clsNorm}|${modPrivasiId}`) || [];
        const clsTryout = recordsByClassAndMod.get(`${clsNorm}|${modTryoutId}`) || [];
        const clsCustom = (filterModule !== 'all' && !isTryoutView && filterModule !== modFaktaId && filterModule !== modJaringanId && filterModule !== modPanduanId && filterModule !== modPrivasiId)
            ? (recordsByClassAndMod.get(`${clsNorm}|${filterModule}`) || [])
            : [];

        roster.forEach(studentName => {
            const cleanName = studentName.trim().toLowerCase();
            const nameMatches = (typeof isNameEquivalent === 'function')
                ? (recName) => isNameEquivalent(recName, studentName)
                : (recName) => (recName || '').trim().toLowerCase() === cleanName;

            // Attempts per modul (hanya memindai kelas yang sama = ~36 siswa, bukan 250+ semua kelas)
            const attemptsFakta = clsFakta.filter(r => nameMatches(r.name)).sort(byScoreDesc);
            const bestFakta = attemptsFakta[0] || null;

            const attemptsJaringan = clsJaringan.filter(r => nameMatches(r.name)).sort(byScoreDesc);
            const bestJaringan = attemptsJaringan[0] || null;

            const attemptsPanduan = clsPanduan.filter(r => nameMatches(r.name)).sort(byScoreDesc);
            const bestPanduan = attemptsPanduan[0] || null;

            const attemptsPrivasi = clsPrivasi.filter(r => nameMatches(r.name)).sort(byScoreDesc);
            const bestPrivasi = attemptsPrivasi[0] || null;

            const attemptsTryout = clsTryout.filter(r => nameMatches(r.name)).sort(byScoreDesc);
            const bestTryout = attemptsTryout[0] || null;

            const hasFakta = !!bestFakta;
            const hasJaringan = !!bestJaringan;
            const hasTryout = !!bestTryout;
            const hasPanduan = !!bestPanduan;
            const hasPrivasi = !!bestPrivasi;

            let completionStatus = 'none'; // 'both', 'only_fakta', 'only_jaringan', 'none'
            if (hasFakta && hasJaringan) completionStatus = 'both';
            else if (hasFakta) completionStatus = 'only_fakta';
            else if (hasJaringan) completionStatus = 'only_jaringan';

            // Hitung nilai rata-rata komparatif (seluruh evaluasi yang telah diselesaikan)
            const completedScores = [];
            if (hasFakta) completedScores.push(bestFakta.score);
            if (hasJaringan) completedScores.push(bestJaringan.score);
            if (hasTryout) completedScores.push(bestTryout.score);
            if (bestPanduan) completedScores.push(bestPanduan.score);
            if (bestPrivasi) completedScores.push(bestPrivasi.score);
            let avgScore = -1;
            if (completedScores.length > 0) {
                avgScore = Math.round(completedScores.reduce((a, b) => a + b, 0) / completedScores.length);
            }

            // Tentukan status aktif berdasarkan filterModule
            let hasSubmitted = false;
            let activeRecord = null;
            let activeScore = -1;
            let activeAttempts = 0;
            let activeTimestamp = 0;

            if (isTryoutView) {
                hasSubmitted = hasTryout;
                activeRecord = bestTryout;
                activeScore = bestTryout ? bestTryout.score : -1;
                activeAttempts = attemptsTryout.length;
                activeTimestamp = bestTryout ? (bestTryout.timestamp || 0) : 0;
            } else if (filterModule === modJaringanId) {
                hasSubmitted = hasJaringan;
                activeRecord = bestJaringan;
                activeScore = bestJaringan ? bestJaringan.score : -1;
                activeAttempts = attemptsJaringan.length;
                activeTimestamp = bestJaringan ? (bestJaringan.timestamp || 0) : 0;
            } else if (filterModule === modFaktaId) {
                hasSubmitted = hasFakta;
                activeRecord = bestFakta;
                activeScore = bestFakta ? bestFakta.score : -1;
                activeAttempts = attemptsFakta.length;
                activeTimestamp = bestFakta ? (bestFakta.timestamp || 0) : 0;
            } else if (filterModule === modPanduanId) {
                hasSubmitted = hasPanduan;
                activeRecord = bestPanduan;
                activeScore = bestPanduan ? bestPanduan.score : -1;
                activeAttempts = attemptsPanduan.length;
                activeTimestamp = bestPanduan ? (bestPanduan.timestamp || 0) : 0;
            } else if (filterModule === modPrivasiId) {
                hasSubmitted = hasPrivasi;
                activeRecord = bestPrivasi;
                activeScore = bestPrivasi ? bestPrivasi.score : -1;
                activeAttempts = attemptsPrivasi.length;
                activeTimestamp = bestPrivasi ? (bestPrivasi.timestamp || 0) : 0;
            } else if (filterModule !== 'all') {
                const attemptsMod = clsCustom.filter(r => nameMatches(r.name)).sort(byScoreDesc);
                const bestMod = attemptsMod[0] || null;
                hasSubmitted = !!bestMod;
                activeRecord = bestMod;
                activeScore = bestMod ? bestMod.score : -1;
                activeAttempts = attemptsMod.length;
                activeTimestamp = bestMod ? (bestMod.timestamp || 0) : 0;
            } else {
                // Komparasi Semua Modul & Tryout ('all')
                hasSubmitted = hasFakta || hasJaringan || hasPanduan || hasPrivasi || hasTryout;
                activeRecord = bestTryout || bestPrivasi || bestPanduan || bestJaringan || bestFakta;
                activeScore = avgScore;
                activeAttempts = attemptsFakta.length + attemptsJaringan.length + attemptsPanduan.length + attemptsPrivasi.length + attemptsTryout.length;
                activeTimestamp = Math.max(bestFakta ? (bestFakta.timestamp || 0) : 0, bestJaringan ? (bestJaringan.timestamp || 0) : 0, bestPanduan ? (bestPanduan.timestamp || 0) : 0, bestPrivasi ? (bestPrivasi.timestamp || 0) : 0, bestTryout ? (bestTryout.timestamp || 0) : 0);
            }

            rosterStudentItems.push({
                name: studentName,
                class: cls,
                hasSubmitted: hasSubmitted,
                record: activeRecord,
                attemptsCount: activeAttempts,
                score: activeScore,
                timestamp: activeTimestamp,
                hasFakta: hasFakta,
                recordFakta: bestFakta,
                scoreFakta: bestFakta ? bestFakta.score : null,
                hasJaringan: hasJaringan,
                recordJaringan: bestJaringan,
                scoreJaringan: bestJaringan ? bestJaringan.score : null,
                hasPanduan: !!bestPanduan,
                recordPanduan: bestPanduan,
                scorePanduan: bestPanduan ? bestPanduan.score : null,
                hasPrivasi: !!bestPrivasi,
                recordPrivasi: bestPrivasi,
                scorePrivasi: bestPrivasi ? bestPrivasi.score : null,
                hasTryout: hasTryout,
                recordTryout: bestTryout,
                scoreTryout: bestTryout ? bestTryout.score : null,
                topicBreakdown: bestTryout ? bestTryout.topicBreakdown : null,
                completionStatus: completionStatus,
                avgScore: avgScore
            });
        });
    });

    // 🌐 SKALA 50.000+ USER: Sertakan pula siswa pengirim dari cloud yang berada di luar daftar statis 216 siswa
    // agar nilai apa pun yang sudah masuk ke database tidak pernah tersembunyi di Dasbor Guru.
    if (!isDemoFilter && activePoolRecords.length > 0) {
        const matchedKeys = new Set();
        rosterStudentItems.forEach(item => {
            const clsNorm = normClsFast(item.class);
            matchedKeys.add(`${clsNorm}|${String(item.name || '').trim().toLowerCase()}`);
        });
        const extraByStudent = new Map();
        for (let idx = 0; idx < activePoolRecords.length; idx++) {
            const r = activePoolRecords[idx];
            if (!r || !r.name) continue;
            const clsRaw = r.class || '-';
            const clsNorm = normClsFast(clsRaw);
            const nm = String(r.name).trim();
            const nmLow = nm.toLowerCase();
            if (matchedKeys.has(`${clsNorm}|${nmLow}`)) continue;
            const alreadyInRoster = rosterStudentItems.some(it =>
                normClsFast(it.class) === clsNorm &&
                (typeof isNameEquivalent === 'function' ? isNameEquivalent(it.name, nm) : String(it.name || '').trim().toLowerCase() === nmLow)
            );
            if (alreadyInRoster) {
                matchedKeys.add(`${clsNorm}|${nmLow}`);
                continue;
            }
            const extraKey = `${clsNorm}|${nmLow}`;
            if (!extraByStudent.has(extraKey)) extraByStudent.set(extraKey, { name: nm, class: clsRaw, list: [] });
            extraByStudent.get(extraKey).list.push(r);
        }
        extraByStudent.forEach(({ name: sName, class: sCls, list }) => {
            const modOf = (rec) => (typeof normalizeModuleId === 'function') ? normalizeModuleId(rec.moduleId, rec.id, rec.date) : (rec.moduleId || modFaktaId);
            const bestFor = (mId) => list.filter(rec => modOf(rec) === mId).sort(byScoreDesc);
            const attemptsFakta = bestFor(modFaktaId);
            const attemptsJaringan = bestFor(modJaringanId);
            const attemptsPanduan = bestFor(modPanduanId);
            const attemptsPrivasi = bestFor(modPrivasiId);
            const attemptsTryout = bestFor(modTryoutId);
            const bestFakta = attemptsFakta[0] || null;
            const bestJaringan = attemptsJaringan[0] || null;
            const bestPanduan = attemptsPanduan[0] || null;
            const bestPrivasi = attemptsPrivasi[0] || null;
            const bestTryout = attemptsTryout[0] || null;
            const completedScores = [bestFakta, bestJaringan, bestTryout, bestPanduan, bestPrivasi].filter(Boolean).map(x => x.score);
            const avgExtra = completedScores.length > 0 ? Math.round(completedScores.reduce((a, b) => a + b, 0) / completedScores.length) : -1;
            let hasSubmitted = false, activeRecord = null, activeScore = -1, activeAttempts = 0, activeTimestamp = 0;
            if (isTryoutView) {
                hasSubmitted = !!bestTryout; activeRecord = bestTryout; activeScore = bestTryout ? bestTryout.score : -1; activeAttempts = attemptsTryout.length; activeTimestamp = bestTryout ? (bestTryout.timestamp || 0) : 0;
            } else if (filterModule !== 'all') {
                const attemptsMod = bestFor(filterModule);
                const bestMod = attemptsMod[0] || null;
                hasSubmitted = !!bestMod; activeRecord = bestMod; activeScore = bestMod ? bestMod.score : -1; activeAttempts = attemptsMod.length; activeTimestamp = bestMod ? (bestMod.timestamp || 0) : 0;
            } else {
                hasSubmitted = list.length > 0;
                activeRecord = bestTryout || bestPrivasi || bestPanduan || bestJaringan || bestFakta || list[0] || null;
                activeScore = avgExtra;
                activeAttempts = list.length;
                activeTimestamp = activeRecord ? (activeRecord.timestamp || 0) : 0;
            }
            if (!hasSubmitted && filterModule !== 'all') return;
            rosterStudentItems.push({
                name: sName,
                class: sCls,
                hasSubmitted,
                record: activeRecord,
                attemptsCount: activeAttempts,
                score: activeScore,
                timestamp: activeTimestamp,
                hasFakta: !!bestFakta, recordFakta: bestFakta, scoreFakta: bestFakta ? bestFakta.score : null,
                hasJaringan: !!bestJaringan, recordJaringan: bestJaringan, scoreJaringan: bestJaringan ? bestJaringan.score : null,
                hasPanduan: !!bestPanduan, recordPanduan: bestPanduan, scorePanduan: bestPanduan ? bestPanduan.score : null,
                hasPrivasi: !!bestPrivasi, recordPrivasi: bestPrivasi, scorePrivasi: bestPrivasi ? bestPrivasi.score : null,
                hasTryout: !!bestTryout, recordTryout: bestTryout, scoreTryout: bestTryout ? bestTryout.score : null,
                topicBreakdown: bestTryout ? bestTryout.topicBreakdown : null,
                completionStatus: (bestFakta && bestJaringan) ? 'both' : (bestFakta ? 'only_fakta' : (bestJaringan ? 'only_jaringan' : 'none')),
                avgScore: avgExtra
            });
        });
    }

    // 2. Hitung Agregasi Metrik Status Pengerjaan (4 Penilaian Harian + Tryout Terpadu)
    const countDoneMods = (s) => [s.hasFakta, s.hasJaringan, s.hasPanduan, s.hasPrivasi, s.hasTryout].filter(Boolean).length;
    const totalEnrolled = rosterStudentItems.length;
    const countAllDone = rosterStudentItems.filter(s => countDoneMods(s) === 5).length;
    const countOnlyFakta = rosterStudentItems.filter(s => s.completionStatus === 'only_fakta').length;
    const countOnlyJaringan = rosterStudentItems.filter(s => s.completionStatus === 'only_jaringan').length;
    const countMissingOne = rosterStudentItems.filter(s => { const c = countDoneMods(s); return c > 0 && c < 5; }).length;
    const countNoTryout = rosterStudentItems.filter(s => !s.hasTryout).length;
    const countWaitingBoth = rosterStudentItems.filter(s => countDoneMods(s) === 0).length;

    const submittedItems = rosterStudentItems.filter(item => item.hasSubmitted);
    const waitingItems = rosterStudentItems.filter(item => !item.hasSubmitted);

    const doneCount = submittedItems.length;
    const waitingCount = waitingItems.length;
    const participationPct = totalEnrolled > 0 ? Math.round((doneCount / totalEnrolled) * 100) : 0;

    const submittedRecords = submittedItems.map(item => item.record);
    const validScores = submittedItems.map(item => item.score).filter(s => s >= 0);
    const avgScore = validScores.length > 0 ? Math.round(validScores.reduce((sum, s) => sum + s, 0) / validScores.length) : 0;
    const highestScore = validScores.length > 0 ? Math.max(...validScores) : 0;
    const lowestScore = validScores.length > 0 ? Math.min(...validScores) : '-';
    const lulusCount = submittedItems.filter(item => item.score >= 80 && !(item.record && item.record.isCheated)).length;

    // Perbarui Tab Counter (Cross-Quiz Counters)
    const cntAll = document.getElementById('cnt-roster-all');
    const cntBoth = document.getElementById('cnt-roster-both');
    const cntOnly1 = document.getElementById('cnt-roster-only1');
    const cntOnly2 = document.getElementById('cnt-roster-only2');
    const cntMissing = document.getElementById('cnt-roster-missing');
    const cntNoTryout = document.getElementById('cnt-roster-no-tryout');
    const cntWaitingBoth = document.getElementById('cnt-roster-waiting-both');
    const cntDone = document.getElementById('cnt-roster-done');
    const cntWaiting = document.getElementById('cnt-roster-waiting');

    if (cntAll) cntAll.textContent = `(${totalEnrolled})`;
    if (cntBoth) cntBoth.textContent = `(${countAllDone})`;
    if (cntOnly1) cntOnly1.textContent = `(${countOnlyFakta})`;
    if (cntOnly2) cntOnly2.textContent = `(${countOnlyJaringan})`;
    if (cntMissing) cntMissing.textContent = `(${countMissingOne})`;
    if (cntNoTryout) cntNoTryout.textContent = `(${countNoTryout})`;
    if (cntWaitingBoth) cntWaitingBoth.textContent = `(${countWaitingBoth})`;
    if (cntDone) cntDone.textContent = `(${doneCount})`;
    if (cntWaiting) cntWaiting.textContent = `(${waitingCount})`;

    // Perbarui KPI Cards Modern
    const elTotal = document.getElementById('sc-total');
    const elAvg = document.getElementById('sc-avg');
    const elHighest = document.getElementById('sc-highest');
    const elLowest = document.getElementById('sc-lowest');
    const elLulus = document.getElementById('sc-lulus');

    if (elTotal) {
        elTotal.innerHTML = `${doneCount} <span style="font-size: 0.95rem; color: var(--text-muted); font-weight: 500;">/ ${totalEnrolled} (${participationPct}%)</span>`;
    }
    if (elAvg) {
        elAvg.textContent = avgScore;
        elAvg.style.color = avgScore >= 80 ? 'var(--success)' : avgScore >= 60 ? 'var(--warning)' : 'var(--danger)';
    }
    if (elHighest) elHighest.textContent = highestScore;
    if (elLowest) elLowest.textContent = lowestScore;
    if (elLulus) {
        elLulus.innerHTML = `${lulusCount} <span style="font-size: 0.95rem; color: var(--text-muted); font-weight: 500;">(${doneCount > 0 ? Math.round((lulusCount / doneCount) * 100) : 0}%)</span>`;
    }

    // 3. Render Badges Rekap Kelas (X E 1 s.d X E 6)
    const classBreakdown = document.getElementById('class-breakdown');
    if (classBreakdown) {
        classBreakdown.innerHTML = '';
        allClasses.forEach(cls => {
            const inClass = rosterStudentItems.filter(s => s.class === cls);
            const totalInClass = inClass.length || 36;
            const submittedInClass = inClass.filter(s => s.hasSubmitted);
            const countDone = submittedInClass.length;
            const scoresInClass = submittedInClass.map(s => s.score).filter(s => s >= 0);
            const avg = scoresInClass.length > 0
                ? Math.round(scoresInClass.reduce((a, b) => a + b, 0) / scoresInClass.length)
                : '-';
            const isSelected = filterClass === cls;
            const pct = Math.round((countDone / totalInClass) * 100);

            const badge = document.createElement('div');
            badge.style.cssText = `
                background: ${isSelected ? 'linear-gradient(135deg, rgba(139,92,246,0.25), rgba(34,211,238,0.12))' : 'rgba(255,255,255,0.03)'};
                border: 1px solid ${isSelected ? 'var(--primary)' : 'var(--glass-border)'};
                border-radius: 12px; padding: 10px 14px; font-size: 0.8rem;
                cursor: pointer; transition: all 0.2s; text-align: center; min-width: 95px;
                box-shadow: ${isSelected ? '0 0 16px rgba(139,92,246,0.3)' : 'none'};
            `;
            badge.innerHTML = `
                <div style="font-weight: 800; color: ${isSelected ? '#38bdf8' : 'var(--accent)'}; font-size: 0.88rem;">${cls}</div>
                <div style="font-family: var(--font-mono); font-weight: 800; font-size: 1.15rem; margin: 3px 0;">${countDone} <span style="font-size:0.75rem; color:var(--text-muted); font-weight:500;">/ ${totalInClass}</span></div>
                <div style="color: ${pct === 100 ? 'var(--success)' : 'var(--text-muted)'}; font-size: 0.72rem; font-weight: 700;">${pct}% · avg ${avg}</div>
            `;
            badge.onclick = () => {
                document.getElementById('filter-class').value = isSelected ? 'all' : cls;
                renderDashboard();
            };
            classBreakdown.appendChild(badge);
        });

        // 🧪 Pill Khusus Kelas Demo (Terpisah & Eksklusif untuk Uji Coba & Demo QA)
        const isDemoSelected = isDemoFilter;
        const demoRoster = (typeof STUDENT_ROSTER !== 'undefined' && STUDENT_ROSTER['KELAS DEMO']) ? STUDENT_ROSTER['KELAS DEMO'] : [];
        const demoSubmittedList = demoRecords.filter(r => (filterModule === 'all' || (typeof normalizeModuleId === 'function' ? normalizeModuleId(r.moduleId, r.id, r.date) : r.moduleId) === filterModule));
        const demoDoneCount = demoSubmittedList.length;
        const demoBadge = document.createElement('div');
        demoBadge.style.cssText = `
            background: ${isDemoSelected ? 'linear-gradient(135deg, rgba(34,197,94,0.3), rgba(6,182,212,0.2))' : 'rgba(255,255,255,0.03)'};
            border: 1.5px solid ${isDemoSelected ? '#10b981' : 'rgba(16,185,129,0.35)'};
            border-radius: 12px; padding: 10px 14px; font-size: 0.8rem;
            cursor: pointer; transition: all 0.2s; text-align: center; min-width: 95px;
            box-shadow: ${isDemoSelected ? '0 0 16px rgba(16,185,129,0.4)' : 'none'};
        `;
        demoBadge.title = "Klik untuk memfilter khusus data uji coba KELAS DEMO (Aman, terisolasi dari 216 siswa asli)";
        demoBadge.innerHTML = `
            <div style="font-weight: 800; color: #10b981; font-size: 0.88rem;">🧪 KELAS DEMO</div>
            <div style="font-family: var(--font-mono); font-weight: 800; font-size: 1.15rem; margin: 3px 0; color: #34d399;">${demoDoneCount} <span style="font-size:0.75rem; color:var(--text-muted); font-weight:500;">/ ${demoRoster.length}</span></div>
            <div style="color: #6ee7b7; font-size: 0.72rem; font-weight: 700;">Uji Coba QA</div>
        `;
        demoBadge.onclick = () => {
            document.getElementById('filter-class').value = isDemoSelected ? 'all' : 'KELAS DEMO';
            renderDashboard();
        };
        classBreakdown.appendChild(demoBadge);
    }

    // 4. Filter Siswa Sesuai Tab Status & Pencarian Nama
    let displayList = rosterStudentItems;
    if (currentRosterStatusFilter === 'both') {
        displayList = displayList.filter(item => countDoneMods(item) === 5);
    } else if (currentRosterStatusFilter === 'only_fakta') {
        displayList = displayList.filter(item => item.completionStatus === 'only_fakta');
    } else if (currentRosterStatusFilter === 'only_jaringan') {
        displayList = displayList.filter(item => item.completionStatus === 'only_jaringan');
    } else if (currentRosterStatusFilter === 'missing_one') {
        displayList = displayList.filter(item => { const c = countDoneMods(item); return c > 0 && c < 5; });
    } else if (currentRosterStatusFilter === 'missing_tryout') {
        displayList = displayList.filter(item => !item.hasTryout);
    } else if (currentRosterStatusFilter === 'waiting_both') {
        displayList = displayList.filter(item => countDoneMods(item) === 0);
    } else if (currentRosterStatusFilter === 'submitted') {
        displayList = displayList.filter(item => item.hasSubmitted);
    } else if (currentRosterStatusFilter === 'waiting') {
        displayList = displayList.filter(item => !item.hasSubmitted);
    }

    if (searchName) {
        displayList = displayList.filter(item => item.name.toLowerCase().includes(searchName));

        // 🔍 PENCARIAN CERDAS AKUN DEMO: Jika filter class adalah 'all' atau kelas resmi lain,
        // dan guru mencari "demo" atau nama siswa demo (mis. "hafidh", "andre", dll),
        // sertakan siswa KELAS DEMO yang cocok ke dalam displayList agar guru langsung melihat nilainya!
        if (!isDemoFilter && demoRecords.length > 0) {
            const demoRoster = (typeof STUDENT_ROSTER !== 'undefined' && STUDENT_ROSTER['KELAS DEMO']) ? STUDENT_ROSTER['KELAS DEMO'] : [];
            demoRoster.forEach(studentName => {
                const sNameLower = studentName.toLowerCase();
                if (sNameLower.includes(searchName) || searchName.includes('demo')) {
                    const nameMatches = (typeof isNameEquivalent === 'function')
                        ? (recName) => isNameEquivalent(recName, studentName)
                        : (recName) => (recName || '').trim().toLowerCase() === sNameLower;

                    const attemptsTryout = demoRecords.filter(r => {
                        const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : r.moduleId;
                        return mod === modTryoutId && nameMatches(r.name);
                    }).sort((a, b) => (b.score - a.score) || ((b.timestamp || 0) - (a.timestamp || 0)));
                    const bestTryout = attemptsTryout[0] || null;

                    const attemptsFakta = demoRecords.filter(r => {
                        const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : r.moduleId;
                        return mod === modFaktaId && nameMatches(r.name);
                    }).sort((a, b) => (b.score - a.score) || ((b.timestamp || 0) - (a.timestamp || 0)));
                    const bestFakta = attemptsFakta[0] || null;

                    const attemptsPanduan = demoRecords.filter(r => {
                        const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : r.moduleId;
                        return mod === modPanduanId && nameMatches(r.name);
                    }).sort((a, b) => (b.score - a.score) || ((b.timestamp || 0) - (a.timestamp || 0)));
                    const bestPanduan = attemptsPanduan[0] || null;

                    const attemptsPrivasi = demoRecords.filter(r => {
                        const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : r.moduleId;
                        return mod === modPrivasiId && nameMatches(r.name);
                    }).sort((a, b) => (b.score - a.score) || ((b.timestamp || 0) - (a.timestamp || 0)));
                    const bestPrivasi = attemptsPrivasi[0] || null;

                    const attemptsJaringan = demoRecords.filter(r => {
                        const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : r.moduleId;
                        return mod === modJaringanId && nameMatches(r.name);
                    }).sort((a, b) => (b.score - a.score) || ((b.timestamp || 0) - (a.timestamp || 0)));
                    const bestJaringan = attemptsJaringan[0] || null;

                    const hasTryout = !!bestTryout;
                    const hasFakta = !!bestFakta;
                    const hasJaringan = !!bestJaringan;
                    const hasPanduan = !!bestPanduan;
                    const hasPrivasi = !!bestPrivasi;
                    const hasSubmitted = isTryoutView
                        ? hasTryout
                        : (filterModule === modJaringanId ? hasJaringan
                            : (filterModule === modFaktaId ? hasFakta
                                : (filterModule === modPanduanId ? hasPanduan
                                    : (filterModule === modPrivasiId ? hasPrivasi
                                        : (hasFakta || hasJaringan || hasPanduan || hasPrivasi || hasTryout)))));

                    if (hasSubmitted) {
                        const activeRecord = isTryoutView
                            ? bestTryout
                            : (filterModule === modJaringanId ? bestJaringan
                                : (filterModule === modFaktaId ? bestFakta
                                    : (filterModule === modPanduanId ? bestPanduan
                                        : (filterModule === modPrivasiId ? bestPrivasi
                                            : (bestTryout || bestPrivasi || bestPanduan || bestJaringan || bestFakta)))));
                        const completedScores = [];
                        if (hasFakta) completedScores.push(bestFakta.score);
                        if (hasJaringan) completedScores.push(bestJaringan.score);
                        if (hasPanduan) completedScores.push(bestPanduan.score);
                        if (hasPrivasi) completedScores.push(bestPrivasi.score);
                        if (hasTryout) completedScores.push(bestTryout.score);
                        const avgScore = completedScores.length > 0 ? Math.round(completedScores.reduce((a, b) => a + b, 0) / completedScores.length) : -1;

                        const singleModuleDemoScore = isTryoutView
                            ? (bestTryout ? bestTryout.score : -1)
                            : (filterModule === modJaringanId ? (bestJaringan ? bestJaringan.score : -1)
                                : (filterModule === modFaktaId ? (bestFakta ? bestFakta.score : -1)
                                    : (filterModule === modPanduanId ? (bestPanduan ? bestPanduan.score : -1)
                                        : (filterModule === modPrivasiId ? (bestPrivasi ? bestPrivasi.score : -1) : avgScore))));

                        const alreadyInList = displayList.some(d => d.name === studentName && d.class === 'KELAS DEMO');
                        if (!alreadyInList) {
                            displayList.push({
                                name: studentName,
                                class: 'KELAS DEMO',
                                hasSubmitted: true,
                                record: activeRecord,
                                attemptsCount: (attemptsFakta.length + attemptsJaringan.length + attemptsPanduan.length + attemptsPrivasi.length + attemptsTryout.length),
                                score: singleModuleDemoScore,
                                timestamp: activeRecord ? (activeRecord.timestamp || 0) : 0,
                                hasFakta: hasFakta,
                                recordFakta: bestFakta,
                                scoreFakta: bestFakta ? bestFakta.score : null,
                                hasJaringan: hasJaringan,
                                recordJaringan: bestJaringan,
                                scoreJaringan: bestJaringan ? bestJaringan.score : null,
                                hasPanduan: !!bestPanduan,
                                recordPanduan: bestPanduan,
                                scorePanduan: bestPanduan ? bestPanduan.score : null,
                                hasPrivasi: !!bestPrivasi,
                                recordPrivasi: bestPrivasi,
                                scorePrivasi: bestPrivasi ? bestPrivasi.score : null,
                                hasTryout: hasTryout,
                                recordTryout: bestTryout,
                                scoreTryout: bestTryout ? bestTryout.score : null,
                                topicBreakdown: bestTryout ? bestTryout.topicBreakdown : null,
                                completionStatus: (hasFakta && hasJaringan) ? 'both' : (hasFakta ? 'only_fakta' : (hasJaringan ? 'only_jaringan' : 'none')),
                                avgScore: avgScore
                            });
                        }
                    }
                }
            });
        }
    }

    // 5. Pengurutan Data
    displayList.sort((a, b) => {
        if (sortBy === 'score_desc') {
            if (b.score !== a.score) return b.score - a.score;
            return a.name.localeCompare(b.name);
        }
        if (sortBy === 'score_asc') {
            if (a.score !== b.score) return a.score - b.score;
            return a.name.localeCompare(b.name);
        }
        if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
        if (sortBy === 'name_desc') return b.name.localeCompare(a.name);
        if (sortBy === 'time_desc') return b.timestamp - a.timestamp;
        if (sortBy === 'time_asc') return a.timestamp - b.timestamp;
        return (b.score - a.score) || a.name.localeCompare(b.name);
    });

    // 6. Sinkronkan Header Tabel Sesuai Mode Tampilan (Tryout 13 Kolom vs Komparasi Semua Modul vs Modul Tunggal)
    const thead = document.querySelector('.dash-table thead');
    if (thead) {
        if (isTryoutView) {
            // Mode Tryout Terpadu 60 Soal (Matriks Nilai 6 Materi Sekaligus)
            thead.innerHTML = `
                <tr>
                    <th style="width: 45px;">No</th>
                    <th style="cursor: pointer;" onclick="toggleSort('name')" title="Klik untuk Urutkan Nama">Nama Siswa ⇅</th>
                    <th style="width: 85px;">Kelas</th>
                    <th style="cursor: pointer; width: 95px; text-align: center;" onclick="toggleSort('score')" title="Klik untuk Urutkan Skor Total">Skor Total ⇅</th>
                    <th style="text-align: center; width: 68px;" title="Materi 1: Literasi Digital & Ekosistem Periksa Fakta (10 Soal)">🕵️ M1</th>
                    <th style="text-align: center; width: 68px;" title="Materi 2: Web Browser, Search Engine & Manajemen Konten (10 Soal)">🌐 M2</th>
                    <th style="text-align: center; width: 68px;" title="Materi 3: Digitalisasi Budaya, Profesi Informatika & HKI (10 Soal)">🏛️ M3</th>
                    <th style="text-align: center; width: 68px;" title="Materi 4: Etika, Privasi & Keamanan Digital (10 Soal)">🛡️ M4</th>
                    <th style="text-align: center; width: 68px;" title="Materi 5: Infrastruktur Jaringan & Keamanan Siber (10 Soal)">⚡ M5</th>
                    <th style="text-align: center; width: 68px;" title="Materi 6: Aplikasi Perkantoran (MS Word, Excel & Mail Merge) (10 Soal)">📊 M6</th>
                    <th style="text-align: center; width: 110px;">Status Tryout</th>
                    <th style="text-align: center; width: 85px;">Durasi</th>
                    <th style="text-align: center; width: 130px;">Aksi</th>
                </tr>
            `;
        } else if (!isSingleModuleView) {
            // Mode Komparasi Semua Modul & Tryout
            thead.innerHTML = `
                <tr>
                    <th style="width: 45px;">No</th>
                    <th style="cursor: pointer;" onclick="toggleSort('name')" title="Klik untuk Urutkan Nama">Nama Siswa ⇅</th>
                    <th style="width: 80px;">Kelas</th>
                    <th style="text-align: center; width: 135px;" title="PH 1: Misi Detektif Fakta">🕵️ PH 1: Fakta</th>
                    <th style="text-align: center; width: 135px;" title="PH 2: Infrastruktur Jaringan & Keamanan Digital">🛡️ PH 2: Jaringan</th>
                    <th style="text-align: center; width: 145px;" title="PH 3: Teknologi Digital, Profesi, Budaya & HKI">📘 Panduan Generasi Digital</th>
                    <th style="text-align: center; width: 145px;" title="PH 4: Etika, Privasi dan Keamanan Digital">🔐 Privasi & Keamanan</th>
                    <th style="text-align: center; width: 155px;" title="Tryout Terpadu 60 Soal (6 Materi Sekaligus)">🎯 Tryout (6 Materi)</th>
                    <th style="text-align: center; width: 90px; cursor: pointer;" onclick="toggleSort('score')" title="Urutkan Nilai Rata-Rata">Rata-Rata ⇅</th>
                    <th style="text-align: center; width: 140px;">Status Pengerjaan</th>
                    <th style="text-align: center; width: 165px;">Aksi</th>
                </tr>
            `;
        } else {
            // Mode Modul Tunggal (Jaringan, Detektif Fakta, Panduan Digital, Privasi, atau Modul Custom)
            const singleModLabel = filterModule === modJaringanId
                ? 'Modul Keamanan Jaringan'
                : (filterModule === modFaktaId
                    ? 'Modul Detektif Fakta'
                    : (filterModule === modPanduanId
                        ? 'Panduan Generasi Digital'
                        : (filterModule === modPrivasiId
                            ? 'Privasi & Keamanan Digital'
                            : (typeof moduleTitleFor === 'function' ? moduleTitleFor(filterModule) : filterModule))));
            thead.innerHTML = `
                <tr>
                    <th style="width: 45px;">No</th>
                    <th style="cursor: pointer;" onclick="toggleSort('name')" title="Klik untuk Urutkan Nama">Nama Siswa ⇅</th>
                    <th style="width: 85px;">Kelas</th>
                    <th style="cursor: pointer; width: 90px;" onclick="toggleSort('score')" title="Klik untuk Urutkan Nilai">Skor ⇅</th>
                    <th>Status Kelulusan (${escapeHtml(singleModLabel)})</th>
                    <th>Benar</th>
                    <th>Durasi</th>
                    <th style="cursor: pointer;" onclick="toggleSort('time')" title="Klik untuk Urutkan Waktu">Waktu ⇅</th>
                    <th style="text-align: center; width: 170px;">Aksi</th>
                </tr>
            `;
        }
    }

    // 7. Render Data Tabel Dasbor (single-pass batch innerHTML agar nol layout thrashing)
    const tbody = document.getElementById('dash-tbody');
    window.currentRenderedRecords = [];
    window.currentWaitingItems = [];

    if (tbody) {
        if (displayList.length === 0) {
            const emptyModLabel = filterModule === modTryoutId
                ? 'Tryout Terpadu (6 Materi)'
                : (filterModule === modJaringanId
                    ? 'Keamanan Jaringan Saja'
                    : (filterModule === modFaktaId
                        ? 'Detektif Fakta Saja'
                        : (filterModule === modPanduanId
                            ? 'Panduan Generasi Digital Saja'
                            : (filterModule === modPrivasiId
                                ? 'Privasi & Keamanan Digital Saja'
                                : (typeof moduleTitleFor === 'function' ? moduleTitleFor(filterModule) : filterModule)))));
            tbody.innerHTML = `
                <tr>
                    <td colspan="${isTryoutView ? 13 : (isSingleModuleView ? 9 : 11)}">
                        <div class="empty-state">
                            <div class="empty-icon">📭</div>
                            <p>Tidak ada data siswa yang cocok dengan filter aktif:<br>
                            ${filterClass !== 'all' ? `• Kelas: <strong>${escapeHtml(filterClass)}</strong><br>` : ''}
                            ${filterModule !== 'all' ? `• Modul: <strong>${escapeHtml(emptyModLabel)}</strong><br>` : ''}
                            ${searchName ? `• Pencarian: "<strong>${escapeHtml(searchName)}</strong>"` : ''}
                            </p>
                        </div>
                    </td>
                </tr>
            `;
        } else {
            // Skala 50.000+ user: jaga DOM tetap ringan dengan windowing maksimal 250 baris per halaman
            const pageSize = 250;
            const totalRows = displayList.length;
            const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
            const showAllMode = !!window._dashShowAllRows || totalRows <= pageSize;
            const curPage = Math.max(1, Math.min(totalPages, Number(window._dashRenderPage) || 1));
            window._dashRenderPage = curPage;
            const sliceStart = showAllMode ? 0 : (curPage - 1) * pageSize;
            const sliceEnd = showAllMode ? totalRows : Math.min(totalRows, sliceStart + pageSize);
            const pagedDisplayList = showAllMode ? displayList : displayList.slice(sliceStart, sliceEnd);

            const tbodyRowsHtml = [];
            pagedDisplayList.forEach((item, localIdx) => {
                const i = sliceStart + localIdx;
                let rowStyle = '';
                let rowInnerHtml = '';

                if (isTryoutView) {
                    // ──── RENDER MODE TRYOUT TERPADU (6 MATERI SEKALIGUS) ────
                    if (item.hasSubmitted && item.record) {
                        const r = item.record;
                        const recordIdx = window.currentRenderedRecords.length;
                        window.currentRenderedRecords.push(r);

                        const tb = r.topicBreakdown || (typeof computeTopicBreakdownFromRecord === 'function' ? computeTopicBreakdownFromRecord(r) : null);

                        let pillClass = 'low';
                        if (r.score >= 80) pillClass = 'high';
                        else if (r.score >= 60) pillClass = 'mid';

                        const scoreDisplay = r.isCheated
                            ? `<span class="score-pill low" style="background: rgba(244,63,94,0.25); border-color: var(--danger); color: #fff;">0 🚨</span>`
                            : `<span class="score-pill ${pillClass}">${r.score}</span>`;

                        const statusDisplay = r.isCheated
                            ? `<span class="kkm-pill remedial" style="background: var(--danger); color: white; font-weight: 800;" title="${escapeHtml(r.statusNote || 'Diskualifikasi')}">🚨 DISKUALIFIKASI</span>`
                            : (r.score >= 80
                                ? `<span class="kkm-pill passed" style="font-weight: 800;">LULUS KKM</span>`
                                : `<span class="kkm-pill remedial" style="font-weight: 800;">PERLU BELAJAR</span>`);

                        const renderTopicCell = (topicKey, topicName) => {
                            if (!tb || !tb[topicKey]) {
                                return `<span style="color: var(--text-muted); font-size: 0.75rem;">-</span>`;
                            }
                            const t = tb[topicKey];
                            const tScore = (t.score !== undefined) ? t.score : Math.round((t.correct / (t.total || 10)) * 100);
                            const bgStyle = tScore >= 80
                                ? 'background: rgba(16,185,129,0.15); border: 1px solid rgba(16,185,129,0.4); color: #34d399;'
                                : (tScore >= 60
                                    ? 'background: rgba(56,189,248,0.15); border: 1px solid rgba(56,189,248,0.4); color: #38bdf8;'
                                    : 'background: rgba(244,63,94,0.15); border: 1px solid rgba(244,63,94,0.4); color: #fb7185;');
                            return `
                                <div style="display: inline-flex; flex-direction: column; align-items: center; justify-content: center; padding: 2px 6px; border-radius: 6px; ${bgStyle} cursor: pointer; min-width: 48px;" 
                                     onclick="openStudentDetailModal(window.currentRenderedRecords[${recordIdx}], '${topicKey}')" 
                                     title="${escapeHtml(topicName)}: ${tScore} (${t.correct}/${t.total} Soal) - Klik untuk filter 10 soal materi ini">
                                    <span style="font-family: var(--font-mono); font-weight: 800; font-size: 0.82rem;">${tScore}</span>
                                    <span style="font-size: 0.65rem; opacity: 0.85;">${t.correct}/${t.total}</span>
                                </div>
                            `;
                        };

                        const m1Cell = renderTopicCell('M1', 'Literasi Digital & Ekosistem Fakta');
                        const m2Cell = renderTopicCell('M2', 'Web Browser & Mesin Pencari');
                        const m3Cell = renderTopicCell('M3', 'Digitalisasi Budaya & HKI');
                        const m4Cell = renderTopicCell('M4', 'Etika, Privasi & Keamanan');
                        const m5Cell = renderTopicCell('M5', 'Infrastruktur Jaringan & Siber');
                        const m6Cell = renderTopicCell('M6', 'Aplikasi Perkantoran Word & Excel');

                        rowInnerHtml = `
                            <td style="font-family: var(--font-mono); color: var(--text-muted);">${i + 1}</td>
                            <td style="font-weight: 700;">
                                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                                    <span>${escapeHtml(item.name)}</span>
                                    ${item.attemptsCount > 1 ? `<span class="badge-attempts">${item.attemptsCount}x</span>` : ''}
                                </div>
                            </td>
                            <td><span style="font-family: var(--font-mono); color: var(--accent); font-size: 0.85rem;">${escapeHtml(item.class)}</span></td>
                            <td style="text-align: center;">${scoreDisplay}</td>
                            <td style="text-align: center;">${m1Cell}</td>
                            <td style="text-align: center;">${m2Cell}</td>
                            <td style="text-align: center;">${m3Cell}</td>
                            <td style="text-align: center;">${m4Cell}</td>
                            <td style="text-align: center;">${m5Cell}</td>
                            <td style="text-align: center;">${m6Cell}</td>
                            <td style="text-align: center;">${statusDisplay}</td>
                            <td style="text-align: center; color: var(--text-muted); font-size: 0.82rem;">${escapeHtml(r.duration || '-')}</td>
                            <td style="text-align: center; white-space: nowrap;">
                                <button class="btn-detail-row" title="Periksa Lembar Jawaban 60 Soal & Analisis Tiap Materi" onclick="openStudentDetailModal(window.currentRenderedRecords[${recordIdx}])">
                                    🔍 Periksa
                                </button>
                                ${r.isCheated ? `<button class="btn-detail-row" style="color: #34d399; border-color: rgba(16,185,129,0.4);" title="Setujui siswa melanjutkan kuis kembali" onclick="approveStudentContinueQuiz('', decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'), 'modul_tryout_terpadu')">✅ Setujui</button>` : ''}
                                <button class="btn-detail-row" title="Edit nilai Tryout siswa ini" onclick="openEditStudentScoreModal(decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'), 'modul_tryout_terpadu')">
                                    ✏️
                                </button>
                                <button class="btn-delete-row" title="Hapus nilai Tryout siswa ini" onclick="openDeleteStudentModuleModal(decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'), 'modul_tryout_terpadu', ${r.score})">
                                    🗑️
                                </button>
                            </td>
                        `;
                    } else {
                        // Siswa belum mengerjakan Tryout
                        rowStyle = ' style="opacity: 0.85;"';
                        rowInnerHtml = `
                            <td style="font-family: var(--font-mono); color: var(--text-muted);">${i + 1}</td>
                            <td style="font-weight: 600; color: var(--text-secondary);">
                                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                                    <span>${escapeHtml(item.name)}</span>
                                    <span class="badge-waiting">⏳ Menunggu</span>
                                </div>
                            </td>
                            <td><span style="font-family: var(--font-mono); color: var(--text-muted); font-size: 0.85rem;">${escapeHtml(item.class)}</span></td>
                            <td style="text-align: center;"><span class="score-pill low" style="background: rgba(148,163,184,0.08); border-color: rgba(148,163,184,0.25); color: var(--text-muted);">-</span></td>
                            <td style="text-align: center; color: var(--text-muted); font-size: 0.75rem;">-</td>
                            <td style="text-align: center; color: var(--text-muted); font-size: 0.75rem;">-</td>
                            <td style="text-align: center; color: var(--text-muted); font-size: 0.75rem;">-</td>
                            <td style="text-align: center; color: var(--text-muted); font-size: 0.75rem;">-</td>
                            <td style="text-align: center; color: var(--text-muted); font-size: 0.75rem;">-</td>
                            <td style="text-align: center; color: var(--text-muted); font-size: 0.75rem;">-</td>
                            <td style="text-align: center;"><span class="kkm-pill remedial" style="background: rgba(234,179,8,0.12); color: #fde047; border-color: rgba(234,179,8,0.35); font-size: 0.72rem; padding: 3px 8px;">⏳ BELUM TRYOUT</span></td>
                            <td style="text-align: center; color: var(--text-muted);">-</td>
                            <td style="text-align: center;">
                                <button type="button" class="btn btn-secondary" onclick="remindStudent(decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'), 'tryout')" style="padding: 4px 8px; font-size: 0.72rem; border-radius: 6px; font-weight: 700;" title="Salin Pengingat WhatsApp Tryout">
                                    📲 Ingatkan
                                </button>
                            </td>
                        `;
                    }
                } else if (!isSingleModuleView) {
                    // ──── RENDER MODE KOMPARASI 2 KUIS (ALL) ────
                    const formatCompactStamp = (rec) => {
                        if (!rec) return '';
                        const rawDate = (rec.date && rec.date !== '-') ? String(rec.date).trim() : '';
                        const rawTime = (rec.time && rec.time !== '-') ? String(rec.time).trim() : '';
                        if (!rawDate && !rawTime) return '';
                        const shortDate = rawDate.replace(/\/20(\d{2})$/, '');
                        const shortTime = rawTime.replace(/\s*WIB$/i, '');
                        const compactText = [shortDate, shortTime].filter(Boolean).join(' • ');
                        const fullText = [rawDate, rawTime].filter(Boolean).join(' • ');
                        return `<div style="font-size:0.65rem;color:var(--text-muted);margin-top:3px;white-space:nowrap;line-height:1.15;" title="Dikirim: ${escapeHtml(fullText)}">🕒 ${escapeHtml(compactText)}</div>`;
                    };

                    let kuis1Html = '';
                    if (item.hasFakta && item.recordFakta) {
                        const rec1 = item.recordFakta;
                        const isPass1 = rec1.score >= 80;
                        const rIdx1 = window.currentRenderedRecords.length;
                        window.currentRenderedRecords.push(rec1);
                        kuis1Html = `
                            <div style="display: flex; align-items: center; justify-content: center; gap: 4px; flex-wrap: wrap;">
                                <span class="quiz-score-subpill ${isPass1 ? 'pass' : 'remedy'}" title="${escapeHtml(getRemedialMeta(rec1).title || '')}">${rec1.score} (${isPass1 ? 'Lulus' : 'Remedi'})${rec1.isRemedial ? ' 🔁' : ''}</span>${getRemedialMeta(rec1).state === 'perlu' ? '<span class="badge-remedial-needed" style="font-size:0.62rem;">Perlu Remedial</span>' : (getRemedialMeta(rec1).state === 'none' ? '' : '<span class="' + (getRemedialMeta(rec1).state === 'tuntas' ? 'badge-remedial-tuntas' : 'badge-remedial-gagal') + '" style="font-size:0.62rem;">' + getRemedialMeta(rec1).short + '</span>')}
                                <button type="button" class="btn-detail-row" style="padding: 2px 7px; font-size: 0.7rem;" onclick="openStudentDetailModal(window.currentRenderedRecords[${rIdx1}])" title="Periksa Lembar Kuis 1">🔍</button>
                                <button type="button" class="btn-delete-row" style="padding: 2px 6px; font-size: 0.7rem; border-radius: 4px;" onclick="openDeleteStudentModuleModal(decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'), 'modul_detektif_fakta', ${rec1.score})" title="Hapus Nilai Kuis 1 (Detektif Fakta) saja">🗑️</button>
                            </div>${formatCompactStamp(rec1)}
                        `;
                    } else {
                        kuis1Html = `<span class="quiz-score-subpill waiting">⏳ Belum</span>`;
                    }

                    let kuis2Html = '';
                    if (item.hasJaringan && item.recordJaringan) {
                        const rec2 = item.recordJaringan;
                        const isPass2 = rec2.score >= 80;
                        const rIdx2 = window.currentRenderedRecords.length;
                        window.currentRenderedRecords.push(rec2);
                        kuis2Html = `
                            <div style="display: flex; align-items: center; justify-content: center; gap: 4px; flex-wrap: wrap;">
                                <span class="quiz-score-subpill ${isPass2 ? 'pass' : 'remedy'}" title="${escapeHtml(getRemedialMeta(rec2).title || '')}">${rec2.score} (${isPass2 ? 'Lulus' : 'Remedi'})${rec2.isRemedial ? ' 🔁' : ''}</span>${getRemedialMeta(rec2).state === 'perlu' ? '<span class="badge-remedial-needed" style="font-size:0.62rem;">Perlu Remedial</span>' : (getRemedialMeta(rec2).state === 'none' ? '' : '<span class="' + (getRemedialMeta(rec2).state === 'tuntas' ? 'badge-remedial-tuntas' : 'badge-remedial-gagal') + '" style="font-size:0.62rem;">' + getRemedialMeta(rec2).short + '</span>')}
                                <button type="button" class="btn-detail-row" style="padding: 2px 7px; font-size: 0.7rem;" onclick="openStudentDetailModal(window.currentRenderedRecords[${rIdx2}])" title="Periksa Lembar Kuis 2">🔍</button>
                                <button type="button" class="btn-delete-row" style="padding: 2px 6px; font-size: 0.7rem; border-radius: 4px;" onclick="openDeleteStudentModuleModal(decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'), 'modul_jaringan_keamanan', ${rec2.score})" title="Hapus Nilai Kuis 2 (Keamanan Jaringan) saja">🗑️</button>
                            </div>${formatCompactStamp(rec2)}
                        `;
                    } else {
                        kuis2Html = `<span class="quiz-score-subpill waiting">⏳ Belum</span>`;
                    }

                    const renderModuleScore = (record, moduleId, label) => {
                        if (!record) return '<span class="quiz-score-subpill waiting">⏳ BELUM MENGERJAKAN</span>';
                        const idx = window.currentRenderedRecords.length;
                        window.currentRenderedRecords.push(record);
                        const pass = Number(record.score) >= 80;
                        return `<div style="display:flex;align-items:center;justify-content:center;gap:4px;flex-wrap:wrap;"><span class="quiz-score-subpill ${pass ? 'pass' : 'remedy'}" title="Nilai asli hasil pengumpulan siswa">${record.score}</span><button type="button" class="btn-detail-row" style="padding:2px 7px;font-size:0.7rem;" onclick="openStudentDetailModal(window.currentRenderedRecords[${idx}])" title="Periksa hasil ${label}">🔍</button><button type="button" class="btn-delete-row" style="padding:2px 6px;font-size:0.7rem;border-radius:4px;" onclick="openDeleteStudentModuleModal(decodeURIComponent('${encodeURIComponent(item.name || '')}'),decodeURIComponent('${encodeURIComponent(item.class || '')}'),'${moduleId}',${record.score})" title="Hapus nilai ${label}">🗑️</button></div>${formatCompactStamp(record)}`;
                    };
                    const panduanHtml = renderModuleScore(item.recordPanduan, 'modul_hki_profesi_budaya', 'Panduan Generasi Digital');
                    const privasiHtml = renderModuleScore(item.recordPrivasi, 'modul_etika_privasi_keamanan', 'Privasi & Keamanan Digital');

                    let tryoutHtml = '';
                    if (item.hasTryout && item.recordTryout) {
                        const recTO = item.recordTryout;
                        const isPassTO = recTO.score >= 80;
                        const rIdxTO = window.currentRenderedRecords.length;
                        window.currentRenderedRecords.push(recTO);
                        tryoutHtml = `
                            <div style="display: flex; align-items: center; justify-content: center; gap: 4px; flex-wrap: wrap;">
                                <span class="quiz-score-subpill ${isPassTO ? 'pass' : 'remedy'}" title="Skor Tryout Terpadu (60 Soal • 6 Materi, tanpa remedial)">${recTO.score} (${isPassTO ? 'Lulus' : '< KKM'})</span>
                                <button type="button" class="btn-detail-row" style="padding: 2px 7px; font-size: 0.7rem;" onclick="openStudentDetailModal(window.currentRenderedRecords[${rIdxTO}])" title="Periksa Matriks Nilai 6 Materi Tryout">🔍</button>
                                <button type="button" class="btn-delete-row" style="padding: 2px 6px; font-size: 0.7rem; border-radius: 4px;" onclick="openDeleteStudentModuleModal(decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'), 'modul_tryout_terpadu', ${recTO.score})" title="Hapus Nilai Tryout saja">🗑️</button>
                            </div>${formatCompactStamp(recTO)}
                        `;
                    } else {
                        tryoutHtml = `<span class="quiz-score-subpill waiting">⏳ Belum</span>`;
                    }

                    // Badge Status Pengerjaan Lengkap (4 Penilaian Harian + Tryout Terpadu = 5 Modul)
                    const doneModCount = [item.hasFakta, item.hasJaringan, item.hasPanduan, item.hasPrivasi, item.hasTryout].filter(Boolean).length;
                    let crossBadge = '';
                    if (doneModCount === 5) {
                        crossBadge = `<span class="badge-cross-both" title="Menyelesaikan seluruh 4 Penilaian Harian &amp; Tryout 60 Soal">🌟 Tuntas (4 PH + TO)</span>`;
                    } else if (doneModCount > 0) {
                        crossBadge = `<span class="badge-cross-only1" title="${doneModCount} dari 5 modul (4 PH + TO) dikerjakan">${doneModCount}/5 Modul${item.hasTryout ? ' (✓ TO)' : ' (Belum TO)'}</span>`;
                    } else {
                        crossBadge = `<span class="badge-cross-none">⏳ Belum Ujian</span>`;
                    }

                    let avgPill = '-';
                    if (item.avgScore >= 0) {
                        const pillCls = item.avgScore >= 80 ? 'high' : item.avgScore >= 60 ? 'mid' : 'low';
                        avgPill = `<span class="score-pill ${pillCls}">${item.avgScore}</span>`;
                    }

                    // Aksi Bar
                    let actionHtml = '';
                    const editBtnHtml = `<button type="button" class="btn-detail-row" onclick="openEditStudentScoreModal(decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'))" style="padding: 4px 8px; font-size: 0.72rem; border-radius: 6px; font-weight: 700;" title="Pilih modul & edit nilai siswa ini">✏️ Edit Nilai</button>`;
                    if (item.hasFakta || item.hasJaringan || item.hasPanduan || item.hasPrivasi || item.hasTryout) {
                        actionHtml = `
                            <div style="display: flex; align-items: center; justify-content: center; gap: 5px; flex-wrap: wrap;">
                                ${editBtnHtml}
                                <button type="button" class="btn-delete-row" onclick="openDeleteStudentModuleModal(decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'))" style="padding: 4px 8px; font-size: 0.72rem; border-radius: 6px; font-weight: 700;" title="Pilih modul & hapus nilai untuk siswa ini">
                                    🗑️ Hapus Nilai...
                                </button>
                                ${item.completionStatus !== 'both' ? `
                                    <button type="button" class="btn btn-secondary" onclick="remindStudent(decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'), '${item.completionStatus === 'only_fakta' ? 'only_jaringan' : (item.hasTryout ? 'tryout' : 'only_fakta')}')" style="padding: 4px 8px; font-size: 0.72rem; border-radius: 6px; font-weight: 700;" title="Salin Pengingat WhatsApp Sesuai Evaluasi yang Belum">
                                        📲 Ingatkan
                                    </button>
                                ` : ''}
                            </div>
                        `;
                    } else {
                        actionHtml = `
                            <div style="display: flex; align-items: center; justify-content: center; gap: 5px; flex-wrap: wrap;">
                                ${editBtnHtml}
                                <button type="button" class="btn btn-secondary" onclick="remindStudent(decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'), 'both')" style="padding: 4px 8px; font-size: 0.72rem; border-radius: 6px; font-weight: 700;" title="Salin Pengingat WhatsApp Belum Ujian">
                                    📲 Ingatkan
                                </button>
                            </div>
                        `;
                    }

                    rowInnerHtml = `
                        <td style="font-family: var(--font-mono); color: var(--text-muted);">${i + 1}</td>
                        <td style="font-weight: 700;">${escapeHtml(item.name)}</td>
                        <td><span style="font-family: var(--font-mono); color: var(--accent); font-size: 0.85rem;">${escapeHtml(item.class)}</span></td>
                        <td style="text-align: center;">${kuis1Html}</td>
                        <td style="text-align: center;">${kuis2Html}</td>
                        <td style="text-align: center;">${panduanHtml}</td>
                        <td style="text-align: center;">${privasiHtml}</td>
                        <td style="text-align: center;">${tryoutHtml}</td>
                        <td style="text-align: center;">${avgPill}</td>
                        <td style="text-align: center;">${crossBadge}</td>
                        <td style="text-align: center; white-space: nowrap;">${actionHtml}</td>
                    `;

                } else {
                    // ──── RENDER MODE MODUL TUNGGAL (KEAMANAN JARINGAN SAJA ATAU DETEKTIF FAKTA SAJA) ────
                    if (item.hasSubmitted && item.record) {
                        const r = item.record;
                        const recordIdx = window.currentRenderedRecords.length;
                        window.currentRenderedRecords.push(r);

                        let pillClass = 'low';
                        if (r.score >= 80) pillClass = 'high';
                        else if (r.score >= 60) pillClass = 'mid';

                        const isPass = r.score >= 80 && !r.isCheated;
                        const remMeta = getRemedialMeta(r);
                        const badgeCls = remMeta.state === 'tuntas' ? 'badge-remedial-tuntas' : (remMeta.state === 'belum' ? 'badge-remedial-gagal' : 'badge-remedial-needed');
                        const remedialBadge = remMeta.label
                            ? `<span class="${badgeCls}" title="${escapeHtml(remMeta.title || '')}">${remMeta.label}</span>`
                            : '';

                        const scoreDisplay = r.isCheated
                            ? `<span class="score-pill low" style="background: rgba(244,63,94,0.25); border-color: var(--danger); color: #fff;">0 🚨</span>`
                            : `<span class="score-pill ${pillClass}">${r.score}</span> ${remedialBadge}`;

                        const statusDisplay = r.isCheated
                            ? `<span class="kkm-pill remedial" style="background: var(--danger); color: white; font-weight: 800;" title="${escapeHtml(r.statusNote || 'Kecurangan')}">🚨 DISKUALIFIKASI</span>`
                            : (remMeta.state === 'tuntas'
                                ? `<span class="kkm-pill passed" style="background: rgba(16,185,129,0.18); border-color: #10b981; color: #10b981; font-weight: 800;" title="${escapeHtml(remMeta.title)}">TUNTAS REMEDIAL</span>`
                                : (remMeta.state === 'belum'
                                    ? `<span class="kkm-pill remedial" style="font-weight: 800;" title="${escapeHtml(remMeta.title)}">BELUM TUNTAS (SUDAH REMEDIAL)</span>`
                                    : `<span class="kkm-pill ${isPass ? 'passed' : 'remedial'}">${isPass ? 'LULUS' : 'PERLU REMEDIAL'}</span>`));

                        const attemptsBadge = item.attemptsCount > 1
                            ? `<span class="badge-attempts" title="Siswa ini telah mengerjakan ${item.attemptsCount} kali (Menampilkan nilai terbaik)">${item.attemptsCount}x Percobaan</span>`
                            : '';

                        let tryoutMiniChip = '';
                        if (r.topicBreakdown) {
                            const tb = r.topicBreakdown;
                            const parts = Object.keys(tb).map(k => `${k}:${tb[k].score}`);
                            tryoutMiniChip = `<div style="font-size: 0.65rem; color: #a5b4fc; font-family: var(--font-mono); margin-top: 3px;" title="Nilai per materi: ${Object.keys(tb).map(k => `${k} (${tb[k].title}): ${tb[k].score}`).join(' | ')}">${parts.join(' ')}</div>`;
                        } else if (r.moduleId === 'modul_tryout_terpadu') {
                            tryoutMiniChip = `<div style="font-size: 0.65rem; color: #a5b4fc; font-family: var(--font-mono); margin-top: 3px;">6 Materi (Klik Periksa)</div>`;
                        }

                        rowInnerHtml = `
                            <td style="font-family: var(--font-mono); color: var(--text-muted);">${i + 1}</td>
                            <td style="font-weight: 700;">
                                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                                    <span>${escapeHtml(item.name)}</span>
                                    ${attemptsBadge}
                                </div>
                            </td>
                            <td><span style="font-family: var(--font-mono); color: var(--accent); font-size: 0.85rem;">${escapeHtml(item.class)}</span></td>
                            <td>${scoreDisplay}${tryoutMiniChip}</td>
                            <td>${statusDisplay}</td>
                            <td style="font-family: var(--font-mono);">${r.correct !== undefined ? r.correct : '-'}/${r.total || 20}</td>
                            <td style="color: var(--text-muted); font-size: 0.85rem;">${escapeHtml(r.duration || '-')}</td>
                            <td style="color: var(--text-muted); font-size: 0.8rem;">${escapeHtml(r.time || '-')}<br><span style="font-size:0.7rem;">${escapeHtml(r.date || '')}</span></td>
                            <td style="text-align: center; white-space: nowrap;">
                                <button class="btn-detail-row" title="Periksa Lembar Jawaban & Analisis Kesalahan" onclick="openStudentDetailModal(window.currentRenderedRecords[${recordIdx}])">
                                    🔍 Periksa
                                </button>
                                ${r.isCheated ? `<button class="btn-detail-row" style="color: #34d399; border-color: rgba(16,185,129,0.4);" title="Setujui siswa melanjutkan kuis kembali" onclick="approveStudentContinueQuiz('', decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'), '${filterModule}')">✅ Setujui</button>` : ''}
                                <button class="btn-detail-row" title="Edit nilai siswa pada modul ini" onclick="openEditStudentScoreModal(decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'), '${filterModule}')">
                                    ✏️ Edit
                                </button>
                                <button class="btn-delete-row" title="Hapus nilai siswa ini pada modul ini" onclick="openDeleteStudentModuleModal(decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'), '${filterModule}', ${r.score})">
                                    🗑️ Hapus
                                </button>
                            </td>
                        `;
                    } else {
                        // Siswa belum mengerjakan kuis pada modul tunggal ini
                        rowStyle = ' style="opacity: 0.85;"';
                        rowInnerHtml = `
                            <td style="font-family: var(--font-mono); color: var(--text-muted);">${i + 1}</td>
                            <td style="font-weight: 600; color: var(--text-secondary);">
                                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                                    <span>${escapeHtml(item.name)}</span>
                                    <span class="badge-waiting">⏳ Menunggu</span>
                                </div>
                            </td>
                            <td><span style="font-family: var(--font-mono); color: var(--text-muted); font-size: 0.85rem;">${escapeHtml(item.class)}</span></td>
                            <td><span class="score-pill low" style="background: rgba(148,163,184,0.08); border-color: rgba(148,163,184,0.25); color: var(--text-muted);">-</span></td>
                            <td><span class="kkm-pill remedial" style="background: rgba(234,179,8,0.12); color: #fde047; border-color: rgba(234,179,8,0.35); font-size: 0.72rem; padding: 3px 8px;">⏳ BELUM MENGERJAKAN</span></td>
                            <td style="color: var(--text-muted);">-</td>
                            <td style="color: var(--text-muted);">-</td>
                            <td style="color: var(--text-muted); font-size: 0.76rem;">Belum Ujian</td>
                            <td style="text-align: center; white-space: nowrap;">
                                <button class="btn btn-secondary" onclick="remindStudent(decodeURIComponent('${encodeURIComponent(item.name || '')}'), decodeURIComponent('${encodeURIComponent(item.class || '')}'), '${filterModule === modJaringanId ? 'only_jaringan' : (filterModule === modFaktaId ? 'only_fakta' : filterModule)}')" style="padding: 4px 10px; font-size: 0.72rem; border-radius: 6px; font-weight: 700;" title="Salin Pesan Pengingat WhatsApp">
                                    📲 Ingatkan
                                </button>
                            </td>
                        `;
                    }
                }

                tbodyRowsHtml.push(`<tr${rowStyle}>${rowInnerHtml}</tr>`);
            });
            if (displayList.length > 250) {
                const colSpan = isTryoutView ? 13 : (isSingleModuleView ? 9 : 11);
                const pageSize = 250;
                const totalPages = Math.max(1, Math.ceil(displayList.length / pageSize));
                const curPage = Number(window._dashRenderPage) || 1;
                const showingAll = !!window._dashShowAllRows;
                tbodyRowsHtml.push(`
                    <tr id="dash-pagination-row">
                        <td colspan="${colSpan}" style="text-align:center; padding:12px; background:rgba(99,102,241,0.08);">
                            <div style="display:flex; gap:8px; justify-content:center; align-items:center; flex-wrap:wrap; font-size:0.82rem;">
                                <span>📊 Menampilkan <strong>${showingAll ? displayList.length : `${((curPage - 1) * pageSize) + 1}-${Math.min(displayList.length, curPage * pageSize)}`}</strong> dari <strong>${displayList.length}</strong> siswa</span>
                                ${!showingAll && totalPages > 1 ? `
                                    <button type="button" class="btn btn-secondary" ${curPage <= 1 ? 'disabled' : ''} onclick="window._dashRenderPage=${Math.max(1, curPage - 1)};renderDashboard();" style="padding:4px 10px;font-size:0.78rem;">◀ Sebelumnya</button>
                                    <span>Hal ${curPage}/${totalPages}</span>
                                    <button type="button" class="btn btn-secondary" ${curPage >= totalPages ? 'disabled' : ''} onclick="window._dashRenderPage=${Math.min(totalPages, curPage + 1)};renderDashboard();" style="padding:4px 10px;font-size:0.78rem;">Berikutnya ▶</button>
                                ` : ''}
                                <button type="button" class="btn btn-secondary" onclick="window._dashShowAllRows=!window._dashShowAllRows;renderDashboard();" style="padding:4px 10px;font-size:0.78rem;">${showingAll ? '📄 Ringkas 250/Hal' : '📋 Tampilkan Semua'}</button>
                            </div>
                        </td>
                    </tr>
                `);
            }
            tbody.innerHTML = tbodyRowsHtml.join('');
        }
    }

    // Defer rendering of heavy matrix (up to 4,300+ cells) & analytics so admin login & table stay instant
    window._dashDeferredRenderToken = (window._dashDeferredRenderToken || 0) + 1;
    const renderToken = window._dashDeferredRenderToken;
    setTimeout(() => {
        if (window._dashDeferredRenderToken !== renderToken) return;
        renderClassMatrix(submittedRecords);
        renderQuestionAnalytics(allRecords);
    }, 30);
}

// ============================================================
//  ⚡ EVENT LISTENERS (REAL-TIME SINKRONISASI DASBOR GURU)
// ============================================================
window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY || e.key === ACCESS_SETTINGS_KEY || e.key === SUBMISSION_POLICY_KEY) {
        if (screens.teacher && screens.teacher.classList.contains('active')) {
            renderDashboard();
        }
    }
});

window.addEventListener('quizmaster_new_record', (e) => {
    if (screens.teacher && screens.teacher.classList.contains('active')) {
        sfxNewData();
        renderDashboard();
        showToast(`🔔 Nilai masuk: ${e.detail ? e.detail.name : 'Siswa'} (${e.detail ? e.detail.score : ''})`, '📝');
    }
});

function renderQuestionAnalytics(records) {
    const container = document.getElementById('q-analytics');
    if (!container) return;
    if (records.length === 0) {
        container.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem;">Belum ada data untuk dianalisis.</p>';
        return;
    }
    const attempts = records.filter(r => r.wrongQuestions !== undefined);
    if (attempts.length === 0) {
        container.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem;">Belum ada data analisis.</p>';
        return;
    }
    const activeQuestions = getActiveQuizData();
    const itemsHtml = activeQuestions.map((q, i) => {
        const wrongCount = attempts.filter(r => r.wrongQuestions.includes(i)).length;
        const correctCount = attempts.length - wrongCount;
        const pct = Math.round((correctCount / attempts.length) * 100);
        let barClass = 'good';
        if (pct < 50) barClass = 'bad';
        else if (pct < 75) barClass = 'medium';
        const diff = q.difficulty || 'Medium';
        const diffBadgeStr = diff === 'Easy' ? '🟢 Mudah' : (diff === 'Hard' ? '🔴 Sulit' : '🟡 Sedang');

        return `
            <div class="q-analytics-item" title="${escapeHtml((q.q || '').substring(0, 100))}">
                <span class="q-label">Soal ${i + 1} (${diffBadgeStr})</span>
                <div class="q-analytics-bar"><div class="q-analytics-fill ${barClass}" style="width: ${pct}%"></div></div>
                <span class="q-analytics-pct" style="color: var(--${barClass === 'good' ? 'success' : barClass === 'medium' ? 'warning' : 'danger'})">${pct}%</span>
            </div>
        `;
    });
    container.innerHTML = itemsHtml.join('');
}

function pickBestRecord(list) {
    if (!list || !list.length) return undefined;
    return [...list].sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0) || (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))[0];
}

function remedialExcelLabel(r) {
    if (!r) return '-';
    const m = getRemedialMeta(r);
    const attempt = (r.remedialScore !== null && r.remedialScore !== undefined) ? r.remedialScore : r.score;
    if (r.adjustedByTeacher) return `SUDAH REMEDIAL - TUNTAS (DISESUAIKAN GURU: ${r.score})`;
    if (m.state === 'tuntas') return `SUDAH REMEDIAL - TUNTAS (Awal: ${r.originalScore} ➔ Remedi: ${attempt} ➔ Nilai Akhir: ${r.score})`;
    if (m.state === 'belum') return `SUDAH REMEDIAL - BELUM TUNTAS (Awal: ${r.originalScore} ➔ Remedi: ${attempt} ➔ Nilai Akhir: ${r.score})`;
    if (m.state === 'perlu') return 'PERLU REMEDIAL (BELUM REMEDIAL)';
    return 'TIDAK REMEDIAL';
}

function exportExcel() {
    if (typeof sfxClick === 'function') sfxClick();
    const allRecords = loadRecords();
    const filterClass = document.getElementById('filter-class') ? document.getElementById('filter-class').value : 'all';
    const filterModule = document.getElementById('filter-module') ? document.getElementById('filter-module').value : 'all';
    const modFaktaId = 'modul_detektif_fakta';
    const modJaringanId = 'modul_jaringan_keamanan';

    if (typeof XLSX === 'undefined') {
        if (typeof exportCSV === 'function') exportCSV();
        return;
    }

    const wb = XLSX.utils.book_new();
    const targetClasses = filterClass === 'all' ? ['X E 1', 'X E 2', 'X E 3', 'X E 4', 'X E 5', 'X E 6'] : [filterClass];

    if (filterModule === 'modul_tryout_terpadu') {
        // ──── MODE TRYOUT TERPADU 60 SOAL (EXCEL DENGAN MATRIKS 6 MATERI) ────
        const generateTryoutSheet = (clsTitle, classRecords) => {
            const bestByStudent = new Map();
            classRecords.forEach(r => {
                const key = `${(r.name || '').trim().toLowerCase()}|${(r.class || '').replace(/\s+/g, '').toUpperCase()}`;
                const cur = bestByStudent.get(key);
                if (!cur || pickBestRecord([cur, r]) === r) bestByStudent.set(key, r);
            });
            const sorted = [...bestByStudent.values()].sort((a, b) => b.score - a.score || (a.name || '').localeCompare(b.name || ''));

            const sheetData = [
                ['SMAN 4 PADANG — REKAP NILAI TRYOUT TERPADU INFORMATIKA (60 SOAL • 6 MATERI)'],
                [`Laporan Kelas: ${clsTitle} (Standar KKM: 80) — Guru: MUHAMMAD HAFIDH PUTRA ROSHADI, S.Pd.`],
                [`Total Responden: ${sorted.length} Siswa | Waktu Unduh: ${new Date().toLocaleString('id-ID')}`],
                [],
                [
                    'No', 'Nama Siswa', 'Kelas', 'Skor Total Tryout', 'Status Kelulusan',
                    'M1 (Fakta)', 'M2 (Browser)', 'M3 (HKI)', 'M4 (Etika)', 'M5 (Jaringan)', 'M6 (Word/Excel)',
                    'Jawaban Benar', 'Total Soal', 'Durasi', 'Waktu Selesai', 'Tanggal'
                ]
            ];

            sorted.forEach((r, i) => {
                const tb = r.topicBreakdown || (typeof computeTopicBreakdownFromRecord === 'function' ? computeTopicBreakdownFromRecord(r) : null);
                const getTopicScore = (code) => {
                    if (!tb || !tb[code]) return '-';
                    return `${tb[code].score} (${tb[code].correct}/${tb[code].total})`;
                };
                sheetData.push([
                    i + 1,
                    sanitizeSpreadsheetValue(r.name),
                    sanitizeSpreadsheetValue(r.class || clsTitle),
                    r.score,
                    r.score >= 80 ? 'LULUS (TUNTAS)' : 'PERLU BELAJAR',
                    getTopicScore('M1'),
                    getTopicScore('M2'),
                    getTopicScore('M3'),
                    getTopicScore('M4'),
                    getTopicScore('M5'),
                    getTopicScore('M6'),
                    r.correct !== undefined ? r.correct : '-',
                    r.total || 60,
                    r.duration || '-',
                    r.time || '-',
                    r.date || '-'
                ]);
            });
            return sheetData;
        };

        const tryoutColWidths = [
            { wch: 6 }, { wch: 32 }, { wch: 10 }, { wch: 18 }, { wch: 16 },
            { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 18 },
            { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 15 }, { wch: 14 }
        ];

        const tryoutRecords = allRecords.filter(r => {
            const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || '');
            return mod === 'modul_tryout_terpadu';
        });

        if (filterClass === 'all') {
            const sheetAll = generateTryoutSheet('Semua Kelas (X E 1 - X E 6)', tryoutRecords);
            const wsAll = XLSX.utils.aoa_to_sheet(sheetAll);
            wsAll['!cols'] = tryoutColWidths;
            XLSX.utils.book_append_sheet(wb, wsAll, 'Tryout Semua Siswa');

            targetClasses.forEach(c => {
                const clsRecords = tryoutRecords.filter(r => r.class === c);
                const sheetCls = generateTryoutSheet(`Kelas ${c}`, clsRecords);
                const wsCls = XLSX.utils.aoa_to_sheet(sheetCls);
                wsCls['!cols'] = tryoutColWidths;
                XLSX.utils.book_append_sheet(wb, wsCls, `Kelas ${c}`);
            });
        } else {
            const clsRecords = tryoutRecords.filter(r => r.class === filterClass);
            const sheetCls = generateTryoutSheet(`Kelas ${filterClass}`, clsRecords);
            const wsCls = XLSX.utils.aoa_to_sheet(sheetCls);
            wsCls['!cols'] = tryoutColWidths;
            XLSX.utils.book_append_sheet(wb, wsCls, `Kelas ${filterClass}`);
        }

        const fileName = `Rekap_Nilai_Tryout_Terpadu_${filterClass === 'all' ? 'Semua_Kelas' : filterClass.replace(/ /g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`;
        XLSX.writeFile(wb, fileName);
        if (typeof sfxCorrect === 'function') sfxCorrect();
        showToast(`File Excel Tryout Terpadu berhasil diunduh! 📊`, '✅');
        return;
    }

    if (filterModule === 'all') {
        // ──── MODE KOMPARASI 2 KUIS (EXCEL) ────
        const buildComparativeSheet = (clsTitle, classesList) => {
            const rows = [
                ['SMAN 4 PADANG — LAPORAN KOMPARASI HASIL BELAJAR SISWA'],
                ['Evaluasi: Kuis 1 (Detektif Fakta) & Kuis 2 (Infrastruktur Jaringan & Keamanan Digital)'],
                [`Kelas: ${clsTitle}  |  Standar KKM: 80  |  Guru Pengampu: MUHAMMAD HAFIDH PUTRA ROSHADI, S.Pd.`],
                [`Waktu Unduh: ${new Date().toLocaleString('id-ID')}`],
                [],
                ['No', 'Nama Siswa', 'Kelas', 'Nilai Kuis 1 (Fakta)', 'Status K1', 'Nilai Kuis 2 (Jaringan)', 'Status K2', 'Rata-Rata', 'Status Pengerjaan', 'Hasil Akhir', 'Remedial Kuis 1', 'Remedial Kuis 2']
            ];

            let counter = 1;
            classesList.forEach(c => {
                const roster = (typeof STUDENT_ROSTER !== 'undefined' && STUDENT_ROSTER[c]) ? STUDENT_ROSTER[c] : [];
                roster.forEach(name => {
                    const cleanName = name.trim().toLowerCase();
                    const nameMatches = (typeof isNameEquivalent === 'function')
                        ? (recName) => isNameEquivalent(recName, name)
                        : (recName) => (recName || '').trim().toLowerCase() === cleanName;
                    const classMatches = (typeof isClassEquivalent === 'function')
                        ? (recClass) => isClassEquivalent(recClass, c)
                        : (recClass) => (recClass || '').replace(/\s+/g, '').toUpperCase() === c.replace(/\s+/g, '').toUpperCase();

                    const recFakta = pickBestRecord(allRecords.filter(r => {
                        const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || modFaktaId);
                        return nameMatches(r.name) && classMatches(r.class) && mod === modFaktaId;
                    }));
                    const recJaringan = pickBestRecord(allRecords.filter(r => {
                        const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || modFaktaId);
                        return nameMatches(r.name) && classMatches(r.class) && mod === modJaringanId;
                    }));

                    const s1 = recFakta ? recFakta.score : null;
                    const s2 = recJaringan ? recJaringan.score : null;

                    let statusPengerjaan = 'Belum Keduanya';
                    if (s1 !== null && s2 !== null) statusPengerjaan = 'Tuntas 2 Kuis';
                    else if (s1 !== null) statusPengerjaan = 'Hanya Kuis 1';
                    else if (s2 !== null) statusPengerjaan = 'Hanya Kuis 2';

                    let avg = '-';
                    let kelulusan = 'BELUM LENGKAP';
                    if (s1 !== null && s2 !== null) {
                        const numericAvg = (s1 + s2) / 2;
                        avg = numericAvg.toFixed(1);
                        kelulusan = numericAvg >= 80 ? 'LULUS (TUNTAS)' : 'PERLU REMEDIAL';
                    } else if (s1 !== null) {
                        avg = s1;
                        kelulusan = 'KURANG KUIS 2';
                    } else if (s2 !== null) {
                        avg = s2;
                        kelulusan = 'KURANG KUIS 1';
                    }

                    rows.push([
                        counter++,
                        sanitizeSpreadsheetValue(name),
                        sanitizeSpreadsheetValue(c),
                        s1 !== null ? s1 : '-',
                        s1 !== null ? (s1 >= 80 ? 'Lulus' : 'Remedial') : 'Belum Ujian',
                        s2 !== null ? s2 : '-',
                        s2 !== null ? (s2 >= 80 ? 'Lulus' : 'Remedial') : 'Belum Ujian',
                        avg,
                        statusPengerjaan,
                        kelulusan,
                        remedialExcelLabel(recFakta),
                        remedialExcelLabel(recJaringan)
                    ]);
                });
            });
            return rows;
        };

        const compColWidths = [
            { wch: 6 }, { wch: 32 }, { wch: 10 }, { wch: 20 },
            { wch: 14 }, { wch: 24 }, { wch: 14 }, { wch: 14 },
            { wch: 20 }, { wch: 20 }, { wch: 34 }, { wch: 34 }
        ];

        if (filterClass === 'all') {
            const allSheet = buildComparativeSheet('Semua Kelas (X E 1 s/d X E 6)', targetClasses);
            const wsAll = XLSX.utils.aoa_to_sheet(allSheet);
            wsAll['!cols'] = compColWidths;
            XLSX.utils.book_append_sheet(wb, wsAll, 'Komparasi Semua Siswa');

            targetClasses.forEach(c => {
                const clsSheet = buildComparativeSheet(`Kelas ${c}`, [c]);
                const wsCls = XLSX.utils.aoa_to_sheet(clsSheet);
                wsCls['!cols'] = compColWidths;
                XLSX.utils.book_append_sheet(wb, wsCls, `Kelas ${c}`);
            });
        } else {
            const clsSheet = buildComparativeSheet(`Kelas ${filterClass}`, [filterClass]);
            const wsCls = XLSX.utils.aoa_to_sheet(clsSheet);
            wsCls['!cols'] = compColWidths;
            XLSX.utils.book_append_sheet(wb, wsCls, `Kelas ${filterClass}`);
        }
    } else {
        // ──── MODE MODUL TUNGGAL (SEMUA MODUL DIDUKUNG DINAMIS) ────
        const activeModId = filterModule;
        const modTitle = (typeof getHumanModuleName === 'function' ? getHumanModuleName(activeModId) : activeModId).toUpperCase();
        const filteredRecords = allRecords.filter(r => {
            const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || modFaktaId);
            return mod === activeModId;
        });

        const generateSingleModSheet = (clsTitle, classRecords) => {
            const bestByStudent = new Map();
            classRecords.forEach(r => {
                const key = `${(r.name || '').trim().toLowerCase()}|${(r.class || '').replace(/\s+/g, '').toUpperCase()}`;
                const cur = bestByStudent.get(key);
                if (!cur || pickBestRecord([cur, r]) === r) bestByStudent.set(key, r);
            });
            const sorted = [...bestByStudent.values()].sort((a, b) => b.score - a.score || (a.name || '').localeCompare(b.name || ''));
            const jmlRemedial = sorted.filter(r => r.isRemedial).length;
            const jmlPerlu = sorted.filter(r => getRemedialMeta(r).state === 'perlu').length;
            const total = sorted.length;
            const sum = sorted.reduce((acc, r) => acc + (r.score || 0), 0);
            const avg = total > 0 ? (sum / total).toFixed(1) : '0';
            const highest = total > 0 ? Math.max(...sorted.map(r => r.score || 0)) : 0;
            const lowest = total > 0 ? Math.min(...sorted.map(r => r.score || 0)) : 0;
            const lulus = sorted.filter(r => (r.score || 0) >= 80).length;

            const sheetData = [
                [`SMAN 4 PADANG — REKAP NILAI ${modTitle}`],
                [`Laporan Kelas: ${clsTitle} (Standar KKM: 80) — Guru: MUHAMMAD HAFIDH PUTRA ROSHADI, S.Pd.`],
                [`Total Responden: ${total} Siswa | Rata-Rata: ${avg} | Tertinggi: ${highest} | Terendah: ${lowest} | Lulus KKM: ${lulus} Siswa | Sudah Remedial: ${jmlRemedial} | Perlu Remedial (belum): ${jmlPerlu}`],
                [`Waktu Unduh: ${new Date().toLocaleString('id-ID')}`],
                [],
                ['No', 'Nama Siswa', 'Kelas', 'Nilai Akhir', 'Status KKM (≥80)', 'Jawaban Benar', 'Total Soal', 'Durasi', 'Waktu Selesai', 'Tanggal', 'Status Remedial', 'Nilai Awal', 'Nilai Remedial']
            ];

            sorted.forEach((r, i) => {
                sheetData.push([
                    i + 1,
                    sanitizeSpreadsheetValue(r.name),
                    sanitizeSpreadsheetValue(r.class || clsTitle),
                    r.score,
                    r.score >= 80 ? 'LULUS (TUNTAS)' : 'PERLU REMEDIAL',
                    r.correct !== undefined ? r.correct : 0,
                    r.total || (typeof getActiveQuizData === 'function' ? getActiveQuizData().length : 20),
                    r.duration || '-',
                    r.time || '-',
                    r.date || '-',
                    remedialExcelLabel(r),
                    r.isRemedial && r.originalScore != null ? r.originalScore : '-',
                    r.isRemedial && r.remedialScore != null ? r.remedialScore : '-'
                ]);
            });
            return sheetData;
        };

        const singleColWidths = [
            { wch: 6 }, { wch: 32 }, { wch: 12 }, { wch: 14 },
            { wch: 18 }, { wch: 15 }, { wch: 12 }, { wch: 15 },
            { wch: 15 }, { wch: 15 }, { wch: 38 }, { wch: 12 }, { wch: 14 }
        ];

        if (filterClass === 'all') {
            const sheetAll = generateSingleModSheet('Semua Kelas (X E 1 - X E 6)', filteredRecords);
            const wsAll = XLSX.utils.aoa_to_sheet(sheetAll);
            wsAll['!cols'] = singleColWidths;
            XLSX.utils.book_append_sheet(wb, wsAll, 'Semua Siswa');

            targetClasses.forEach(c => {
                const clsRecords = filteredRecords.filter(r => r.class === c);
                const sheetCls = generateSingleModSheet(`Kelas ${c}`, clsRecords);
                const wsCls = XLSX.utils.aoa_to_sheet(sheetCls);
                wsCls['!cols'] = singleColWidths;
                XLSX.utils.book_append_sheet(wb, wsCls, `Kelas ${c}`);
            });
        } else {
            const clsRecords = filteredRecords.filter(r => r.class === filterClass);
            const sheetCls = generateSingleModSheet(`Kelas ${filterClass}`, clsRecords);
            const wsCls = XLSX.utils.aoa_to_sheet(sheetCls);
            wsCls['!cols'] = singleColWidths;
            XLSX.utils.book_append_sheet(wb, wsCls, `Kelas ${filterClass}`);
        }
    }

    const modSuffix = getExportModuleSlug(filterModule);
    const fileName = `Rekap_Nilai_${modSuffix}_${filterClass === 'all' ? 'Semua_Kelas' : filterClass.replace(/ /g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    XLSX.writeFile(wb, fileName);
    if (typeof sfxCorrect === 'function') sfxCorrect();
    showToast(`File Excel ${modSuffix.replace(/_/g, ' ')} berhasil diunduh! 📊`, '✅');
}

function getExportModuleSlug(filterModule) {
    const slugs = {
        all: 'Komparasi_Semua_Modul',
        modul_detektif_fakta: 'Detektif_Fakta',
        modul_jaringan_keamanan: 'Keamanan_Jaringan',
        modul_hki_profesi_budaya: 'Budaya_Profesi_HKI',
        modul_etika_privasi_keamanan: 'Etika_Privasi',
        modul_tryout_terpadu: 'Tryout_Terpadu'
    };
    return slugs[filterModule] || String(filterModule || 'Kuis').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Kuis';
}

function toPdfSafeText(val) {
    if (val == null) return '';
    return String(val)
        .replace(/\u00a0/g, ' ')
        .replace(/\u2265/g, '>=')
        .replace(/\u2264/g, '<=')
        .replace(/\u2260/g, '!=')
        .replace(/\u2248/g, '~=')
        .replace(/\u00d7/g, 'x')
        .replace(/\u00f7/g, '/')
        .replace(/[\u2192\u2794\u279c\u27a1\u27a4]/g, '->')
        .replace(/\u2190/g, '<-')
        .replace(/\u2194/g, '<->')
        .replace(/[\u2013\u2014\u2212]/g, '-')
        .replace(/[\u2018\u2019\u201a]/g, "'")
        .replace(/[\u201c\u201d\u201e]/g, '"')
        .replace(/\u2026/g, '...')
        .replace(/[\u2022\u00b7\u25aa\u25cf\u25cb]/g, '-')
        .replace(/[\u2713\u2714\u2705]/g, '[OK]')
        .replace(/[\u2715\u2717\u2718\u274c]/g, '[X]')
        .replace(/[^\x20-\x7E\r\n]/g, ' ')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/ +\n/g, '\n')
        .trim();
}

function splitPdfLines(doc, text, maxWidth) {
    const safe = toPdfSafeText(text);
    if (doc && typeof doc.splitTextToSize === 'function' && maxWidth) {
        const lines = doc.splitTextToSize(safe, maxWidth);
        if (Array.isArray(lines) && lines.length > 0) {
            return lines.map(l => toPdfSafeText(l));
        }
    }
    return [safe];
}

function renderPdfFooter(doc, topNoteText, topNoteRgb) {
    const totalPages = (doc.internal && typeof doc.internal.getNumberOfPages === 'function')
        ? doc.internal.getNumberOfPages()
        : 1;
    for (let p = 1; p <= totalPages; p++) {
        if (typeof doc.setPage === 'function') doc.setPage(p);
        if (typeof doc.setDrawColor === 'function' && typeof doc.line === 'function') {
            doc.setDrawColor(226, 232, 240);
            if (typeof doc.setLineWidth === 'function') doc.setLineWidth(0.25);
            doc.line(14, 281, 196, 281);
        }
        if (p === 1 && topNoteText) {
            doc.setFontSize(7.5);
            doc.setFont('helvetica', 'bold');
            const rgb = topNoteRgb || [5, 150, 105];
            doc.setTextColor(rgb[0], rgb[1], rgb[2]);
            doc.text(toPdfSafeText(topNoteText), 14, 285);
        }
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184);
        doc.text('Dokumen ini diterbitkan otomatis oleh Sistem Evaluasi Informatika SMAN 4 Padang', 14, 290);
        doc.text(`Halaman ${p} dari ${totalPages}`, 196, 290, { align: 'right' });
    }
}

function renderPdfSignatureBlock(doc, rawFinalY) {
    let finalY = rawFinalY;
    if (finalY > 250) {
        if (typeof doc.addPage === 'function') doc.addPage();
        finalY = 24;
    }
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text('Mengetahui / Mengesahkan,', 140, finalY);
    doc.text('Guru Mata Pelajaran Informatika', 140, finalY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text('MUHAMMAD HAFIDH PUTRA ROSHADI, S.Pd.', 140, finalY + 24);
    doc.setFont('helvetica', 'normal');
    doc.text('NIP. 19850320 201101 2 008', 140, finalY + 29);
}

function exportTeacherPDF() {
    if (typeof sfxClick === 'function') sfxClick();
    const allRecords = loadRecords();
    const filterClass = document.getElementById('filter-class') ? document.getElementById('filter-class').value : 'all';
    const filterModule = document.getElementById('filter-module') ? document.getElementById('filter-module').value : 'all';
    const modFaktaId = 'modul_detektif_fakta';
    const modJaringanId = 'modul_jaringan_keamanan';

    if (!window.jspdf || !window.jspdf.jsPDF) {
        showToast('Pustaka PDF sedang dimuat. Coba lagi dalam beberapa detik...', '⚠️');
        return;
    }

    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF('p', 'mm', 'a4');
        const nowStr = toPdfSafeText(new Date().toLocaleString('id-ID'));
        const targetClasses = filterClass === 'all' ? ['X E 1', 'X E 2', 'X E 3', 'X E 4', 'X E 5', 'X E 6'] : [filterClass];

        const compModules = [
            { id: 'modul_detektif_fakta', short: 'PH1' },
            { id: 'modul_jaringan_keamanan', short: 'PH2' },
            { id: 'modul_hki_profesi_budaya', short: 'PH3' },
            { id: 'modul_etika_privasi_keamanan', short: 'PH4' },
            { id: 'modul_tryout_terpadu', short: 'TO' }
        ];

        const findBestForStudentMod = (c, name, modId) => {
            const cleanName = name.trim().toLowerCase();
            const nameMatches = (typeof isNameEquivalent === 'function')
                ? (recName) => isNameEquivalent(recName, name)
                : (recName) => (recName || '').trim().toLowerCase() === cleanName;
            const classMatches = (typeof isClassEquivalent === 'function')
                ? (recClass) => isClassEquivalent(recClass, c)
                : (recClass) => (recClass || '').replace(/\s+/g, '').toUpperCase() === c.replace(/\s+/g, '').toUpperCase();
            const matches = allRecords.filter(r => {
                const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || modFaktaId);
                return nameMatches(r.name) && classMatches(r.class) && mod === modId;
            });
            if (!matches.length) return null;
            return (typeof pickBestRecord === 'function') ? pickBestRecord(matches) : matches[0];
        };

        if (filterModule === 'all') {
            // PDF: MODE KOMPARASI SEMUA MODUL (4 PH + TRYOUT)
            const printComparativeSection = (clsTitle, classesList, isFirstPage = false) => {
                if (!isFirstPage) doc.addPage();

                doc.setFillColor(15, 23, 42);
                doc.rect(0, 0, 210, 32, 'F');
                doc.setFillColor(99, 102, 241);
                doc.rect(0, 32, 210, 2, 'F');

                doc.setTextColor(129, 140, 248);
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(12.5);
                doc.text('SMAN 4 PADANG - LAPORAN KOMPARASI HASIL BELAJAR SISWA', 14, 13);

                doc.setTextColor(226, 232, 240);
                doc.setFontSize(8.5);
                doc.setFont('helvetica', 'normal');
                doc.text('Modul: PH1 (Fakta) | PH2 (Jaringan) | PH3 (HKI) | PH4 (Etika) | TO (Tryout)  |  KKM: 80', 14, 20);
                doc.text(toPdfSafeText(`Guru: MUHAMMAD HAFIDH PUTRA ROSHADI, S.Pd. | Kelas: ${clsTitle} | Dicetak: ${nowStr}`), 14, 26);

                let totalStudents = 0;
                let doneAllCount = 0;
                let partialCount = 0;
                let noneCount = 0;
                let scoreSum = 0;
                let completedCount = 0;

                const tableBody = [];
                let counter = 1;

                classesList.forEach(c => {
                    const roster = (typeof STUDENT_ROSTER !== 'undefined' && STUDENT_ROSTER[c]) ? STUDENT_ROSTER[c] : [];
                    roster.forEach(name => {
                        totalStudents++;
                        const scores = compModules.map(m => {
                            const rec = findBestForStudentMod(c, name, m.id);
                            return rec ? Number(rec.score) : null;
                        });
                        const filled = scores.filter(s => s !== null);
                        if (filled.length === compModules.length) doneAllCount++;
                        else if (filled.length > 0) partialCount++;
                        else noneCount++;

                        let avgStr = '-';
                        let statusStr = 'Belum Ujian';
                        if (filled.length > 0) {
                            const avgVal = filled.reduce((a, b) => a + b, 0) / filled.length;
                            avgStr = avgVal.toFixed(1);
                            scoreSum += avgVal;
                            completedCount++;
                            const passedAll = (filled.length === compModules.length) && filled.every(s => s >= 80);
                            statusStr = passedAll
                                ? 'TUNTAS SEMUA'
                                : (avgVal >= 80 ? `LULUS (${filled.length}/5)` : `REMEDIAL (${filled.length}/5)`);
                        }

                        const fmtScore = s => (s !== null ? `${s} (${s >= 80 ? 'L' : 'R'})` : '-');
                        tableBody.push([
                            counter++,
                            toPdfSafeText(name),
                            toPdfSafeText(c),
                            fmtScore(scores[0]),
                            fmtScore(scores[1]),
                            fmtScore(scores[2]),
                            fmtScore(scores[3]),
                            fmtScore(scores[4]),
                            avgStr,
                            statusStr
                        ]);
                    });
                });

                const overallAvg = completedCount > 0 ? (scoreSum / completedCount).toFixed(1) : '0';
                const tuntasPct = totalStudents > 0 ? Math.round((doneAllCount / totalStudents) * 100) : 0;

                doc.setFillColor(248, 250, 252);
                doc.setDrawColor(203, 213, 225);
                doc.roundedRect(14, 38, 182, 20, 2, 2, 'FD');

                doc.setFontSize(8.5);
                doc.setTextColor(30, 41, 59);
                doc.setFont('helvetica', 'bold');
                doc.text(`Total Terdaftar: ${totalStudents} Siswa`, 20, 45);
                doc.text(`Lengkap 5 Modul: ${doneAllCount} (${tuntasPct}%)`, 74, 45);
                doc.text(`Rata-Rata Nilai: ${overallAvg}`, 136, 45);
                doc.text(`Sebagian Modul: ${partialCount} Siswa   |   Belum Sama Sekali: ${noneCount} Siswa`, 20, 52);

                doc.autoTable({
                    startY: 62,
                    head: [['No', 'Nama Siswa', 'Kelas', 'PH1', 'PH2', 'PH3', 'PH4', 'TO', 'Rata', 'Ketuntasan']],
                    body: tableBody.length > 0 ? tableBody : [['-', '(Belum ada siswa terdaftar)', '-', '-', '-', '-', '-', '-', '-', '-']],
                    theme: 'grid',
                    headStyles: {
                        fillColor: [15, 23, 42],
                        textColor: [255, 255, 255],
                        fontStyle: 'bold',
                        fontSize: 7.5,
                        halign: 'center'
                    },
                    bodyStyles: { fontSize: 7, textColor: [30, 41, 59], cellPadding: 1.8, overflow: 'linebreak' },
                    alternateRowStyles: { fillColor: [248, 250, 252] },
                    columnStyles: {
                        0: { cellWidth: 8, halign: 'center' },
                        1: { cellWidth: 42 },
                        2: { cellWidth: 14, halign: 'center' },
                        3: { cellWidth: 14, halign: 'center' },
                        4: { cellWidth: 14, halign: 'center' },
                        5: { cellWidth: 14, halign: 'center' },
                        6: { cellWidth: 14, halign: 'center' },
                        7: { cellWidth: 14, halign: 'center' },
                        8: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
                        9: { cellWidth: 34, halign: 'center', fontStyle: 'bold' }
                    },
                    didParseCell: (data) => {
                        if (data.section === 'body' && data.column.index === 9) {
                            const txt = String(data.cell.raw || '');
                            if (txt.includes('LULUS') || txt.includes('TUNTAS')) data.cell.styles.textColor = [16, 185, 129];
                            else if (txt.includes('REMEDIAL')) data.cell.styles.textColor = [244, 63, 94];
                        }
                    },
                    margin: { left: 14, right: 14, bottom: 22 }
                });

                const finalY = doc.lastAutoTable ? doc.lastAutoTable.finalY + 12 : 240;
                renderPdfSignatureBlock(doc, finalY);
            };

            if (filterClass === 'all') {
                printComparativeSection('Semua Siswa Terdaftar (X E 1 s/d X E 6)', targetClasses, true);
                targetClasses.forEach(c => {
                    printComparativeSection(`Kelas ${c}`, [c], false);
                });
            } else {
                printComparativeSection(`Kelas ${filterClass}`, [filterClass], true);
            }

        } else {
            // PDF: MODE MODUL TUNGGAL (SEMUA 5 MODUL DIDUKUNG PENUH)
            const activeModId = filterModule;
            const modTitle = toPdfSafeText(typeof getHumanModuleName === 'function' ? getHumanModuleName(activeModId) : activeModId).toUpperCase();
            const filteredRecords = allRecords.filter(r => {
                const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || modFaktaId);
                return mod === activeModId;
            });
            const isCyanTheme = (activeModId === modJaringanId || activeModId === 'modul_tryout_terpadu');

            const printSingleSection = (clsTitle, classRecords, isFirstPage = false) => {
                if (!isFirstPage) doc.addPage();

                // Header Title wrapping (anti-clipping)
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(11.5);
                const titleLines = splitPdfLines(doc, `SMAN 4 PADANG - ${modTitle}`, 182).slice(0, 2);
                const metaY1 = 12 + titleLines.length * 5.2 + 1;
                const metaY2 = metaY1 + 5.5;
                const bannerH = metaY2 + 5.5;

                doc.setFillColor(15, 23, 42);
                doc.rect(0, 0, 210, bannerH, 'F');
                doc.setFillColor(isCyanTheme ? 6 : 16, isCyanTheme ? 182 : 185, isCyanTheme ? 212 : 129);
                doc.rect(0, bannerH, 210, 2, 'F');

                doc.setTextColor(isCyanTheme ? 34 : 52, isCyanTheme ? 211 : 211, isCyanTheme ? 238 : 153);
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(11.5);
                titleLines.forEach((line, idx) => doc.text(line, 14, 12 + idx * 5.2));

                doc.setTextColor(226, 232, 240);
                doc.setFontSize(8.8);
                doc.setFont('helvetica', 'normal');
                doc.text(toPdfSafeText(`Guru Pengampu: MUHAMMAD HAFIDH PUTRA ROSHADI, S.Pd.  |  Kelas: ${clsTitle}`), 14, metaY1);
                doc.text(toPdfSafeText(`Standar Ketuntasan Minimal (KKM): 80   |   Dicetak: ${nowStr}`), 14, metaY2);

                const bestByStudent = new Map();
                classRecords.forEach(r => {
                    const key = `${(r.name || '').trim().toLowerCase()}|${(r.class || '').replace(/\s+/g, '').toUpperCase()}`;
                    const cur = bestByStudent.get(key);
                    if (!cur || (typeof pickBestRecord === 'function' ? pickBestRecord([cur, r]) === r : r.score >= cur.score)) {
                        bestByStudent.set(key, r);
                    }
                });
                const sorted = [...bestByStudent.values()].sort((a, b) => b.score - a.score || (a.name || '').localeCompare(b.name || ''));
                const total = sorted.length;
                const sum = sorted.reduce((acc, r) => acc + (r.score || 0), 0);
                const avg = total > 0 ? (sum / total).toFixed(1) : '0';
                const highest = total > 0 ? Math.max(...sorted.map(r => r.score || 0)) : 0;
                const lowest = total > 0 ? Math.min(...sorted.map(r => r.score || 0)) : 0;
                const lulusCount = sorted.filter(r => (r.score || 0) >= 80).length;
                const lulusPct = total > 0 ? Math.round((lulusCount / total) * 100) : 0;

                const statsY = bannerH + 6;
                doc.setFillColor(248, 250, 252);
                doc.setDrawColor(203, 213, 225);
                doc.roundedRect(14, statsY, 182, 19, 2, 2, 'FD');

                doc.setFontSize(9);
                doc.setTextColor(30, 41, 59);
                doc.setFont('helvetica', 'bold');
                doc.text(`Total Siswa Responden: ${total}`, 20, statsY + 8);
                doc.text(`Rata-Rata: ${avg}`, 72, statsY + 8);
                doc.text(`Tertinggi: ${highest}`, 115, statsY + 8);
                doc.text(`Terendah: ${lowest}`, 155, statsY + 8);
                doc.text(`Tingkat Kelulusan (Nilai >= 80): ${lulusCount} dari ${total} Siswa (${lulusPct}%)`, 20, statsY + 14);

                const defaultTotalQ = activeModId === 'modul_tryout_terpadu' ? 60 : (typeof getActiveQuizData === 'function' ? getActiveQuizData().length : 20);
                const tableBody = sorted.map((r, i) => {
                    let statusLabel = r.score >= 80 ? 'LULUS' : 'REMEDIAL';
                    if (r.isRemedial) {
                        const attempt = r.remedialScore != null ? r.remedialScore : r.score;
                        const orig = r.originalScore != null ? r.originalScore : '-';
                        statusLabel = r.score >= 80 ? `LULUS (Remedi: ${attempt} -> Akhir: ${r.score})` : `REMEDIAL (${orig} -> ${r.score})`;
                    }
                    return [
                        i + 1,
                        toPdfSafeText(r.name),
                        toPdfSafeText(r.class || clsTitle),
                        r.score,
                        `${r.correct !== undefined ? r.correct : 0} / ${r.total || defaultTotalQ}`,
                        toPdfSafeText(statusLabel),
                        toPdfSafeText(r.duration || '-'),
                        toPdfSafeText(r.time || '-'),
                        toPdfSafeText(r.date || '-')
                    ];
                });

                doc.autoTable({
                    startY: statsY + 23,
                    head: [['No', 'Nama Siswa', 'Kelas', 'Skor', 'Benar', 'Status (KKM 80)', 'Durasi', 'Waktu', 'Tanggal']],
                    body: tableBody.length > 0 ? tableBody : [['-', '(Belum ada data untuk kelas ini)', '-', '-', '-', '-', '-', '-', '-']],
                    theme: 'grid',
                    headStyles: {
                        fillColor: [15, 23, 42],
                        textColor: [255, 255, 255],
                        fontStyle: 'bold',
                        fontSize: 8.5,
                        halign: 'center'
                    },
                    bodyStyles: { fontSize: 7.8, textColor: [30, 41, 59], cellPadding: 2, overflow: 'linebreak' },
                    alternateRowStyles: { fillColor: [248, 250, 252] },
                    columnStyles: {
                        0: { cellWidth: 8, halign: 'center' },
                        1: { cellWidth: 46 },
                        2: { cellWidth: 15, halign: 'center' },
                        3: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
                        4: { cellWidth: 16, halign: 'center' },
                        5: { cellWidth: 26, halign: 'center' },
                        6: { cellWidth: 18, halign: 'center' },
                        7: { cellWidth: 20, halign: 'center' },
                        8: { cellWidth: 19, halign: 'center' }
                    },
                    didParseCell: (data) => {
                        if (data.section === 'body' && data.column.index === 5) {
                            const raw = String(data.cell.raw || '');
                            if (raw.startsWith('LULUS')) data.cell.styles.textColor = [16, 185, 129];
                            else if (raw.startsWith('REMEDIAL')) data.cell.styles.textColor = [244, 63, 94];
                        }
                    },
                    margin: { left: 14, right: 14, bottom: 22 }
                });

                const finalY = doc.lastAutoTable ? doc.lastAutoTable.finalY + 12 : 240;
                renderPdfSignatureBlock(doc, finalY);
            };

            if (filterClass === 'all') {
                printSingleSection('Semua Siswa Tergabung', filteredRecords, true);
                targetClasses.forEach(cls => {
                    const classStudents = filteredRecords.filter(r => {
                        return (typeof isClassEquivalent === 'function')
                            ? isClassEquivalent(r.class, cls)
                            : r.class === cls;
                    });
                    printSingleSection(`Kelas ${cls}`, classStudents, false);
                });
            } else {
                const clsRecords = filteredRecords.filter(r => {
                    return (typeof isClassEquivalent === 'function')
                        ? isClassEquivalent(r.class, filterClass)
                        : r.class === filterClass;
                });
                printSingleSection(`Kelas ${filterClass}`, clsRecords, true);
            }
        }

        renderPdfFooter(doc);
        const modNameSlug = getExportModuleSlug(filterModule);
        const fileName = `Laporan_Resmi_${modNameSlug}_${filterClass === 'all' ? 'Semua_Kelas' : filterClass.replace(/ /g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`;
        doc.save(fileName);
        if (typeof sfxCorrect === 'function') sfxCorrect();
        showToast(`Laporan PDF Guru (${modNameSlug.replace(/_/g, ' ')}) berhasil diunduh! 📑`, '✅');
    } catch (err) {
        if (typeof sfxWrong === 'function') sfxWrong();
        showToast('Gagal membuat PDF: ' + err.message, '❌');
    }
}

function resolveCloudDeliveryStatusLabel(proofId) {
    const stCloud = (typeof window !== 'undefined' && window.lastCloudDeliveryStatus && window.lastCloudDeliveryStatus.proofId === proofId)
        ? window.lastCloudDeliveryStatus
        : null;
    const isInFlight = !!(typeof window !== 'undefined' && window._isCloudSaveInFlight);
    const isOutboxPending = (typeof getPendingRecords === 'function')
        ? (getPendingRecords() || []).some(it => it && it.record && it.record.submissionProofId === proofId)
        : false;
    if (stCloud && stCloud.savedToFirebase && stCloud.savedToSupabase && !isOutboxPending) {
        return {
            ok: true,
            partial: false,
            inFlight: false,
            heading: 'BUKTI TANDA TERIMA PENGUMPULAN UJIAN RESMI',
            htmlHeading: 'BUKTI TANDA TERIMA RAPOR HASIL UJIAN (TERKONFIRMASI CLOUD)',
            line1: 'Jawaban lembar ujian Anda telah terkonfirmasi masuk di Firebase & Supabase Guru.',
            line2: 'Untuk menjaga kerahasiaan & integritas ujian bersama Kelas X SMAN 4 Padang,',
            line3: 'analisis butir soal serta kunci pembahasan ditunda resmi oleh Guru Pengampu.',
            text: 'Terkirim Penuh ke Cloud Guru (Firebase & Supabase)'
        };
    }
    if (stCloud && (stCloud.savedToFirebase || stCloud.savedToSupabase)) {
        return {
            ok: false,
            partial: true,
            inFlight: isInFlight,
            heading: 'SLIP SEMENTARA - PENGIRIMAN CLOUD BARU PARSIAL',
            htmlHeading: 'SLIP SEMENTARA - PENGIRIMAN CLOUD BARU PARSIAL',
            line1: 'PERINGATAN: Nilai baru tercatat di 1 server (belum lengkap). BUKAN bukti pengumpulan penuh.',
            line2: 'Tetap buka layar hasil kuis sampai status berubah HIJAU, lalu unduh ulang PDF/bukti ini.',
            line3: 'Guru Pengampu akan memverifikasi kecocokan data pada Firebase & Supabase.',
            text: 'Terkirim Parsial - Sinkronisasi Cloud Berjalan'
        };
    }
    if (isInFlight) {
        return {
            ok: false,
            partial: false,
            inFlight: true,
            heading: 'SLIP SKOR SEMENTARA (MENUNGGU KONFIRMASI SERVER)',
            htmlHeading: 'SLIP SKOR SEMENTARA - MENUNGGU KONFIRMASI SERVER',
            line1: 'File ini otomatis dibuat saat pengiriman jawaban ke server masih berjalan.',
            line2: 'Cek layar kuis: pastikan pill status berubah HIJAU lalu unduh ulang untuk bukti resmi;',
            line3: 'jika pill berubah MERAH, nilai Anda BELUM masuk ke Dasbor Guru!',
            text: 'SEDANG MENGIRIM - BELUM TERKONFIRMASI SERVER (Cek status HIJAU di layar kuis)'
        };
    }
    return {
        ok: false,
        partial: false,
        inFlight: false,
        heading: 'PERINGATAN: BELUM TERKIRIM KE SERVER GURU!',
        htmlHeading: 'CATATAN SKOR LOKAL - BELUM MASUK SERVER GURU!',
        line1: 'NILAI INI BELUM TERCATAT DI DASBOR GURU! BUKAN BUKTI PENGUMPULAN RESMI.',
        line2: 'Nyalakan internet & ketuk kotak MERAH di layar hasil kuis hingga status HIJAU,',
        line3: 'lalu unduh ulang PDF ini atau tunjukkan layar hasil kuis kepada Guru Pengampu.',
        text: 'BELUM TERKIRIM KE SERVER GURU (BUKAN BUKTI RESMI - Jangan tutup browser sebelum HIJAU)'
    };
}

function downloadFallbackHtmlProof(snap) {
    if (!snap || typeof document === 'undefined' || typeof Blob === 'undefined') return false;
    try {
        const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        const safeMod = String(snap.moduleTitle || snap.moduleId || 'Kuis').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28);
        const safeClass = String(snap.cls || 'XE').replace(/\s+/g, '_');
        const safeName = String(snap.name || 'Siswa').replace(/\s+/g, '_');
        const statusText = snap.isPassed ? `LULUS (KKM >= ${snap.kkm})` : `PERLU REMEDIAL (KKM ${snap.kkm})`;
        const cloudInfo = resolveCloudDeliveryStatusLabel(snap.proofId);
        const cloudBg = cloudInfo.ok ? '#ecfdf5' : ((cloudInfo.partial || cloudInfo.inFlight) ? '#fffbeb' : '#fef2f2');
        const cloudColor = cloudInfo.ok ? '#047857' : ((cloudInfo.partial || cloudInfo.inFlight) ? '#b45309' : '#b91c1c');
        const nowStr = new Date().toLocaleString('id-ID');
        const htmlDoc = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>${esc(cloudInfo.htmlHeading)} - ${esc(snap.name)}</title><style>body{font-family:Arial,sans-serif;background:#f8fafc;color:#0f172a;padding:24px;max-width:720px;margin:auto} .card{background:#fff;border:2px solid #cbd5e1;border-radius:16px;padding:24px} .hdr{background:#0f172a;color:#22d3ee;padding:16px;border-radius:12px;margin-bottom:18px} .score{font-size:42px;font-weight:900;color:${snap.isPassed ? '#059669' : '#dc2626'}} .mod{font-size:18px;font-weight:900;color:#1e293b;margin:6px 0} .cloud{margin:12px 0;padding:10px 12px;border-radius:10px;background:${cloudBg};color:${cloudColor};border:1px solid ${cloudColor};font-weight:700;font-size:13px} table{width:100%;border-collapse:collapse;margin-top:14px} td{padding:8px;border:1px solid #e2e8f0}</style></head><body><div class="card"><div class="hdr"><h2 style="margin:0">${esc(cloudInfo.htmlHeading)}</h2><div>SMAN 4 Padang • Guru: Bpk. Muhammad Hafidh Putra Roshadi, S.Pd.</div></div><div class="score">SKOR AKHIR: ${esc(snap.score)}</div><div class="mod">MODUL: ${esc(snap.moduleTitle)}</div><div>Status: <strong>${esc(statusText)}</strong></div><div class="cloud">Status Cloud: ${esc(cloudInfo.text)}<div style="font-weight:400;margin-top:4px">${esc(cloudInfo.line1)}</div></div><table><tr><td><strong>Nama Siswa</strong></td><td>${esc(snap.name)}</td></tr><tr><td><strong>Kelas</strong></td><td>${esc(snap.cls)}</td></tr><tr><td><strong>Nomor Bukti</strong></td><td><code>${esc(snap.proofId)}</code></td></tr><tr><td><strong>Status Cloud</strong></td><td>${esc(cloudInfo.text)}</td></tr><tr><td><strong>Waktu Selesai</strong></td><td>${esc(nowStr)}</td></tr></table></div></body></html>`;
        const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Bukti_Ujian_${safeMod}_${safeClass}_${safeName}.html`;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            if (a.parentNode) document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 1500);
        return true;
    } catch (e) {
        return false;
    }
}

function exportStudentPDF(options) {
    const opts = (options && typeof options === 'object') ? options : {};
    const isAuto = !!opts.isAutoDownload;
    if (!isAuto) sfxClick();
    if (!window.jspdf || !window.jspdf.jsPDF) {
        const snapFallback = (window.RaporExcel && window.RaporExcel.buildSnapshot) ? window.RaporExcel.buildSnapshot() : null;
        if (snapFallback && downloadFallbackHtmlProof(snapFallback)) {
            if (typeof sfxCorrect === 'function' && !isAuto) sfxCorrect();
            showToast('📥 Bukti Rapor Nilai (.html) otomatis diunduh ke perangkat Anda!', '📄');
            return true;
        }
        if (!isAuto) showToast('Pustaka PDF sedang dimuat. Coba lagi dalam beberapa detik...', '⚠️');
        return false;
    }

    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF('p', 'mm', 'a4');
        const snap = (window.RaporExcel && window.RaporExcel.buildSnapshot) ? window.RaporExcel.buildSnapshot() : null;
        if (!snap) throw new Error('Data hasil kuis belum tersedia');
        const finalScore = snap.score;
        const studentName = toPdfSafeText(snap.name || 'Siswa');
        const studentClass = toPdfSafeText(snap.cls || 'XE');
        const nowStr = toPdfSafeText(new Date().toLocaleString('id-ID'));
        const isLulus = snap.isPassed;
        const KKM_PDF = snap.kkm;
        const maxStreak = snap.maxStreak;

        const modTitle = toPdfSafeText(snap.moduleTitle || snap.moduleId || 'Evaluasi Pembelajaran');
        const safeModSlug = String(modTitle || snap.moduleId || 'Kuis').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);
        const proofId = toPdfSafeText(snap.proofId || '-');

        // 1. Header Banner (auto-height agar judul modul panjang tetap rapi)
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const modLines = splitPdfLines(doc, `${modTitle} (Standar KKM: ${KKM_PDF})`, 182).slice(0, 2);
        const modStartY = 20.5;
        const metaY = modStartY + modLines.length * 4.5 + 1.5;
        const bannerH = metaY + 5;

        doc.setFillColor(15, 23, 42); // Dark Navy
        doc.rect(0, 0, 210, bannerH, 'F');
        doc.setFillColor(6, 182, 212); // Cyan accent bar
        doc.rect(0, bannerH, 210, 2, 'F');

        doc.setTextColor(34, 211, 238);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15.5);
        doc.text('RAPOR HASIL EVALUASI PEMBELAJARAN', 14, 13.5);

        doc.setTextColor(226, 232, 240);
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        modLines.forEach((line, idx) => doc.text(line, 14, modStartY + idx * 4.5));
        doc.text(toPdfSafeText(`Waktu: ${nowStr}  |  No. Verifikasi: ${proofId}`), 14, metaY);

        // 2. Student Info & Score Badge Box
        const cardY = bannerH + 6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        const nameLines = splitPdfLines(doc, studentName, 70).slice(0, 2);
        const hasSecondNameLine = nameLines.length > 1;
        const cardH = hasSecondNameLine ? 38 : 34;

        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(14, cardY, 182, cardH, 3, 3, 'FD');

        doc.setFontSize(10);
        doc.setTextColor(30, 41, 59);
        doc.setFont('helvetica', 'bold');
        doc.text('NAMA SISWA', 20, cardY + 9);
        doc.setFont('helvetica', 'normal');
        doc.text(`:  ${nameLines[0]}`, 55, cardY + 9);
        if (hasSecondNameLine) {
            doc.text(`   ${nameLines[1]}`, 55, cardY + 13.5);
        }

        const classY = hasSecondNameLine ? cardY + 21.5 : cardY + 17;
        const streakY = hasSecondNameLine ? cardY + 29.5 : cardY + 25;

        doc.setFont('helvetica', 'bold');
        doc.text('KELAS', 20, classY);
        doc.setFont('helvetica', 'normal');
        doc.text(`:  ${studentClass}`, 55, classY);

        doc.setFont('helvetica', 'bold');
        doc.text('MAX STREAK', 20, streakY);
        doc.setFont('helvetica', 'normal');
        doc.text(`:  ${maxStreak}x Jawaban Benar Beruntun`, 55, streakY);

        // Score Badge Box on Right (padding rapi agar teks tidak menyentuh tepi)
        if (isLulus) {
            doc.setFillColor(16, 185, 129); // Green
        } else {
            doc.setFillColor(239, 68, 68); // Red
        }
        const badgeY = cardY + 4;
        const badgeH = cardH - 8;
        doc.roundedRect(134, badgeY, 58, badgeH, 2.5, 2.5, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15.5);
        doc.text(`SKOR: ${finalScore}`, 163, badgeY + 10.5, { align: 'center' });
        doc.setFontSize(7.8);
        const statusBadgeTitle = snap.isRemedial
            ? (isLulus ? 'REMEDIAL: TUNTAS' : 'REMEDIAL: BELUM')
            : (isLulus ? 'STATUS: LULUS' : 'STATUS: REMEDIAL');
        doc.text(statusBadgeTitle, 163, badgeY + 17.5, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        doc.text(isLulus ? `KKM Terpenuhi (>= ${KKM_PDF})` : `Di Bawah KKM (< ${KKM_PDF})`, 163, badgeY + 22.5, { align: 'center' });

        const isTryoutMod = (snap.moduleId === 'modul_tryout_terpadu');
        const isPostponed = !isTryoutMod && ((typeof isReviewPostponed === 'function')
            ? isReviewPostponed()
            : (localStorage.getItem('quizmaster_review_release_mode') !== 'open'));
        const cloudStatusPdf = resolveCloudDeliveryStatusLabel(snap.proofId);
        const cloudStatusPdfText = toPdfSafeText(cloudStatusPdf.text);

        if (isPostponed) {
            // TAMPILKAN SURAT STATUS PENGUMPULAN UJIAN JUJUR TANPA EMOJI RUSAK DI HELVETICA
            const boxFill = cloudStatusPdf.ok ? [236, 253, 245] : ((cloudStatusPdf.partial || cloudStatusPdf.inFlight) ? [255, 251, 235] : [254, 242, 242]);
            const boxDraw = cloudStatusPdf.ok ? [16, 185, 129] : ((cloudStatusPdf.partial || cloudStatusPdf.inFlight) ? [245, 158, 11] : [239, 68, 68]);
            const titleRgb = cloudStatusPdf.ok ? [4, 120, 87] : ((cloudStatusPdf.partial || cloudStatusPdf.inFlight) ? [180, 83, 9] : [185, 28, 28]);

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9);
            const l1Lines = splitPdfLines(doc, cloudStatusPdf.line1, 170);
            const l2Lines = splitPdfLines(doc, cloudStatusPdf.line2, 170);
            const l3Lines = splitPdfLines(doc, cloudStatusPdf.line3, 170);
            const cloudTextLines = splitPdfLines(doc, cloudStatusPdfText, 132);

            const receiptY = cardY + cardH + 8;
            let cursorY = receiptY + 11;
            const yAfterHead = cursorY + 8.5;
            const yL1 = yAfterHead;
            const yL2 = yL1 + l1Lines.length * 5.2;
            const yL3 = yL2 + l2Lines.length * 5.2;
            const yGuru = yL3 + l3Lines.length * 5.2 + 4;
            const yStatus = yGuru + 6.5;
            const yProof = yStatus + Math.max(1, cloudTextLines.length) * 4.8 + 2;
            const receiptH = Math.max(64, (yProof - receiptY) + 9);

            doc.setFillColor(boxFill[0], boxFill[1], boxFill[2]);
            doc.setDrawColor(boxDraw[0], boxDraw[1], boxDraw[2]);
            doc.roundedRect(14, receiptY, 182, receiptH, 3, 3, 'FD');

            doc.setTextColor(titleRgb[0], titleRgb[1], titleRgb[2]);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(11);
            doc.text(toPdfSafeText(cloudStatusPdf.heading), 20, cursorY);

            doc.setFont('helvetica', cloudStatusPdf.ok ? 'normal' : 'bold');
            doc.setFontSize(9);
            doc.setTextColor(cloudStatusPdf.ok ? 71 : titleRgb[0], cloudStatusPdf.ok ? 85 : titleRgb[1], cloudStatusPdf.ok ? 105 : titleRgb[2]);
            l1Lines.forEach((ln, idx) => doc.text(ln, 20, yL1 + idx * 5.2));
            doc.setFont('helvetica', 'normal');
            doc.setTextColor(71, 85, 105);
            l2Lines.forEach((ln, idx) => doc.text(ln, 20, yL2 + idx * 5.2));
            l3Lines.forEach((ln, idx) => doc.text(ln, 20, yL3 + idx * 5.2));
            doc.text('Guru Pengampu : Bpk. MUHAMMAD HAFIDH PUTRA ROSHADI, S.Pd.', 20, yGuru);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(titleRgb[0], titleRgb[1], titleRgb[2]);
            doc.text('Status Cloud   :', 20, yStatus);
            cloudTextLines.forEach((ln, idx) => doc.text(ln, 52, yStatus + idx * 4.8));
            doc.setFont('helvetica', 'normal');
            doc.setTextColor(71, 85, 105);
            doc.text(`Nomor Bukti    : ${proofId}`, 20, yProof);

            renderPdfFooter(doc, `Status Cloud: ${cloudStatusPdfText}`, titleRgb);

            doc.save(`Bukti_Ujian_${safeModSlug}_${(studentClass || 'XE').replace(/\s+/g, '_')}_${(studentName || 'Siswa').replace(/\s+/g, '_')}.pdf`);
            if (!isAuto && typeof sfxSuccess === 'function') sfxSuccess();
            if (cloudStatusPdf.ok) {
                showToast(isAuto ? `📥 Bukti Resmi (${modTitle}) terkonfirmasi cloud & terunduh!` : 'Bukti Tanda Terima Ujian Resmi berhasil diunduh! 📄', '✅');
            } else {
                showToast(isAuto ? `📥 Slip Sementara (${modTitle}) terunduh — cek status HIJAU sebelum tutup halaman!` : 'PDF berstatus BELUM TERKONFIRMASI SERVER — pastikan pill HIJAU lalu unduh ulang!', '⚠️');
            }
            return true;
        }

        // 3. Banner Status Cloud Jujur pada Halaman 1 Rapor Terbuka / Tryout bila belum terkonfirmasi penuh
        let tableStartY = cardY + cardH + 6;
        if (!cloudStatusPdf.ok) {
            const wFill = (cloudStatusPdf.partial || cloudStatusPdf.inFlight) ? [255, 251, 235] : [254, 242, 242];
            const wDraw = (cloudStatusPdf.partial || cloudStatusPdf.inFlight) ? [245, 158, 11] : [239, 68, 68];
            const wText = (cloudStatusPdf.partial || cloudStatusPdf.inFlight) ? [180, 83, 9] : [185, 28, 28];

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.5);
            const warnLines = splitPdfLines(doc, cloudStatusPdf.line1, 174).slice(0, 2);
            const warnY = cardY + cardH + 4;
            const warnH = 9.5 + warnLines.length * 4;

            doc.setFillColor(wFill[0], wFill[1], wFill[2]);
            doc.setDrawColor(wDraw[0], wDraw[1], wDraw[2]);
            doc.roundedRect(14, warnY, 182, warnH, 2, 2, 'FD');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.2);
            doc.setTextColor(wText[0], wText[1], wText[2]);
            doc.text(`Status Cloud: ${cloudStatusPdfText}`, 18, warnY + 5.5);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.5);
            warnLines.forEach((ln, idx) => doc.text(ln, 18, warnY + 10 + idx * 4));
            tableStartY = warnY + warnH + 4;
        }

        // Question Details Table (Semua teks disanitasi agar bebas karakter rusak Helvetica WinAnsi)
        const tableBody = (snap.rows || []).map(r => [
            r.no,
            toPdfSafeText(`[${r.difficulty || '-'}] ${r.question || ''}`),
            toPdfSafeText(r.result === 'BENAR' ? 'BENAR' : (r.result === 'SEBAGIAN' ? `SEBAGIAN (${r.points}/${r.maxPoints})` : 'SALAH')),
            toPdfSafeText(r.key || '-'),
            toPdfSafeText(r.explanation || '-')
        ]);

        doc.autoTable({
            startY: tableStartY,
            head: [['No', 'Pertanyaan Soal & Tingkat', 'Hasil', 'Kunci Jawaban Valid', 'Pembahasan & Analisis Edukatif']],
            body: tableBody,
            theme: 'grid',
            headStyles: {
                fillColor: [79, 70, 229],
                textColor: [255, 255, 255],
                fontStyle: 'bold',
                fontSize: 8,
                halign: 'center'
            },
            bodyStyles: {
                fontSize: 7.2,
                textColor: [30, 41, 59],
                cellPadding: 2.5,
                valign: 'middle',
                overflow: 'linebreak'
            },
            alternateRowStyles: { fillColor: [248, 250, 252] },
            columnStyles: {
                0: { cellWidth: 8, halign: 'center', fontStyle: 'bold' },
                1: { cellWidth: 56 },
                2: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
                3: { cellWidth: 46 },
                4: { cellWidth: 56 }
            },
            didParseCell: function (data) {
                if (data.section === 'body' && data.column.index === 2) {
                    if (data.cell.raw === 'BENAR') {
                        data.cell.styles.textColor = [16, 185, 129]; // Green
                    } else if (String(data.cell.raw).indexOf('SEBAGIAN') === 0) {
                        data.cell.styles.textColor = [217, 119, 6]; // Amber
                    } else {
                        data.cell.styles.textColor = [239, 68, 68]; // Red
                    }
                }
            },
            margin: { left: 14, right: 14, bottom: 22 }
        });

        // 4. Official Footer Note (termasuk status Cloud jujur pada halaman 1)
        const footerRgb = cloudStatusPdf.ok ? [5, 150, 105] : [185, 28, 28];
        renderPdfFooter(doc, `Status Cloud: ${cloudStatusPdfText}`, footerRgb);

        const fileName = `Rapor_Kuis_${safeModSlug}_${studentClass.replace(/ /g, '_')}_${studentName.replace(/ /g, '_')}.pdf`;
        doc.save(fileName);
        if (!isAuto) sfxCorrect();
        showToast(isAuto ? `📥 Rapor PDF (${modTitle}) otomatis terunduh!` : 'Rapor nilai PDF Anda berhasil diunduh!', '📑');
        return true;
    } catch (err) {
        if (!isAuto) sfxWrong();
        showToast('Gagal membuat PDF rapor: ' + err.message, '❌');
        return false;
    }
}

function downloadExcelWorkbook(wb, fileName) {
    try {
        const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            if (a.parentNode) document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 1500);
    } catch (e) {
        XLSX.writeFile(wb, fileName);
    }
}

function exportStudentExcel() {
    sfxClick();
    (async () => {
        let snap = null;
        try {
            snap = (window.RaporExcel && typeof window.RaporExcel.buildSnapshot === 'function')
                ? window.RaporExcel.buildSnapshot()
                : null;
            if (!snap) throw new Error('Modul rapor Excel belum dimuat');

            const safeClass = String(snap.cls).replace(/[/\\?%*:|"<> ]/g, '_');
            const safeName = String(snap.name).replace(/[/\\?%*:|"<> ]/g, '_');

            // Opsi 1: .xlsx bergaya penuh (warna, rumus, filter, freeze pane) — tanpa pustaka tambahan selain JSZip
            if (typeof JSZip !== 'undefined') {
                try {
                    const blob = await window.RaporExcel.buildXlsxBlob(snap);
                    window.RaporExcel.downloadBlob(blob, `Rapor_Kuis_${safeClass}_${safeName}.xlsx`);
                    sfxCorrect();
                    showToast('Rapor Excel (.xlsx) berhasil diunduh!', '📊');
                    return;
                } catch (xlsxErr) {
                    console.warn('Rapor XLSX gagal, memakai cadangan .xls:', xlsxErr);
                }
            }

            // Opsi 2: cadangan .xls (tabel HTML) — nilai tetap bersumber dari snapshot yang sama
            const esc = (v) => (typeof escapeHtml === 'function' ? escapeHtml(String(v == null ? '' : v)) : String(v == null ? '' : v));
            let html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head>' +
                '<meta http-equiv="Content-Type" content="text/html; charset=utf-8">' +
                '<style>body{font-family:Calibri,Arial,sans-serif;font-size:10pt}table{border-collapse:collapse}' +
                'th{background:#4f46e5;color:#fff;font-weight:bold;border:1px solid #cbd5e1;padding:6px;text-align:center}' +
                'td{border:1px solid #cbd5e1;padding:5px 7px;vertical-align:top}' +
                '.title{background:#0f172a;color:#22d3ee;font-size:14pt;font-weight:bold;padding:10px}' +
                '.lbl{font-weight:bold;background:#f1f5f9}.ok{color:#166534;font-weight:bold}.bad{color:#991b1b;font-weight:bold}.mid{color:#92400e;font-weight:bold}</style></head><body><table>' +
                '<tr><td colspan="8" class="title">RAPOR HASIL EVALUASI PEMBELAJARAN SISWA</td></tr>' +
                '<tr><td colspan="8">' + esc(snap.moduleTitle) + ' (KKM: ' + snap.kkm + ')</td></tr>' +
                '<tr><td class="lbl">Nama Siswa</td><td colspan="7">' + esc(snap.name) + '</td></tr>' +
                '<tr><td class="lbl">Kelas</td><td colspan="7">' + esc(snap.cls) + '</td></tr>' +
                '<tr><td class="lbl">Nilai Akhir</td><td colspan="7" class="' + (snap.isPassed ? 'ok' : 'bad') + '">' + snap.score + ' — ' + (snap.isPassed ? 'LULUS (KOMPETEN)' : 'BELUM LULUS (REMEDIAL)') + '</td></tr>' +
                '<tr><td class="lbl">Poin</td><td colspan="7">' + snap.pointsEarned + ' / ' + snap.totalPoints + '</td></tr>' +
                '<tr><td class="lbl">Ketepatan</td><td colspan="7">Benar penuh ' + snap.counts.full + ', sebagian ' + snap.counts.partial + ', salah ' + snap.counts.wrong + ' dari ' + snap.counts.total + ' soal</td></tr>' +
                '<tr><td class="lbl">No. Bukti</td><td colspan="7">' + esc(snap.proofId) + '</td></tr>';
            if (snap.postponed || !snap.rows.length) {
                html += '<tr><td colspan="8">🔒 Rincian butir soal &amp; pembahasan dirahasiakan oleh Guru selama sesi ujian berlangsung.</td></tr>';
            } else {
                html += '<tr><th>No</th><th>Tingkat</th><th>Pertanyaan</th><th>Jawaban Anda</th><th>Kunci</th><th>Hasil</th><th>Poin</th><th>Pembahasan</th></tr>';
                snap.rows.forEach(r => {
                    const cls = r.result === 'BENAR' ? 'ok' : (r.result === 'SEBAGIAN' ? 'mid' : 'bad');
                    html += '<tr><td align="center">' + r.no + '</td><td align="center">' + esc(r.difficulty) + '</td><td>' + esc(r.question) + '</td><td>' + esc(r.selected) + '</td><td>' + esc(r.key) + '</td><td align="center" class="' + cls + '">' + r.result + '</td><td align="center">' + r.points + '/' + r.maxPoints + '</td><td>' + esc(r.explanation) + '</td></tr>';
                });
            }
            html += '</table></body></html>';
            const blob = new Blob(['﻿' + html], { type: 'application/vnd.ms-excel;charset=utf-8' });
            window.RaporExcel.downloadBlob(blob, `Rapor_Kuis_${safeClass}_${safeName}.xls`);
            sfxCorrect();
            showToast('Rapor Excel (.xls) berhasil diunduh!', '📊');
        } catch (err) {
            if (typeof sfxWrong === 'function') sfxWrong();
            showToast('Gagal mengekspor: ' + err.message, '❌');
        }
    })();
}

function exportCSV() {
    sfxClick();
    const records = loadRecords();
    const filterClassEl = document.getElementById('filter-class');
    const filterClass = filterClassEl ? filterClassEl.value : 'all';
    const filterModule = window.currentDashboardModuleFilter || (document.getElementById('filter-module') ? document.getElementById('filter-module').value : 'all');
    const modJaringanId = 'modul_jaringan_keamanan';
    const modFaktaId = 'modul_detektif_fakta';

    let filtered = filterClass === 'all' ? records : records.filter(r => r.class === filterClass);
    if (filterModule !== 'all') {
        filtered = filtered.filter(r => {
            const mod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || modFaktaId);
            return mod === filterModule;
        });
    }

    if (filtered.length === 0) {
        showToast('Tidak ada data siswa untuk diekspor!', '⚠️');
        return;
    }

    let csv = 'No,Nama Siswa,Kelas,Modul,Skor,Benar,Total Soal,Ketuntasan,Durasi,Waktu,Tanggal\n';
    filtered.sort((a, b) => b.score - a.score).forEach((r, i) => {
        const tuntas = r.score >= 80 ? 'LULUS' : 'REMEDIAL';
        const cleanName = sanitizeSpreadsheetValue(r.name || '').replace(/"/g, '""');
        const cleanClass = sanitizeSpreadsheetValue(r.class || '-').replace(/"/g, '""');
        const rMod = (typeof normalizeModuleId === 'function') ? normalizeModuleId(r.moduleId, r.id, r.date) : (r.moduleId || modFaktaId);
        const modTitle = sanitizeSpreadsheetValue(typeof getHumanModuleName === 'function' ? getHumanModuleName(rMod) : rMod).replace(/"/g, '""');
        const defaultTotalQ = rMod === 'modul_tryout_terpadu' ? 60 : (typeof getActiveQuizData === 'function' ? getActiveQuizData().length : 20);
        const totalSoal = r.total || defaultTotalQ;
        csv += `${i + 1},"${cleanName}","${cleanClass}","${modTitle}",${r.score},${r.correct !== undefined ? r.correct : '-'},${totalSoal},"${tuntas}","${r.duration || '-'}","${r.time || '-'}","${r.date || '-'}"\n`;
    });

    const modSlug = getExportModuleSlug(filterModule).toLowerCase();
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekap_nilai_${modSlug}_${filterClass === 'all' ? 'semua_kelas' : filterClass.replace(/ /g, '_')}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('File CSV berhasil diunduh!', '📥');
}

// 💾 UNDUH CADANGAN RESMI LENGKAP SELURUH NILAI SISWA (FORMAT JSON LENGKAP & TERVERIFIKASI)
function exportFullJsonBackup() {
    sfxClick();
    const records = (typeof loadRecords === 'function') ? loadRecords() : [];
    if (!Array.isArray(records) || records.length === 0) {
        showToast('Tidak ada data nilai untuk dicadangkan!', '⚠️');
        return;
    }

    const modFaktaRecords = records.filter(r => (typeof normalizeModuleId === 'function' ? normalizeModuleId(r.moduleId, r.id, r.date) : r.moduleId) === 'modul_detektif_fakta');
    const modJkiRecords = records.filter(r => (typeof normalizeModuleId === 'function' ? normalizeModuleId(r.moduleId, r.id, r.date) : r.moduleId) === 'modul_jaringan_keamanan');

    const backupPayload = {
        title: "CADANGAN RESMI DATA NILAI KUIS INFORMATIKA SMAN 4 PADANG",
        guruMataPelajaran: "MUHAMMAD HAFIDH PUTRA ROSHADI, S.Pd.",
        sekolah: "SMAN 4 PADANG",
        exportedAt: new Date().toISOString(),
        exportedLocale: new Date().toLocaleString('id-ID'),
        totalRecords: records.length,
        ringkasanModul: {
            modul_detektif_fakta: modFaktaRecords.length,
            modul_jaringan_keamanan: modJkiRecords.length
        },
        records: records
    };

    const jsonStr = JSON.stringify(backupPayload, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup_resmi_kuis_informatika_sman4padang_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
        if (a.parentNode) document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }, 1500);

    sfxCorrect();
    showToast(`✅ Cadangan lengkap ${records.length} data nilai berhasil diunduh!`, '💾');
}
window.exportFullJsonBackup = exportFullJsonBackup;

// ============================================================
// 🧪 RESET DATA PENGUJIAN KELAS DEMO (AMAN DARI DATA ASLI)
// ============================================================
function resetDemoRecords() {
    if (!confirm('Apakah Anda yakin ingin mereset seluruh hasil kuis uji coba pada KELAS DEMO? (Data resmi 216 siswa SMAN 4 Padang tetap aman 100%)')) return;
    sfxClick();
    let records = [];
    try {
        records = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch (e) { }
    const cleaned = records.filter(r => !(typeof isClassEquivalent === 'function' ? isClassEquivalent(r.class, 'KELAS DEMO') : r.class === 'KELAS DEMO'));
    if (typeof syncLocalRecordsCache === 'function') {
        syncLocalRecordsCache(cleaned);
    } else {
        if (typeof window !== 'undefined') window.__quizRecordsMemCache = cleaned;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
    }

    let emergency = [];
    try {
        emergency = JSON.parse(localStorage.getItem('quizmaster_emergency_backup_records') || '[]');
    } catch (e) { }
    const cleanedEmerg = emergency.filter(r => !(typeof isClassEquivalent === 'function' ? isClassEquivalent(r.class, 'KELAS DEMO') : r.class === 'KELAS DEMO'));
    localStorage.setItem('quizmaster_emergency_backup_records', JSON.stringify(cleanedEmerg));

    showToast('Data uji coba Kelas Demo berhasil di-reset!', '🧹');
    renderDashboard();
}
window.resetDemoRecords = resetDemoRecords;
window.exportExcel = exportExcel;
window.exportRecordsToExcel = exportExcel;
window.reconstructStudentAnswers = reconstructStudentAnswers;
