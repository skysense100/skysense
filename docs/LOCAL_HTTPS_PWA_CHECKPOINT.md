# Checkpoint Local HTTPS & PWA Android — SkySense

Dokumen ini mencatat kondisi terverifikasi **SkySense Environmental Monitoring System** setelah konfigurasi **Local HTTPS** menggunakan Caddy di Windows 11, hardening jaringan/firewall lokal, otomatisasi startup lewat Windows Task Scheduler, serta instalasi dan pengujian **PWA pada perangkat Android fisik (POCO X7 Pro)**.

> **Catatan Keamanan Repository Publik:**
> Nilai konfigurasi jaringan pribadi dan identitas host lokal pada dokumen ini telah disanitasi menggunakan placeholder: `[NAMA_WIFI]`, `[IP_LAN_SERVER]`, `[IP_ROUTER]`, `[MAC_WIFI]`, `[WINDOWS_USER]`, dan `[CA_THUMBPRINT]`. Sesuaikan placeholder tersebut dengan lingkungan lokal masing-masing saat menjalankan perintah.
>
> **Rujukan pendamping (tidak diduplikasi di dokumen ini):**
> - Ringkasan fitur, struktur aplikasi, skema database, dan daftar API utama: [README.md](../README.md)
> - Instalasi Node.js, Laragon/MySQL, konfigurasi `.env`, dan uji dasar `localhost`: [README_SETUP.md](../README_SETUP.md)
> - Aturan pengembangan, validitas data, dan QA checklist: [README-INSTRUKSI.txt](../README-INSTRUKSI.txt) dan [AGENTS.md](../AGENTS.md)

---

## 1. Architecture Overview

SkySense tetap menggunakan arsitektur **backend tunggal dan database tunggal bersama**. Caddy v2.11.9 ditambahkan di depan server Node.js sebagai terminator TLS lokal (`tls internal`) agar perangkat seluler di jaringan Wi-Fi yang sama mengakses aplikasi melalui origin **HTTPS** tepercaya (`https://[IP_LAN_SERVER]:8443`) tanpa membuka port database maupun backend ke LAN.

```mermaid
flowchart LR
    Mobile["POCO X7 Pro (Android PWA) & Browser Desktop"] -->|"HTTPS / WSS :8443\nhttps://[IP_LAN_SERVER]:8443"| Caddy["Caddy v2.11.9\n(tls internal, C:\\caddy\\Caddyfile)"]
    Caddy -->|"HTTP / WS Loopback\n127.0.0.1:5000"| Node["SkySense Node.js / Express + Socket.IO\n(server.js)"]
    Node -->|"MySQL Loopback\n127.0.0.1:3306"| MySQL[("Laragon MySQL\n(bind_address = 127.0.0.1)")]
    Node -->|"Outbound HTTPS"| Cloud["Ecowitt Cloud API v3\n(Stasiun MISOL)"]
```

### Status Pengamatan Sistem & Sensor Saat Checkpoint

- **Akses HTTPS ke Web & API**: `GET /index.html`, `GET /api/ecowitt/status`, dan `GET /api/ecowitt/latest` melalui `https://[IP_LAN_SERVER]:8443` mengembalikan `HTTP 200` dengan respons data JSON aktual dari MySQL.
- **Status Perangkat Sensor (Wajib Verifikasi Lanjutan)**: Dalam pengujian terdokumentasi pada **11 Desember 2026** serta pengecekan ulang pada **13 Desember 2026**, status perangkat `skysense-ecowitt-01` masih **`offline`** dengan observasi terakhir tercatat pada **8 Desember 2026 (`14.31.46 WIB` / `2026-12-08T07:31:46.000Z`)**. Status fisik stasiun MISOL / Ecowitt Cloud masih harus diperiksa ulang sebelum dianggap beroperasi normal.

---

## 2. Network and Port Configuration

### Parameter Jaringan Terverifikasi

| Parameter | Nilai Terverifikasi | Catatan |
| :--- | :--- | :--- |
| **SSID Wi-Fi** | `[NAMA_WIFI]` | Jaringan Wi-Fi rumah/pribadi |
| **Windows Network Profile** | `Private` | Wajib `Private` agar rule firewall Caddy aktif |
| **IPv4 Laptop (Host Server)** | `[IP_LAN_SERVER]/24` | Belum terkonfirmasi *DHCP reservation* di router |
| **Gateway / Router** | `[IP_ROUTER]` | — |
| **MAC Address Wi-Fi** | `[MAC_WIFI]` | Referensi untuk DHCP reservation di router |
| **URL Akses LAN & PWA** | `https://[IP_LAN_SERVER]:8443` | Root origin aplikasi |

