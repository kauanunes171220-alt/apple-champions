const PRICES = { basket: 100, double: 250, slowmo: 75, magnet: 175, goldenBoost: 220 };
const ABILITY_FADE_FRAMES = 120;
const ABILITY_WARNING_FRAMES = 180;
const inventoryKey = 'appleInventory';
const basketSkinKey = 'appleBasketSkin';
const unlockedBasketSkinsKey = 'appleUnlockedBasketSkins';
const BASKET_SKINS = {
    woven: 'assets/basket.svg',
    golden: 'assets/basket-golden.svg',
    jade: 'assets/basket-jade.svg'
};

function readInventory() {
    try {
        const savedInventory = JSON.parse(localStorage.getItem(inventoryKey) || '{}');
        return {
            basket: savedInventory.basket === true,
            double: savedInventory.double === true,
            slowmo: savedInventory.slowmo === true,
            magnet: savedInventory.magnet === true,
            goldenBoost: savedInventory.goldenBoost === true
        };
    } catch (error) {
        console.error('Não foi possível carregar o inventário salvo.', error);
        return { basket: false, double: false, slowmo: false, magnet: false, goldenBoost: false };
    }
}

function readSharedProgress() {
    const serialized = new URLSearchParams(window.location.search).get('state');
    if (!serialized) return null;

    try {
        const progress = JSON.parse(serialized);
        if (!progress ||
            !Number.isSafeInteger(progress.coins) || progress.coins < 0 ||
            !Number.isSafeInteger(progress.highScore) || progress.highScore < 0) {
            throw new Error('Dados de progresso inválidos.');
        }
        return {
            coins: progress.coins,
            highScore: progress.highScore,
            lastScore: Number.isSafeInteger(progress.lastScore) && progress.lastScore >= 0 ? progress.lastScore : null,
            inventory: {
                basket: progress.inventory && progress.inventory.basket === true,
                double: progress.inventory && progress.inventory.double === true,
                slowmo: progress.inventory && progress.inventory.slowmo === true,
                magnet: progress.inventory && progress.inventory.magnet === true,
                goldenBoost: progress.inventory && progress.inventory.goldenBoost === true
            },
            unlockedBasketSkins: Array.from(new Set([
                'woven',
                ...(Array.isArray(progress.unlockedBasketSkins)
                    ? progress.unlockedBasketSkins.filter((skin) => Object.prototype.hasOwnProperty.call(BASKET_SKINS, skin))
                    : [])
            ])),
            basketSkin: Object.prototype.hasOwnProperty.call(BASKET_SKINS, progress.basketSkin)
                ? progress.basketSkin
                : 'woven'
        };
    } catch (error) {
        console.error('Não foi possível sincronizar o progresso entre as páginas.', error);
        return null;
    }
}

function readUnlockedBasketSkins() {
    try {
        const savedSkins = JSON.parse(localStorage.getItem(unlockedBasketSkinsKey) || '[]');
        return Array.from(new Set([
            'woven',
            ...(Array.isArray(savedSkins)
                ? savedSkins.filter((skin) => Object.prototype.hasOwnProperty.call(BASKET_SKINS, skin))
                : [])
        ]));
    } catch (error) {
        console.error('Não foi possível carregar as cestas desbloqueadas.', error);
        return ['woven'];
    }
}

function saveInventory() {
    localStorage.setItem(inventoryKey, JSON.stringify(inventory));
}

function saveBasketCollection() {
    localStorage.setItem(basketSkinKey, basketSkin);
    localStorage.setItem(unlockedBasketSkinsKey, JSON.stringify(unlockedBasketSkins));
}

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const ui = document.getElementById('ui');
const startBtn = document.getElementById('startBtn');
const scoreDisplay = document.getElementById('scoreDisplay');
const coinsDisplay = document.getElementById('coinsDisplay');
const statsDisplay = document.getElementById('statsDisplay');
const uiTitle = document.getElementById('uiTitle');
const uiDesc = document.getElementById('uiDesc');
const countdownOverlay = document.getElementById('countdownOverlay');
const eventStatus = document.getElementById('eventStatus');
const eventIcon = document.getElementById('eventIcon');
const effectStatus = document.getElementById('effectStatus');
const eventToast = document.getElementById('eventToast');
const blindnessOverlay = document.getElementById('blindnessOverlay');
const weatherFlash = document.getElementById('weatherFlash');
const appleSprites = {
    normal: new Image(),
    golden: new Image(),
    magnet: new Image(),
    clear: new Image()
};
const basketSprites = Object.fromEntries(Object.entries(BASKET_SKINS).map(([skin, src]) => {
    const image = new Image();
    image.src = src;
    return [skin, image];
}));

appleSprites.normal.src = 'assets/normal-apple.svg';
appleSprites.golden.src = 'assets/golden-apple.svg';
appleSprites.magnet.src = 'assets/magnet-apple.svg';
appleSprites.clear.src = 'assets/clear-apple.svg';

let gameMusic = null;
let isMuted = false;
let isPaused = false;
let gameRunning = false;
let animationId;
const sharedProgress = readSharedProgress();
let coins = sharedProgress ? sharedProgress.coins : Number.parseInt(localStorage.getItem('appleCoins'), 10) || 0;
let highScore = sharedProgress ? sharedProgress.highScore : Number.parseInt(localStorage.getItem('appleHighScore'), 10) || 0;
const storedLastScore = Number.parseInt(localStorage.getItem('appleLastRunScore'), 10);
let lastScore = sharedProgress
    ? sharedProgress.lastScore
    : Number.isSafeInteger(storedLastScore) && storedLastScore >= 0
        ? storedLastScore
        : null;
let inventory = sharedProgress ? sharedProgress.inventory : readInventory();
let unlockedBasketSkins = sharedProgress ? sharedProgress.unlockedBasketSkins : readUnlockedBasketSkins();
let basketSkin = sharedProgress ? sharedProgress.basketSkin : localStorage.getItem(basketSkinKey) || 'woven';
if (!Object.prototype.hasOwnProperty.call(BASKET_SKINS, basketSkin) || !unlockedBasketSkins.includes(basketSkin)) {
    basketSkin = 'woven';
}
if (sharedProgress) {
    localStorage.setItem('appleCoins', coins);
    localStorage.setItem('appleHighScore', highScore);
    if (lastScore !== null) localStorage.setItem('appleLastRunScore', lastScore);
    saveInventory();
    saveBasketCollection();
    window.history.replaceState(null, '', window.location.href.split('?')[0]);
}
let score = 0;
let activeDouble = inventory.double;
inventory.double = false;
saveInventory();

