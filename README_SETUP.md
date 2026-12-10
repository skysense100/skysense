# Panduan Instalasi & Konfigurasi Teknis SkySense (`README_SETUP.md`)

Panduan ini disusun untuk menyiapkan, mengonfigurasi, menjalankan, dan menguji **SkySense Environmental Monitoring System** pada lingkungan **Windows** menggunakan **PowerShell**, **Node.js**, dan **Laragon (MySQL)**.

---

## 1. Persyaratan Perangkat Lunak

| Komponen | Kebutuhan / Catatan |
| :--- | :--- |
| **Sistem Operasi** | Windows 10 / Windows 11 (perintah pada panduan ini menggunakan Windows PowerShell) |
| **Node.js & npm** | Node.js LTS/modern dengan `npm` (terverifikasi berjalan pada Node.js `v22.20.0` dan npm `10.9.3`) |
| **Database Server** | MySQL 8.x (direkomendasikan melalui **Laragon**) |
| **Git** | Git for Windows untuk manajemen branch `polish-web` |
| **Browser Uji** | Browser modern berbasis Chromium (Google Chrome / Microsoft Edge) untuk menguji fitur PWA pada `localhost` |
| **Kredensial Eksternal** | Akun & perangkat aktif di **Ecowitt Cloud** (`Application Key`, `API Key`, dan `MAC Address` stasiun MISOL) |

---

## 2. Persiapan Windows

1. Buka **Windows PowerShell** (disarankan PowerShell standar atau Terminal Windows).
2. Pastikan Node.js, npm, dan Git sudah dikenali di PATH:

```powershell
node -v
npm -v
git --version
```

3. Jika sebelumnya Anda memakai virtual environment Python untuk folder eksperimen `ml/` dan menemui blokir skrip aktivasi PowerShell, kebijakan eksekusi per-proses dapat diatur seperti berikut *(opsional, tidak diperlukan untuk menjalankan server web Node.js)*:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned
```

---

## 3. Persiapan Laragon dan MySQL

1. Buka aplikasi **Laragon** dan klik **Start All** (atau jalankan layanan **MySQL** saja bila Apache/Nginx tidak dipakai).
2. Pastikan port MySQL (`3306` secara default) aktif mendengarkan koneksi lokal:

```powershell
Get-NetTCPConnection -LocalPort 3306 -ErrorAction SilentlyContinue |
    Select-Object LocalAddress, LocalPort, State, OwningProcess