### Binding Port Aktual

| Layanan | Executable | Bind Address & Port | Aksesibilitas LAN | Perubahan Utama |
| :--- | :--- | :--- | :--- | :--- |
| **Caddy Reverse Proxy** | `C:\caddy\caddy.exe` (v2.11.9) | `[IP_LAN_SERVER]:8443` | Diizinkan (`LocalSubnet`, profil `Private`) | Terminasi TLS & penerus HTTP/WebSocket |
| **SkySense Backend** | `node.exe` ([server.js](../server.js)) | `127.0.0.1:5000` | **Ditolak (`REFUSED/BLOCKED`)** | `HOST` default `127.0.0.1`, fail-fast tanpa pindah ke port `5001` |
| **Database Server** | `mysqld.exe` (Laragon) | `127.0.0.1:3306` | **Ditolak (`REFUSED/BLOCKED`)** | `bind_address = 127.0.0.1` |

### Ketergantungan terhadap `[IP_LAN_SERVER]`

1. `C:\caddy\Caddyfile` mengikat situs secara eksplisit pada `https://[IP_LAN_SERVER]:8443` dengan directive `bind [IP_LAN_SERVER]`.
2. Sertifikat daun (*leaf certificate*) internal Caddy diterbitkan dengan *Subject Alternative Name (SAN)* `IP Address=[IP_LAN_SERVER]`.
3. Origin instalasi PWA dan cache Service Worker (`skysense-v2`) di HP Android terikat pada `https://[IP_LAN_SERVER]:8443`. Apabila IP DHCP laptop berubah, Caddy gagal *bind* ke alamat lama dan PWA di perangkat klien perlu mengakses ulang alamat baru atau IP perlu dikunci melalui router.

---

## 3. HTTPS and Certificate Management

### Konfigurasi Caddyfile Aktif (`C:\caddy\Caddyfile`)

```caddyfile
{
	auto_https disable_redirects
}

https://[IP_LAN_SERVER]:8443 {
	bind [IP_LAN_SERVER]
	tls internal
	reverse_proxy 127.0.0.1:5000
}
```

Caddyfile telah diformat memakai `caddy fmt --overwrite` dan lulus `caddy validate` tanpa peringatan. Directive `auto_https disable_redirects` menonaktifkan **redirect otomatis dari HTTP ke HTTPS**, bukan menonaktifkan seluruh fitur *Automatic HTTPS* (manajemen sertifikat TLS internal tetap berjalan). Status ada atau tidaknya listener pada port `80` tidak dapat disimpulkan hanya dari directive tersebut tanpa pemeriksaan runtime (misalnya melalui `Get-NetTCPConnection -LocalPort 80 -State Listen`).

### Internal CA, Trust Store Windows, & Perlindungan Private Key

- **Lokasi Root CA**: `%APPDATA%\Caddy\pki\authorities\local\root.crt` (di sistem lokal: `C:\Users\[WINDOWS_USER]\AppData\Roaming\Caddy\pki\authorities\local\root.crt`).
- **Detail Sertifikat Root Terverifikasi**:
  - **Subject / Issuer**: `CN=Caddy Local Authority - 2026 ECC Root`
  - **Thumbprint**: `[CA_THUMBPRINT]`
  - **Masa Berlaku**: `12/11/2026 5:25:47 PM` s.d. `10/19/2036 5:25:47 PM`