const basketBaseWidth = 90;
const basket = { width: basketBaseWidth, height: 30, x: 0, y: 0, color: '#D35400' };
let apples = [];
let appleSpawnTimer = 0;
let appleSpawnRate = 60;
let appleSpeed = 5;
let timerBasket = 0;
let timerSlowMo = 0;
let goldenBoostTimer = 0;
let basketBounce = 0;
let particles = [];
let currentEvent = 'clear';
let eventTimer = 0;
let nextEventTimer = 780;
let transitioningEvent = 'clear';
let weatherTransition = 1;
let windDirection = 'left';
let thunderTimer = 240;
let magnetTimer = 0;
let lastFrameTime = 0;
let toastTimeout;
let rainTiles = [];
let rainOffset = 0;
let windStreaks = [];
let leafParticles = [];
let backgroundClouds = [];
let lightningBolt = [];
let lightningBoltTimer = 0;
let deathInProgress = false;
let soundContext = null;
let noiseBuffer = null;
let ambienceSource = null;
let ambienceFilter = null;
let ambienceGain = null;
let masterGain = null;

function getSoundContext() {
    const AudioContextType = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextType) return null;
    if (soundContext) return soundContext;

    soundContext = new AudioContextType();
    noiseBuffer = soundContext.createBuffer(1, soundContext.sampleRate * 2, soundContext.sampleRate);
    const noise = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;

    ambienceSource = soundContext.createBufferSource();
    ambienceSource.buffer = noiseBuffer;
    ambienceSource.loop = true;
    ambienceFilter = soundContext.createBiquadFilter();
    ambienceFilter.type = 'lowpass';
    ambienceFilter.frequency.value = 500;
    ambienceGain = soundContext.createGain();
    ambienceGain.gain.value = 0;
    masterGain = soundContext.createGain();
    masterGain.gain.value = isMuted ? 0 : 1;
    ambienceSource.connect(ambienceFilter);
    ambienceFilter.connect(ambienceGain);
    ambienceGain.connect(masterGain);
    masterGain.connect(soundContext.destination);
    ambienceSource.start();
    return soundContext;
}

function resumeSoundContext() {
    const context = getSoundContext();
    if (context && context.state === 'suspended') {
        context.resume().catch((error) => console.warn('O áudio do jogo não pôde ser ativado.', error));
    }
}

function setAmbience(type) {
    const context = getSoundContext();
    if (!context) return;

    const settings = {
        wind: { filter: 'lowpass', frequency: 650, volume: 0.055 },
        rain: { filter: 'lowpass', frequency: 2600, volume: 0.04 },
        fog: { filter: 'lowpass', frequency: 820, volume: 0.009 },
        leaves: { filter: 'lowpass', frequency: 1100, volume: 0.018 },
        rainbow: { filter: 'lowpass', frequency: 1700, volume: 0.008 },
        clear: { filter: 'lowpass', frequency: 500, volume: 0.002 }
    };
    const setting = settings[type] || settings.clear;
    const now = context.currentTime;
    ambienceFilter.type = setting.filter;
    ambienceFilter.frequency.setTargetAtTime(setting.frequency, now, 0.7);
    ambienceGain.gain.cancelScheduledValues(now);
    ambienceGain.gain.setTargetAtTime(setting.volume, now, 0.7);
}

function playTone(startFrequency, endFrequency, duration, waveform = 'sine', volume = 0.12) {
    const context = getSoundContext();
    if (!context) return;

    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(startFrequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(masterGain);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.03);
}

function playThunderSound() {
    const context = getSoundContext();
    if (!context || !noiseBuffer) return;

    const now = context.currentTime;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = noiseBuffer;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(170, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + 0.7);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    source.start(now);
    source.stop(now + 0.9);
    playTone(78, 42, 0.75, 'sine', 0.08);
}

function playWeatherCue(type) {
    if (type === 'wind') {
        playTone(620, 180, 0.72, 'sawtooth', 0.045);
        window.setTimeout(() => playTone(380, 95, 0.7, 'sawtooth', 0.035), 180);
        return;
    }
    if (type === 'rain') {
        return;
    }
    if (type === 'fog') {
        playTone(330, 220, 0.8, 'sine', 0.018);
        return;
    }
    if (type === 'leaves') {
        playTone(360, 640, 0.48, 'triangle', 0.035);
        window.setTimeout(() => playTone(540, 780, 0.34, 'sine', 0.025), 130);
        return;
    }
    if (type === 'rainbow') {
        playTone(523, 659, 0.28, 'sine', 0.035);
        window.setTimeout(() => playTone(784, 880, 0.33, 'sine', 0.025), 120);
    }
}

function playAppleCue(type) {
    if (type === 'golden') {
        playTone(680, 1320, 0.38, 'sine', 0.12);
        window.setTimeout(() => playTone(980, 1580, 0.32, 'sine', 0.08), 90);
    } else if (type === 'magnet') {
        playTone(260, 760, 0.45, 'triangle', 0.1);
    } else if (type === 'clear') {
        playTone(920, 180, 0.65, 'sawtooth', 0.13);
    } else {
        playTone(680, 330, 0.13, 'triangle', 0.16);
        window.setTimeout(() => playTone(920, 620, 0.09, 'sine', 0.055), 20);
    }
}

function playDeathCue() {
    playTone(440, 65, 0.34, 'triangle', 0.16);
}

function randomBetween(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function showToast(message) {
    eventToast.textContent = message;
    eventToast.classList.add('visible');
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => eventToast.classList.remove('visible'), 1900);
}

function updateWeatherUI() {
    const labels = {
        clear: { title: 'Tempo aberto', icon: 'assets/weather-clear.svg' },
        wind: {
            title: `Ventania ${windDirection === 'left' ? '←' : windDirection === 'right' ? '→' : '↑'}`,
            icon: 'assets/weather-wind.svg'
        },
        rain: { title: 'Temporal e trovões', icon: 'assets/weather-storm.svg' },
        fog: { title: 'Neblina', icon: 'assets/weather-fog.svg' },
        leaves: { title: 'Redemoinho de folhas', icon: 'assets/weather-leaves.svg' },
        rainbow: { title: 'Arco-íris', icon: 'assets/weather-rainbow.svg' }
    };
    const eventLabel = labels[currentEvent];
    if (eventIcon.getAttribute('src') !== eventLabel.icon) {
        eventIcon.src = eventLabel.icon;
        eventIcon.classList.remove('event-icon-changing');
        void eventIcon.offsetWidth;
        eventIcon.classList.add('event-icon-changing');
    }
    eventIcon.alt = '';
    eventStatus.setAttribute('aria-label', eventLabel.title);
    eventIcon.title = eventLabel.title;

    updateEffectStatus();
}