```

3. Jika port `3306` tidak aktif dan Anda menggunakan instalasi Laragon bawaan Windows, pastikan service MySQL di Laragon sudah menyala sebelum menjalankan [`server.js`](server.js).

---

## 4. Clone Repository

1. Masuk ke folder kerja tujuan, lalu clone repository resmi SkySense:

```powershell
git clone https://github.com/skysense100/skysense.git
cd skysense
```

2. Pastikan Anda berada di branch aktif **`polish-web`**:

```powershell
git checkout polish-web
git branch --show-current
```

*(Jika Anda sudah memiliki folder workspace lokal, cukup arahkan terminal ke root repository sejajar dengan `server.js` dan `package.json`.)*

---

## 5. Instalasi Dependency Node.js

Periksa [`package.json`](package.json) terlebih dahulu: dependency utama terdiri dari `axios`, `cors`, `dotenv`, `express` (`^5.1.0`), `mqtt`, `mysql2`, dan `socket.io`.

Jalankan instalasi dependency dari root repository:

```powershell
npm install
```

> **Penting:** [`package.json`](package.json) saat ini hanya memiliki script `"test"` placeholder dan **tidak memiliki `npm start`**. Jangan menjalankan `npm start`; gunakan `node server.js` pada tahap menjalankan server.

---

## 6. Konfigurasi Environment Variables

Repository belum menyertakan file template `.env.example`, dan file `.env` tidak di-commit ke Git karena masuk daftar [`.gitignore`](.gitignore).

Buat atau periksa file `.env` di root repository (sejajar dengan [`server.js`](server.js)). Daftar variabel berikut diverifikasi langsung dari pemakaian `process.env.*` di kode sumber backend ([`server.js`](server.js), [`db.js`](db.js), [`services/ecowittService.js`](services/ecowittService.js), [`routes/ecowittRoute.js`](routes/ecowittRoute.js), [`mqtt.js`](mqtt.js), [`scripts/migrateDeviceStatus.js`](scripts/migrateDeviceStatus.js), [`routes/predictionRoute.js`](routes/predictionRoute.js)):

### Tabel Konfigurasi `.env`

| Variabel | Wajib | Default di Kode | Fungsi |
| :--- | :--- | :--- | :--- |
| `PORT` | Tidak | `5000` | Port HTTP server Express (naik otomatis ke `port + 1` bila terpakai) |
| `DB_HOST` | Tidak | `127.0.0.1` | Host server MySQL |
| `DB_PORT` | Tidak | `3306` | Port MySQL |
| `DB_USER` | Ya | *(kosong)* | Username MySQL (placeholder, misalnya `<mysql_user>`) |
| `DB_PASS` | Ya (jika berpassword) | *(kosong)* | Password MySQL (isi kosong `=` jika Laragon lokal tanpa password, atau `<mysql_password>`) |
| `DB_NAME` | Ya | *(kosong)* | Nama database MySQL (pada konfigurasi proyek merujuk ke database monitoring cuaca seperti `weather_monitoring`) |
| `ECOWITT_APPLICATION_KEY` | Ya (untuk collector) | *(kosong)* | Application Key dari akun Ecowitt Cloud |
| `ECOWITT_API_KEY` | Ya (untuk collector) | *(kosong)* | API Key user dari akun Ecowitt Cloud |
| `ECOWITT_MAC` | Ya (untuk collector) | *(kosong)* | MAC Address perangkat gateway/stasiun MISOL di Ecowitt |
| `ECOWITT_DEVICE_ID` | Tidak | `skysense-ecowitt-01` | ID perangkat pada tabel `devices` & filter API `weather_readings` |
| `ECOWITT_POLL_INTERVAL_MS` | Tidak | `60000` | Interval polling collector Ecowitt (minimal `15000` ms) |
| `ECOWITT_STALE_AFTER_SECONDS` | Tidak | `120` | Batas usia observasi (detik) sebelum status `online` berubah menjadi `stale` |
| `MQTT_ENABLED` | Tidak | Otomatis jika `MQTT_HOST` & `MQTT_TOPIC` terisi | Mengaktifkan/menonaktifkan klien MQTT opsional (`true`/`false`) |
| `MQTT_HOST` | Jika MQTT aktif | *(kosong)* | Host broker MQTT |
| `MQTT_PORT` | Jika MQTT aktif | `1883` | Port broker MQTT |
| `MQTT_TOPIC` | Jika MQTT aktif | *(kosong)* | Topik MQTT yang di-subscribe |
| `MQTT_TLS` | Tidak | `false` | Gunakan `mqtts` bila `true` |
| `MQTT_CLIENT_ID` | Tidak | `skysense-<pid>` | Client ID klien MQTT |
| `MQTT_USERNAME` | Tidak | *(kosong)* | Username broker MQTT |
| `MQTT_PASSWORD` | Tidak | *(kosong)* | Password broker MQTT |
| `ML_API_URL` | Tidak | `http://127.0.0.1:8000` | URL API prediksi legacy *(fitur AI/ML sedang tidak aktif)* |

### Contoh Kerangka `.env` (Placeholder Aman)

Jangan pernah membagikan atau melakukan commit file `.env` yang berisi kredensial asli:

```dotenv
PORT=5000

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=<mysql_user>
DB_PASS=<mysql_password>
DB_NAME=<nama_database_mysql>

ECOWITT_APPLICATION_KEY=<ecowitt_application_key>
ECOWITT_API_KEY=<ecowitt_api_key>
ECOWITT_MAC=<mac_address_perangkat>
ECOWITT_DEVICE_ID=skysense-ecowitt-01
ECOWITT_POLL_INTERVAL_MS=15000
ECOWITT_STALE_AFTER_SECONDS=120
```

---

## 7. Pembuatan atau Pemilihan Database

> **Catatan Keterbukaan Repository:** Saat panduan ini disusun, **tidak terdapat berkas skema/dump `.sql`** di dalam repository untuk membuat database dari nol. Database target (`DB_NAME`, misalnya `weather_monitoring`) beserta struktur tabel dasar (`devices`, `weather_readings`, `data_sync_logs`, dan tabel legacy `sensor_data`) diasumsikan sudah tersedia dari setup database proyek atau diekspor dari instance MySQL Lab IWILL yang sudah ada.

