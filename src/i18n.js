// Two-language UI copy.

export const I18N = {
  id: {
    badge: 'RHADZOR ARCADE',
    tagline: 'Selap-selip di trafik 300+ km/j. Rangkai kombo near-miss, <br>isi nitro, dan tahan gas selama nyawamu kuat.',
    best: 'TERBAIK', play: 'TANCAP GAS', dist: 'JARAK', coins: 'KOIN', score: 'SKOR',
    steer: 'BELOK', steer2: 'HP: GESER', nitroK: 'NITRO', brake: 'REM',
    paused: 'JEDA', resume: 'LANJUT', backMenu: 'MENU', crashed: 'TABRAKAN!',
    newBest: '★ REKOR BARU ★', retry: 'LAGI', nearmiss: 'NEAR MISS',
    maxCombo: 'COMBO MAKS', topSpeed: 'TOP SPEED', graphics: 'GRAFIS',
    level: 'LEVEL', paint: 'WARNA MOBIL', wrongWay: 'LAWAN ARAH', tight: 'TIPIS!', recordPass: 'REKOR LEWAT', record: 'REKOR', driftTip: 'REM + BELOK = DRIFT',
    toNext: '{m} m lagi ke level {l}', newPaint: 'Warna mobil baru terbuka',
    lvSignal: 'Mobil mulai pindah jalur. Lihat seinnya.', lvTruck: 'Truk mulai banyak.',
    lvConvoy: 'Ada yang jalan beriringan. Cari celahnya.', lvOncoming: 'Awas, ada yang lawan arah di jalur kanan!',
    lvReckless: 'Sein makin mendadak.', lvAnyLane: 'Lawan arah bisa muncul di semua jalur!',
  },
  en: {
    badge: 'RHADZOR ARCADE',
    tagline: 'Weave through 300+ km/h traffic. Chain near-miss combos, <br>charge your nitro, and hold the throttle.',
    best: 'BEST', play: 'FLOOR IT', dist: 'DISTANCE', coins: 'COINS', score: 'SCORE',
    steer: 'STEER', steer2: 'TOUCH: DRAG', nitroK: 'NITRO', brake: 'BRAKE',
    paused: 'PAUSED', resume: 'RESUME', backMenu: 'MENU', crashed: 'CRASHED!',
    newBest: '★ NEW BEST ★', retry: 'RETRY', nearmiss: 'NEAR MISS',
    maxCombo: 'MAX COMBO', topSpeed: 'TOP SPEED', graphics: 'GRAPHICS',
    level: 'LEVEL', paint: 'CAR COLOUR', wrongWay: 'WRONG WAY', tight: 'SO CLOSE!', recordPass: 'RECORD BEATEN', record: 'RECORD', driftTip: 'BRAKE + STEER = DRIFT',
    toNext: '{m} m to level {l}', newPaint: 'New car colour unlocked',
    lvSignal: 'Cars start changing lanes. Watch the blinkers.', lvTruck: 'More trucks from here on.',
    lvConvoy: 'Some drive side by side. Find the gap.', lvOncoming: 'Wrong-way drivers in the right lane!',
    lvReckless: 'Blinkers come later now.', lvAnyLane: 'Wrong-way drivers in any lane!',
  },
};

export const $ = (id) => document.getElementById(id);

export let LANG = localStorage.getItem('rhadzor-lang') || 'id';

export const t = (key) => I18N[LANG][key];

export function applyLang() {
  document.querySelectorAll('[data-key]').forEach((el) => {
    const k = el.getAttribute('data-key');
    if (I18N[LANG][k] !== undefined) el.innerHTML = I18N[LANG][k];
  });
  $('langId').classList.toggle('on', LANG === 'id');
  $('langEn').classList.toggle('on', LANG === 'en');
  document.documentElement.lang = LANG;
}

export function setLang(l) {
  LANG = l;
  localStorage.setItem('rhadzor-lang', l);
  applyLang();
}
