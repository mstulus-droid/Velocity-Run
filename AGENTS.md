# Velocity Run

Balapan jalanan malam dalam 3D sungguhan (Three.js): lawan 5 pembalap sampai garis finis, naik level, beli mobil dan suku cadang. **Murni balapan, tanpa cerita** (keputusan pemilik 24 Des 2026: "jangan jantung, ini murni balapan aja"). Bagian dari Rhadzor Arcade. README.md berisi kontrol dan peta berkas yang lebih rinci.

## Stack
- `index.html` (HUD, overlay, CSS, import map) + modul ES di `src/` + Three.js 0.170 yang divendor di `vendor/`.
- Dua cara jalan dengan kode yang sama: statis (import map memetakan `three` ke `vendor/three.module.js`) atau Vite (`npm run dev`, `npm run build` ke `dist/`).
- Font Google: Outfit + JetBrains Mono (HUD, kartu akhir), Orbitron (judul, dasbor, tombol), Exo 2 miring (kalimat layar judul).
- Bahasa di `src/i18n.js` (`I18N`, `data-key`), pilihan di localStorage `rhadzor-lang`. Simpanan: `vr_bestlevel` (level tertinggi yang terbuka), `vr_car`, `vr_muted`, `vr_music`, `vr_quality`, dan `vr_save` (uang, mobil yang dibeli, suku cadang, tampilan, waktu terbaik, pekerjaan; lihat `src/save.js`). `vr_car` berisi `id` mobil; angka dari versi lama masih dibaca (`chosenCar`).

## Cara jalan & deploy
- Lokal: **wajib lewat server** (modul ES tidak jalan dari `file://`): `npm run serve`, buka `http://localhost:8950/`.
- Deploy: repo `mstulus-droid/Velocity-Run`, Cloudflare Pages git-connected ke velocity-run.rhadzor.id. **Cloudflare menyajikan folder repo apa adanya, bukan `dist/`** (commit 65ea183), jadi `index.html`, `src/`, `vendor/`, dan `og.jpg` di akar harus tetap utuh dan konsisten. `functions/` ikut terbit sebagai server papan harian; setelannya hanya di `wrangler.toml` (dasbor diabaikan), database D1 `velocity-run`. Tabel baru: berkas baru di `migrations/`, lalu `npx wrangler d1 migrations apply velocity-run --remote` **sebelum** push.
- Uji: `npm run test:e2e` (butuh Chrome, server di 8950) memakai hook `window.__vr` (`G`, `ST`, `newGame`, `world`, `renderer`, `track`, `save`, `cars`). Aturan tiap jenis balapan: `node tests/e2e/races.mjs`. Papan harian hanya diuji di server lokal (`daily-api.mjs`, `daily-race.mjs`, cara di README), jangan ke yang tayang.

