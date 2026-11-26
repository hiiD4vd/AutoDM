# Audit kritis: "Rebuild ManyChat with Claude" (comment-to-DM)

Tujuan audit: menentukan apa yang benar-benar bisa jalan lewat Instagram API resmi,
apa yang harus dibuang, dan apa yang harus diverifikasi sebelum live.

## 1. Yang harus dibuang dari scope awal

| Klaim artikel | Status | Alasan |
|---|---|---|
| Follow to DM (sambut follower baru) | Tidak bisa | Tidak ada webhook event "follow" di Instagram API. Dokumentasi hanya memberi field `is_user_follow_business` setelah ada IGSID. |
| Prompt "big" (10 fase, semua fitur ManyChat Advanced) | Tidak realistis | Puluhan integrasi, sebagian butuh partner approval (TikTok, sebagian Messenger ads). Tidak bisa diverifikasi dalam satu sesi. |
| Auto-send PDF di dalam template | Tidak bisa | PDF hanya sebagai attachment terpisah (didukung sejak changelog 19 Des 2025), bukan di generic template. |
| Live to DM, story mention, ads referral | Ditunda | Butuh field webhook, permission, dan akses tambahan yang belum diverifikasi. |
| Dashboard, inbox, AI, broadcast, CRM | Ditunda | Di luar inti "comment to DM". |

Keputusan: build hanya **comment-to-DM untuk satu akun** (inti prompt pertama).

## 2. Risiko teknis

1. **Private reply hanya satu per komentar, dalam 7 hari.** Desain harus memastikan satu komentar hanya diproses sekali (dedupe berdasarkan comment ID). Tanpa ini, retry webhook Meta menghasilkan DM ganda.
2. **Batas ~750 private reply per jam per akun.** Di atas batas harus antre dan dicoba lagi, bukan dibuang. Versi v1 hanya mencatat status `queued`; pengiriman ulang lewat cron (belum dibangun di v1, lihat TASKS.md).
3. **Tombol di private reply belum diverifikasi.** Artikel mengandalkan tombol "Send me the link". v1 memakai teks biasa dengan link. Ini juga fallback yang disarankan artikel.
4. **Format endpoint Meta harus dicek ulang.** Kode v1 memakai bentuk `POST /{ig-user-id}/messages` dengan `recipient.comment_id` untuk private reply, dan `POST /{comment-id}/replies` untuk balasan publik. Ini harus dicocokkan dengan versi API yang aktif saat Anda deploy.
5. **Webhook harus dibalas cepat.** Meta menganggap gagal jika respons lambat. Proses kerja berat lewat `ctx.waitUntil`, respons 200 segera.
6. **Abaikan komentar sendiri.** Jika tidak, bot membalas komentarnya sendiri dalam loop.
7. **Komentar lama jangan disentuh.** Hanya komentar setelah automasi aktif (timestamp dicek).

## 3. Risiko keamanan

1. **Secret tidak boleh lewat chat.** Artikel menyuruh menyalin token dan app secret ke Claude. Gunakan `wrangler secret put` langsung di terminal Anda.
2. **Verifikasi signature wajib.** Header `X-Hub-Signature-256` dicek dengan HMAC-SHA256 memakai app secret, dan dibandingkan dengan `timingSafeEqual`. Request tanpa signature valid ditolak.
3. **Verify token** untuk handshake GET disimpan sebagai secret, bukan hardcode.
4. **Dashboard harus dilindungi** (bila dibangun nanti). v1 tidak punya dashboard, jadi permukaan serangan hanya webhook dan endpoint cron.
5. **Endpoint cron tidak boleh publik.** Cron Trigger dipanggil platform, bukan lewat HTTP biasa, jadi v1 tidak mengekspos route cron.
6. **Tidak ada endpoint redirect terbuka.** Artikel memakai link redirect bertanda tangan. v1 tidak membangunnya; link langsung ke URL tujuan.

## 4. Risiko data dan kepatuhan

1. **Data pribadi tersimpan** (username, comment ID, teks komentar). Simpan minimal dan tentukan masa retensi.
2. **Halaman privasi dan halaman penghapusan data wajib** sebelum app bisa Live. v1 hanya menyiapkan rute `/privacy` dan `/data-deletion` sebagai placeholder; isi teksnya harus Anda tulis atau tinjau sendiri.
3. **Kebijakan Meta**: DM hanya sebagai respons terhadap komentar atau pesan orang tersebut. Jangan mengirim DM ke orang yang belum berinteraksi.
4. **Akses Standard vs Advanced.** Untuk akun Anda sendiri, Standard Access biasanya cukup. Advanced Access diperlukan jika app dipakai akun lain. Artikel menyebut ini tanpa konteks yang jelas.

## 5. Klaim artikel yang masih harus diverifikasi (bukan diasumsikan)

- Akun harus publik agar webhook komentar terkirim (belum ada konfirmasi).
- Harga ManyChat dan "Vercel Pro $20" (tidak relevan untuk build, tapi jangan dipakai sebagai fakta).
- Batas 750/jam: didukung dokumentasi Messenger Platform untuk akun Professional.

## 6. Kesimpulan

Build yang realistis: satu Worker Cloudflare, satu automasi comment-to-DM, dedupe, filter keyword, self-comment guard, dry run, dan simulator webhook. Ini bisa dijalankan **lokal** sekarang untuk tes. Untuk jalan sungguhan, Anda perlu menyelesaikan setup di Meta dan Cloudflare (lihat TASKS.md).
