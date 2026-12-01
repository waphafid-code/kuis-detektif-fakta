// ============================================================
//  ✨ PARTICLE SYSTEM
// ============================================================
let canvas = null;
let ctx = null;
let particles = [];
let isTabVisible = true;

function ensureCanvas() {
    if (!canvas) {
        canvas = document.getElementById('particle-canvas');
        if (canvas) ctx = canvas.getContext('2d');
    }
    return !!canvas;
}

function resizeCanvas() { 
    if (!ensureCanvas()) return;
    canvas.width = window.innerWidth; 
    canvas.height = window.innerHeight; 
}
window.addEventListener('resize', resizeCanvas);

class Particle {
    constructor() { this.reset(); }
    reset() {
        if (!canvas) return;
        this.x = Math.random() * canvas.width;
        this.y = Math.random() * canvas.height;
        this.size = Math.random() * 1.8 + 0.5;
        this.speedX = (Math.random() - 0.5) * 0.25;
        this.speedY = (Math.random() - 0.5) * 0.25;
        this.opacity = Math.random() * 0.35 + 0.1;
        this.hue = Math.random() > 0.5 ? 260 : 190;
    }
    update() {
        this.x += this.speedX; this.y += this.speedY;
        if (!canvas || this.x < 0 || this.x > canvas.width || this.y < 0 || this.y > canvas.height) this.reset();
    }
    draw() {
        if (!ctx) return;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${this.hue}, 80%, 70%, ${this.opacity})`;
        ctx.fill();
    }
}

function isMobileOrTouchDevice() {
    const isTouch = (typeof window !== 'undefined') && (
        ('ontouchstart' in window) ||
        (navigator.maxTouchPoints > 0) ||
        (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches)
    );
    return (typeof window !== 'undefined' && window.innerWidth < 992) || isTouch;
}

function initParticles() {
    if (!ensureCanvas()) return;
    resizeCanvas();
    const isMobile = isMobileOrTouchDevice();
    // 0 di mobile/touch (hemat baterai & CPU, termasuk mode situs desktop di HP), 14 di desktop
    const count = isMobile ? 0 : 14;
    particles = [];
    for (let i = 0; i < count; i++) particles.push(new Particle());
}

let particleAnimFrameId = null;
let lastParticleFrameTime = 0;
const PARTICLE_TARGET_FPS_MS = 1000 / 30; // 30 FPS cap menghemat 60% beban GPU & compositing

function drawParticles(timestamp) {
    if (!isTabVisible || !ensureCanvas()) {
        particleAnimFrameId = null;
        return;
    }

    // 🛑 Matikan rendering di HP/Tablet (< 992px atau layar sentuh), perangkat kentang, atau saat siswa sedang aktif di ruang ujian
    const isMobileOrTablet = isMobileOrTouchDevice();
    const isPotato = (typeof document !== 'undefined') && (
        document.documentElement.classList.contains('hp-kentang') ||
        (typeof DeviceTier !== 'undefined' && DeviceTier.isModeRingan && DeviceTier.isModeRingan())
    );
    const quizScreen = (typeof document !== 'undefined') ? document.getElementById('screen-quiz') : null;
    const isQuizActiveNow = (typeof isQuizActive === 'function' && isQuizActive()) ||
                            (quizScreen && quizScreen.classList.contains('active'));

    if (isMobileOrTablet || isPotato || isQuizActiveNow) {
        particleAnimFrameId = null;
        return;
    }

    // Throttle ke ~30 FPS agar CPU & audio mixer thread tidak tertekan
    if (timestamp && lastParticleFrameTime && (timestamp - lastParticleFrameTime < PARTICLE_TARGET_FPS_MS)) {
        particleAnimFrameId = requestAnimationFrame(drawParticles);
        return;
    }
    lastParticleFrameTime = timestamp || (typeof performance !== 'undefined' ? performance.now() : Date.now());

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => { p.update(); p.draw(); });

    // Garis koneksi halus hanya di Desktop dengan fast squared distance (menghindari Math.sqrt berulang)
    const len = particles.length;
    for (let i = 0; i < len; i++) {
        for (let j = i + 1; j < len; j++) {
            const dx = particles[i].x - particles[j].x;
            const dy = particles[i].y - particles[j].y;
            const distSq = dx * dx + dy * dy;
            if (distSq < 7225) { // 85 * 85
                const dist = Math.sqrt(distSq);
                ctx.beginPath();
                ctx.moveTo(particles[i].x, particles[i].y);
                ctx.lineTo(particles[j].x, particles[j].y);
                ctx.strokeStyle = `rgba(139, 92, 246, ${0.04 * (1 - dist / 85)})`;
                ctx.lineWidth = 0.5;
                ctx.stroke();
            }
        }
    }

    if (particleAnimFrameId) {
        cancelAnimationFrame(particleAnimFrameId);
    }
    particleAnimFrameId = requestAnimationFrame(drawParticles);
}

document.addEventListener('visibilitychange', () => {
    isTabVisible = !document.hidden;
    if (isTabVisible && window.innerWidth >= 768) {
        if (particleAnimFrameId) {
            cancelAnimationFrame(particleAnimFrameId);
            particleAnimFrameId = null;
        }
        particleAnimFrameId = requestAnimationFrame(drawParticles);
    } else {
        if (particleAnimFrameId) {
            cancelAnimationFrame(particleAnimFrameId);
            particleAnimFrameId = null;
        }
    }
});

initParticles();
drawParticles();

// ============================================================

//  🔀 SHUFFLE & SPECTACULAR STREAK CELEBRATIONS
// ============================================================
function shuffleArray(arr) {
    const shuffled = arr.map((val, idx) => ({ val, origIdx: idx }));
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

function showEmojiReaction(emoji, x, y) {
    const el = document.createElement('div');
    el.className = 'emoji-reaction';
    el.textContent = emoji;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1200);
}

function triggerStreakVibration(streakCount) {
    // 1. Haptic Vibration API (Halus, Nyaman, dan Tidak Boros Baterai di HP)
    if ('vibrate' in navigator) {
        try {
            if (streakCount === 1) {
                navigator.vibrate(35); // Denyut mikro halus
            } else if (streakCount === 2) {
                navigator.vibrate([35, 25, 40]); // Double-tap renyah
            } else if (streakCount === 3) {
                navigator.vibrate([45, 25, 50]); // Triple-tap dinamis
            } else if (streakCount === 4) {
                navigator.vibrate([50, 25, 60]); // Power combo
            } else {
                navigator.vibrate([60, 25, 70, 25, 80]); // High streak combo
            }
        } catch (e) {}
    }

    // Di HP kentang / mobile, hindari visual screen rumble & radial blur agar 60 FPS mentok
    const isPotato = (typeof window !== 'undefined') && (
        window.innerWidth < 768 ||
        (typeof document !== 'undefined' && document.documentElement && document.documentElement.classList.contains('hp-kentang'))
    );
    if (isPotato) return;

    // 2. Visual Screen Micro-Rumble (Desktop only, tanpa forced reflow offsetWidth)
    const app = document.getElementById('main-app');
    if (app) {
        app.classList.remove('shake-it');
        requestAnimationFrame(() => {
            app.classList.add('shake-it');
        });
    }
}

function showMegaComboHero(streakVal) {
    let badgeText = `🔥 ${streakVal}X STREAK!`;
    let subText = 'LUAR BIASA! LANJUTKAN!';

    if (streakVal === 2) {
        badgeText = '🔥 2X COMBO!';
        subText = 'ANALISIS TAJAM! TERUS MAJU!';
    } else if (streakVal === 3) {
        badgeText = '⚡ 3X ON FIRE!';
        subText = 'MENYALA DETEKTIF! FOKUS SEMPURNA!';
    } else if (streakVal === 4) {
        badgeText = '🎯 4X SHARPSHOOTER!';
        subText = 'BIDIKAN FAKTA SELALU AKURAT!';
    } else if (streakVal === 5) {
        badgeText = '🚀 5X UNSTOPPABLE!';
        subText = 'DETEKTIF SULTAN! TAK TERBENDUNG!';
    } else if (streakVal === 6) {
        badgeText = '💥 6X HYPER DRIVE!';
        subText = 'KOMPUTASI NALAR LEVEL TINGGI!';
    } else if (streakVal >= 7 && streakVal < 10) {
        badgeText = `🌟 ${streakVal}X CYBER GODLIKE!`;
        subText = 'OTAK SUPER KOMPUTER! DETEKTIF GENIUS!';
    } else if (streakVal >= 10) {
        badgeText = `👑 ${streakVal}X LEGENDARY DETECTIVE!`;
        subText = 'PENGUASA AUDIT DATA TERTINGGI!';
    }

    sfxStreakCombo(streakVal);

    // Hapus hero lama jika masih ada untuk cegah tumpukan DOM
    const oldHero = document.querySelector('.super-combo-hero');
    if (oldHero) oldHero.remove();

    const hero = document.createElement('div');
    hero.className = 'super-combo-hero';
    hero.innerHTML = `
        <div class="combo-badge">${badgeText}</div>
        <div class="combo-sub">${subText}</div>
    `;
    document.body.appendChild(hero);
    setTimeout(() => hero.remove(), 950);
}

function spawnRandomEmojis(emoji, count) {
    const isPotato = (typeof window !== 'undefined') && (
        window.innerWidth < 768 ||
        (typeof document !== 'undefined' && document.documentElement && document.documentElement.classList.contains('hp-kentang'))
    );
    const actualCount = isPotato ? Math.min(count, 1) : count;
    for (let i = 0; i < actualCount; i++) {
        setTimeout(() => {
            const x = Math.random() * window.innerWidth * 0.8 + window.innerWidth * 0.1;
            const y = Math.random() * window.innerHeight * 0.6 + window.innerHeight * 0.2;
            showEmojiReaction(emoji, x, y);
        }, i * 120);
    }
}

// ============================================================