## Struktur
- `src/main.js` boot, loop, pemilihan kualitas (turun otomatis kalau < ~38 fps, hanya dengan cara yang tidak menyusun ulang shader: ke `rendah` di tengah balapan membekukan layar 8 detik).
- `src/game.js` aturan dan mesin keadaan `ST = MENU 0, COUNT 1, PLAY 2, CRASH 3, OVER 4, PAUSE 5, ARRIVE 6`. Satu level = satu balapan. `finish()` di garis finis, `result()` menghitung uang; finis `PODIUM` (3) besar membuka level berikutnya. **Tabrakan tidak mengakhiri balapan**, cuma makan waktu.
- `src/races.js` jenis balapan per level (`raceOf`): biasa, gugur (`KO_FIRST`, `KO_EVERY`), kejar waktu (`CHECKPOINT`, `legTime`), duel bertaruh uang; bos tiap level genap (`BOSSES`), mobilnya jadi milik pemain sekali saja. Aturannya dijalankan `rules()` di `game.js`.
- **Jalan tiap level tetap** (biji acak per level), supaya bayangan dan waktu terbaik sebanding. Mengubah `track.js` membuat rekaman lama tidak cocok. `save.best` menggantikan `save.times` (dibiarkan, dulu jalannya acak).
- `src/ghost.js` rekaman terbaik tiap 0,1 detik; dipakai juga oleh server harian untuk menilai kewajaran.
- Balapan harian: `src/dayboard.js` (panel), `src/daily.js` (dipakai halaman dan server), `functions/api/daily.js`. Server memeriksa lama balapan menurut jamnya sendiri, laju, dan lompatan laju (`FASTEST`, `STEP`, `JUMP`). **Mempercepat mobil, nitro, atau jalan pintas = periksa lagi ketiga angka itu**, kalau tidak pemain jujur ditolak. Kecurangan yang teliti tetap bisa lolos karena balapannya berjalan di perangkat pemain.
- Jalan pintas (`track.cuts`, jarak dihitung ×1,3), pekerjaan jalan (`track.works`), dan hujan di tengah balapan (`G.storm`) tidak boleh ada di garis finis atau terowongan; diuji untuk level 2-40.
- `src/rivals.js` lima lawan. `dist` dihitung dari tempat start pemain, jadi bisa dibandingkan langsung dengan `G.distM`. Lawan yang terlalu jauh di depan sedikit melambat, yang tertinggal ngebut (`band`), supaya balapannya rapat. Ditabrak dari belakang pakai nitro atau dijepit ke pembatas = `takedown`.
- **Nitro dibeli dan terbatas** (permintaan pemilik 24 Des 2026: "dari awal dapat nos dan unlimited harusnya tidak gitu"): mobil awal tidak punya. `G.nitro` = jumlah tabung, paling banyak `partLevel('tank')`; sekali tekan = satu tabung habis (`SHOT_T`), ditahan tidak berulang. Isinya hanya kembali lewat `addNitro` (nyetir nekat, pickup), tidak pernah dengan sendirinya atau dari koin. Lawan juga dijatah (`bottles`, 0 di level 1).
- `src/drive.js` fisika mobil pemain (gigi, rem, cengkeraman, drift); `world.js` hanya memvisualkannya lewat pegas suspensi. Tersenggol saat sudah sejajar = `sideswipe` (kehilangan laju dan kombo), menabrak dari belakang = `crash`.
- `src/levels.js` semua angka kesulitan: panjang balapan, laju lawan (`rivalPace`), hadiah, kepadatan. 8 kota, ganti tiap 2 level, berputar terus tanpa level terakhir. Sesudah mengubahnya jalankan `node tests/e2e/balance.mjs 10 <level> <mobil 0-15> <suku cadang 0-5> <tabung nitro 0-5>`: "road closed" harus 0, level 1 mobil awal ±80% naik podium untuk bot pemula, dan level 12 tanpa belanja harus susah.
- `src/cars.js` garasi: 16 mobil diurutkan dari yang termurah (lawan memilih mobil dari urutan itu), harga, warna, watak. `id` = nama rekaman mesinnya, kecuali ada `sound`; modelnya `assets/cars/<model ?? id>.bin`. Tiga mobil memakai bodi `concept` dengan kit berbeda (`KITS` di `vehicles.js`). Mobil yang belum dibeli boleh dilihat di garasi, tapi balapan tetap memakai yang sudah dibeli. Trafik: `assets/cars/t-*.bin`, jenisnya `KINDS` di `config.js`; lawan memakai model garasi lewat `Fleet.racer`.
- Suku cadang (`PARTS` di `save.js`) berlaku untuk semua mobil; efeknya disusun `statsOf` dan dipakai `drive.js`. Turbo butuh sedetik dua detik menginjak gas (`G.spool`) dan mendesis saat dilepas.
- Tampilan (`LOOKS` di `cars.js`): dicoba dulu gratis (`trial`), dibayar sekali, lalu bisa dipasang di semua mobil; pilihan disimpan per mobil. Cat, strip, dan velg digambar di shader (`vehicles.js`), jadi mobil baru langsung bisa memakainya. Garasi punya tiga tab: MOBIL, MESIN, TAMPILAN.
- Mobil siaga (`rescue` di `KINDS`): polisi, ambulans, pemadam, paling banyak satu sekaligus, mulai level 2.
- `src/audio.js` memutar rekaman, **tanpa suara sintetis** (permintaan pemilik 23 Des 2026: "suaranya jelek, khas buatan claude"; 24 Des diulang: "ganti yang real"). Mesin = satu rekaman tarikan gas utuh, disusun ulang dari irisan pendek di sekitar tanda `[detik, rpm]` (`src/sounds.js`), jadi nadanya selalu nada asli. `levelMarks` menyamakan keras tiap irisan; tanpa itu suara mesin berdenyut. Lawan terdekat ikut terdengar (`setRivals`).
- `src/input.js` keyboard (permintaan pemilik 24 Des 2026: W gas ditahan, S rem, Space nitro, mouse menengok lewat `lookAxis`, A/D atau ←/→ belok; rem + belok = drift, Space/Enter mulai di menu, P jeda, M bisu) dan sentuh (gas otomatis `input.auto`, seret kanvas `#fx` untuk belok, `#btnNitro` ditekan sekali per tabung, `#btnBrake` ditahan).
- `src/render/atmos.js` memegang `pal`, palet zona yang sedang tampil; warna dunia dibaca dari situ, bukan dari `COL`.
- `src/render/*` dunia 3D (gedung, langit, jalan digambar di shader; pantulan jalan basah = render kedua dari bawah jalan, `layers` 1 = tidak ikut dipantulkan); `src/fx.js` kanvas 2D di atasnya untuk percikan, pop, dan hitung mundur.

