# Velocity Run

Endless racer synthwave dalam 3D sungguhan (Three.js): selap-selip trafik, kombo near-miss, nitro. Bagian dari Rhadzor Arcade. README.md berisi kontrol dan peta berkas yang lebih rinci.

## Stack
- `index.html` (HUD, overlay, CSS, import map) + modul ES di `src/` + Three.js 0.170 yang divendor di `vendor/`.
- Dua cara jalan dengan kode yang sama: statis (import map memetakan `three` ke `vendor/three.module.js`) atau Vite (`npm run dev`, `npm run build` ke `dist/`).
- Font Google: Outfit + JetBrains Mono (HUD, kartu akhir), Orbitron (judul, dasbor, tombol), Exo 2 miring (kalimat layar judul).
- Bahasa di `src/i18n.js` (`I18N`, `data-key`), pilihan di localStorage `rhadzor-lang`. Simpanan: `vr_best` (jarak), `vr_bestscore`, `vr_bestlevel`, `vr_car`, `vr_muted`, `vr_quality`.

## Cara jalan & deploy
- Lokal: **wajib lewat server** (modul ES tidak jalan dari `file://`): `python -m http.server 8950` atau `npm run serve`, buka `http://localhost:8950/`.
- Deploy: repo `mstulus-droid/Velocity-Run`, Cloudflare Pages git-connected ke velocity-run.rhadzor.id. **Cloudflare menyajikan folder repo apa adanya, bukan `dist/`** (commit 65ea183), jadi `index.html`, `src/`, `vendor/`, dan `og.jpg` di akar harus tetap utuh dan konsisten.
- Uji: `npm run test:e2e` (butuh Chrome, server di 8950) memakai hook `window.__vr` (`G`, `ST`, `newGame`, `world`, `renderer`, `track`).

## Struktur
- `src/main.js` boot, loop, pemilihan kualitas (turun otomatis kalau < ~38 fps).
- `src/game.js` aturan dan mesin keadaan `ST = MENU 0, COUNT 1, PLAY 2, CRASH 3, OVER 4, PAUSE 5`; `newGame`, `toMenu`, `endGame`, `crash`.
- `src/drive.js` fisika mobil pemain (gigi, rem, cengkeraman, drift); `world.js` hanya memvisualkannya lewat pegas suspensi. Tersenggol saat sudah sejajar = `sideswipe` (kehilangan laju dan kombo), menabrak dari belakang = `crash`.
- `src/levels.js` semua angka kesulitan (`difficulty(level, progres)`), panjang level, 6 zona warna (ganti tiap 2 level). Sesudah mengubahnya jalankan `node tests/e2e/balance.mjs` (bot tiga tingkat): "road closed" harus 0.
- `src/cars.js` garasi: 10 mobil, level pembukanya, warna, dan jenis mesin. `id` sama dengan nama berkas `assets/cars/<id>.bin` (model) dan `assets/audio/<id>.mp3` (mesin). V10 tidak punya `.bin`: itu mobil bawaan di `vehicles.js`, sekaligus cadangan kalau model gagal dimuat.
- `src/audio.js` memutar rekaman, **tanpa suara sintetis** (permintaan pemilik 23 Des 2026: "suaranya jelek, khas buatan claude"). Tiap mesin terdiri dari beberapa putaran rekaman pada rpm yang diketahui (`src/sounds.js`), disetel ke rpm sekarang lalu disilangkan. W12 hanya punya satu putaran.
- `src/input.js` keyboard (panah/WASD, Shift/↑ nitro, ↓ rem, rem + belok = drift, Space/Enter mulai, P jeda, M bisu) dan sentuh (seret kanvas `#fx` untuk belok, `#btnNitro` dan `#btnBrake` ditahan).
- `src/render/atmos.js` memegang `pal`, palet zona yang sedang tampil; warna dunia dibaca dari situ, bukan dari `COL`.
- `src/render/*` dunia 3D; `src/fx.js` kanvas 2D di atasnya untuk percikan, pop, dan hitung mundur.

## Jebakan
- Layar hitam sesudah rilis = browser mencampur modul lama dan baru (23 Des 2026: Cloudflare menyuruh browser menyimpan JS 4 jam). Dicegah `_headers`: `no-store` untuk `/src`, `private, no-cache` untuk `/assets`. `no-cache` saja ditimpa Cloudflare jadi 4 jam. Sesudah mengubahnya, cek `curl -I` pada `src/game.js`: tidak boleh `max-age=14400`. `?v=2` di import map hanya melewati salinan lama dari sebelum itu.
- Menambah suara atau model: catat pembuat, lisensi, dan tautannya di `assets/CREDITS.txt`. Itu syarat CC BY, dan tautan KREDIT di layar judul membukanya. Nama mobil sengaja karangan; jangan pakai merek asli.
- Format `.bin` dijelaskan di atas `loadCar` (`vehicles.js`). Grup material bodi: 0 cat, 1 trim dan kaca, 2 lampu belakang, 3 lampu depan; `world.js` menukar nomor 2 saat mengerem.
- `keepRoadOpen()` di `game.js` menjamin selalu ada celah; jangan memunculkan mobil tanpa lewat `placeCar`.
- `playthrough.mjs` bisa gagal "barely moved" di laptop ini karena memakai SwiftShader (versi lama juga begitu); jalankan dengan `--use-angle=d3d11` untuk memastikan.
- Potret headless butuh WebGL: pakai `periksa-tampilan ... --gpu`. Tanpa GPU, SwiftShader lambat dan hitung mundur 3 detik berjalan dalam waktu game yang melar; uji memendekkannya lewat `window.__vr.G.countT = 0.01`.
- Saat menu, loop tetap menggerakkan dunia (attract mode), jadi potret menu selalu "berubah" antar frame.
- Kualitas grafis tersimpan di `vr_quality`; uji yang mengubahnya harus menghapusnya lagi.
- Layar judul (`#menu`) tersusun `.vr-top` (kredit, judul krom miring, kalimat) dan `.console` di bawah (jarum `.dial`, lampu start `.lights`, `#btnPlay` miring, legenda tombol). Kaca buram menu sengaja tipis supaya jalan 3D terlihat.
- Judul memakai `transform: skewX(-11deg)` pada `h1.title`; `#btnPlay` juga miring dan teksnya diluruskan lewat `.un`. `.badge` masih dipakai overlay jeda.
- `.overlay:not(.on) *` wajib `pointer-events:none`: tombol overlay yang transparan dulu menangkap ketukan.
- `.backlink` (z-index 31, di atas overlay) hanya tampil saat `#menu.on`. Di HP mendatar kartu TABRAKAN lebih tinggi dari layar, tombol LAGI/MENU-nya jatuh tepat di bawah tautan itu; di 390 tautan menimpa bilah KM/H.
- `.gauge .odo#menuBest` diisi `game.js` dengan teks "N pts · N m"; jangan mengganti id-nya.