- **Trust Store Windows**: Terverifikasi cocok identik (`Thumbprint: [CA_THUMBPRINT]`) di `Cert:\CurrentUser\Root`. Browser Google Chrome dan Microsoft Edge membuka `https://[IP_LAN_SERVER]:8443` tanpa peringatan sertifikat, mengaktifkan `window.isSecureContext`, menjalankan Service Worker `skysense-v2`, serta melakukan upgrade Socket.IO ke `wss://`.
- **Perilaku `curl.exe` Windows**: `curl.exe` standar di Windows gagal dengan `CRYPT_E_NO_REVOCATION_CHECK` (`exit 35`) karena backend Schannel melakukan pengecekan pencabutan sertifikat online sedangkan sertifikat `tls internal` Caddy tidak memiliki endpoint CRL/OCSP. Gunakan `curl.exe --ssl-revoke-best-effort` (atau `Invoke-WebRequest` PowerShell) agar rantai CA dan SAN tetap divalidasi penuh tanpa melemahkan TLS atau memakai `-k`.
- **Aturan Kerahasiaan PKI**: Berkas `root.key` dan `intermediate.key` di `%APPDATA%\Caddy\pki\authorities\local\` **tidak pernah dibaca, disalin, dibagikan, atau dimasukkan ke repository**. Begitu pula `root.crt` **dilarang** ditaruh di folder `public/` atau di-push ke GitHub.

---

## 4. Windows Task Scheduler

Otomatisasi Caddy dikonfigurasi agar berjalan saat pengguna Windows login menggunakan akun pengguna yang memiliki folder `%APPDATA%\Caddy` (bukan `LocalSystem`, sehingga tidak membuat CA baru).

| Komponen Task Scheduler | Nilai Terverifikasi |
| :--- | :--- |
| **Nama Task** | `SkySense Caddy HTTPS` |
| **Trigger** | `AtLogOn` (saat pengguna `[WINDOWS_USER]` login) |
| **Principal / Akun** | `[WINDOWS_USER]` (`LogonType: Interactive`, `RunLevel: Limited`) |
| **Action / Launcher** | `powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "C:\caddy\start-caddy.ps1"` |
| **Script Peluncur** | `C:\caddy\start-caddy.ps1` (menjalankan `C:\caddy\caddy.exe run --config C:\caddy\Caddyfile`) |
| **Direktori Log** | `C:\caddy\logs` (`task-launcher.log`, `caddy-stderr.log`, `caddy-stdout.log`, `caddy-history.log`) |
| **Proteksi Proses Ganda** | `MultipleInstances: IgnoreNew` pada Task Scheduler **ditambah** cek proses `caddy` dan listener port `8443` di `start-caddy.ps1` |
| **Ketahanan & Restart** | `RestartCount: 3`, `RestartInterval: PT1M`, `ExecutionTimeLimit: PT0S` |

Pengujian langsung melalui `Start-ScheduledTask` telah memastikan:
1. Task dapat memicu Caddy dari kondisi berhenti dengan menggunakan `FileStorage` dan `root.crt` yang sama (`root certificate is already trusted by system`).
2. Memicu task saat Caddy sudah berjalan tidak membuat instance kedua (dicatat sebagai `SKIP` di `task-launcher.log`).

---

## 5. Windows Firewall

Audit aturan inbound Windows Firewall memverifikasi hanya trafik HTTPS lokal melalui Caddy yang dibuka ke jaringan lokal `Private`:

| Nama / Deskripsi Aturan | Profil | Arah & Aksi | Port / Scope | Status Terverifikasi |
| :--- | :--- | :--- | :--- | :--- |
| `SkySense Caddy HTTPS 8443` | `Private` | Inbound / `Allow` | `TCP 8443`, `LocalSubnet`, `C:\caddy\caddy.exe` | **`Enabled: True`** |
| `Node.js JavaScript Runtime` (TCP & UDP) | `Private` | Inbound / `Allow` | Any → `node.exe` | **`Enabled: False`** |
| `Node.js JavaScript Runtime` (TCP & UDP) | `Public` | Inbound / `Allow` | Any → `node.exe` | **`Enabled: False`** |
| `mysqld` (TCP & UDP) | `Private` | Inbound / `Allow` | Any → `mysqld.exe` | **`Enabled: False`** |
| `mysqld` (TCP & UDP) | `Public` | Inbound / `Allow` | Any → `mysqld.exe` | **`Enabled: False`** |

Pengujian koneksi TCP langsung dari IP LAN laptop (`[IP_LAN_SERVER]:5000` dan `[IP_LAN_SERVER]:3306`) menghasilkan **`REFUSED/BLOCKED`**. Aturan outbound sistem tidak diubah.

---

## 6. Android PWA Installation

Pengujian perangkat seluler fisik telah berhasil dilakukan pada **POCO X7 Pro** yang terhubung ke jaringan Wi-Fi `[NAMA_WIFI]`:

1. **Pemasangan Sertifikat Root CA di Android**:
   - Hanya file `root.crt` (tanpa `root.key`) dipindahkan secara aman ke perangkat Android.
   - Sertifikat dipasang melalui pengaturan keamanan Android (*Install a certificate → CA certificate*).
2. **Akses HTTPS & Instalasi PWA**:
   - Membuka `https://[IP_LAN_SERVER]:8443` dari browser di POCO X7 Pro menerima sertifikat internal Caddy tanpa peringatan keamanan yang memblokir akses.
   - Fitur instalasi PWA SkySense berfungsi dan aplikasi berhasil dipasang (*Add to Home Screen* / **"Pasang SkySense"**) di POCO X7 Pro.
   - Pengguna telah menguji aplikasi PWA terpasang pada perangkat Android tersebut dan mengonfirmasi seluruh pengujian berjalan sesuai harapan.