function getAbilityStrength(timer) {
    return timer > 0 ? Math.min(1, timer / ABILITY_FADE_FRAMES) : 0;
}

function updateEffectStatus() {
    const activeEffects = [
        { label: '🧲 Ímã', timer: magnetTimer },
        { label: '✨ Douradas', timer: goldenBoostTimer },
        { label: '🧺 Cesta', timer: timerBasket },
        { label: '⏱ Lento', timer: timerSlowMo }
    ].filter((effect) => effect.timer > 0);

    const status = activeEffects
        .map((effect) => `${effect.label} ${Math.ceil(effect.timer / 60)}s`)
        .join('  ·  ');
    if (effectStatus.textContent !== status) effectStatus.textContent = status;
    effectStatus.style.display = activeEffects.length ? 'block' : 'none';
    effectStatus.classList.toggle(
        'effect-ending',
        activeEffects.some((effect) => effect.timer <= ABILITY_WARNING_FRAMES)
    );
}

function createRainTile() {
    const tile = document.createElement('canvas');
    tile.width = 256;
    tile.height = 256;
    const rainContext = tile.getContext('2d');
    if (!rainContext) {
        console.error('Não foi possível criar a textura contínua de chuva.');
        return null;
    }

    rainContext.lineCap = 'round';
    for (let i = 0; i < 100; i++) {
        const x = Math.random() * tile.width;
        const y = Math.random() * tile.height;
        rainContext.strokeStyle = `rgba(218, 241, 255, ${0.28 + Math.random() * 0.46})`;
        rainContext.lineWidth = 1 + Math.random() * 0.8;
        rainContext.beginPath();
        rainContext.moveTo(x, y);
        rainContext.lineTo(x - randomBetween(2, 5), y + randomBetween(22, 38));
        rainContext.stroke();
    }
    return tile;
}

function createBackgroundClouds() {
    const count = Math.max(5, Math.min(10, Math.ceil(canvas.width / 210)));
    return Array.from({ length: count }, () => {
        const width = randomBetween(130, 270);
        return {
            x: Math.random() * canvas.width,
            y: randomBetween(50, Math.max(90, Math.floor(canvas.height * 0.48))),
            width,
            height: width * randomBetween(22, 38) / 100,
            speed: randomBetween(3, 10) / 10,
            opacity: randomBetween(35, 60) / 100
        };
    });
}

function createLeafParticles() {
    return Array.from({ length: Math.max(20, Math.min(42, Math.round(canvas.width / 24))) }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        size: randomBetween(5, 11),
        speed: randomBetween(3, 8) / 10,
        phase: Math.random() * Math.PI * 2,
        color: Math.random() < 0.5 ? '#d9b85e' : '#9abf56'
    }));
}

function beginWeatherEvent(type) {
    transitioningEvent = currentEvent;
    weatherTransition = 0;
    currentEvent = type;
    if (type === 'wind') {
        windDirection = ['left', 'right', 'up'][randomBetween(0, 2)];
        eventTimer = 600;
        windStreaks = Array.from({ length: 95 }, () => ({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height,
            length: randomBetween(38, 125),
            speed: randomBetween(10, 23),
            alpha: Math.random() * 0.35 + 0.25,
            width: randomBetween(1, 3),
            leaf: Math.random() < 0.16
        }));
    } else if (type === 'rain') {
        eventTimer = 720;
        thunderTimer = randomBetween(150, 300);
        lightningBoltTimer = 0;
    } else if (type === 'leaves') {
        eventTimer = 600;
        leafParticles = createLeafParticles();
    } else {
        eventTimer = 600;
    }

    setWeatherClasses(type);
    setAmbience(type);
    playWeatherCue(type);
    updateWeatherUI();
}

function setWeatherClasses(type) {
    document.body.classList.toggle('weather-storm', type === 'rain');
    document.body.classList.toggle('weather-wind', type === 'wind');
    document.body.classList.toggle('weather-rainbow', type === 'rainbow');
    document.body.classList.toggle('weather-fog', type === 'fog');
    document.body.classList.toggle('weather-leaves', type === 'leaves');
}

function updateWeather(dt) {
    if (currentEvent === 'clear') {
        nextEventTimer -= dt;
        if (nextEventTimer <= 0) {
            const events = ['wind', 'rain', 'fog', 'leaves'];
            beginWeatherEvent(events[randomBetween(0, events.length - 1)]);
        }
    } else {
        eventTimer -= dt;
        if (currentEvent === 'rain') {
            thunderTimer -= dt;
            if (thunderTimer <= 0) {
                triggerThunder();
                thunderTimer = randomBetween(240, 420);
            }
            if (lightningBoltTimer > 0) lightningBoltTimer -= dt;
        }
        if (eventTimer <= 0) {
            const endedEvent = currentEvent;
            if (endedEvent === 'rain' && Math.random() < 0.55) {
                beginWeatherEvent('rainbow');
            } else {
                transitioningEvent = currentEvent;
                currentEvent = 'clear';
                eventTimer = 0;
                weatherTransition = 0;
                setWeatherClasses('clear');
                nextEventTimer = randomBetween(720, 1080);
                setAmbience('clear');
                updateWeatherUI();
            }
        }
    }

    if (weatherTransition < 1) {
        weatherTransition = Math.min(1, weatherTransition + dt / 45);
        if (weatherTransition === 1) {
            if (transitioningEvent === 'wind' && currentEvent !== 'wind') windStreaks = [];
            if (transitioningEvent === 'leaves' && currentEvent !== 'leaves') leafParticles = [];
            transitioningEvent = 'clear';
        }
    }

    if (magnetTimer > 0) {
        magnetTimer = Math.max(0, magnetTimer - dt);
        if (magnetTimer === 0) updateUI();
    }
    if (goldenBoostTimer > 0) {
        goldenBoostTimer = Math.max(0, goldenBoostTimer - dt);
        if (goldenBoostTimer === 0) updateUI();
    }
    updateWeatherUI();
}

