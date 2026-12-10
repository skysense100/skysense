# SkySense Environmental Monitoring System

![Platform](https://img.shields.io/badge/Platform-Node.js%20%2B%20Express%205-0a1929)
![Database](https://img.shields.io/badge/Database-MySQL-0b5cab)
![PWA](https://img.shields.io/badge/PWA-Service%20Worker%20skysense--v2-0e7490)
![License](https://img.shields.io/badge/License-ISC-42586e)

**SkySense** adalah sistem pemantauan cuaca dan lingkungan berbasis web dan Progressive Web App (PWA) untuk **Lab IWILL** (*Institut Teknologi Nasional Bandung*). Aplikasi ini memantau observasi aktual stasiun cuaca **MISOL** yang dikirim melalui **Ecowitt Cloud API**, disimpan ke **MySQL**, lalu disajikan secara *real-time* maupun historis melalui **Node.js / Express**, **REST API**, dan **Socket.IO**.

---

## Ringkasan Proyek

SkySense dirancang dengan antarmuka bertema *Laboratory Weather Intelligence* untuk memantau kondisi atmosfer aktual secara andal, transparan, dan responsif di desktop, tablet, maupun perangkat seluler. Seluruh tampilan dan grafik memakai data observasi aktual dari stasiun MISOL (`weather_readings`), lengkap dengan informasi kesegaran data (`ONLINE`, `STALE`, `OFFLINE`, `UNKNOWN`) menggunakan zona waktu **WIB (`Asia/Jakarta`)**.

---

## Tujuan dan Ruang Lingkup Sistem

### Tujuan

- Menyediakan dashboard pemantauan cuaca aktual berbasis observasi sensor MISOL melalui Ecowitt Cloud.
- Menyajikan grafik deret waktu (*time-series*) 24 jam maupun rentang historis tanpa interpolasi atau data simulasi.
- Menyediakan tabel riwayat observasi lengkap dengan pencarian, filter tanggal, paginasi, serta ekspor **CSV** dan **XLSX**.
- Menyediakan diagnostik status perangkat dan riwayat sinkronisasi collector backend.
- Menghadirkan fondasi serta pengalaman instalasi dan pembaruan **PWA** tanpa memisahkan backend maupun database.

### Ruang Lingkup Aktif & Kebijakan Nonaktif

- **Aktif**: akuisisi data Ecowitt Cloud (`services/ecowittService.js`), dashboard ringkasan, grafik sensor 6 parameter + intensitas hujan, riwayat observasi + ekspor CSV/XLSX, status sistem, halaman informasi proyek, serta kemampuan PWA (manifest, offline fallback, tombol pasang, update lifecycle).
- **Di luar ruang lingkup aktif**:
  - **AI/ML dan Prediksi Cuaca**: tidak aktif pada scope pengembangan Lab IWILL saat ini. Halaman [`public/prediksi.html`](public/prediksi.html) dipertahankan sebagai halaman *legacy* yang menonaktifkan layanan prediksi secara eksplisit.
  - **Live Camera Stream**: tidak ada streaming kamera pada scope ini. Halaman [`public/camera.html`](public/camera.html) dipertahankan untuk kompatibilitas URL dan berfungsi menampilkan halaman **Tentang SkySense**.
  - **Local Gateway**: integrasi gateway lokal belum menjadi jalur aktif; koleksi data saat ini menggunakan Ecowitt Cloud API.

---

## Fitur Utama

1. **Dashboard Monitoring ([`public/index.html`](public/index.html))**
   - Menampilkan kartu suhu utama (*hero temperature card*) beserta waktu observasi terbaru dalam WIB dan jam tampil lokal.
   - Kartu ringkasan parameter: Suhu (`°C`), Kelembapan (`%`), Arah Angin (derajat + arah mata angin), Kecepatan Angin (`m/s`), Hujan Harian (`mm`), dan Radiasi Matahari (`W/m²`).
   - Grafik gabungan 24 jam terakhir (*tab* **Semua**, **Suhu**, **Kelembapan**, **Angin**) dengan batas kanan mengikuti observasi terbaru dan jeda > 3 menit ditampilkan putus tanpa interpolasi.
   - Ringkasan statistik 24 jam dan tabel 20 pembacaan terbaru.
   - Opening animation (*Atmospheric Intelligence Intro*) yang berjalan sekali per sesi browser dan menghormati `prefers-reduced-motion`.

2. **Grafik Sensor ([`public/grafik.html`](public/grafik.html))**
   - Filter 7 mode tampilan: **Semua Chart**, **Suhu**, **Kelembapan**, **Kecepatan Angin**, **Arah Angin**, **Curah Hujan**, dan **Radiasi Matahari**.
   - Grafik curah hujan memisahkan akumulasi harian (`rainfall_mm`) dan intensitas per jam (`rainfall_rate_mm_hr`).
   - Jeda observasi > 15 menit pada grafik sensor ditampilkan sebagai celah (*gap*) jujur tanpa penyambungan palsu.

3. **Riwayat Observasi ([`public/riwayat.html`](public/riwayat.html))**
   - Menampilkan rekaman aktual `weather_readings` (hingga 2.500 baris terbaru dari `/api/ecowitt/history?limit=2500`).
   - 8 kolom konsisten: Waktu pengamatan (WIB), Suhu (`°C`), Kelembapan (`%`), Angin (`m/s`), Arah angin, Hujan harian (`mm`), Intensitas hujan (`mm/jam`), dan Radiasi (`W/m²`).
   - Pencarian nilai/waktu, filter rentang tanggal, pilihan ukuran halaman (`10`, `25`, `50`, `100` baris), paginasi, serta ekspor **CSV** dan **XLSX**.

4. **Status Sistem & Diagnostik ([`public/status.html`](public/status.html))**
   - Menampilkan identitas perangkat, lokasi, status cloud terlapor (`reported_status`), usia observasi, batas kesegaran (`ECOWITT_STALE_AFTER_SECONDS`, default `120` detik), dan riwayat sinkronisasi collector dari `/api/ecowitt/sync-status`.
   - Konsolidasi polling status di [`public/js/shell.js`](public/js/shell.js) yang menyebarkan event internal `skysense:device-status` agar badge global, Dashboard, dan Status Sistem selalu sinkron.

5. **Tentang SkySense ([`public/camera.html`](public/camera.html))**
   - Penjelasan cakupan sistem pemantauan Lab IWILL dan daftar tim proyek.

6. **Desain Responsif & Progressive Web App**
   - Sidebar desktop yang dapat diciutkan (*collapsed*), mobile drawer dengan *focus trap* dan *scroll lock*, serta tata letak teruji di viewport `360px`–`1440px`.
   - Dukungan PWA: manifest, ikon `192×192` dan `512×512` (`any` + `maskable`), Service Worker `skysense-v2`, halaman fallback [`public/offline.html`](public/offline.html), tombol **"Pasang SkySense"**, panduan manual iOS/Safari, dan banner pembaruan Service Worker berbasis persetujuan pengguna.

---

## Tampilan / Screenshot Aplikasi

<p align="left">
  <img src="public/icons/icon-192.png" alt="Ikon Aplikasi SkySense" width="96" height="96">
</p>

> **Catatan:** Berkas screenshot antarmuka web (`Dashboard`, `Grafik Sensor`, `Riwayat`, `Status Sistem`, dan modal `PWA`) belum disimpan ke dalam folder repository ini. Gambar yang tersedia di repository saat ini adalah aset ikon aplikasi pada [`public/icons/`](public/icons/). Untuk melihat antarmuka langsung secara lokal, jalankan server melalui panduan di [README_SETUP.md](README_SETUP.md).

---

## Arsitektur Sistem

SkySense menggunakan **satu backend Node.js/Express dan satu database MySQL bersama** untuk seluruh klien Web Desktop, Web Mobile, maupun PWA terpasang. Tidak ada backend terpisah untuk aplikasi PWA.

```mermaid
flowchart LR
    Station["MISOL Weather Station"] --> Cloud["Ecowitt Cloud API v3\n(/device/info & /device/real_time)"]
    Cloud --> Collector["Node.js Ecowitt Collector\n(services/ecowittService.js)"]
    Collector --> DB[("MySQL Database\ndevices, weather_readings, data_sync_logs")]
    DB --> RestAPI["REST API\n(/api/ecowitt/*)"]
    Collector --> SocketIO["Socket.IO\n(ecowittData & ecowittStatus)"]
    RestAPI --> Client["SkySense Web & PWA\n(HTML/CSS/Vanilla JS + SW skysense-v2)"]
    SocketIO --> Client
```

*Catatan jalur opsional*: Backend juga menginisialisasi modul [`mqtt.js`](mqtt.js) ketika variabel `MQTT_HOST` & `MQTT_TOPIC` (atau `MQTT_ENABLED=true`) diaktifkan. Data MQTT dipancarkan lewat event Socket.IO terpisah (`mqttData`, `mqttStatus`) dan **tidak** dicampurkan ke tabel `weather_readings`.

---

## Alur Pengambilan Data Sensor

1. Saat [`server.js`](server.js) dijalankan, `startEcowittCollector(io)` di [`services/ecowittService.js`](services/ecowittService.js) memeriksa `ECOWITT_APPLICATION_KEY`, `ECOWITT_API_KEY`, dan `ECOWITT_MAC`, lalu menjalankan sinkronisasi awal dan penjadwalan periodik (`ECOWITT_POLL_INTERVAL_MS`, minimum `15000` ms, default `60000` ms).
2. Collector memanggil Ecowitt API `/api/v3/device/info` untuk mengecek `device_status` (`online` / `offline` / lainnya) dan `last_update_time`.
3. Jika perangkat `online`, collector memanggil `/api/v3/device/real_time` dengan parameter unit metrik (`temp_unitid=1` °C, `pressure_unitid=3` hPa, `wind_speed_unitid=6` m/s, `rainfall_unitid=12` mm, `solar_irradiance_unitid=16` W/m²).
4. Timestamp pengamatan dikonversi ke `DATETIME` **WIB (`Asia/Jakarta`)** sebagai `observed_at`, lalu disimpan menggunakan `INSERT IGNORE INTO weather_readings` dengan `source_type = 'ecowitt_api'` dan `is_simulation = 0`. Nilai sensor yang kosong disimpan sebagai `NULL` (tidak diganti `0`).
5. Status perangkat pada tabel `devices` serta log eksekusi pada `data_sync_logs` diperbarui, lalu pembaruan dipancarkan melalui Socket.IO (`ecowittData` dan `ecowittStatus`).
6. Saat frontend meminta `/api/ecowitt/status`, server menghitung `observation_age_seconds`. Apabila `reported_status` bernilai `online` tetapi usia observasi melewati `ECOWITT_STALE_AFTER_SECONDS` (default `120` detik) atau belum valid, status otomatis diturunkan menjadi **`stale`**.

---

## Teknologi yang Digunakan

| Lapisan | Teknologi / Library | Keterangan |
| :--- | :--- | :--- |
| **Runtime & Server** | Node.js (teruji di `v22.20.0`), Express `^5.1.0` | Menyajikan static frontend & REST API |
| **Real-Time Transport** | Socket.IO `^4.8.1` | Event `ecowittData` dan `ecowittStatus` |
| **Database** | MySQL (`mysql2` `^3.15.3`) | Connection pool ke database relasional |
| **HTTP Client & Config** | Axios `^1.19.0`, `dotenv` `^17.2.3`, `cors` `^2.8.5` | Koneksi ke Ecowitt Cloud API & konfigurasi `.env` |
| **Broker Opsional** | `mqtt` `^5.14.1` | Jalur MQTT terpisah bila dikonfigurasi |
| **Frontend Core** | HTML5, CSS3, Vanilla JavaScript | Multi-page static app tanpa framework/bundler |
| **Visualisasi & Ekspor** | Chart.js (CDN), SheetJS `xlsx` `0.18.5` (CDN), Font Awesome `6.4.0` (CDN) | Grafik observasi & ekspor `.csv`/`.xlsx` |
| **PWA** | Web App Manifest, Vanilla Service Worker (`skysense-v2`), Cache Storage API | Installability, offline shell fallback, manual update approval |

---

## Ringkasan Struktur Folder

```text
skysense/
├── AGENTS.md                        # Aturan kerja proyek untuk developer & AI coding agent
├── package.json                     # Manifest Node.js & daftar dependency (start via node server.js)
├── server.js                        # Entry point Express, Socket.IO, MQTT opsional, dan Ecowitt collector
├── db.js                            # Pool koneksi MySQL (mysql2)
├── mqtt.js                          # Klien MQTT opsional (terpisah dari weather_readings)
├── bmkg.js                          # Skrip uji fetch API prakiraan BMKG mandiri (tidak terhubung ke server)
├── test-ecowitt.js                  # Skrip CLI untuk menguji koneksi langsung ke Ecowitt Cloud API
├── README.md                        # Dokumentasi utama repository
├── README_SETUP.md                  # Panduan instalasi, konfigurasi, & troubleshooting Windows/Laragon
├── README-INSTRUKSI.txt             # Panduan kerja teknis & aturan validitas data
├── routes/
│   ├── ecowittRoute.js              # Endpoint aktif /api/ecowitt/*
│   ├── sensorRoute.js               # Endpoint legacy /api/sensor/* dan /avgdata (tabel sensor_data)
│   ├── predictionRoute.js           # Endpoint legacy /api/prediction/forecast (ML di luar scope aktif)
│   └── cameraRoute.js               # Endpoint legacy /api/recommend (tabel sensor_data)
├── services/
│   ├── ecowittService.js            # Collector Ecowitt Cloud API -> MySQL & Socket.IO
│   └── mlServices.js                # Helper layanan prediksi legacy
├── scripts/
│   └── migrateDeviceStatus.js       # Migrasi penambahan kolom status ke tabel devices
├── public/
│   ├── index.html                   # Halaman Dashboard utama
│   ├── grafik.html                  # Halaman Grafik Sensor (7 mode filter)
│   ├── riwayat.html                 # Halaman Riwayat Observasi & Ekspor CSV/XLSX
│   ├── status.html                  # Halaman Status Sistem & Diagnostik Sinkronisasi
│   ├── camera.html                  # Halaman Tentang SkySense (URL dipertahankan untuk kompatibilitas)
│   ├── prediksi.html                # Halaman Prediksi Legacy (menampilkan status nonaktif)
│   ├── offline.html                 # Halaman fallback saat offline
│   ├── manifest.webmanifest         # Konfigurasi Web App Manifest SkySense
│   ├── service-worker.js            # Service Worker PWA (SW_VERSION = "skysense-v2")
│   ├── css/
│   │   └── style.css                # Stylesheet terpusat (desain Laboratory Weather Intelligence + PWA)
│   ├── icons/                       # Ikon aplikasi 192x192 & 512x512 (any + maskable)
│   └── js/
│       ├── common.js                # Utilitas bersama (format WIB, kompas, status, endpoint URL)
│       ├── shell.js                 # Shell navigasi, polling status terpusat, PWA install & update UI
│       ├── intro.js                 # Pengatur opening animation sekali per sesi
│       ├── app.js                   # Logika Dashboard utama
│       ├── grafik.js                # Logika Grafik Sensor
│       ├── history.js               # Logika Riwayat, filter, paginasi, & ekspor CSV/XLSX
│       ├── status.js                # Logika Status Sistem & diagnostik sinkronisasi
│       └── prediksi.js              # Logika halaman Prediksi Legacy (status nonaktif)
├── ml/                              # Artefak & skrip ML lama/eksperimental (tidak aktif di web utama)
└── .agents/skills/                  # Lima skill panduan pengembangan SkySense
```

> **Catatan working tree**: Beberapa berkas cadangan (`*.backup`, `*.backup-final`, `.ui-backup-20261208-144337/`) serta berkas pendukung lokal (`ANTIGRAVITY_UI_REDESIGN_PROMPT.md`, `scripts/`, `test-ecowitt.js`, modifikasi lokal pada `ml/src/*`) masih ada di working tree lokal dan tidak dihapus untuk menjaga keamanan riwayat kerja.

---

## Informasi Database

Aplikasi terhubung ke database MySQL (`DB_NAME`, secara historis merujuk pada `weather_monitoring` sesuai konfigurasi proyek). Berkas skema/DDL `.sql` awal belum disertakan di repository; tabel inti yang diverifikasi langsung pada skema database lokal saat ini:

| Tabel | Peran | Kolom Utama / Keterangan |
| :--- | :--- | :--- |
| **`devices`** | Identitas stasiun & status koneksi terakhir | PK `id` (`varchar(64)`), `name`, `device_type`, `location_name`, `latitude`, `longitude`, `is_active`, serta kolom status dari [`scripts/migrateDeviceStatus.js`](scripts/migrateDeviceStatus.js): `connection_status`, `last_checked_at`, `last_api_success_at`, `last_observed_at`, `status_message`, `last_error` |
| **`weather_readings`** | **Sumber data utama** pembacaan aktual Ecowitt | PK `id`, FK `device_id -> devices(id)`, unique key `uq_weather_device_time(device_id, observed_at)`, `observed_at` (WIB), `ingested_at`, `temperature_c`, `relative_humidity_pct`, `wind_speed_mps`, `wind_gust_mps`, `wind_direction_deg`, `rainfall_mm` (harian), `rainfall_rate_mm_hr`, `rainfall_event_mm`, `rainfall_weekly_mm`, `rainfall_monthly_mm`, `rainfall_yearly_mm`, `solar_radiation_wm2`, `uv_index`, `feels_like_c`, `dew_point_c`, `indoor_temperature_c`, `indoor_humidity_pct`, `pressure_relative_hpa`, `pressure_absolute_hpa`, `vpd_inhg`, `light_lux` (nullable/tidak dipakai di grafik & tabel aktif), `source_type`, `is_simulation` |
| **`data_sync_logs`** | Catatan hasil eksekusi sinkronisasi collector | `id`, `sync_type`, `status`, `records_ingested`, `response_time_ms`, `error_message`, `executed_at` |
| **`sensor_data`** | **Tabel legacy** sistem lama | `id`, `suhu`, `kelembapan`, `kecepatan_angin`, `arahangin`, `curah_hujan`, `intensitas_cahaya`, `created_at` — **tidak dicampur** dengan `weather_readings` |

Database lokal juga memuat tabel lain terkait domain lingkungan sebelumnya (`pm25_readings`, `external_monitoring_stations`, `external_air_readings`, `smoke_observations`, `risk_assessments`, `alerts`) yang tidak digunakan oleh jalur aktif `/api/ecowitt/*`.

---

## Daftar Halaman Aplikasi

| Halaman | Path URL | Menu Sidebar | Fungsi |
| :--- | :--- | :--- | :--- |
| Dashboard | `/index.html` | Dashboard | Ringkasan cuaca terkini, grafik 24 jam, 20 observasi terbaru |
| Grafik Sensor | `/grafik.html` | Grafik Sensor | 6 grafik parameter sensor dengan 7 tombol filter |
| Riwayat | `/riwayat.html` | Riwayat | Tabel histori aktual 8 kolom, filter tanggal, cari, ekspor CSV/XLSX |
| Status Sistem | `/status.html` | Status Sistem | Status perangkat, usia observasi, diagnostik sinkronisasi collector |
| Tentang SkySense | `/camera.html` (atau `/camera`) | Tentang SkySense | Cakupan proyek Lab IWILL & anggota tim (bukan live kamera) |
| Prediksi Legacy | `/prediksi.html` | *(Dihapus dari sidebar)* | Penjelasan bahwa layanan AI/ML dinonaktifkan |
| Offline Fallback | `/offline.html` | *(Internal SW)* | Halaman fallback saat navigasi gagal tanpa koneksi jaringan |

---

## Informasi API Utama

### Endpoint Aktif (`/api/ecowitt/*`)

Didefinisikan pada [`routes/ecowittRoute.js`](routes/ecowittRoute.js):

| Method & Endpoint | Parameter Query | Fungsi |
| :--- | :--- | :--- |
| `GET /api/ecowitt/status` | — | Mengambil status perangkat dari `devices`, menghitung `observation_age_seconds`, dan menerapkan aturan `stale` (`ECOWITT_STALE_AFTER_SECONDS`) |
| `GET /api/ecowitt/latest` | — | Mengambil 1 observasi aktual terbaru (`source_type = 'ecowitt_api' AND is_simulation = 0`) dari `weather_readings` |
| `GET /api/ecowitt/history` | `limit` (default `2000`, maks `2500`) | Mengambil daftar riwayat observasi aktual terbaru dari `weather_readings` terurut menurun berdasarkan `observed_at` |
| `GET /api/ecowitt/sync-status` | — | Mengambil 1 log sinkronisasi collector Ecowitt terbaru dari `data_sync_logs` |

### Endpoint Legacy (Kompatibilitas Sistem Lama)

Tetap terpasang di [`server.js`](server.js), tetapi **tidak** dipakai oleh halaman aktif Dashboard, Grafik Sensor, Riwayat Ecowitt, maupun Status Sistem:

- `/api/sensor` (`POST /`, `GET /latest`, `GET /history`, `GET /alerts`, `GET /history-all`) — membaca/menulis tabel legacy `sensor_data`.
- `GET /avgdata` — ringkasan rata-rata harian dari tabel legacy `sensor_data`.
- `GET /api/recommend` — rekomendasi sederhana berbasis tabel legacy `sensor_data`.
- `GET /api/prediction/forecast` — proksi ke `ML_API_URL` (`http://127.0.0.1:8000`) untuk layanan prediksi legacy (tidak aktif secara default).

---

## PWA Capabilities

- **Manifest & Ikon**: [`public/manifest.webmanifest`](public/manifest.webmanifest) menggunakan `start_url: "/index.html"`, `scope: "/"`, `display: "standalone"`, `theme_color` & `background_color` `#0a1929`, serta empat ikon PNG (`192×192` dan `512×512`, varian `any` dan `maskable`).
- **Service Worker (`skysense-v2`)**: [`public/service-worker.js`](public/service-worker.js) diregistrasikan secara terpusat oleh [`public/js/shell.js`](public/js/shell.js).
  - Aset statis lokal (`/css/`, `/js/`, `/icons/`, `/manifest.webmanifest`) memakai strategi *cache-first* (`skysense-v2-static`).
  - Navigasi halaman memakai *network-first* dengan fallback ke cache halaman (`skysense-v2-pages`) atau [`public/offline.html`](public/offline.html) yang **tidak pernah menampilkan data sensor palsu**.
  - Seluruh endpoint API (`/api/*`, `/avgdata`) dan `/socket.io/` bersifat **network-only** dan tidak pernah masuk ke `CacheStorage`.
- **Install Experience**:
  - Chromium mendukung `beforeinstallprompt`: tombol **"Pasang SkySense"** di sidebar hanya memanggil `.prompt()` saat diklik pengguna dan menangani hasil `accepted` / `dismissed` serta `appinstalled`.
  - Mode terpasang (`display-mode: standalone` / `navigator.standalone`) otomatis menyembunyikan tombol pasang dan menampilkan lencana **"Sudah terpasang"**.
  - Perangkat iOS/Safari menampilkan modal panduan instalasi manual 5 langkah; browser tanpa `beforeinstallprompt` diarahkan ke panduan menu browser.
- **Update Lifecycle**: Worker baru yang berstatus `installed` sementara controller lama masih berjalan akan menunggu di fase `waiting` dan memunculkan banner **"Pembaruan SkySense tersedia"** (`Perbarui sekarang` / `Nanti`). Reload terjadi satu kali hanya setelah pengguna menekan **"Perbarui sekarang"** (`SKYSENSE_SKIP_WAITING`).
- **Status Pengujian**: Perilaku PWA (manifest, Service Worker, cache isolation, offline fallback, tombol pasang, update lifecycle, dan responsivitas 6 halaman) telah teruji pada **`http://localhost:5000` menggunakan browser Chromium headless**. **Instalasi pada perangkat HP fisik dan HTTPS LAN belum dikonfirmasi/diuji.**

---

## Cara Menjalankan Proyek

Ringkasan cepat dari root repository (`skysense/`):

```powershell
# 1. Pastikan layanan MySQL aktif (mis. lewat Laragon)
# 2. Instal dependency Node.js
npm install

# 3. Siapkan file .env sesuai panduan di README_SETUP.md
# 4. Jalankan server SkySense
node server.js
```

Buka `http://localhost:5000/index.html` di browser. Panduan lengkap persiapan Windows, Laragon, konfigurasi `.env`, migrasi, pengujian API, dan troubleshooting tersedia di [README_SETUP.md](README_SETUP.md). Untuk aturan teknis pengembangan dan kerja AI agent, baca [README-INSTRUKSI.txt](README-INSTRUKSI.txt) dan [AGENTS.md](AGENTS.md).

---

## Status Pengembangan

Branch aktif: **`polish-web`** (`https://github.com/skysense100/skysense.git`).

Checkpoint yang telah di-push hingga saat ini:

1. `fdd07d5` — Desktop UI/UX redesign dan stabilisasi integrasi Ecowitt.
2. `cdaa398` — Responsive refinement untuk mobile dan tablet.
3. `7a69838` — PWA foundation (manifest, ikon, Service Worker, offline fallback).
4. `cff4fc3` — PWA installation experience dan Service Worker update lifecycle.

> **Status working tree lokal**: Di luar 4 checkpoint yang sudah di-push dan revisi dokumentasi ini, working tree lokal masih memiliki perubahan belum ter-commit pada `ml/src/*` serta beberapa file cadangan/skrip yang masih untracked (`*.backup*`, `AGENTS.md`, `scripts/`, `test-ecowitt.js`, dll.).

---

## Batasan dan Pekerjaan Lanjutan

- **Belum Production Deployed**: SkySense belum dideploy ke server produksi publik dan belum memiliki konfigurasi HTTPS/reverse proxy untuk akses LAN atau domain publik.
- **PWA pada Perangkat Fisik**: Memerlukan HTTPS pada domain atau IP LAN agar Service Worker dan prompt instalasi browser dapat berjalan di ponsel fisik Android maupun iOS.
- **Keterbatasan Uji Browser Non-Chromium**: Alur fallback browser selain Chromium/iOS dan tampilan native Safari macOS/iOS fisik belum diuji pada perangkat keras langsung.
- **Rencana Pengembangan Lanjutan**: Pengaturan HTTPS LAN, uji instalasi di HP Android & iOS fisik, serta potensi integrasi local gateway apabila dibutuhkan di fase berikutnya.

---

## Informasi Kontribusi dan Lisensi

### Tim Proyek (terverifikasi dari [`public/camera.html`](public/camera.html))

- **152023176 — Rida Rahmaniah E.S** (*Hardware*)
- **152023170 — Shafira Aprillia** (*Website Monitoring*)
- **152023077 — Angelina Geronsiana Y** (*Aplikasi Mobile*)
- **Afiliasi**: Lab IWILL, Institut Teknologi Nasional Bandung

### Lisensi

Mengikuti metadata pada [`package.json`](package.json): **ISC** (berkas `LICENSE` terpisah belum tersedia di repository).
