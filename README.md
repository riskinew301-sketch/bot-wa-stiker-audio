# Bot Stiker WhatsApp — Flowia-style MVP

Implementasi independen dengan fitur utama stiker biasa dan stiker bersuara. **Bukan source code Flowia, bukan hasil pembobolan backend, dan bukan clone lengkap SaaS Flowia.** Tidak terafiliasi dengan Flowia/Meta/WhatsApp. Panduan publik Flowia dijadikan referensi kebutuhan; source backend-nya tidak tersedia. Ghidra tidak digunakan karena ini layanan web, bukan binary lokal yang tersedia untuk dianalisis.

## Persyaratan

- Node.js **22 LTS** direkomendasikan (minimal 20).
- `ffmpeg` dan `ffprobe` di PATH. Pastikan `ffmpeg -version` dan `ffprobe -version` berhasil.
- Akun WhatsApp milikmu, sebaiknya nomor khusus pengujian.
- Internet untuk install dependency dan koneksi WhatsApp.

Windows PowerShell: install Node.js LTS dari https://nodejs.org/ dan FFmpeg dengan `winget install --id Gyan.FFmpeg --exact`, lalu buka ulang terminal VS Code. Jika instalasi winget tidak tersedia, install FFmpeg manual dan tambahkan folder `bin` ke PATH.

Ubuntu/WSL: `sudo apt update && sudo apt install ffmpeg` (Node.js dipasang terpisah).

## Jalankan di VS Code

1. Buka folder proyek `bot wa stiker audio` di VS Code (folder yang berisi `package.json`).
2. Buat file konfigurasi:

PowerShell:

```powershell
Copy-Item .env.example .env
```

Linux/macOS/WSL:

```bash
cp .env.example .env
```

3. Di terminal folder proyek:

```bash
npm ci
npm test
npm start
```

4. Scan QR terminal melalui WhatsApp → Perangkat tertaut → Tautkan perangkat.
5. Gunakan **akun WhatsApp lain** untuk mengirim perintah ke nomor bot. Pesan dari nomor bot sendiri diabaikan untuk mencegah loop. Setelah login, coba `!help`.
6. Stop dengan Ctrl+C. Jangan jalankan dua instance dengan folder `auth/` yang sama. Pakai `npm start`, bukan watch mode saat menautkan.

Sesi disimpan di `auth/`. **Jangan bagikan folder auth atau QR login.** Untuk logout, cabut perangkat dari aplikasi WhatsApp. Jika sesi rusak, stop bot lalu hapus folder auth sebelum menautkan ulang.

Saat mengunggah ke GitHub melalui Git, `.gitignore` mengecualikan `.env`, variasi `.env.*` selain `.env.example`, sesi `auth/` dan cadangan `auth-*/`, `node_modules/`, log, serta file audio lokal di `media/`. Jangan unggah file-file tersebut secara manual melalui browser; `.gitignore` tidak menyaring unggahan manual. Setelah clone, buat `.env` dari `.env.example`, jalankan `npm ci`, sediakan audio default sesuai petunjuk di bawah, lalu tautkan akun WhatsApp sendiri.

## Perintah

- `!help`: bantuan.
- `!sticker`: kirim gambar/video dengan caption ini, atau reply gambar/video dengan teks ini.
- `!soundsticker`: kirim stiker dan suara sebagai satu pesan audio-stiker; video memakai audio aslinya jika tersedia, sedangkan gambar/video tanpa audio memakai bunyi default.
- `!soundsticker custom`: kirim gambar/video dengan caption ini atau reply gambarnya, kemudian kirim audio/voice note sebagai pesan berikutnya **dalam 2 menit**. Pemilihan dipisahkan per pengirim dan chat.
- `!cancel`: batalkan pilihan custom audio.
- Alias `/sticker`, `/soundsticker`, `!s`, `!ss` tersedia.

Audio tidak perlu diberi caption. Mode custom menggunakan dua pesan, sebab voice note normal tidak memiliki caption perintah.