*(Catatan cakupan perangkat: pengujian perangkat keras seluler lain seperti iPhone/iOS belum dijalankan pada checkpoint ini.)*

---

## 7. Operational Startup Guide

Untuk konfigurasi awal Node.js, `.env`, dan Laragon dari nol, rujuk [README_SETUP.md](../README_SETUP.md). Untuk pengoperasian harian stack **Local HTTPS**:

1. **Pastikan jaringan Wi-Fi aktif pada `[NAMA_WIFI]`** dengan profil **`Private`** dan IPv4 `[IP_LAN_SERVER]`:
   ```powershell
   Get-NetConnectionProfile | Select-Object Name, NetworkCategory
   Get-NetIPAddress -InterfaceAlias "Wi-Fi" -AddressFamily IPv4 | Select-Object IPAddress
   ```
2. **Pastikan layanan MySQL Laragon aktif** di `127.0.0.1:3306`.
3. **Jalankan backend SkySense** dari root repository (`C:\Users\[WINDOWS_USER]\Downloads\skisen\skysense`):
   ```powershell
   node server.js
   ```
   Pastikan log menampilkan binding `http://127.0.0.1:5000`. *(Server akan berhenti fail-fast bila `127.0.0.1:5000` sudah dipakai proses lain.)*
4. **Pastikan task Caddy berjalan** (otomatis saat login; bila belum aktif, jalankan manual lewat Task Scheduler):
   ```powershell
   Get-ScheduledTask -TaskName "SkySense Caddy HTTPS" | Select-Object TaskName, State
   # Bila State = Ready (belum berjalan):
   Start-ScheduledTask -TaskName "SkySense Caddy HTTPS"
   ```
5. **Verifikasi cepat port dan respons HTTPS lokal**:
   ```powershell
   Get-NetTCPConnection -LocalPort 8443,5000,3306 -State Listen |
       Select-Object LocalAddress, LocalPort, OwningProcess | Format-Table -AutoSize
   & curl.exe --ssl-revoke-best-effort "https://[IP_LAN_SERVER]:8443/api/ecowitt/status"
   ```
6. **Menghentikan layanan secara aman**:
   - Backend Node.js: tekan `Ctrl + C` di terminal `node server.js`.
   - Caddy Task Scheduler (jika perlu dihentikan sementara): `Stop-ScheduledTask -TaskName "SkySense Caddy HTTPS"`, atau periksa log startup/error di `C:\caddy\logs\`.

---

## 8. Troubleshooting

Tabel berikut khusus menangani kendala operasional **Local HTTPS / Caddy / Task Scheduler** (untuk error dasar Node.js/MySQL/.env, lihat [README_SETUP.md](../README_SETUP.md#12-troubleshooting)):

| Gejala | Penyebab Kemungkinan | Langkah Penanganan |
| :--- | :--- | :--- |
| `https://[IP_LAN_SERVER]:8443` tidak merespons | Task `SkySense Caddy HTTPS` belum berjalan, atau IP laptop bukan `[IP_LAN_SERVER]`, atau profil Wi-Fi kembali ke `Public` | Cek `Get-NetConnectionProfile`, cek IPv4 Wi-Fi, cek `C:\caddy\logs\caddy-stderr.log` dan `task-launcher.log` |
| HTTP `502 Bad Gateway` dari Caddy | Caddy berjalan di port `8443`, namun backend `node server.js` di `127.0.0.1:5000` mati | Jalankan `node server.js` dari root repository dan pastikan mendengarkan pada `127.0.0.1:5000` |
| Task Scheduler tidak memunculkan proses baru saat dipicu | Instance `caddy.exe` lain sudah aktif, atau setting `MultipleInstances: IgnoreNew` menahan eksekusi ganda | Periksa `Get-Process caddy` dan log `C:\caddy\logs\task-launcher.log` |
| Peringatan sertifikat di HP Android | `root.crt` belum terpasang di CA user Android, atau CA lama tertinggal setelah pembuatan CA baru | Pastikan hanya `root.crt` terbaru dari `%APPDATA%\Caddy\pki\authorities\local\root.crt` yang dipasang ke CA certificate Android |
| `curl.exe` menampilkan `CRYPT_E_NO_REVOCATION_CHECK` | Schannel default meminta cek CRL/OCSP online yang tidak dimiliki CA lokal `tls internal` | Gunakan `curl.exe --ssl-revoke-best-effort` atau PowerShell `Invoke-WebRequest` tanpa menonaktifkan verifikasi sertifikat |
| Service Worker gagal diperbarui di HP setelah revisi frontend | Cache versi lama masih aktif di browser | Naikkan `SW_VERSION` di [public/service-worker.js](../public/service-worker.js) pada rilis baru lalu setujui banner **"Perbarui sekarang"** |

