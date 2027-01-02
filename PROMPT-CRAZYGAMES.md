# Prompt upgrade Velocity Run untuk CrazyGames

Dari audit 13 game Studio, 9 September 2026. Ringkasan lengkap beserta peringkat
semua game ada di `../PROMPT-CRAZYGAMES-STUDIO-2026-09-09.md`. Game ini dapat
peringkat 7. Secara teknis ia yang paling dekat siap, tapi genrenya yang paling
padat sesudah Tetris dan Flappy, jadi pembedanya harus dikerjakan sungguhan.

Cara pakai: buka sesi Claude Code di folder ini, lalu minta "kerjakan isi
PROMPT-CRAZYGAMES.md", atau tempel blok di bawah apa adanya.

---

Kamu menyiapkan Velocity Run untuk didaftarkan ke CrazyGames. Endless racer synthwave 3D, berbasis Vite + Three.js, kode di src/ (game.js, track.js, render/, fx.js, i18n.js, ui.js, dan seterusnya). Audit 9 September 2026 menempatkannya di peringkat 7 dari dua belas game Studio. Kabar baiknya: dua hal yang paling berat di game lain sudah ada di sini, yaitu i18n dua bahasa dan bloom lewat EffectComposer, plus penurunan kualitas otomatis waktu frame rate tidak kuat. Kabar buruknya: index.html masih memanggil server luar, belum ada SDK sama sekali, dan traffic racer adalah genre yang sudah punya puluhan pesaing di portal.

Acuan untuk urusan portal adalah ../studio-games-wave_defender, satu-satunya game Studio yang sudah tembus ke CrazyGames. Baca dulu di sana: src/portal.js, src/meta.js, src/tutorial.js, src/storage.js, index.html, vite.config.js, press/make-covers.mjs, tests/e2e/portal.mjs.

Kerjakan berurutan. Jangan commit atau push kecuali saya minta.

## Bagian 1 — dua penolakan langsung

1. index.html memanggil Google Fonts dari CDN (fonts.googleapis.com, keluarga Outfit). Berkas yang diunggah ke CrazyGames harus lengkap sendiri tanpa memanggil server luar. Unduh woff2 subset latin, taruh di fonts/, pasang lewat @font-face lokal, dan tetap sediakan tumpukan cadangan sistem.

2. Ada tautan keluar ke https://studio.rhadzor.id/games.html di dalam game. CrazyGames melarang tautan yang membawa pemain keluar. Hapus tautannya beserta tombolnya, jangan diganti tautan lain.

## Bagian 2 — syarat portal

3. Sambungkan SDK CrazyGames v3 dengan menyalin pola src/portal.js dari Wave Defender: satu modul yang memiliki seluruh kegagalan dan tidak pernah melempar error ke game di atasnya. Wajib ada: loadingStart/loadingStop, gameplayStart/gameplayStop, iklan tengah dengan jeda tiga menit yang kamu hitung sendiri, iklan berhadiah, dan pendengar setelan bisu milik portal yang menimpa tombol M di dalam game.

4. gameplayStop dipanggil setiap kali pemain tidak sedang main: layar judul, jeda, layar skor. Ingat bug yang sudah pernah kena di Wave Defender: skrip SDK dimuat async, jadi pemain yang menekan Spasi sebelum skripnya mendarat kehilangan gameplayStart pertamanya. Pisahkan "apa yang game lakukan" dari "apa yang sudah diberitahukan ke SDK".

5. Tambahkan base './' di vite.config.js, bangun ulang, lalu buktikan dist/ tetap jalan waktu disajikan dari dalam sub-folder.

6. Periksa src/i18n.js: bahasa bawaannya harus Inggris, dengan Indonesia dipakai kalau daftar bahasa browser dipimpin Indonesia, dan ?lang=en / ?lang=id memaksa salah satunya. Pastikan naskah Inggrisnya berbunyi seperti bahasa Inggris, bukan alih bahasa kata per kata dari yang Indonesia. Periksa juga format angkanya ikut bahasa: Inggris 1,500 dan 1.2, Indonesia 1.500 dan 1,2.

7. Iklan berhadiah: menabrak dan ronde berakhir, pemain ditawari menonton iklan untuk melanjutkan dengan perisai, sekali per ronde. Kalau iklannya gagal datang, ronde tetap berakhir dan tidak ada apa pun yang berubah; kalau kegagalannya jenis yang tidak sembuh sendiri, tawarannya ditarik.

8. Belum ada manifest.webmanifest dan folder icons/, dua-duanya ada di game Studio yang lain. Tambahkan ikon PNG 192/512/maskable dan apple-touch-icon, adaptasi icons/make-icons.mjs dari Wave Defender.