`media/default-audio.ogg` adalah bunyi beep demo buatan lokal. Ganti dengan audio yang kamu punya hak pakainya, atau ubah `DEFAULT_AUDIO` dalam `.env`. Pada `!soundsticker`, audio video diambil otomatis jika tersedia; audionya dipotong sesuai `MAX_AUDIO_SECONDS` (default 15 detik). Audio dan stiker dikirim bersama sebagai satu pesan. Audio-stiker menggunakan format nonresmi yang dukungannya dapat berbeda antarversi WhatsApp; menyimpan stiker ke paket stiker atau meneruskannya belum tentu mempertahankan audio di semua client.

## Batas dan perilaku

- Input unduhan dibatasi 16 MiB; output WebP untuk `!sticker` maksimum 5 MiB (dapat diatur dengan `MAX_STICKER_BYTES`). `!soundsticker` memakai batas stiker animasi 500 KiB.
- Media gambar/video baru dikonversi 512×512, dengan padding transparan.
- Video dipotong sesuai `MAX_STICKER_SECONDS` (default 15 detik).
- Audio selalu di-encode ke Ogg/Opus mono 48 kHz dan dipotong sesuai `MAX_AUDIO_SECONDS` (default 15 detik), termasuk bila sumber sudah Opus.
- WebP yang sudah jadi diteruskan apa adanya jika lolos ukuran byte: dimensi/durasi WebP existing **tidak dinormalisasi**. Pakai PNG/JPG/MP4 untuk jalur konversi yang teruji.
- Satu batch pesan diproses pada satu waktu; batch baru ketika bot sibuk diabaikan. Kirim ulang setelah hasil pertama selesai. Ini pembatas sederhana untuk uji lokal, bukan antrean produksi.
- Subproses konversi dibatasi 45 detik.
- Endpoint lokal: http://127.0.0.1:3000/health . `ok:false` sebelum WA terhubung adalah normal. Tidak ada dashboard visual; QR muncul di terminal.

## Status verifikasi dan keterbatasan penting

Terverifikasi lokal: instalasi dependency, unit tests, konversi gambar → WebP, video → animated WebP dengan RIFF length valid, audio → Ogg/Opus terpotong, proses startup dan QR penautan, serta endpoint health.

Konversi stiker dan audio diverifikasi secara lokal. Pengiriman/pemutaran audio-stiker gabungan di Android/iOS, penyimpanan ke paket stiker, dan penerusan antarclient belum dapat dijamin oleh integrasi WhatsApp Web nonresmi ini.

Ini integrasi WhatsApp Web **nonresmi**, bukan WhatsApp Cloud API. Ada risiko sesi putus atau pembatasan akun; tidak ada jaminan anti-ban. Jangan gunakan untuk spam atau pesan tanpa persetujuan. `npm audit` bukan audit keamanan menyeluruh; dependency fork tetap memiliki risiko supply-chain.

## Isi proyek

- `src/index.js`: startup + health server.
- `src/whatsapp.js`: koneksi, QR, unduhan dan handler bot.
- `src/media.js`: konversi FFmpeg.
- `src/commands.js`: parser + bantuan.
- `src/pending.js`: alur dua pesan custom audio.
- `src/limits.js`: batas ukuran unduhan.
- `tests/`: pengujian lokal tanpa login WA; integration test media perlu FFmpeg.
- `.env.example`: konfigurasi contoh tanpa rahasia.
- `package-lock.json`: dependency terkunci untuk `npm ci`.

Tidak mencakup dashboard multi-user, billing/paket, moderasi grup, bridge Discord, broadcast, penjadwalan, atau seluruh fitur Flowia. MVP ini berfokus pada kebutuhan stiker yang kamu sebut.

## Referensi publik

- https://flowia.id/compare
- https://flowia.id/terms
- https://flowia.id/panduan/format-pesan-dan-media-apa-saja-yang-didukung-oleh-bot
- https://www.npmjs.com/package/@pontalabs/baileys

Kode proyek ini berlisensi MIT. Dependency pihak ketiga memiliki lisensinya masing-masing.
