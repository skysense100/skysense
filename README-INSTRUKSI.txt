========================================================================
SKYSENSE — PANDUAN KERJA PENGEMBANGAN & ATURAN TEKNIS (README-INSTRUKSI)
========================================================================
Proyek   : SkySense Environmental Monitoring System
Lab      : Lab IWILL (Institut Teknologi Nasional Bandung)
Repo     : https://github.com/skysense100/skysense.git
Branch   : polish-web
Dokumen pendamping wajib: AGENTS.md & .agents/skills/*/SKILL.md

------------------------------------------------------------------------
1. IDENTITAS DAN TUJUAN SKYSENSE
------------------------------------------------------------------------
SkySense adalah aplikasi monitoring cuaca dan lingkungan berbasis
web multi-page & Progressive Web App (PWA) untuk Lab IWILL.

Alur sistem aktif saat ini:
  MISOL Weather Station
    -> Ecowitt Cloud API (v3 /device/info & /device/real_time)
    -> Node.js / Express Collector (services/ecowittService.js)
    -> MySQL (weather_readings, devices, data_sync_logs)
    -> REST API (/api/ecowitt/*) & Socket.IO (ecowittData, ecowittStatus)
    -> Frontend Web / PWA (public/)

------------------------------------------------------------------------
2. RUANG LINGKUP FITUR AKTIF
------------------------------------------------------------------------
Fitur yang aktif dan wajib dijaga keberfungsiannya:
- Dashboard (public/index.html + js/app.js):
  Pembacaan aktual terbaru, status ONLINE/STALE/OFFLINE/UNKNOWN,
  grafik gabungan 24 jam (Semua/Suhu/Kelembapan/Angin), statistik 24 jam,
  tabel 20 observasi terbaru, serta opening animation sekali per sesi.
- Grafik Sensor (public/grafik.html + js/grafik.js):
  6 kartu grafik aktual dengan 7 filter (Semua Chart, Suhu, Kelembapan,
  Kecepatan Angin, Arah Angin, Curah Hujan [harian & intensitas], Radiasi
  Matahari).
- Riwayat (public/riwayat.html + js/history.js):
  Tabel 8 kolom aktual dari weather_readings, pencarian, filter tanggal,
  pilihan ukuran halaman (10/25/50/100), paginasi, ekspor CSV dan XLSX.
- Status Sistem (public/status.html + js/status.js):
  Diagnostik perangkat, usia observasi, dan status sinkronisasi collector.
- Tentang SkySense (public/camera.html):
  Informasi ruang lingkup Lab IWILL dan tim proyek.
- PWA (public/manifest.webmanifest, public/service-worker.js,
  public/offline.html, public/icons/, public/js/shell.js):
  Install experience ("Pasang SkySense", mode standalone, panduan iOS/
  Safari) dan Service Worker update lifecycle dengan persetujuan user.

Di luar ruang lingkup aktif:
- AI/ML & prediksi cuaca TIDAK AKTIF. Halaman public/prediksi.html harus
  tetap jujur menampilkan status layanan prediksi legacy dinonaktifkan.
- Kamera live TIDAK ADA. Jangan mengubah label Tentang SkySense menjadi
  fitur kamera streaming kecuali backend & hardware streaming benar-benar ada.
- Local gateway belum menjadi jalur aktif.

------------------------------------------------------------------------
3. ARSITEKTUR APLIKASI
------------------------------------------------------------------------
- Backend tunggal: Node.js + Express 5 + Socket.IO (server.js), melayani
  REST API dan static frontend sekaligus dari folder public/.
- Database tunggal bersama: MySQL via pool di db.js.
- Frontend multi-page HTML/CSS/Vanilla JS tanpa build step dan tanpa
  migrasi ke React/Vue/Next/Vite.
- Mobile PWA menggunakan backend, API, dan database yang sama persis
  dengan versi web desktop (bukan backend atau aplikasi terpisah).

------------------------------------------------------------------------
4. STRUKTUR FOLDER PENTING
------------------------------------------------------------------------
- server.js                    : Server HTTP, routing, Socket.IO, collector
- db.js                        : Pool koneksi MySQL
- mqtt.js                      : Jalur MQTT opsional (terpisah dari DB Ecowitt)
- routes/ecowittRoute.js       : Endpoint aktif /api/ecowitt/*
- routes/sensorRoute.js        : Endpoint legacy /api/sensor/* & /avgdata
- routes/predictionRoute.js    : Endpoint legacy /api/prediction/forecast
- routes/cameraRoute.js        : Endpoint legacy /api/recommend
- services/ecowittService.js   : Collector periodik Ecowitt Cloud -> MySQL
- scripts/migrateDeviceStatus.js : Penambah kolom status di tabel devices
- public/css/style.css         : Seluruh styling bersama + PWA + responsif
- public/js/common.js          : Utilitas WIB, angka, kompas, status, konstanta
- public/js/shell.js           : Shell sidebar/drawer, polling status global,
                                 registrasi SW, install UI, update banner
- AGENTS.md & .agents/skills/  : Aturan dan 5 skill QA/UI/Data resmi proyek

Skill di .agents/skills/ (jangan dihapus atau ditimpa):
1. skysense-ui-ux-system
2. skysense-data-integrity
3. skysense-chart-data
4. skysense-vanilla-web
5. skysense-regression-qa

------------------------------------------------------------------------
5. ATURAN PENGEMBANGAN
------------------------------------------------------------------------
1. Selalu baca AGENTS.md dan skill relevan di .agents/skills/ sebelum
   memulai perubahan fitur, UI, grafik, atau integrasi data.
2. Periksa struktur DOM aktual, pemanggil fungsi, dan route backend sebelum
   mengubah ID elemen, class CSS, atau format respons.
3. Jalankan backend menggunakan `node server.js` (bukan `npm start`).
4. Utamakan perbaikan terfokus tanpa redesign ulang komponen yang sudah lulus.
5. Gunakan Bahasa Indonesia yang konsisten pada antarmuka (`lang="id"`),
   pesan error, empty state, tooltip, dan label unit.

------------------------------------------------------------------------
6. STANDAR PENGGUNAAN API DAN DATABASE
------------------------------------------------------------------------
Endpoint aktif utama (routes/ecowittRoute.js):
- GET /api/ecowitt/status      : Status device dari `devices` + aturan `stale`
- GET /api/ecowitt/latest      : 1 rekaman aktual terbaru `weather_readings`
- GET /api/ecowitt/history     : Riwayat aktual (default 2000, maks 2500)
- GET /api/ecowitt/sync-status : Log sinkronisasi terbaru `data_sync_logs`

Aturan sumber database:
- Gunakan `weather_readings` dengan filter `device_id`,
  `source_type = 'ecowitt_api'`, dan `is_simulation = 0`.
- `devices` menyimpan identitas perangkat dan kesegaran koneksi.
- `data_sync_logs` mencatat hasil proses sync collector, bukan data cuaca.
- `sensor_data` adalah tabel legacy (endpoint `/api/sensor/*`, `/avgdata`,
  `/api/recommend`). DILARANG mencampur atau melakukan UNION `sensor_data`
  ke `weather_readings` tanpa pemisahan eksplisit.
- Polling `/api/ecowitt/status` dikonsolidasikan melalui `public/js/shell.js`
  dan didistribusikan ke halaman via event `skysense:device-status` agar
  tidak terjadi polling status ganda antar modul JS.

------------------------------------------------------------------------
7. ATURAN VALIDITAS DATA SENSOR
------------------------------------------------------------------------
1. Jangan pernah menampilkan nilai random (`Math.random()`), angka dummy,
   atau data contoh sebagai pembacaan cuaca nyata.
2. Nilai NULL / kosong / tidak tersedia WAJIB tetap NULL dan ditampilkan
   sebagai `Tidak tersedia` atau `—`, BUKAN diubah menjadi `0`.
3. Jangan mengubah makna field:
   - `solar_radiation_wm2` (W/m²) BUKAN `light_lux` (lux/iluminansi).
   - Kolom `light_lux` tidak ditampilkan di Grafik Sensor maupun tabel/ekspor
     Riwayat Ecowitt (CSV/XLSX), tanpa menghapus kolomnya dari database.
   - `rainfall_mm` (akumulasi harian collector) BUKAN `rainfall_rate_mm_hr`
     (intensitas hujan per jam). Tampilkan terpisah bila keduanya dipakai.
4. Bedakan `observed_at` (waktu pengamatan sensor di stasiun) dengan
   `ingested_at` (waktu masuk ke database). Pengurutan grafik dan rentang
   waktu wajib memakai `observed_at` dalam zona waktu WIB (`Asia/Jakarta`).
5. Grafik DILARANG melakukan interpolasi atau mengisi titik hilang pada jeda
   observasi (> 3 menit di Dashboard, > 15 menit di Grafik Sensor). Sumbu X
   tidak boleh diperpanjang melampaui observasi aktual terakhir.
6. Saat status `OFFLINE` atau `STALE`, label UI harus jujur menandakan
   data historis/observasi terakhir, bukan cuaca live saat ini.

------------------------------------------------------------------------
8. STANDAR FRONTEND DAN UI/UX
------------------------------------------------------------------------
- Pertahankan identitas visual *Laboratory Weather Intelligence* (navy
  `#0a1929`, cyan/biru `#0b5cab`/`#67d4f2`, permukaan abu netral).
- Konsolidasikan seluruh styling bersama di `public/css/style.css`.
- Pastikan hanya ada tepat 1 menu `active` (`aria-current="page"`) per
  halaman, kecuali halaman yang sengaja dikeluarkan dari navigasi seperti
  `prediksi.html`.
- Pastikan kontrol sentuh (tombol nav, tab grafik, tombol filter sensor,
  tombol install PWA, `#pageSizeSelect`) memenuhi tinggi minimal 44 px pada
  mobile/tablet dan tidak memicu horizontal overflow di `360px`–`1440px`.
- Hindari penyisipan string API mentah dengan `innerHTML`; gunakan
  `textContent` atau fungsi escape dari `SkySenseUtils`.

------------------------------------------------------------------------
9. PANDUAN PWA
------------------------------------------------------------------------
- Manifest: `public/manifest.webmanifest` terpasang di seluruh halaman.
- Service Worker aktif saat ini: `SW_VERSION = "skysense-v2"` pada
  `public/service-worker.js`, diregistrasikan oleh `public/js/shell.js`.
- Aturan Cache Storage WAJIB:
  - Cache aset statis lokal -> `<SW_VERSION>-static`
  - Cache halaman navigasi -> `<SW_VERSION>-pages`
  - Endpoint `/api/*`, `/avgdata`, dan `/socket.io/` WAJIB network-only
    (JANGAN PERNAH disimpan ke CacheStorage).
  - Permintaan non-GET tidak boleh di-cache sebagai respons offline.
  - `public/offline.html` tidak boleh menampilkan angka sensor palsu.
- Update Lifecycle:
  - DILARANG memanggil `self.skipWaiting()` secara otomatis di event `install`.
  - Worker baru menunggu sampai pengguna menyetujui banner
    "Pembaruan SkySense tersedia" ("Perbarui sekarang"), yang mengirim
    `{ type: "SKYSENSE_SKIP_WAITING" }` lalu me-reload halaman 1 kali.
- Jika mengubah aset statis yang di-precache pada rilis berikutnya, naikkan
  `SW_VERSION` secara eksplisit (mis. ke `skysense-v3`) dan pastikan cache
  lama berawalan `skysense-` dibersihkan saat `activate`.
- Catatan environment: PWA install & SW telah teruji di `http://localhost:5000`
  (Chromium headless). Instalasi di HP fisik & HTTPS LAN belum diuji.

------------------------------------------------------------------------
10. GIT WORKFLOW
------------------------------------------------------------------------
Branch aktif : polish-web
Remote       : https://github.com/skysense100/skysense.git

Riwayat checkpoint yang telah di-push:
1. fdd07d5 - feat: redesign SkySense desktop and stabilize Ecowitt integration
2. cdaa398 - responsive: refine SkySense mobile and tablet layouts
3. 7a69838 - feat: add SkySense PWA foundation
4. cff4fc3 - feat: add SkySense PWA install and update lifecycle

Aturan Git:
- Selalu periksa `git status --short`, `git diff --stat`, dan `git diff --check`
  sebelum dan sesudah mengedit.
- Working tree lokal saat ini masih memuat modifikasi `ml/src/*` serta
  sejumlah file backup & skrip untracked (`.ui-backup-*`, `*.backup*`,
  `scripts/`, `test-ecowitt.js`, dll.). Jangan menghapusnya secara paksa
  dan jangan melakukan `git reset --hard`, `git clean`, `git restore` global,
  atau force-push.
- Jangan pernah menambahkan `.env` atau kredensial ke stage/commit.

------------------------------------------------------------------------
11. LARANGAN PERUBAHAN YANG BERISIKO
------------------------------------------------------------------------
DILARANG:
1. Membaca, menyalin, mencetak, atau menaruh kredensial `.env` ke kode,
   log, dokumentasi, maupun repository.
2. Menjalankan query SQL destruktif (`DROP`, `TRUNCATE`, `DELETE` data
   historis), mereset tabel, atau mengubah skema DB tanpa persetujuan.
3. Menghapus file backup (`.backup`, `.ui-backup-*`) atau skills `.agents/`.
4. Mengaktifkan fitur AI/ML atau mengarang data sensor/prediksi palsu.
5. Mengklaim sistem sudah production deployed atau sudah teruji pada HP
   fisik jika belum benar-benar diverifikasi.
6. Meninggalkan `SW_VERSION` uji coba sementara di `public/service-worker.js`.

------------------------------------------------------------------------
12. CHECKLIST SEBELUM MENYELESAIKAN PERUBAHAN
------------------------------------------------------------------------
[ ] `node --check` lulus pada seluruh file `.js` (termasuk `service-worker.js`)
[ ] Endpoint `/api/ecowitt/status`, `latest`, `history`, `sync-status` normal
[ ] Semua halaman (`index`, `grafik`, `riwayat`, `status`, `camera`, `prediksi`)
    dan `offline.html` berfungsi tanpa console error atau broken link
[ ] Navigasi desktop, collapsed sidebar, mobile drawer, & tidak ada overflow X
[ ] Ekspor CSV dan XLSX konsisten dengan 8 kolom Riwayat (tanpa Iluminansi)
[ ] Tidak ada data API/Socket.IO masuk ke CacheStorage PWA
[ ] `git diff --check` bersih dan `git status` diverifikasi tidak menyertakan
    `.env` atau perubahan di luar ruang lingkup
========================================================================