function triggerThunder() {
    playThunderSound();
    const startX = randomBetween(Math.round(canvas.width * 0.24), Math.round(canvas.width * 0.76));
    lightningBolt = [{ x: startX, y: 0 }];
    let x = startX;
    for (let y = 0; y < canvas.height * 0.66; y += randomBetween(28, 62)) {
        x += randomBetween(-46, 46);
        lightningBolt.push({ x, y });
    }
    lightningBoltTimer = 18;
    weatherFlash.classList.remove('flash', 'blind');
    void weatherFlash.offsetWidth;
    weatherFlash.classList.add('flash');
    window.setTimeout(() => {
        weatherFlash.classList.remove('flash');
        blindnessOverlay.classList.add('blind');
        window.setTimeout(() => blindnessOverlay.classList.remove('blind'), 250);
    }, 65);
}

function drawWeatherBackground(dt) {
    const rainOpacity = Math.max(
        transitioningEvent === 'rain' ? 1 - weatherTransition : 0,
        currentEvent === 'rain' ? weatherTransition : 0
    );
    drawClouds(dt, rainOpacity);
    if (transitioningEvent === 'rainbow' && weatherTransition < 1) {
        drawWeatherLayer('rainbow', 1 - weatherTransition, dt);
    }
    if (currentEvent === 'rainbow') {
        drawWeatherLayer('rainbow', weatherTransition, dt);
    }
}

