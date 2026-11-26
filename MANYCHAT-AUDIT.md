# Audit fitur ManyChat (Instagram) vs ig-dm-bot

Fokus: hanya akun @promptedsite, hanya Instagram, pakai API resmi Meta.
Status: **Ada** = sudah jalan di bot. **Dibuat sekarang** = masuk versi dashboard ini. **Nanti** = layak dibuat, belum.
**Tidak bisa** = dibatasi API Meta (ManyChat pun memakai trik atau tidak bisa).

## 1. Pemicu (trigger)

| Fitur ManyChat | Status | Catatan |
|---|---|---|
| Komentar dengan kata kunci → DM | Ada | Satu DM per komentar, maksimal 7 hari setelah komentar |
| Komentar di semua postingan / postingan tertentu | Dibuat sekarang | Pilih postingan dari daftar postingan di dashboard |
| Komentar apa pun (tanpa kata kunci) | Ada | Kosongkan kata kunci |
| Balasan publik acak di komentar | Ada | Bisa diatur di dashboard |
| Kata kunci dikirim lewat DM | Dibuat sekarang | Orang kirim DM "guide" → bot balas |
| Komentar di "next post" (postingan berikutnya) | Nanti | Butuh deteksi postingan baru |
| Balasan Story / mention di Story | Nanti | Webhook `messages` (story reply) & `mentions` sudah ter-subscribe |
| Live comments | Nanti | Field `live_comments` sudah ter-subscribe |
| Iklan "Click to DM" / ref URL (ig.me link) | Nanti | Field `messaging_referral` |
| Pesan sambutan (welcome / ice breakers) | Nanti | Diatur via Messenger Profile API |
| Follow baru → DM | Tidak bisa | Meta tidak mengirim webhook saat ada follower baru |

## 2. Isi DM

| Fitur ManyChat | Status | Catatan |
|---|---|---|
| Teks + link | Ada | |
| Pesan pembuka dengan tombol ("Kirim linknya") | Dibuat sekarang | Kalau Meta menolak tombol di private reply, otomatis jatuh ke teks + link |
| Tombol link (web_url) di DM | Dibuat sekarang | |
| Follow-gate ("follow dulu baru dapat link") | Dibuat sekarang | Cek `is_user_follow_business`, hanya setelah orang menekan tombol |
| Gambar / file di DM | Nanti | |
| Quick replies (pilihan jawaban) | Nanti | |
| Alur bercabang (flow builder visual) | Nanti | Jauh lebih besar; versi ini satu alur per automasi |
| Kumpulkan email / nomor HP | Nanti | Butuh langkah percakapan & penyimpanan data pribadi |
| Follow-up otomatis (pengingat) | Nanti | Hanya boleh dalam 24 jam setelah pesan terakhir orang itu |
| Broadcast ke semua kontak | Tidak bisa (bebas) | Meta hanya mengizinkan dalam 24 jam setelah interaksi terakhir |
| AI balas DM | Nanti | Bisa pakai Claude API, perlu kunci API |

## 3. Manajemen & analitik

| Fitur ManyChat | Status | Catatan |
|---|---|---|
| Dashboard web berpassword | Dibuat sekarang | `/admin` |
| Buat / ubah / hapus / on-off automasi | Dibuat sekarang | Tanpa deploy ulang |
| Saklar global kirim sungguhan / mode uji | Dibuat sekarang | |
| Statistik: komentar, DM terkirim, gagal, klik link | Dibuat sekarang | Klik dihitung lewat link `/go/...` |
| Log aktivitas per komentar / DM | Dibuat sekarang | |
| Daftar kontak | Dibuat sekarang | Orang yang pernah membalas/menekan tombol |
| Tag & custom field kontak | Nanti | |
| Live chat inbox (balas manual) | Nanti | Bisa dibalas langsung dari aplikasi Instagram |
| Banyak akun / tim | Tidak perlu | Hanya @promptedsite |
| Integrasi (Zapier, Sheets, Shopify) | Nanti | Bisa lewat webhook keluar |

## 4. Batasan Meta yang berlaku juga untuk ManyChat

- Private reply: **satu** per komentar, maksimal **7 hari**.
- Setelah orang membalas/menekan tombol: bebas kirim selama **24 jam**, setelah itu tidak boleh.
- Batas sekitar 750 private reply per jam per akun (bot mengantre otomatis).
- Jangan jalankan ManyChat dan bot ini pada kata kunci/postingan yang sama.
