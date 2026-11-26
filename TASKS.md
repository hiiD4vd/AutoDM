# Task list: ig-dm-bot (@promptedsite)

Status per 2026-12-08: v3 live di `https://ig-dm-bot.promptedsite.workers.dev`, dashboard di `/admin` (tampilan ala CreatorFlow).
83 tes lulus (`npm test`). Audit UI/UX: `UI-AUDIT.md`. Kirim sungguhan **OFF** (CreatorFlow dipakai sampai langganan habis). **Nyala otomatis 25 Des 2026 00:00 WIB** lewat cron (setting `live_at`). Token IG: System User, tidak kedaluwarsa (dicek 2026-12-09).
Daftar fitur ManyChat dan statusnya: lihat `MANYCHAT-AUDIT.md`.

Legenda: **[Anda]** = hanya bisa Anda lakukan. **[Kode]** = bisa dikerjakan Claude.

## A. Sudah selesai

- [x] Worker + D1 + cron di Cloudflare, subdomain `promptedsite.workers.dev`
- [x] Webhook Meta tersambung, @promptedsite subscribe `comments` + `messages` + `messaging_postbacks`
- [x] Secret: `IG_ACCESS_TOKEN`, `IG_APP_SECRET`, `WEBHOOK_VERIFY_TOKEN`, `ADMIN_PASSWORD`
- [x] Tes kirim sungguhan (balasan publik + private reply) berhasil 2026-12-08
- [x] **v2:** automasi disimpan di D1, diatur dari `/admin` tanpa deploy ulang
- [x] **v2:** saklar LIVE / mode uji di dashboard
- [x] **v2:** pilih postingan tertentu atau semua postingan
- [x] **v2:** pesan pembuka dengan tombol (fallback otomatis ke teks + link kalau Meta menolak)
- [x] **v2:** follow-gate (`is_user_follow_business`)
- [x] **v2:** kata kunci lewat DM
- [x] **v2:** tombol link + hitung klik lewat `/go/<id>`
- [x] **v2:** ringkasan 7 hari, log aktivitas, daftar kontak
- [x] **v3:** sidebar + Home (kartu postingan, ringkasan performa vs 7 hari lalu, follower), tabel automasi dengan CTR/Jeda/menu
- [x] **v3:** editor dengan preview HP (Post/Komentar/DM), langkah 1–4 dengan toggle, saran kata kunci, template DM, hitungan karakter
- [x] **v3:** status Draft / Live / Dijeda per automasi, duplikat
- [x] **v3:** postingan berikutnya (next post), kata apa saja, minta email (leads), sekali per orang
- [x] **v3:** Rewind (antre komentar ≤ 7 hari), halaman Template, Kontak + CSV, Analitik 30 hari, follower harian via cron
- [x] **v3.1:** maks 3 link per DM (tiap klik dihitung), tombol "Lihat profil" di follow-gate, bahasa balasan sistem (ID/EN), maks 5 variasi balasan
- [x] **v3.3:** jadwal nyala otomatis (sidebar dashboard + cron); mode uji mencatat komentar sebagai `dry_run`, bukan `sent`
- [x] **v3.5 (2026-12-14):** Template PromptedSite jadi isi bawaan "Automasi baru" (`?template=blank` untuk kosong); login didesain ulang; admin tambahan lewat setting `admin_emails`. Domain dm.promptedsite.com gagal: zona ada di akun Cloudflare lain.
- [x] **v3.4 (2026-12-14):** cek following TANPA webhook/Publish: cron tiap menit membaca inbox (Conversations API) 4x per menit; ketukan tombol terbaca sebagai teks judul tombol (`pollInbox`, setting `inbox_cursor`). 10 automasi diubah ke langkah `follow` (tombol "Following"). Publish app Meta gagal terus (error 1540040 "Invalid Privacy Policy URL" walau URL valid) — tidak lagi dibutuhkan. Belum dites live (bot OFF).
- [x] **v3.2:** langkah "Ajak follow (tanpa syarat)" + tombol link pada private reply; 10 automasi CreatorFlow **Live** (2026-12-09)
- [x] **v3.1:** 10 automasi CreatorFlow disalin sebagai **Draft** (`data/creatorflow-import.mjs`, dibaca saja dari CreatorFlow 2026-12-08)

## B. Langkah Anda berikutnya

1. [x] Login dashboard pakai Google (hanya email di secret `ADMIN_EMAILS`). Login password sudah dihapus.
2. [ ] **[Anda]** Di dashboard: ubah automasi `guide` (teks DM, link asli) atau buat automasi baru.
3. [ ] **[Anda]** Matikan otomasi ManyChat untuk kata kunci/postingan yang sama.
4. [ ] **[Anda]** Kirim email kontak ke Claude untuk halaman `/privacy` & `/data-deletion`, lalu tempel kedua URL di Meta → App settings → Basic.
5. [ ] **[Anda]** Klik "Nyalakan kirim sungguhan" di dashboard, tes dari akun lain.