function drawClouds(dt, rainOpacity) {
    const storm = Math.max(0, Math.min(1, rainOpacity));
    const top = [255 - storm * 139, 255 - storm * 133, 255 - storm * 124];
    const bottom = [220 - storm * 111, 235 - storm * 123, 236 - storm * 122];

    ctx.save();
    for (const cloud of backgroundClouds) {
        cloud.x += cloud.speed * dt;
        if (cloud.x > canvas.width + cloud.width) cloud.x = -cloud.width;

        const gradient = ctx.createLinearGradient(0, cloud.y - cloud.height, 0, cloud.y + cloud.height);
        gradient.addColorStop(0, `rgb(${Math.round(top[0])}, ${Math.round(top[1])}, ${Math.round(top[2])})`);
        gradient.addColorStop(1, `rgb(${Math.round(bottom[0])}, ${Math.round(bottom[1])}, ${Math.round(bottom[2])})`);
        ctx.globalAlpha = cloud.opacity * (0.44 + storm * 0.42);
        ctx.fillStyle = gradient;
        ctx.shadowColor = storm > 0.35 ? 'rgba(45, 59, 75, .24)' : 'rgba(227, 247, 248, .2)';
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.ellipse(cloud.x + cloud.width * 0.28, cloud.y, cloud.width * 0.28, cloud.height * 0.52, 0, 0, Math.PI * 2);
        ctx.ellipse(cloud.x + cloud.width * 0.48, cloud.y - cloud.height * 0.26, cloud.width * 0.27, cloud.height * 0.72, 0, 0, Math.PI * 2);
        ctx.ellipse(cloud.x + cloud.width * 0.69, cloud.y, cloud.width * 0.31, cloud.height * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

function drawWeather(dt) {
    if (transitioningEvent !== 'clear' && transitioningEvent !== 'rainbow' && weatherTransition < 1) {
        drawWeatherLayer(transitioningEvent, 1 - weatherTransition, dt);
    }
    if (currentEvent !== 'clear' && currentEvent !== 'rainbow') {
        drawWeatherLayer(currentEvent, weatherTransition, dt);
    }
}

function drawWeatherLayer(type, opacity, dt) {
    if (opacity <= 0) return;
    ctx.save();
    ctx.globalAlpha *= opacity;

    if (type === 'rain') {
        ctx.fillStyle = 'rgba(12, 31, 57, 0.12)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        if (rainTiles.length) {
            const tileWidth = rainTiles[0].width;
            const tileHeight = rainTiles[0].height;
            rainOffset = (rainOffset + 10 * dt) % tileHeight;
            let row = 0;
            for (let y = rainOffset - tileHeight; y < canvas.height + tileHeight; y += tileHeight) {
                let column = 0;
                for (let x = -tileWidth; x < canvas.width + tileWidth; x += tileWidth) {
                    ctx.drawImage(rainTiles[(row + column) % rainTiles.length], x, y);
                    column++;
                }
                row++;
            }
        }
        if (type === currentEvent) drawLightningBolt();
    } else if (type === 'rainbow') {
        const colors = ['#ef5c55', '#f59a46', '#f7d65c', '#65bb76', '#5a9ed1', '#936bc3'];
        const outerRadius = Math.min(canvas.width * 0.48, canvas.height * 0.72);
        const centerX = canvas.width / 2;
        const centerY = canvas.height * 0.87;
        const lineWidth = Math.max(10, Math.min(19, canvas.width * 0.022));
        const radiusStep = lineWidth + 2;

        ctx.save();
        ctx.globalAlpha *= 0.76;
        ctx.lineCap = 'round';
        ctx.shadowColor = 'rgba(255, 244, 215, 0.42)';
        ctx.shadowBlur = 14;
        ctx.lineWidth = lineWidth;
        colors.forEach((color, index) => {
            ctx.beginPath();
            ctx.strokeStyle = color;
            ctx.arc(centerX, centerY, outerRadius - index * radiusStep, Math.PI, Math.PI * 2);
            ctx.stroke();
        });
        ctx.restore();
    } else if (type === 'fog') {
        const fog = ctx.createLinearGradient(0, 0, 0, canvas.height);
        fog.addColorStop(0, 'rgba(210, 224, 224, 0.2)');
        fog.addColorStop(0.32, 'rgba(210, 224, 224, 0.48)');
        fog.addColorStop(0.68, 'rgba(210, 224, 224, 0.68)');
        fog.addColorStop(1, 'rgba(222, 231, 225, 0.82)');
        ctx.fillStyle = fog;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = 'rgba(213, 227, 225, 0.16)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else if (type === 'wind') {
        drawWind(dt);
    } else if (type === 'leaves') {
        drawLeaves(dt);
    }

    ctx.restore();
}

function drawLeaves(dt) {
    ctx.save();
    for (const leaf of leafParticles) {
        leaf.x -= leaf.speed * 13 * dt;
        leaf.y += Math.sin(eventTimer * 0.035 + leaf.phase) * 0.8 * dt;
        if (leaf.x < -leaf.size * 2) leaf.x = canvas.width + leaf.size;

        const angle = eventTimer * 0.025 + leaf.phase;
        ctx.fillStyle = leaf.color;
        ctx.beginPath();
        ctx.ellipse(leaf.x, leaf.y, leaf.size, leaf.size * 0.48, angle, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 242, 183, .6)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(leaf.x - leaf.size * 0.7, leaf.y + leaf.size * 0.2);
        ctx.lineTo(leaf.x + leaf.size * 0.7, leaf.y - leaf.size * 0.2);
        ctx.stroke();
    }
    ctx.restore();
}

function drawLightningBolt() {
    if (lightningBoltTimer <= 0 || lightningBolt.length < 2) return;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.shadowColor = '#d9f7ff';
    ctx.shadowBlur = 28;
    ctx.strokeStyle = 'rgba(237, 251, 255, 0.96)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(lightningBolt[0].x, lightningBolt[0].y);
    for (let i = 1; i < lightningBolt.length; i++) ctx.lineTo(lightningBolt[i].x, lightningBolt[i].y);
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
}

function drawWind(dt) {
    const horizontalDirection = windDirection === 'left' ? -1 : windDirection === 'right' ? 1 : 0;
    const directionX = horizontalDirection || 0.22;
    const directionY = windDirection === 'up' ? -1 : 0;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'screen';

    for (const streak of windStreaks) {
        const velocityX = directionX * streak.speed * dt;
        const velocityY = directionY * streak.speed * dt;
        streak.x += velocityX;
        streak.y += velocityY + Math.sin(streak.x * 0.013) * 0.7;
        if (streak.x < -streak.length) streak.x = canvas.width + streak.length;
        if (streak.x > canvas.width + streak.length) streak.x = -streak.length;
        if (streak.y < -streak.length) streak.y = canvas.height + streak.length;

        if (streak.leaf) {
            ctx.fillStyle = `rgba(196, 235, 150, ${streak.alpha})`;
            ctx.beginPath();
            ctx.ellipse(streak.x, streak.y, 7, 2.5, Math.atan2(velocityY, velocityX), 0, Math.PI * 2);
            ctx.fill();
        } else {
            ctx.strokeStyle = `rgba(226, 249, 246, ${streak.alpha})`;
            ctx.lineWidth = streak.width;
            ctx.beginPath();
            ctx.moveTo(streak.x, streak.y);
            ctx.lineTo(streak.x - directionX * streak.length, streak.y - directionY * streak.length);
            ctx.stroke();
        }
    }
    ctx.restore();
}

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    backgroundClouds = createBackgroundClouds();
    basket.y = canvas.height - 60;
    if (!gameRunning) basket.x = canvas.width / 2 - basket.width / 2;
    if (currentEvent === 'leaves') leafParticles = createLeafParticles();
}

function saveData() {
    localStorage.setItem('appleCoins', coins);
    localStorage.setItem('appleHighScore', highScore);
}

function updateUI() {
    statsDisplay.textContent = `Recorde: ${highScore} | Moedas: ✦ ${coins}`;
    scoreDisplay.textContent = score;
    coinsDisplay.textContent = activeDouble ? `${coins} (2x)` : coins;
    coinsDisplay.classList.toggle('double-active', activeDouble);

    const basketButton = document.getElementById('btnBuyBasket');
    basketButton.textContent = inventory.basket || timerBasket > 0 ? 'Equipado' : 'Comprar';
    basketButton.disabled = inventory.basket || timerBasket > 0 || coins < PRICES.basket;

    const doubleButton = document.getElementById('btnBuyDouble');
    doubleButton.textContent = activeDouble ? 'Equipado' : 'Comprar';
    doubleButton.disabled = activeDouble || coins < PRICES.double;

    const slowmoButton = document.getElementById('btnBuySlowMo');
    slowmoButton.textContent = inventory.slowmo || timerSlowMo > 0 ? 'Equipado' : 'Comprar';
    slowmoButton.disabled = inventory.slowmo || timerSlowMo > 0 || coins < PRICES.slowmo;

    const magnetButton = document.getElementById('btnBuyMagnet');
    magnetButton.textContent = inventory.magnet || magnetTimer > 0 ? 'Equipado' : 'Comprar';
    magnetButton.disabled = inventory.magnet || magnetTimer > 0 || coins < PRICES.magnet;

    const goldenBoostButton = document.getElementById('btnBuyGoldenBoost');
    goldenBoostButton.textContent = inventory.goldenBoost || goldenBoostTimer > 0 ? 'Equipado' : 'Comprar';
    goldenBoostButton.disabled = inventory.goldenBoost || goldenBoostTimer > 0 || coins < PRICES.goldenBoost;

    document.getElementById('btnUseBasket').style.display = inventory.basket ? 'flex' : 'none';
    document.getElementById('btnUseSlowMo').style.display = inventory.slowmo ? 'flex' : 'none';
    document.getElementById('btnUseMagnet').style.display = inventory.magnet ? 'flex' : 'none';
    document.getElementById('btnUseGoldenBoost').style.display = inventory.goldenBoost ? 'flex' : 'none';
    updateEffectStatus();
}

function buyPowerUp(type) {
    const cost = PRICES[type];
    if (!cost || coins < cost) return;

    if (type === 'basket' && !inventory.basket && timerBasket === 0) {
        coins -= cost;
        inventory.basket = true;
    } else if (type === 'double' && !activeDouble) {
        coins -= cost;
        activeDouble = true;
    } else if (type === 'slowmo' && !inventory.slowmo && timerSlowMo === 0) {
        coins -= cost;
        inventory.slowmo = true;
    } else if (type === 'magnet' && !inventory.magnet && magnetTimer === 0) {
        coins -= cost;
        inventory.magnet = true;
    } else if (type === 'goldenBoost' && !inventory.goldenBoost && goldenBoostTimer === 0) {
        coins -= cost;
        inventory.goldenBoost = true;
    } else {
        return;
    }

    saveData();
    saveInventory();
    updateUI();
}

function useBasket() {
    if (!inventory.basket) return;
    basket.width = basketBaseWidth * 1.5;
    timerBasket = 600;
    inventory.basket = false;
    playTone(220, 520, 0.3, 'triangle', 0.09);
    saveInventory();
    updateUI();
}

function useSlowMo() {
    if (!inventory.slowmo) return;
    timerSlowMo = 300;
    inventory.slowmo = false;
    playTone(760, 260, 0.35, 'sine', 0.09);
    saveInventory();
    updateUI();
}

function useMagnet() {
    if (!inventory.magnet) return;
    magnetTimer = 600;
    inventory.magnet = false;
    playTone(260, 760, 0.45, 'triangle', 0.1);
    saveInventory();
    updateUI();
}

function useGoldenBoost() {
    if (!inventory.goldenBoost) return;
    goldenBoostTimer = 600;
    inventory.goldenBoost = false;
    playTone(520, 1040, 0.4, 'sine', 0.09);
    saveInventory();
    updateUI();
}

function toggleMute() {
    isMuted = !isMuted;
    document.getElementById('btnMute').textContent = isMuted ? '🔇' : '🎵';
    if (gameMusic) gameMusic.setMuted(isMuted);
    if (soundContext) {
        masterGain.gain.setTargetAtTime(isMuted ? 0 : 1, soundContext.currentTime, 0.03);
    }
}

function startGameMusic() {
    if (!gameRunning || isPaused || isMuted) return;
    const context = getSoundContext();
    if (!context) {
        console.error('A música da partida requer suporte a Web Audio.');
        return;
    }
    if (!gameMusic) {
        if (typeof window.createLoopingMusic !== 'function') {
            console.error('O sintetizador de música não foi carregado.');
            return;
        }
        gameMusic = window.createLoopingMusic(context, 'ingame');
    }

    const beginPlayback = () => {
        if (gameRunning && !isPaused && !isMuted) gameMusic.play();
    };
    if (context.state === 'running') {
        beginPlayback();
    } else {
        context.resume().then(beginPlayback).catch((error) => {
            if (error.name !== 'NotAllowedError') console.warn('Não foi possível iniciar a música da partida.', error);
        });
    }
}

function pauseGameMusic() {
    if (gameMusic) gameMusic.stop();
}

function startCountdown(callback) {
    let count = 3;
    countdownOverlay.style.display = 'flex';
    countdownOverlay.textContent = count;
    const interval = window.setInterval(() => {
        count--;
        if (count > 0) {
            countdownOverlay.textContent = count;
        } else if (count === 0) {
            countdownOverlay.textContent = 'VAI!';
        } else {
            window.clearInterval(interval);
            countdownOverlay.style.display = 'none';
            callback();
        }
    }, 1000);
}

function togglePause() {
    if (!gameRunning) return;
    if (isPaused) {
        ui.style.display = 'none';
        startCountdown(() => {
            isPaused = false;
            setAmbience(currentEvent);
            startGameMusic();
            update();
        });
        return;
    }

    isPaused = true;
    pauseGameMusic();
    setAmbience('clear');
    ui.style.display = 'flex';
    uiTitle.textContent = 'PAUSADO';
    uiDesc.textContent = 'Respire, prepare seu próximo movimento e volte para a colheita.';
    document.getElementById('menuRunLabel').textContent = 'POMAR EM PAUSA';
    startBtn.innerHTML = '<b>▶</b> CONTINUAR PARTIDA';
    document.getElementById('btnLobby').style.display = 'inline-flex';
    updateUI();
}

function spawnParticles(x, y, type = 'normal') {
    const palette = {
        normal: ['#E74C3C', '#F1C40F'],
        golden: ['#FFF0A1', '#E9A52F', '#FFFFFF'],
        magnet: ['#D6FBFF', '#58D2E4', '#B4A7FF'],
        clear: ['#FFE9A8', '#F67E69', '#FFFFFF', '#8CE6A1']
    };
    const colors = palette[type] || palette.normal;
    const count = type === 'clear' ? 42 : type === 'golden' ? 22 : 14;
    for (let i = 0; i < count; i++) {
        particles.push({
            x,
            y,
            vx: (Math.random() - 0.5) * (type === 'clear' ? 15 : 10),
            vy: (Math.random() - 1) * (type === 'clear' ? 11 : 8),
            life: type === 'clear' ? 1.4 : 1,
            color: colors[randomBetween(0, colors.length - 1)],
            size: type === 'clear' ? randomBetween(3, 7) : randomBetween(2, 5)
        });
    }
}

function drawBasket() {
    ctx.save();
    const sprite = basketSprites[basketSkin] || basketSprites.woven;
    const basketStrength = getAbilityStrength(timerBasket);
    ctx.fillStyle = timerBasket > 0 ? '#F1C40F' : basket.color;
    ctx.shadowColor = basketStrength > 0
        ? `rgba(255, 231, 108, ${basketStrength})`
        : basketSkin === 'golden' ? '#F1C34E' : '#E68139';
    ctx.shadowBlur = 6 + 14 * basketStrength;
    const currentHeight = basket.height + basketBounce;
    const currentY = basket.y - basketBounce / 2;
    if (sprite && sprite.complete && sprite.naturalWidth > 0) {
        const drawWidth = basket.width + 20;
        const drawHeight = drawWidth * sprite.naturalHeight / sprite.naturalWidth;
        const drawBottom = currentY + currentHeight + 12;
        ctx.drawImage(sprite, basket.x - 10, drawBottom - drawHeight, drawWidth, drawHeight);
    } else {
        ctx.beginPath();
        ctx.roundRect(basket.x, currentY, basket.width, currentHeight, 10);
        ctx.fill();
    }
    ctx.restore();
}

function drawApple(apple) {
    const colors = {
        normal: '#E74C3C',
        golden: '#F0BD42',
        magnet: '#56B8CC',
        clear: '#D9815B'
    };
    const trailColors = {
        normal: 'rgba(231, 76, 60, 0.3)',
        golden: 'rgba(255, 215, 91, 0.38)',
        magnet: 'rgba(104, 221, 239, 0.38)',
        clear: 'rgba(249, 156, 113, 0.38)'
    };
    ctx.fillStyle = trailColors[apple.type];
    for (let i = 0; i < apple.history.length; i++) {
        const position = apple.history[i];
        const trailRadius = apple.radius * (i / apple.history.length);
        ctx.beginPath();
        ctx.arc(position.x, position.y, trailRadius, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.save();
    ctx.shadowColor = colors[apple.type];
    ctx.shadowBlur = apple.type === 'normal' ? 5 : 14;
    const sprite = appleSprites[apple.type];
    const imageSize = apple.radius * 2.8;
    if (sprite && sprite.complete && sprite.naturalWidth > 0) {
        ctx.drawImage(sprite, apple.x - imageSize / 2, apple.y - imageSize / 2, imageSize, imageSize);
    } else {
        ctx.fillStyle = colors[apple.type];
        ctx.beginPath();
        ctx.moveTo(apple.x, apple.y - apple.radius * 0.45);
        ctx.bezierCurveTo(
            apple.x - apple.radius * 0.65, apple.y - apple.radius * 1.15,
            apple.x - apple.radius * 1.35, apple.y - apple.radius * 0.65,
            apple.x - apple.radius * 1.2, apple.y + apple.radius * 0.12
        );
        ctx.bezierCurveTo(
            apple.x - apple.radius, apple.y + apple.radius,
            apple.x - apple.radius * 0.25, apple.y + apple.radius * 1.12,
            apple.x, apple.y + apple.radius * 0.72
        );
        ctx.bezierCurveTo(
            apple.x + apple.radius * 0.25, apple.y + apple.radius * 1.12,
            apple.x + apple.radius, apple.y + apple.radius,
            apple.x + apple.radius * 1.2, apple.y + apple.radius * 0.12
        );
        ctx.bezierCurveTo(
            apple.x + apple.radius * 1.35, apple.y - apple.radius * 0.65,
            apple.x + apple.radius * 0.65, apple.y - apple.radius * 1.15,
            apple.x, apple.y - apple.radius * 0.45
        );
        ctx.fill();
    }
    ctx.restore();
}

function makeApple(x, y, type, pair) {
    return { x, y, radius: 18, history: [], type, pair, vx: 0 };
}

function spawnApple() {
    const radius = 18;
    const availableWidth = Math.max(radius * 2, canvas.width - radius * 4);
    const x = Math.random() * availableWidth + radius * 2;

    const rarity = Math.random();
    const goldenThreshold = 0.127 + (0.42 - 0.127) * getAbilityStrength(goldenBoostTimer);
    const type = rarity < 0.012
        ? 'clear'
        : rarity < 0.047
            ? 'magnet'
            : rarity < goldenThreshold
                ? 'golden'
                : 'normal';
    if (type === 'normal') {
        apples.push(makeApple(x, -radius, type, null));
        return;
    }

    const pair = { remaining: 2, caught: 0 };
    const pairSpacing = radius * 3;
    const pairLeftX = Math.random() * Math.max(0, canvas.width - radius * 2 - pairSpacing) + radius;
    const specialX = pairLeftX;
    const goldenX = pairLeftX + pairSpacing;
    apples.push(makeApple(specialX, -radius, type, pair));
    apples.push(makeApple(goldenX, -radius, 'golden', pair));
}

function spawnRainbowPair() {
    const radius = 18;
    const spacing = radius * 3;
    const maxLeftX = Math.max(0, canvas.width - radius * 2 - spacing);
    const leftX = radius + Math.random() * maxLeftX;
    const pair = { remaining: 2, caught: 0 };
    apples.push(makeApple(leftX, -radius, 'normal', pair));
    apples.push(makeApple(leftX + spacing, -radius, 'golden', pair));
}

function resolveApplePair(apple, caught) {
    if (!apple.pair) return;
    if (caught) apple.pair.caught++;
    apple.pair.remaining--;
    if (apple.pair.remaining === 0 && apple.pair.caught > 0) {
        showToast(apple.pair.caught === 2 ? 'Dupla completa!' : 'Dupla salva!');
    }
}

function collectApple(apple) {
    playAppleCue(apple.type);
    basketBounce = 15;
    spawnParticles(apple.x, basket.y, apple.type);
    score++;

    const coinReward = apple.type === 'golden' ? 10 : apple.type === 'clear' ? 5 : 1;
    coins += coinReward * (activeDouble ? 2 : 1);
    resolveApplePair(apple, true);

    if (apple.type === 'magnet') {
        magnetTimer = 600;
        showToast('Ímã ativo por 10 segundos!');
    } else if (apple.type === 'clear') {
        apples.length = 0;
        showToast('Maçã limpa-campo! Pomar limpo.');
    } else if (apple.type === 'golden') {
        showToast(`+${coinReward * (activeDouble ? 2 : 1)} moedas!`);
    }

    updateUI();
    if (score % 10 === 0) {
        appleSpeed += 0.5;
        if (appleSpawnRate > 20) appleSpawnRate -= 5;
    }
}

function missApple(apple) {
    if (!apple.pair) {
        gameOver();
        return;
    }

    resolveApplePair(apple, false);
    if (apple.pair.remaining === 0 && apple.pair.caught === 0) {
        gameOver();
    }
}

function update(timestamp = performance.now()) {
    if (!gameRunning || isPaused) return;
    const dt = lastFrameTime
        ? Math.min((timestamp - lastFrameTime) / 16.67, 2)
        : 1;
    lastFrameTime = timestamp;
    updateWeather(dt);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawWeatherBackground(dt);
    ctx.fillStyle = '#2ECC71';
    ctx.fillRect(0, canvas.height - 30, canvas.width, 30);

    if (timerBasket > 0) {
        timerBasket = Math.max(0, timerBasket - dt);
        if (timerBasket === 0) {
            basket.width = basketBaseWidth;
            updateUI();
        }
    }
    basket.width = basketBaseWidth * (1 + 0.5 * getAbilityStrength(timerBasket));

    if (timerSlowMo > 0) {
        timerSlowMo = Math.max(0, timerSlowMo - dt);
        if (timerSlowMo === 0) updateUI();
    }
    const slowMotionStrength = getAbilityStrength(timerSlowMo);
    const speedMultiplier = 1 - 0.6 * slowMotionStrength;
    updateEffectStatus();

    if (basketBounce > 0) {
        basketBounce *= Math.pow(0.8, dt);
        if (basketBounce < 0.5) basketBounce = 0;
    }
    drawBasket();

    const currentSpawnRate = appleSpawnRate * (1 + slowMotionStrength);
    appleSpawnTimer += dt;
    if (appleSpawnTimer > currentSpawnRate) {
        if (currentEvent === 'rainbow' && Math.random() < 0.32) {
            spawnRainbowPair();
        } else {
            spawnApple();
        }
        appleSpawnTimer = 0;
    }

    for (let i = 0; i < apples.length; i++) {
        const apple = apples[i];
        if (currentEvent === 'wind') {
            const gust = 0.7 + Math.abs(Math.sin(eventTimer * 0.035)) * 1.1;
            if (windDirection === 'left') apple.vx -= 0.2 * gust * dt;
            if (windDirection === 'right') apple.vx += 0.2 * gust * dt;
        }
        if (currentEvent === 'leaves') {
            apple.vx += Math.sin(eventTimer * 0.035 + apple.y * 0.018) * 0.12 * dt;
        }
        if (magnetTimer > 0) {
            const basketCenter = basket.x + basket.width / 2;
            apple.vx += (basketCenter - apple.x) * 0.00055 * getAbilityStrength(magnetTimer) * dt;
        }
        apple.vx *= Math.pow(0.985, dt);
        apple.vx = Math.max(-8.5, Math.min(8.5, apple.vx));
        apple.x = Math.max(apple.radius, Math.min(canvas.width - apple.radius, apple.x + apple.vx * dt));

        let weatherSpeed = 1;
        if (currentEvent === 'rain') weatherSpeed = 1.32;
        if (currentEvent === 'wind' && windDirection === 'up') weatherSpeed = 0.35;
        apple.y += appleSpeed * speedMultiplier * weatherSpeed * dt;
        apple.history.push({ x: apple.x, y: apple.y });
        if (apple.history.length > 6) apple.history.shift();
        drawApple(apple);

        if (apple.y + apple.radius > basket.y &&
            apple.y - apple.radius < basket.y + basket.height &&
            apple.x + apple.radius > basket.x &&
            apple.x - apple.radius < basket.x + basket.width) {
            collectApple(apple);
            apples.splice(i, 1);
            i--;
            continue;
        }

        if (apple.y - apple.radius > canvas.height) {
            missApple(apple);
            apples.splice(i, 1);
            i--;
            if (!gameRunning) break;
            continue;
        }
    }

    for (let i = 0; i < particles.length; i++) {
        const particle = particles[i];
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.vy += 0.3 * dt;
        particle.life -= 0.04 * dt;
        if (particle.life <= 0) {
            particles.splice(i, 1);
            i--;
            continue;
        }

        ctx.fillStyle = particle.color;
        ctx.globalAlpha = Math.min(1, particle.life);
        ctx.shadowColor = particle.color;
        ctx.shadowBlur = particle.size * 2;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    drawWeather(dt);

    if (gameRunning) animationId = requestAnimationFrame(update);
}

function gameOver() {
    if (!gameRunning || deathInProgress) return;
    deathInProgress = true;
    playDeathCue();
    gameRunning = false;
    isPaused = false;
    cancelAnimationFrame(animationId);
    pauseGameMusic();
    if (score > highScore) highScore = score;

    inventory = { basket: false, double: false, slowmo: false, magnet: false, goldenBoost: false };
    activeDouble = false;
    timerBasket = 0;
    timerSlowMo = 0;
    magnetTimer = 0;
    goldenBoostTimer = 0;
    basket.width = basketBaseWidth;
    basketBounce = 0;
    particles = [];
    currentEvent = 'clear';
    eventTimer = 0;
    transitioningEvent = 'clear';
    weatherTransition = 1;
    nextEventTimer = randomBetween(720, 1080);
    windStreaks = [];
    leafParticles = [];
    setWeatherClasses('clear');
    setAmbience('clear');
    blindnessOverlay.classList.remove('blind');
    weatherFlash.classList.remove('flash');
    saveData();
    lastScore = score;
    localStorage.setItem('appleLastRunScore', lastScore);
    saveInventory();
    saveBasketCollection();
    const state = encodeURIComponent(JSON.stringify({
        coins,
        highScore,
        lastScore,
        inventory,
        basketSkin,
        unlockedBasketSkins
    }));
    window.setTimeout(() => window.location.replace(`index.html?state=${state}`), 360);
}

function startGame() {
    score = 0;
    appleSpeed = 5;
    appleSpawnRate = 60;
    appleSpawnTimer = 0;
    apples = [];
    particles = [];
    basket.width = basketBaseWidth;
    basket.x = canvas.width / 2 - basket.width / 2;
    basket.y = canvas.height - 60;
    timerBasket = 0;
    timerSlowMo = 0;
    magnetTimer = 0;
    goldenBoostTimer = 0;
    isPaused = false;
    gameRunning = true;
    currentEvent = 'clear';
    eventTimer = 0;
    transitioningEvent = 'clear';
    weatherTransition = 1;
    nextEventTimer = randomBetween(540, 840);
    windStreaks = [];
    leafParticles = [];
    lightningBolt = [];
    lightningBoltTimer = 0;
    deathInProgress = false;
    setWeatherClasses('clear');
    lastFrameTime = performance.now();
    eventToast.classList.remove('visible');
    blindnessOverlay.classList.remove('blind');
    weatherFlash.classList.remove('flash');
    ui.style.display = 'none';
    startBtn.innerHTML = '<b>▶</b> CONTINUAR PARTIDA';
    document.getElementById('btnLobby').style.display = 'none';
    updateUI();
    updateWeatherUI();
    startGameMusic();
    update();
}

function moveBasket(clientX) {
    let position = clientX - basket.width / 2;
    if (position < 0) position = 0;
    if (position + basket.width > canvas.width) position = canvas.width - basket.width;
    basket.x = position;
}

startBtn.addEventListener('click', () => {
    if (isPaused) togglePause();
    else startGame();
});
document.getElementById('btnLobby').addEventListener('click', () => {
    saveData();
    saveInventory();
    saveBasketCollection();
    const state = encodeURIComponent(JSON.stringify({
        coins,
        highScore,
        lastScore,
        inventory,
        basketSkin,
        unlockedBasketSkins
    }));
    window.location.replace(`index.html?state=${state}`);
});
document.getElementById('btnPause').addEventListener('click', togglePause);
document.getElementById('btnMute').addEventListener('click', toggleMute);
document.getElementById('btnUseBasket').addEventListener('click', useBasket);
document.getElementById('btnUseSlowMo').addEventListener('click', useSlowMo);
document.getElementById('btnUseMagnet').addEventListener('click', useMagnet);
document.getElementById('btnUseGoldenBoost').addEventListener('click', useGoldenBoost);
document.getElementById('btnBuyBasket').addEventListener('click', () => buyPowerUp('basket'));
document.getElementById('btnBuyDouble').addEventListener('click', () => buyPowerUp('double'));
document.getElementById('btnBuySlowMo').addEventListener('click', () => buyPowerUp('slowmo'));
document.getElementById('btnBuyMagnet').addEventListener('click', () => buyPowerUp('magnet'));
document.getElementById('btnBuyGoldenBoost').addEventListener('click', () => buyPowerUp('goldenBoost'));
function activateGameAudio() {
    resumeSoundContext();
    startGameMusic();
}

document.body.addEventListener('pointerdown', activateGameAudio);
document.body.addEventListener('keydown', activateGameAudio);
document.body.addEventListener('keydown', (event) => {
    if (!gameRunning || isPaused || event.repeat) return;
    if (event.code === 'KeyQ') useBasket();
    if (event.code === 'KeyE') useSlowMo();
    if (event.code === 'KeyR') useMagnet();
    if (event.code === 'KeyF') useGoldenBoost();
});

canvas.addEventListener('touchmove', (event) => {
    event.preventDefault();
    if (event.touches.length > 0) moveBasket(event.touches[0].clientX);
}, { passive: false });
canvas.addEventListener('mousemove', (event) => moveBasket(event.clientX));
window.addEventListener('resize', resizeCanvas);

rainTiles = Array.from({ length: 2 }, createRainTile).filter(Boolean);
resizeCanvas();
updateUI();
startGame();