## Jebakan
- `update(dt)` mengabaikan `dt = 0` (dua frame berwaktu sama). Tanpa itu `G.accel` jadi NaN, suara mesin melempar galat tiap frame, dan balapan beku selamanya (24 Des 2026).
- Benda yang baru muncul di tengah balapan harus sudah ada di scene saat boot (boleh `visible = false`), supaya `R.prepare()` menyiapkan shadernya. Kalau tidak, layar tersentak ±300 ms.
- Arah jalan di `path.js` harus halus per pecahan ruas; kalau per ruas utuh, latar meloncat belasan piksel di tikungan.
- Layar hitam sesudah rilis = browser mencampur modul lama dan baru (23 Des 2026: Cloudflare menyuruh browser menyimpan JS 4 jam). Dicegah `_headers`: `no-store` untuk `/src`, `private, no-cache` untuk `/assets`. `no-cache` saja ditimpa Cloudflare jadi 4 jam. Sesudah mengubahnya, cek `curl -I` pada `src/game.js`: tidak boleh `max-age=14400`. `?v=8` di import map dan tag `main.js` melewati salinan lama; modul baru wajib didaftarkan di import map juga, kalau tidak ia dimuat dua kali.
- Menambah suara atau model: catat pembuat, lisensi, dan tautannya di `assets/CREDITS.txt`. Itu syarat CC BY, dan tautan KREDIT di layar judul membukanya. Nama mobil sengaja karangan; jangan pakai merek asli.
- Format `.bin` dijelaskan di atas `loadCar` (`vehicles.js`). Grup material bodi: 0 cat, 1 trim, 2 lampu belakang, 3 lampu depan, 4 kaca; `world.js` menukar nomor 2 saat mengerem. Dibuat oleh `tools/pack-cars.py`.
- `keepRoadOpen()` di `game.js` menjamin selalu ada celah; jangan memunculkan mobil tanpa lewat `placeCar`.
- Uji memakai GPU lewat `--use-angle=d3d11`; tanpa GPU setel `ANGLE=swiftshader`, tapi lambat. `perf.mjs` di laptop ini memakai GPU AMD bawaan prosesor, bukan RTX.
- Mobil di antara kamera dan pemain digambar tembus (`inTheWay` di `world.js`, atribut `aSee`); di kaca spion tetap utuh.
- Potret headless butuh WebGL: pakai `periksa-tampilan ... --gpu`. Tanpa GPU, SwiftShader lambat dan hitung mundur 3 detik berjalan dalam waktu game yang melar; uji memendekkannya lewat `window.__vr.G.countT = 0.01`.
- Saat menu, loop tetap menggerakkan dunia (attract mode), jadi potret menu selalu "berubah" antar frame.
- Kualitas grafis tersimpan di `vr_quality`; uji yang mengubahnya harus menghapusnya lagi.
- Layar judul (`#menu`): judul, pemilih level `#race`, pekerjaan `#jobs`, `#btnPlay`, dan `#btnShop`. Garasi = `#shopOv`, hasil balapan = `#overOv`. Kaca buram menu sengaja tipis supaya jalan 3D terlihat.
- `#mirror` hanya bingkai (HUD disembunyikan = `mirrorOn` harus mati, kalau tidak spion menutupi seluruh layar); isinya digambar WebGL di belakangnya (`renderRear`), jadi posisi CSS-nya menentukan letak gambarnya.
- `.overlay:not(.on) *` wajib `pointer-events:none`: tombol overlay yang transparan dulu menangkap ketukan.
- `.backlink` (z-index 31, di atas overlay) hanya tampil saat `#menu.on`. Di HP mendatar kartu hasil dulu lebih tinggi dari layar, tombolnya jatuh tepat di bawah tautan itu; di 390 tautan menimpa bilah KM/H.