## B1. Penting: App Review Meta (dicek 2026-12-09)

- App `dm-bot` (1187887723755009) masih **Unpublished** dan `instagram_manage_messages` hanya "Ready for testing".
  Akibatnya Meta **tidak meneruskan DM & tekanan tombol** dari orang yang bukan tester app (komentar tetap masuk).
- Webhook app sudah berlangganan `comments`, `messages`, `messaging_postbacks` (2026-12-09).
- Sementara: ke-10 automasi memakai langkah **"Ajak follow (tanpa syarat)"**: ajakan follow + link + tombol Follow dalam satu DM.
- [ ] **[Anda]** Ajukan App Review (Advanced access `instagram_manage_messages`, `instagram_basic`, `instagram_manage_comments`), isi Privacy policy URL, lalu Publish.
- [ ] Setelah disetujui: kembalikan langkah ke "DM minta follow dulu" bila ingin follow-gate.

## B2. Sebelum menjalankan salinan CreatorFlow

- [ ] **[Anda]** Jeda automasi yang sama di CreatorFlow sebelum klik "Mulai automasi" di sini (satu DM per komentar: keduanya akan berebut).
- [ ] **[Anda]** Teks DM "flavor" & "scroll 3D" berisi salah ketik dari CreatorFlow: "Here's the link yHere’s ...". Ikut tersalin apa adanya.
- [ ] Gambar thumbnail salinan masih memakai gambar dari server CreatorFlow; akan hilang kalau akun CreatorFlow ditutup (buka & simpan ulang automasi untuk memakai gambar dari Instagram).

## C. Belum terverifikasi live (cek saat tes langkah B5)

- [ ] Tombol (button template) di **private reply**: kalau Meta menolak, log aktivitas menulis "Button refused, sent text instead".
- [ ] Postback tombol & follow-gate: tes dengan menekan tombol dari akun yang belum follow, lalu follow, tekan lagi.
- [ ] Daftar postingan di form automasi butuh izin baca media. Kalau muncul error 401/403, tambahkan permission `instagram_business_basic` di Meta lalu buat token baru.
- [ ] Webhook DM bisa terkirim ulang oleh Meta; tombol yang sama bisa mengirim link dua kali (belum ada dedupe per pesan).
- [ ] Langkah "minta email": anggapan bahwa `from.id` di komentar = ID pengirim di DM. Tes: komen → balas email → cek Kontak.
- [ ] Next post: postingan baru harus memicu webhook komentar dulu sebelum terkunci.
- [ ] Rewind butuh izin baca komentar; hasilnya terkirim bertahap oleh cron (maks 20 per 5 menit).

## D0. Audit fitur dari Meta dev console (2026-12-09)

Fakta: token = System User (tidak kedaluwarsa), scope: instagram_basic, instagram_manage_comments, instagram_manage_messages,
instagram_content_publish, ads_management, ads_read. App dm-bot: Unpublished. Dokumen Meta: Standard Access cukup untuk akun
yang Anda miliki sendiri, tapi app harus **Live/published** untuk menerima notifikasi dari pengguna (belum dites).

- [ ] **[Anda+Kode]** Publish app (butuh Privacy policy URL + email kontak) → tes ulang tombol "Following" dari akun non-tester
- [ ] **[Kode]** Sembunyikan komentar spam otomatis (kata terlarang) — izin sudah ada
- [ ] **[Kode]** Jadwal posting Reels/foto dari dashboard — izin `instagram_content_publish` sudah ada
- [ ] **[Kode]** Automasi komentar saat Live (`live_comments`), dan balasan saat akun di-mention
- [ ] **[Kode]** Statistik iklan & iklan Click-to-DM (`ads_read`, `messaging_referral`)
- [ ] **[Kode]** Insight per postingan (reach, plays) — butuh token baru dengan izin insights
- Setelah pesan masuk berfungsi: quick replies (maks 13), ice breakers, menu, balasan Story, inbox DM di dashboard, follow-up 24 jam, tag human agent 7 hari

## D. Fitur berikutnya (urut prioritas)

- [ ] **[Kode]** Balasan Story & mention di Story → DM
- [ ] **[Kode]** Ice breakers / pesan sambutan (Messenger Profile API)
- [ ] **[Kode]** Quick replies dan gambar di DM
- [ ] **[Kode]** Follow-up sekali dalam 24 jam
- [ ] **[Kode]** Tag kontak + ekspor CSV
- [ ] **[Kode]** Dedupe event DM berdasarkan `mid`
- [ ] **[Kode]** Job retensi: hapus data lebih dari 90 hari (sesuai teks privasi)
- [ ] **[Kode]** Batasi percobaan login dashboard
- Tidak bisa: Follow baru → DM (Meta tidak mengirim webhook follow), broadcast bebas di luar 24 jam.