1. Pastikan database di `DB_NAME` sudah dibuat di MySQL Laragon dan berisi baris perangkat target di tabel `devices` (dengan `id` sesuai `ECOWITT_DEVICE_ID`, default `skysense-ecowitt-01`).
2. Apabila tabel `devices` belum memiliki kolom status perangkat (`connection_status`, `last_checked_at`, `last_api_success_at`, `last_observed_at`, `status_message`, `last_error`), jalankan skrip migrasi non-destruktif berikut (skrip ini hanya melakukan `ALTER TABLE devices ADD COLUMN` bila kolom belum ada):

```powershell
node .\scripts\migrateDeviceStatus.js
```

Skrip akan menampilkan ringkasan kolom yang ditambahkan dan tabel status perangkat target saat ini.

---

## 8. Konfigurasi Perangkat Ecowitt & Uji Koneksi

1. Pastikan stasiun cuaca **MISOL** terhubung ke Wi-Fi dan mengirim data ke **Ecowitt Cloud**.
2. Isi `ECOWITT_APPLICATION_KEY`, `ECOWITT_API_KEY`, dan `ECOWITT_MAC` di `.env`.
3. Uji koneksi langsung ke endpoint `https://api.ecowitt.net/api/v3/device/real_time` menggunakan skrip lokal [`test-ecowitt.js`](test-ecowitt.js) sebelum menyalakan server penuh:

```powershell
node .\test-ecowitt.js
```

Jika berhasil, terminal akan menampilkan `Connection successful!`, status API, serta payload JSON pembacaan sensor aktual tanpa menulis apa pun ke database.

---

## 9. Menjalankan Server

Jalankan server backend + penyajian halaman statis dari root repository:

```powershell
node server.js
```

Keluaran log terminal yang menandakan startup sehat:
- `[DB] MySQL connection pool connected`
- `[Ecowitt] Collector started. Interval: ... ms` (kecuali variabel Ecowitt belum lengkap di `.env`)
- `[Server] SkySense backend started.` pada port `5000` (atau port berikutnya bila `5000` sedang dipakai)
- `[Server] Website: http://localhost:5000`

*(Jika `MQTT_HOST` & `MQTT_TOPIC` tidak diatur, log `[MQTT] Service disabled.` adalah kondisi normal.)*

---

## 10. Mengakses Aplikasi melalui Localhost

Buka alamat berikut di browser:

| Halaman | URL Lokal |
| :--- | :--- |
| Dashboard | `http://localhost:5000/index.html` |
| Grafik Sensor | `http://localhost:5000/grafik.html` |
| Riwayat Observasi | `http://localhost:5000/riwayat.html` |
| Status Sistem | `http://localhost:5000/status.html` |
| Tentang SkySense | `http://localhost:5000/camera.html` |
| Halaman Offline PWA | `http://localhost:5000/offline.html` |
| Halaman Prediksi Legacy (nonaktif) | `http://localhost:5000/prediksi.html` |

---

## 11. Menjalankan Pengujian

### A. Pemeriksaan Sintaks JavaScript (`node --check`)

```powershell
$files = @(
    "server.js",
    "db.js",
    "mqtt.js",
    "routes\ecowittRoute.js",
    "services\ecowittService.js",
    "public\service-worker.js",
    "public\js\common.js",
    "public\js\shell.js",
    "public\js\intro.js",
    "public\js\app.js",
    "public\js\grafik.js",
    "public\js\history.js",
    "public\js\status.js",
    "public\js\prediksi.js"
)
foreach ($f in $files) {
    node --check $f
    if ($LASTEXITCODE -ne 0) { throw "Syntax error pada $f" }
    Write-Output "OK: $f"
}
```

### B. Uji Endpoint REST API Aktif

Pastikan `node server.js` sedang berjalan, lalu uji keempat endpoint Ecowitt dari PowerShell:

```powershell
Invoke-RestMethod "http://localhost:5000/api/ecowitt/status" | ConvertTo-Json -Depth 4
Invoke-RestMethod "http://localhost:5000/api/ecowitt/latest" | ConvertTo-Json -Depth 4
Invoke-RestMethod "http://localhost:5000/api/ecowitt/history?limit=10" | Select-Object success, count, limit
Invoke-RestMethod "http://localhost:5000/api/ecowitt/sync-status" | ConvertTo-Json -Depth 4
```

