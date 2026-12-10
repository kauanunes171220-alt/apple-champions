const PRICES = { basket: 100, double: 250, slowmo: 75, magnet: 175, goldenBoost: 220 };
const inventoryKey = 'appleInventory';
const basketSkinKey = 'appleBasketSkin';
const unlockedBasketSkinsKey = 'appleUnlockedBasketSkins';
const BASKET_SKINS = {
    woven: { src: 'assets/basket.svg', price: 0 },
    golden: { src: 'assets/basket-golden.svg', price: 150 },
    jade: { src: 'assets/basket-jade.svg', price: 300 }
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

function saveInventory(inventory) {
    localStorage.setItem(inventoryKey, JSON.stringify(inventory));
}

function saveBasketCollection() {
    localStorage.setItem(basketSkinKey, basketSkin);
    localStorage.setItem(unlockedBasketSkinsKey, JSON.stringify(unlockedBasketSkins));
}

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
    saveInventory(inventory);
    saveBasketCollection();
    window.history.replaceState(null, '', window.location.href.split('?')[0]);
}

const startBtn = document.getElementById('startBtn');

function updateShop() {
    document.getElementById('coinsBalance').textContent = coins;
    document.getElementById('shopCoins').textContent = coins;
    document.getElementById('bestScore').textContent = highScore;

    const basketButton = document.getElementById('btnBuyBasket');
    basketButton.textContent = inventory.basket ? 'EQUIPADO' : 'EQUIPAR';
    basketButton.disabled = inventory.basket || coins < PRICES.basket;

    const doubleButton = document.getElementById('btnBuyDouble');
    doubleButton.textContent = inventory.double ? 'EQUIPADO' : 'EQUIPAR';
    doubleButton.disabled = inventory.double || coins < PRICES.double;

    const slowmoButton = document.getElementById('btnBuySlowMo');
    slowmoButton.textContent = inventory.slowmo ? 'EQUIPADO' : 'EQUIPAR';
    slowmoButton.disabled = inventory.slowmo || coins < PRICES.slowmo;

    document.querySelectorAll('[data-buy-basket-skin]').forEach((button) => {
        const skin = button.dataset.buyBasketSkin;
        const selected = basketSkin === skin;
        const unlocked = unlockedBasketSkins.includes(skin);
        button.textContent = selected ? 'EQUIPADA' : unlocked ? 'EQUIPAR' : 'COMPRAR';
        button.disabled = selected || (!unlocked && coins < BASKET_SKINS[skin].price);
    });

    const basketLabels = { woven: 'CESTA DE PALHA', golden: 'CESTA DOURADA', jade: 'CESTA JADE' };
    document.getElementById('basketPreview').src = BASKET_SKINS[basketSkin].src;
    document.getElementById('basketPreview').alt = `${basketLabels[basketSkin]} equipada`;
    document.getElementById('basketSkinLabel').textContent = basketLabels[basketSkin];
}

function buyPowerUp(type) {
    const cost = PRICES[type];
    if (!cost || coins < cost || inventory[type]) return;

    coins -= cost;
    inventory[type] = true;
    localStorage.setItem('appleCoins', coins);
    saveInventory(inventory);
    updateShop();
}

function buyBasketSkin(skin) {
    const item = BASKET_SKINS[skin];
    if (!item) return;

    if (!unlockedBasketSkins.includes(skin)) {
        if (coins < item.price) return;
        coins -= item.price;
        unlockedBasketSkins.push(skin);
    }

    basketSkin = skin;
    localStorage.setItem('appleCoins', coins);
    saveBasketCollection();
    updateShop();
}

document.getElementById('btnBuyBasket').addEventListener('click', () => buyPowerUp('basket'));
document.getElementById('btnBuyDouble').addEventListener('click', () => buyPowerUp('double'));
document.getElementById('btnBuySlowMo').addEventListener('click', () => buyPowerUp('slowmo'));
document.querySelectorAll('[data-buy-basket-skin]').forEach((button) => {
    button.addEventListener('click', () => buyBasketSkin(button.dataset.buyBasketSkin));
});
startBtn.addEventListener('click', () => {
    saveInventory(inventory);
    saveBasketCollection();
    const state = encodeURIComponent(JSON.stringify({
        coins,
        highScore,
        lastScore,
        inventory,
        basketSkin,
        unlockedBasketSkins
    }));
    window.location.href = `ingame.html?state=${state}`;
});

if (lastScore === null) {
    document.getElementById('lastRunLabel').textContent = 'SUA PRIMEIRA PARTIDA';
    document.getElementById('lastRunScore').textContent = 'PRONTO PARA JOGAR';
} else {
    document.getElementById('lastRunLabel').textContent = 'ÚLTIMA COLHEITA';
    document.getElementById('lastRunScore').textContent = `${lastScore} ${lastScore === 1 ? 'MAÇÃ' : 'MAÇÃS'}`;
}

const MusicAudioContext = window.AudioContext || window.webkitAudioContext;
const lobbyAudioContext = MusicAudioContext ? new MusicAudioContext() : null;
const lobbyMusic = lobbyAudioContext && window.createLoopingMusic(lobbyAudioContext, 'lobby');
let lobbyMusicStarted = false;
function startLobbyMusic() {
    if (lobbyMusicStarted) return;
    const warning = document.getElementById('musicWarning');
    if (!lobbyAudioContext || !lobbyMusic) {
        warning.textContent = 'ÁUDIO INDISPONÍVEL NESTE NAVEGADOR';
        console.error('A música do lobby requer suporte a Web Audio.');
        return;
    }

    const beginPlayback = () => {
        if (lobbyMusicStarted) return;
        lobbyMusic.play();
        lobbyMusicStarted = true;
        warning.style.display = 'none';
    };

    if (lobbyAudioContext.state === 'running') {
        beginPlayback();
    } else {
        lobbyAudioContext.resume().then(beginPlayback).catch((error) => {
            warning.textContent = error.name === 'NotAllowedError'
                ? 'TOQUE PARA ATIVAR A MÚSICA'
                : 'NÃO FOI POSSÍVEL INICIAR A MÚSICA';
            if (error.name !== 'NotAllowedError') console.error('Não foi possível iniciar a música do lobby.', error);
        });
    }
}

startLobbyMusic();
document.body.addEventListener('pointerdown', startLobbyMusic, { once: true });
document.body.addEventListener('keydown', startLobbyMusic, { once: true });

updateShop();