9. Simpan skor dan pilihan lewat modul penyimpanan yang memiliki kegagalannya sendiri, tiru src/storage.js, karena localStorage bisa ditolak di dalam iframe portal.

## Bagian 3 — pembeda, ini yang menentukan diterima atau tidak

Cari "traffic racer" di CrazyGames dan kamu akan menemukan puluhan game yang mekaniknya sama persis dengan ini: menyalip mobil, mengumpulkan near-miss, menekan nitro. Kurator mereka melihat game seperti ini tiap minggu. Menyerahkan versi yang rapi tapi tidak punya satu pun hal yang belum pernah mereka lihat berarti menyerahkan game yang akan ditolak dengan sopan.

10. Pilih satu pembeda dan kerjakan sungguh-sungguh, jangan tiga setengah jalan. Tiga usulan, urut dari yang paling murah:

    a. **Perjalanan yang punya tujuan.** Bukan endless, tapi rute antarkota: tiap ronde punya jarak yang harus ditempuh sebelum bahan bakar habis, near-miss mengisi bahan bakar. Peta kecil di HUD menunjukkan sudah berapa jauh. Ini mengubah "bertahan selama mungkin" jadi "sampai atau tidak", dan itu cerita yang berbeda.

    b. **Kejaran.** Ada yang mengejar dari belakang dan kelihatan di kaca spion. Near-miss menjauhkannya, menabrak mendekatkannya. Ketegangannya jadi datang dari belakang layar, bukan dari angka.

    c. **Malam dan siang yang berganti**, masing-masing mengubah cara main: malam jarak pandang pendek dan lampu mobil lain jadi satu-satunya tanda, siang lalu lintasnya jauh lebih padat.

    Kalau kamu punya usul yang lebih baik, ajukan dulu ke saya sebelum dikerjakan, jangan langsung memilih sendiri.

11. Sesuatu yang bisa dibuka. Bangun src/meta.js seperti Wave Defender: jarak dan near-miss membayar mata uang, mata uang membeli mobil dengan watak berbeda dan peningkatan permanen (kapasitas nitro, perisai awal, jangkauan near-miss).

12. Tuntunan permainan pertama, tiru src/tutorial.js: satu kalimat untuk setir, satu waktu mobil pertama bisa disalip supaya pemain tahu near-miss itu disengaja dan berhadiah, satu waktu nitro pertama penuh. Sesudah dipakai, diam selamanya.

## Bagian 4 — kelengkapan

13. Sampul pendaftaran. Salin press/make-covers.mjs dari Wave Defender: tepat 1920x1080, 800x1200, dan 800x800, isinya cuma judul, tanpa bingkai dan tanpa tombol palsu. Ambil momen nitro menyala di antara dua mobil dengan matahari synthwave di kaki langit.

14. Nol error di console dalam keadaan apa pun, termasuk tanpa SDK dan waktu iklan gagal. Kegagalan iklan pakai console.warn, bukan console.error.

15. Tes e2e: pertahankan playthrough.mjs dan perf.mjs, tambah satu tes hasTouch kalau belum ada, dan tests/e2e/portal.mjs yang membuktikan game jalan tanpa SDK, gameplayStart tetap terkirim walau pemain menekan mulai lebih dulu, dan game selalu kembali dari iklan yang gagal.

## Cara verifikasi

npm run build, sajikan hasil build dari dalam sebuah sub-folder lewat server statis, buka lewat Playwright versi Python yang terpasang di mesin ini (set PYTHONIOENCODING=utf-8) dengan args --use-gl=swiftshader --enable-webgl --ignore-gpu-blocklist, di 1280x800 tanpa sentuh dan 390x844 dengan hasTouch. Pastikan nol error console dan nol permintaan ke server luar (periksa daftar request, bukan cuma kode), lalu jalankan satu ronde lewat input simulasi dan lihat sendiri tangkapan layarnya.

Uji di server lokal, jangan menembak domain rhadzor.id mana pun, karena zona itu punya rate-limit Cloudflare yang cepat kena.

Naskah Indonesia apa pun yang kamu tulis harus wajar, ikuti skill bahasa-rhadzor kalau tersedia. Naskah Inggrisnya ditulis langsung sebagai bahasa Inggris.

## Laporkan di akhir

Daftar permintaan ke server luar sebelum dan sesudah (harus nol), pembeda mana yang kamu pilih dan kenapa, berkas yang diubah, hasil tes, tangkapan layar desktop dan HP sebelum-sesudah, dan daftar berkas sampul.