### C. Verifikasi PWA di Browser

1. Buka Chrome/Edge menuju `http://localhost:5000/index.html`.
2. Buka **DevTools → Application**:
   - **Manifest**: pastikan terbaca `SkySense Environmental Monitoring System` dengan ikon `192×192` dan `512×512`.
   - **Service Workers**: pastikan `/service-worker.js` berstatus `activated and is running` (`SW_VERSION = "skysense-v2"`).
   - **Cache Storage**: pastikan hanya berisi `skysense-v2-static` dan `skysense-v2-pages`; tidak boleh ada URL `/api/*` atau `/socket.io/` di dalam cache.

---

## 12. Troubleshooting

| Gejala | Penyebab Umum | Penanganan |
| :--- | :--- | :--- |
| `[DB] Initial MySQL connection failed: ECONNREFUSED` | Service MySQL Laragon belum berjalan atau `DB_PORT` berbeda | Nyalakan MySQL di Laragon dan pastikan `DB_HOST`/`DB_PORT` sesuai |
| `[Server] Port 5000 tidak tersedia. Mencoba port 5001...` | Proses Node lain masih memakai port `5000` | Hentikan proses lama yang memegang port `5000`, lalu jalankan ulang `node server.js` |
| `[Ecowitt] Missing environment variables: ...` | `ECOWITT_APPLICATION_KEY`, `ECOWITT_API_KEY`, atau `ECOWITT_MAC` kosong di `.env` | Lengkapi ketiga variabel di `.env`, lalu jalankan `node .\test-ecowitt.js` |
| `GET /api/ecowitt/status` membalas `404 Device ... tidak ditemukan` | Baris `devices.id` yang cocok dengan `ECOWITT_DEVICE_ID` belum ada di MySQL | Periksa nilai `ECOWITT_DEVICE_ID` vs tabel `devices` |
| Status tampil `OFFLINE` atau `STALE` di UI | Perangkat MISOL sedang offline di Ecowitt Cloud atau pembacaan terakhir lebih tua dari `ECOWITT_STALE_AFTER_SECONDS` | Periksa koneksi gateway MISOL ke Ecowitt Cloud serta waktu observasi terakhir di halaman Status Sistem |
| Perubahan frontend belum terlihat setelah edit file | Browser masih memakai aset dari cache Service Worker | Di DevTools → Application → Service Workers, cek update / gunakan tombol **"Perbarui sekarang"** bila banner muncul, atau *Unregister* + *Clear site data* saat pengembangan lokal |

---

## 13. Informasi PWA dan Secure Context

- Browser hanya mengizinkan registrasi **Service Worker** dan event **`beforeinstallprompt`** pada **Secure Context** (`https://...` atau `http://localhost` / `127.0.0.1`).
- Karena itu, fitur install dan Service Worker saat ini bekerja penuh saat diakses di **`http://localhost:5000`**.
- Jika aplikasi diakses dari ponsel di jaringan LAN melalui IP HTTP biasa (misalnya `http://192.168.x.x:5000`), browser seluler akan melewati registrasi Service Worker dan dialog instalasi otomatis tidak akan muncul.
- Pengaturan **HTTPS untuk akses LAN / domain publik** serta pengujian instalasi di perangkat HP fisik belum diterapkan pada tahap ini dan menjadi agenda tahap lanjutan.

---

## 14. Cara Menghentikan Server dengan Aman

1. Pada jendela PowerShell tempat `node server.js` berjalan, tekan **`Ctrl + C`**. Server memiliki handler graceful shutdown (`SIGINT`/`SIGTERM`) yang akan menutup koneksi MQTT (jika aktif), Socket.IO, dan HTTP server dengan aman.
2. Jika proses server berjalan di latar belakang tanpa terminal interaktif, identifikasi PID pada port `5000` lalu hentikan secara terarah:

```powershell
Get-NetTCPConnection -LocalPort 5000 -State Listen |
    ForEach-Object { Get-Process -Id $_.OwningProcess }
# Ganti <PID> dengan Id proses Node yang ingin dihentikan:
Stop-Process -Id <PID>
```
