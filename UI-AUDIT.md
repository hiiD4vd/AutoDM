# Audit UI/UX & fitur: CreatorFlow / ManyChat vs dashboard kita

Sumber: screenshot CreatorFlow (Home, editor automasi) 2026-12-08 dan fitur ManyChat untuk Instagram.
Kesimpulan singkat: **mesin bot kita sudah setara untuk alur inti** (komentar → DM, tombol, follow-gate).
Yang paling jauh tertinggal adalah **UX**: dashboard v2 berupa formulir panjang, tanpa preview, tanpa
ringkasan per postingan. Versi v3 ini mengejar itu.

## 1. Tata letak (UX)

| CreatorFlow | Dashboard v2 kita | v3 |
|---|---|---|
| Sidebar kiri tetap (Home, Automations, Templates, My Content, Contacts, Rewind, Analytics) + tombol hijau "New Automation" | Menu atas sederhana | Sidebar kiri yang sama; di HP jadi menu atas |
| Home: "Today's actions" = kartu postingan terbaru, tanda postingan yang **belum** punya automasi, tombol "Set up Automation" langsung dari postingan | Tidak ada | Dibuat: kartu postingan dengan like/komentar, status automasi, tombol buat automasi untuk postingan itu |
| Performance Snapshot: DM terkirim, klik link, leads, total follower, masing-masing dengan **% vs 7 hari sebelumnya** | Angka 7 hari tanpa perbandingan | Dibuat, termasuk follower (dicatat harian oleh cron) |
| Tabel Active Automations: nama + thumbnail, DMs, Clicks, CTR, status Live, tombol Pause | Tabel tanpa CTR & thumbnail | Dibuat |
| Editor: kiri **preview HP** (tab Post / Comments / DM), kanan kartu langkah bernomor 1–4 dengan toggle | Satu formulir panjang | Dibuat: preview HP yang berubah saat mengetik |
| Pilihan "OR" yang eksklusif (postingan tertentu / postingan berikutnya / semua; kata kunci / kata apa saja; pembuka / follow / email) | Checkbox bebas, bisa kontradiktif | Dibuat sebagai pilihan tunggal per langkah |
| Saran kata kunci (link, shop, order, buy, price, ...) sebagai chip, batas 20 kata kunci | Ketik manual | Dibuat |
| "Use Template", hitungan karakter 0/1000, "Add Link" | Tidak ada | Dibuat |
| Save Draft / Start Automation di kanan atas | Satu tombol Simpan | Dibuat: Draft / Live / Pause |
| Widget mengambang DMs sent, link clicks, CTR | – | Masuk ke kartu Home |

## 2. Fitur: ada di mereka, apakah ada di kita?

| Fitur | CreatorFlow / ManyChat | Kita (v3) | Catatan kritis |
|---|---|---|---|
| Komentar postingan tertentu | Ya | Ya, bisa beberapa postingan | |
| **Postingan berikutnya (next post)** | Ya | **Baru di v3** | Postingan pertama yang terbit setelah automasi dibuat otomatis jadi target |
| Semua postingan | Ya | Ya | |
| Kata kunci / kata apa saja | Ya | Ya | |
| Balasan publik di komentar | Ya | Ya, acak dari beberapa kalimat | |
| Opening DM (pesan pembuka + tombol) | Ya | Ya | Kalau Meta menolak tombol, otomatis teks + link |
| Follow-gate | Ya | Ya | Sama-sama memakai `is_user_follow_business`; tidak bisa dicek sebelum orang membalas/menekan tombol |
| **Minta email (leads)** | Ya | **Baru di v3** | Orang membalas DM dengan email → disimpan → link dikirim. Ada di halaman Kontak + ekspor CSV |
| DM berisi link + tombol | Ya | Ya, klik dihitung | |
| Template | Ya | **Baru di v3** (4 template siap pakai) | |
| **Rewind** (proses komentar lama) | Ya | **Baru di v3** | Dibatasi Meta: hanya komentar ≤ 7 hari. Menghormati batas per jam |
| Kontak + leads | Ya | Ya + email + CSV | |
| Analitik harian | Ya | **Baru di v3** (30 hari: DM, klik, leads) | |
| Total follower + pertumbuhan | Ya | **Baru di v3** | Pertumbuhan baru terlihat setelah cron mencatat ≥ 2 hari |
| Kirim sekali per orang | ManyChat: ya | **Baru di v3** (opsi lanjutan) | Mencegah orang yang komentar 5x dapat 5 DM |
| My Content (daftar postingan) | Ya | Lewat Home + pemilih postingan | Belum halaman sendiri |
| Story reply / mention, Live, ice breakers | ManyChat: ya | Belum | Field webhook sudah ter-subscribe; pekerjaan berikutnya |
| Flow builder bercabang, AI, integrasi | ManyChat: ya | Belum | Di luar kebutuhan saat ini |
| Banyak akun, kuota DM per paket | Ya | Tidak perlu | Hanya @promptedsite; tidak ada kuota selain batas Meta |
| Follow baru → DM | Diiklankan sebagian tool | **Tidak mungkin** | Meta tidak mengirim webhook follow. Jangan percaya klaim ini |

## 3. Risiko yang harus diingat

1. **Satu private reply per komentar.** Kalau CreatorFlow/ManyChat dan bot ini memantau postingan yang
   sama, yang lebih cepat menang dan satunya gagal. Pilih satu tool per postingan.
2. **Jendela 24 jam.** Follow-gate dan email hanya bisa dilanjutkan selama 24 jam setelah orang membalas.
3. **Email dari DM** adalah data pribadi: halaman privasi harus menyebutnya (sudah ditambahkan) dan
   email kontak Anda masih kosong di halaman itu.
4. **Rewind di mode LIVE** bisa mengirim banyak DM sekaligus. Bot menahannya dengan batas per jam, tapi
   tetap cek dulu di mode uji.
5. Tombol di private reply, follow-gate, email, next post dan rewind **belum diuji dengan Instagram
   sungguhan**. Semua lulus tes otomatis; uji sekali di mode LIVE dengan akun kedua.