---

## 9. Known Limitations

1. **Status Sensor Stasiun Masih `offline`**: Pada pemeriksaan terdokumentasi 11 Desember 2026 maupun cek ulang 13 Desember 2026, stasiun MISOL / Ecowitt `skysense-ecowitt-01` masih berstatus `offline` dengan pembacaan tersimpan terakhir 8 Desember 2026. Data di Dashboard saat ini merupakan data historis terakhir, bukan pembacaan live.
2. **DHCP Reservation Belum Dikonfirmasi**: Pengikatan MAC `[MAC_WIFI]` ke IP `[IP_LAN_SERVER]` di router `[IP_ROUTER]` belum diverifikasi selesai, sehingga sewa DHCP laptop masih berisiko berubah saat lease habis atau router reboot.
3. **Terbatas pada Wi-Fi Lokal (`[NAMA_WIFI]`)**: Akses `https://[IP_LAN_SERVER]:8443` hanya berlaku di jaringan lokal yang sama dan tidak dapat dijangkau dari internet luar / jaringan seluler tanpa VPN atau hosting publik.
4. **Ketergantungan Trust CA Manual**: Perangkat klien baru harus memasang `root.crt` Caddy secara manual agar browser mempercayai HTTPS dan mengizinkan PWA.
5. **Belum Diuji di iPhone / iOS & Belum Public Production**: Instalasi PWA pada perangkat fisik iPhone/Safari dan deployment server publik (domain + Public CA + hosting Node/MySQL terkelola) belum dilakukan.

---

## 10. Next Development Tasks

1. **Konfirmasi DHCP Reservation di Router (`[IP_ROUTER]`)**: Ikat MAC Wi-Fi `[MAC_WIFI]` secara permanen ke IP `[IP_LAN_SERVER]`.
2. **Pemeriksaan Ulang Perangkat & Collector Ecowitt**: Periksa koneksi stasiun cuaca MISOL ke Ecowitt Cloud hingga `/api/ecowitt/status` kembali melaporkan `online` dengan `observed_at` terbaru.
3. **Uji Fisik PWA pada iPhone / Safari**: Uji pemasangan `root.crt`, pengaktifan *Full Trust* (*Certificate Trust Settings*), serta instalasi *Add to Home Screen* di perangkat iOS fisik.
4. **Persiapan Public Deployment (Tahap Berikutnya)**: Apabila sistem akan dibuka ke publik di luar Wi-Fi lokal, siapkan VPS/PaaS Node.js, Managed MySQL, domain resmi + Public CA TLS, pembatasan/autentikasi endpoint legacy write (`POST /api/sensor/`), serta pengelolaan backup/observabilitas produksi.
5. **Tata Kelola Git Repository**: Tinjau perubahan lokal pada [server.js](../server.js), dokumentasi (`README.md`, `README_SETUP.md`, `README-INSTRUKSI.txt`, dan dokumen checkpoint ini), serta berkas ML/backup untracked sebelum melakukan commit sesuai persetujuan tim.
