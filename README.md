# Optik Backend

Backend toko kacamata (Capstone Asah 2026, tim Nexolution). Menghubungkan:

- **Frontend** Next.js: [Ramdanii19/optik](https://github.com/Ramdanii19/optik) (port 3000)
- **Layanan AI** FastAPI: [iqbalrza/asah-2026-genai](https://github.com/iqbalrza/asah-2026-genai) (port 8000)

```
Browser (optik :3000) ──► optik-backend :4000 ──► PostgreSQL (akun, katalog, pesanan, ulasan)
                                   │
                                   └──► layanan AI :8000  (/v1/face-match, /v1/frames/recommend, /v1/prescriptions/ocr)
```

Frontend **hanya memanggil backend ini**, tidak langsung ke layanan AI. Backend:

- meneruskan foto (di memori, tidak disimpan) ke layanan AI,
- mencocokkan gaya frame hasil AI dengan **katalog toko di database** (produk di layanan AI hanya contoh fiktif),
- menerjemahkan bentuk wajah (Round → Bulat, dst.) dan hasil OCR ke format form frontend,
- menyimpan akun, pesanan, dan ulasan; harga selalu dihitung di server.

Stack: Node.js 20.19+ · Express 5 · TypeScript · Prisma 7 · PostgreSQL · Zod · JWT.

## Struktur folder

```
src/
  app.ts                  menyusun middleware dan rute
  server.ts               menyalakan server
  config.ts               membaca dan memvalidasi .env
  modules/                satu folder per fitur
    auth/                 daftar, masuk, lupa kata sandi
    frames/               katalog frame
    lenses/               jenis lensa
    orders/               pesanan
    reviews/              ulasan
    face-match/           Face Match (bentuk wajah ke frame katalog)
    prescriptions/        OCR dan validasi resep
    health/               cek status
  shared/                 dipakai lintas fitur
    middleware/           auth, error, upload, rate limit
    errors.ts  prisma.ts  query.ts
  integrations/
    ai-service.ts         klien layanan AI (asah-2026-genai)
prisma/                   skema, migrasi, seed, data awal
tests/helpers.ts          server AI tiruan dan pembantu tes
```

Setiap modul berisi file dengan peran yang sama:

| File | Isi |
|---|---|
| `*.routes.ts` | rute Express: membaca request, memanggil service, mengirim response |
| `*.schema.ts` | validasi input dengan Zod |
| `*.service.ts` | logika bisnis dan query database |
| `*.test.ts` | tes integrasi modul itu |

Menambah fitur baru: buat folder di `modules/` dengan pola yang sama, lalu daftarkan router-nya di `app.ts`.

## Menjalankan dengan Docker

Cukup Docker Desktop, tidak perlu Node.js atau PostgreSQL di laptop.

```sh
cp .env.example .env
docker compose up -d --build
```

Isi `JWT_SECRET` di `.env` dulu (string acak minimal 32 karakter). Compose menjalankan tiga layanan:

| Layanan | Isi |
|---|---|
| `db` | PostgreSQL 17 Alpine, data di volume `optik_db-data`, bisa diakses dari laptop di `localhost:5433` |
| `migrate` | sekali jalan: `prisma migrate deploy` lalu seed, setelah itu berhenti |
| `api` | backend di `http://localhost:4000`, image ±66 MB, dibatasi RAM 256 MB |

Layanan AI dianggap jalan di laptop pada port 8000 (`AI_SERVICE_URL_DOCKER`, default `http://host.docker.internal:8000`). Kalau layanan AI ikut di Docker atau di server lain, ganti nilainya.

Perintah lain:

```sh
docker compose logs -f api
docker compose down
docker compose down -v
```

`down` menghentikan semua container, `down -v` sekaligus menghapus isi database.

Akun admin (opsional): isi `SEED_ADMIN_EMAIL` dan `SEED_ADMIN_PASSWORD` di `.env` sebelum `docker compose up`.

Seed berjalan setiap `docker compose up`, tetapi hanya menambah frame, lensa, dan akun admin yang belum ada. Data yang sudah diubah admin tidak ditimpa.

## Menjalankan tanpa Docker

1. Buat database `optik` di PostgreSQL (Laragon: HeidiSQL/pgAdmin, atau `createdb -U postgres optik`).
2. Salin `.env.example` menjadi `.env`, isi `DATABASE_URL` dan `JWT_SECRET`, lalu jalankan:

   ```sh
   npm install
   npx prisma migrate deploy
   npm run db:seed
   npm run dev
   ```

   `db:seed` mengisi 6 frame, 3 lensa, dan 5 ulasan dari data dummy frontend. API jalan di `http://localhost:4000`.

3. Jalankan layanan AI (repo asah-2026-genai) di port 8000, lalu cek `GET /api/health`.

Di frontend, buat `.env.local` berisi `NEXT_PUBLIC_API_URL=http://localhost:4000`.

Tes: `npm test` (butuh database yang sudah dimigrasi + di-seed; layanan AI diganti server tiruan).

## Mencoba dengan Postman

1. Di Postman: Import, lalu pilih `postman/optik-backend.postman_collection.json`.
2. Pastikan backend jalan (`docker compose up -d`).
3. Klik Send dari atas ke bawah, atau klik kanan koleksi lalu Run collection.

Tidak perlu mengatur apa pun: email akun dibuat acak, lalu token login, ID frame, dan ID pesanan tersimpan otomatis di variabel koleksi dan dipakai request berikutnya. Setiap request juga punya tes status, jadi hasil Run collection langsung terlihat hijau atau merah.

Pengecualian:

- **Face Match dan OCR resep:** pilih file foto di tab Body (field `image`). Endpoint ini juga butuh layanan AI di port 8000, tanpa itu hasilnya 503.
- **Folder Admin:** isi variabel koleksi `adminEmail` dan `adminPassword` sesuai `SEED_ADMIN_EMAIL` dan `SEED_ADMIN_PASSWORD` yang dipakai saat seed.
- **Backend di alamat lain** (misalnya server): ganti variabel `baseUrl`.

## Kontrak API

Semua error berbentuk sama dengan layanan AI:

```json
{ "error": { "code": "invalid_request", "message": "Data pesanan belum lengkap atau tidak valid.", "details": { "fields": [{ "field": "prescription.od.axis", "message": "Aksis mata kanan (OD) wajib diisi karena ada silinder." }] } } }
```

Endpoint bertanda 🔒 butuh header `Authorization: Bearer <token>`.

| Method | Endpoint | Keterangan |
|---|---|---|
| GET | `/api/health` | status database & layanan AI |
| POST | `/api/auth/register` | `{email, password, name?, phone?}` → `{user, token}` |
| POST | `/api/auth/login` | `{email, password}` → `{user, token}` |
| GET | `/api/auth/me` 🔒 | akun yang sedang masuk |
| PATCH | `/api/auth/me` 🔒 | `{name?, phone?}`; isi nomor WhatsApp agar toko bisa menghubungi pembeli |
| POST | `/api/auth/forgot-password` | `{email}`; kirim kode OTP 6 angka ke email |
| POST | `/api/auth/verify-otp` | `{email, otp}` → `{token, expiresInSeconds}` |
| POST | `/api/auth/reset-password` | `{token, password}`; `token` dari `verify-otp` |
| GET | `/api/frames` | `?q=&category=&material=&faceShape=&minPrice=&maxPrice=&sort=newest\|price_asc\|price_desc\|name&page=&limit=` |
| GET | `/api/frames/filters` | opsi filter + jumlah produk (sidebar katalog) |
| GET | `/api/frames/:id` | detail + `rating` + `similar` |
| POST/PATCH | `/api/frames`, `/api/frames/:id` 🔒 admin | versi lama; untuk dashboard pakai `/api/admin/frames` |
| GET | `/api/images/:id` | foto hasil unggahan admin |
| GET | `/api/lenses` | jenis lensa (`price` = tambahan saat checkout, `startingPrice` = harga di halaman /lensa) |
| POST | `/api/face-match` | multipart `image`, `?explain=true` → bentuk wajah + gaya + frame katalog |
| POST | `/api/chat` | chatbot toko: `{question, productId?}` → `{answer, mode, sources, products}` |
| POST | `/api/face-match/recommend` | `{shape: "Bulat"}` saat pembeli memilih bentuk sendiri |
| POST | `/api/prescriptions/ocr` | multipart `image` → nilai resep siap isi form |
| GET | `/api/cart` 🔒 | isi keranjang: `{items, count, totalPrice}` |
| POST | `/api/cart` 🔒 | `{frameId}` → isi keranjang + `added` (`false` bila sudah ada) |
| POST | `/api/cart/sync` 🔒 | `{frameIds: []}`; gabungkan keranjang dari browser setelah login |
| DELETE | `/api/cart/:frameId`, `/api/cart` 🔒 | hapus satu frame / kosongkan |
| GET/POST/DELETE | `/api/favorites` 🔒 | favorit (love), bentuknya sama persis dengan `/api/cart` |
| POST | `/api/orders` 🔒 | buat pesanan (lihat contoh) |
| GET | `/api/orders` 🔒 | riwayat pesanan sendiri (admin: `?all=true`) |
| GET | `/api/orders/:idAtauKode` 🔒 | detail pesanan |
| GET | `/api/orders/:idAtauKode/payment` 🔒 | info pembayaran QRIS simulasi (`amount`, `qrString`, `status` UNPAID/PAID/CANCELLED) |
| POST | `/api/orders/:idAtauKode/pay` 🔒 | tombol "Sudah bayar" (simulasi): tandai lunas dan kurangi stok frame |
| POST | `/api/orders/:id/cancel` 🔒 | batalkan (selama belum diproses) |
| PATCH | `/api/orders/:id/status` 🔒 admin | ubah status mentah; untuk dashboard pakai `/api/admin/orders/:id/stage` |
| GET | `/api/reviews` | `?frameId=&page=&limit=` → `items` + `summary` (rata-rata, distribusi bintang) |
| POST | `/api/reviews` 🔒 | `{frameId? / product?, rating 1-5, quote, city?}` |

Bentuk objek frame dan ulasan sama dengan interface `Frame` dan `CustomerReview` di frontend, jadi data dummy bisa langsung diganti.

### Keranjang dan favorit

Semua endpoint mengembalikan daftar terbaru, jadi frontend tidak perlu memanggil `GET` lagi setelah mengubah data. Isi `items` sama dengan objek frame di katalog, termasuk harga terkini dan `inStock`.

Satu frame hanya muncul sekali tanpa jumlah, karena satu pesanan berisi satu frame dengan satu resep. Frame otomatis keluar dari keranjang setelah pesanannya dibayar, sedangkan favorit tetap.

Pengunjung yang belum masuk tetap memakai localStorage. Setelah login, kirim isinya ke `/sync` lalu kosongkan localStorage.

### Dashboard admin

Semua endpoint butuh token akun admin: tanpa token 401, akun pembeli 403.

| Method | Endpoint | Halaman | Keterangan |
|---|---|---|---|
| GET | `/api/admin/summary` | Beranda | `?from=&to=&chart=7d\|30d\|12m\|all` → `period`, `tasks`, `chart` (`frameLens`, `lensOnly`, `frameOnly`, `revenue`) |
| GET | `/api/admin/orders` | Pesanan, Validasi, Lab, Data Resep | `?q=&stage=&type=&customerId=&from=&to=&page=&limit=` → `items`, `counts` per tahap, `pagination` |
| GET | `/api/admin/orders/:idAtauKode` | Detail | satu pesanan |
| POST | `/api/admin/orders` | Catat Pesanan | pesanan pembeli yang datang ke toko |
| PATCH | `/api/admin/orders/:idAtauKode/stage` | Pesanan, Validasi, Lab | `{stage, note?, prescription?, pd?}` |
| PATCH | `/api/admin/orders/:idAtauKode/lab` | Lab | `{table?: 1\|2, step?: 0-4, qc?: [4 boolean]}`, hanya saat `sedang-dibuat` |
| GET | `/api/admin/customers` | Pelanggan | `?q=&page=&limit=` → `items`, `stats`, `pagination` |
| POST | `/api/admin/customers` | Pelanggan | `{name, phone}`; 409 bila nomor sudah ada |
| GET | `/api/admin/frames` | Katalog | `?q=&status=all\|active\|inactive\|low_stock\|out_of_stock&category=&sort=newest\|name\|price_asc\|price_desc\|stock_asc&page=&limit=` → `items`, `counts` per status, `pagination` |
| GET | `/api/admin/frames/options` | Form katalog | isi dropdown: `categories`, `materials`, `faceShapes`, `styles` |
| GET | `/api/admin/frames/:id` | Form katalog | satu frame, termasuk yang disembunyikan |
| POST | `/api/admin/frames` | Form katalog | tambah frame |
| PATCH | `/api/admin/frames/:id` | Form katalog | ubah kolom yang dikirim saja; `{isActive: false}` menyembunyikan, `{stock: 5}` mengubah stok |
| DELETE | `/api/admin/frames/:id` | Katalog | → `{id, result, message}` |
| POST | `/api/admin/images` | Form katalog | multipart `image` (JPG, PNG, WEBP, maks 8 MB) → `{id, mimeType, size, url}` |
| POST | `/api/admin/images/try-on` | Form katalog, tombol Generate Asset | multipart `image` foto tampak depan → PNG transparan tersimpan, `{id, mimeType, size, url}` |

**Katalog.** Objek frame admin sama dengan frame di katalog, ditambah `stock`, `isActive`, `createdAt`, dan `updatedAt`. Stok dianggap menipis bila tersisa 1 sampai 3.

Menambah frame: unggah foto dulu lewat `/api/admin/images`, lalu pakai `url` hasilnya sebagai `image` atau `gallery[].src`.

```json
POST /api/admin/frames
{
  "name": "Merapi Round Silver", "description": "Frame bulat ringan", "category": "Kacamata Baca", "material": "Titanium Murni",
  "faceShapes": ["Oval", "Persegi"], "size": "50-20-142", "price": 450000, "stock": 10, "style": "round",
  "image": "https://api.optikabc.my.id/api/images/ID_GAMBAR",
  "gallery": [{ "label": "Tampak depan", "src": "https://api.optikabc.my.id/api/images/ID_GAMBAR" }],
  "weight": "18 g", "shape": "Round", "color": "Perak"
}
```

`id` dibuat otomatis dari nama. `style` dipakai rekomendasi Face Match, jadi pilih dari `options`. Data yang tidak valid ditolak 422 dengan pesan per kolom di `details.fields`.

**Aset Virtual Try-On.** Kirim foto tampak depan ke `/api/admin/images/try-on`, tampilkan `url` hasilnya sebagai pratinjau, lalu simpan ke frame sebagai `tryOnAsset`. Kirim `tryOnAsset: null` untuk melepasnya. Di katalog, `tryOnAsset` hanya muncul pada frame yang sudah punya aset.

Foto harus tepat dari depan, di latar polos yang warnanya berbeda dari frame, dengan ruang kosong di sekelilingnya. Foto yang tidak cocok ditolak 400 `invalid_image`; tampilkan `message`-nya ke admin. `details.reason` berisi `background_not_plain`, `frame_not_found`, `frame_too_small`, `frame_cropped`, atau `not_front_view`.

Menghapus frame yang punya riwayat pesanan atau ulasan akan menyembunyikannya (`result: "archived"`) supaya riwayat tetap utuh; selain itu frame dihapus permanen (`result: "deleted"`). Tampilkan kembali dengan `PATCH {"isActive": true}`.

Tanggal `from` dan `to` berformat `YYYY-MM-DD` dalam WIB. `limit` maksimal 200.

Objek pesanan admin sama dengan pesanan pembeli, ditambah `stage`, `nextStages`, `customer`, `doctor`, `adminNote`, `revisionNote`, `lab`, dan `readyAt`. Tahap dan `status` yang dilihat pembeli:

| `stage` | `status` | Bisa diubah ke |
|---|---|---|
| `menunggu-bayar` | `PENDING_PAYMENT` | `dibatalkan` |
| `perlu-dicek` | `PRESCRIPTION_REVIEW` | `sedang-dibuat`, `revisi`, `dibatalkan` |
| `revisi` | `PRESCRIPTION_REVIEW` | `sedang-dibuat`, `perlu-dicek`, `dibatalkan` |
| `sedang-dibuat` | `PROCESSING` | `siap`, `perlu-dicek`, `revisi`, `dibatalkan` |
| `siap` | `PROCESSING` | `dikirim`, `selesai`, `sedang-dibuat` |
| `dikirim` | `SHIPPED` | `selesai`, `siap` |
| `selesai` | `COMPLETED` | `siap` |
| `dibatalkan` | `CANCELLED` | - |

- Menyetujui resep: `{ "stage": "sedang-dibuat" }`, boleh sekaligus mengirim `prescription` dan `pd` hasil koreksi. Resep tidak valid ditolak 422 `invalid_prescription`.
- Meminta revisi: `{ "stage": "revisi", "note": "alasan" }`, alasan wajib. Untuk tahap lain `note` mengisi `adminNote`. Kirim `stage` yang sama untuk mengubah catatan saja.
- Pembatalan mengembalikan stok frame yang sudah dibayar. Bila dua admin mengubah pesanan bersamaan, yang kedua mendapat 409 `order_changed`.

Contoh mencatat pesanan toko. Untuk pelanggan yang sudah ada, ganti `customer` dengan `customerId`:

```json
POST /api/admin/orders
{
  "type": "FRAME_LENS", "frameId": "kudus-titanium-light", "lensId": "blue_light",
  "customer": { "name": "Rina Wulandari", "phone": "0812-3456-7890" },
  "prescription": { "od": { "sph": "-1.00", "cyl": "", "axis": "", "add": "" }, "os": { "sph": "-0.75", "cyl": "", "axis": "", "add": "" } },
  "pd": { "right": 31, "left": 31 },
  "doctor": "dr. Sari", "note": ""
}
```

Pesanan toko dianggap sudah dibayar di kasir: tanpa ongkir, stok langsung berkurang, dan masuk `perlu-dicek`. Pesanan yang dicatat dengan nama dan nomor tidak disambungkan otomatis ke akun online bernomor sama, karena nomor di akun belum diverifikasi; pakai `customerId` bila admin yakin orangnya sama.

### Lupa kata sandi (OTP)

1. `POST /api/auth/forgot-password` dengan `{email}`. Jawabannya selalu sama, terdaftar atau tidak.
2. Pembeli memasukkan 6 angka dari email. `POST /api/auth/verify-otp` dengan `{email, otp}` mengembalikan `token`. Kirim `otp` sebagai teks agar angka 0 di depan tidak hilang.
3. `POST /api/auth/reset-password` dengan `{token, password}`.

OTP berlaku 10 menit, sekali pakai, dan hangus setelah 5 kali salah. Kirim ulang dibatasi 1 kali per menit dan 5 kali per jam; permintaan yang melewati batas tetap dijawab 200 tanpa mengirim email. `token` berlaku 15 menit.

Pengiriman memakai SMTP: isi `SMTP_USER` dan `SMTP_PASS` di `.env`. Untuk Gmail, `SMTP_PASS` adalah App Password 16 huruf tanpa spasi, bukan kata sandi akun. Bila kosong, OTP dicetak ke log saat development, dan di production `forgot-password` menjawab 503 `email_unavailable`.

### Face Match

```http
POST /api/face-match?explain=true
Content-Type: multipart/form-data   (field: image, JPG/PNG/WEBP, maks 8 MB)
```

```json
{
  "faceShape": {
    "status": "ok", "display": "single", "message": "Bentuk wajah Anda kemungkinan besar Round.",
    "prediction": { "shape": "Round", "label": "Bulat", "confidence": 0.988 },
    "top2": [{ "shape": "Round", "label": "Bulat", "confidence": 0.988 }, { "shape": "Oval", "label": "Oval", "confidence": 0.01 }],
    "warnings": [],
    "choices": [{ "shape": "Heart", "label": "Hati" }, { "shape": "Oblong", "label": "Lonjong" }, "..."]
  },
  "recommendation": {
    "styles": [{ "style": "wayfarer", "name": "Wayfarer", "score": 2 }],
    "avoidStyles": [{ "style": "round", "name": "Bulat" }],
    "reason": "Wajah bulat terlihat lebih tegas dengan frame bersudut ...",
    "explanation": "Kak, ...", "explanationSource": "groq"
  },
  "frames": [{ "id": "arjuna-classic-black", "name": "Arjuna Classic Black", "...": "...", "match": { "score": 2.5, "matchedStyle": true } }]
}
```

Aturan tampilan (dari tim AI): `display` = `single` tampilkan 1 bentuk, `top2` tampilkan 2 kemungkinan, `retake` minta foto ulang. Pembeli selalu boleh memilih bentuk sendiri dari `choices` lalu memanggil `/api/face-match/recommend`.

### OCR resep

```json
{
  "isPrescription": true, "status": "ok", "needsReview": true,
  "form": { "od": { "sph": "-4.50", "cyl": "-0.75", "axis": "", "add": "" }, "os": { "sph": "+3.25", "cyl": "0.00", "axis": "", "add": "" } },
  "pd": { "total": 62, "right": null, "left": null },
  "warnings": [{ "code": "right.axis_missing", "field": "od.axis", "message": "Aksis mata kanan (OD) tidak terbaca, mohon dicek." }],
  "engine": "local", "fallbackFrom": null
}
```

`form` bisa langsung dipakai sebagai state `PrescriptionValues` di `LensOrderForm`. Sorot kolom di `warnings[].field` dan minta pembeli mengecek sebelum lanjut.

### Membuat pesanan

```json
POST /api/orders
{
  "type": "LENS_ONLY",
  "lensId": "blue_light",
  "prescription": { "od": { "sph": "-1.00", "cyl": "-0.50", "axis": "175", "add": "" }, "os": { "sph": "-0.75", "cyl": "-0.75", "axis": "180", "add": "" } },
  "prescriptionSource": "MANUAL",
  "pd": { "right": 31, "left": 31 },
  "frameWidth": 52, "bridgeWidth": 18, "frameHeight": 38, "frameType": "full_rim",
  "notes": "",
  "consent": true
}
```

Ada tiga jenis checkout:

| `type` | Isi | Wajib |
|---|---|---|
| `LENS_ONLY` | lensa saja | `lensId`, `prescription`, `pd`, `frameWidth`, `consent` |
| `FRAME_LENS` | frame + lensa | `frameId`, `lensId`, `prescription`, `pd`, `consent` |
| `FRAME_ONLY` | frame saja | `frameId` |

Contoh frame saja:

```json
POST /api/orders
{ "type": "FRAME_ONLY", "frameId": "kudus-titanium-light", "notes": "" }
```

Pada respons `FRAME_ONLY`, `lens` dan `prescription` bernilai `null`, dan `pd` berisi `null` semua. Ongkir tetap dihitung. Setelah dibayar statusnya `PROCESSING` tanpa melewati pengecekan resep, dan di dashboard admin langsung masuk tahap `siap` (bisa ke `dikirim`, `selesai`, atau `dibatalkan`).

PD boleh dikirim sebagai `{ "total": 62 }`. Bila resep diisi dari foto, kirim `"prescriptionSource": "OCR"` beserta `"prescriptionWarnings"` dari hasil OCR.

Server memvalidasi resep dengan aturan yang sama seperti layanan AI (kelipatan 0,25, aksis wajib bila ada silinder, PD 45-80 mm) serta menghitung diameter lensa dan total harga. Stok frame baru dikurangi saat pesanan dibayar. Pesanan dari OCR yang masih punya peringatan masuk `PRESCRIPTION_REVIEW` setelah dibayar agar dicek optik dulu.

Status: `PENDING_PAYMENT` → (`PRESCRIPTION_REVIEW`) → `PROCESSING` → `SHIPPED` → `COMPLETED` (atau `CANCELLED`).

### Chatbot toko

Bisa dipakai tanpa login, maksimal 20 pertanyaan per menit untuk tiap pengunjung.

```json
POST /api/chat
{ "question": "Ada frame titanium di bawah 700 ribu?" }
```

Backend menyertakan katalog aktif, stok, lensa, dan ongkir saat itu ke layanan AI. Tampilkan `answer` sebagai balasan, lalu `products` (bentuknya sama dengan item `/api/frames`) sebagai kartu produk di bawahnya. `mode` bernilai `clarification` bila informasinya tidak ada atau pembeli hanya menyapa.

Untuk pertanyaan lanjutan seperti "bahannya apa?", kirim `productId` dari produk yang sedang dibahas. Riwayat percakapan tidak disimpan di server.

### Pembayaran QRIS (simulasi)

Belum memakai payment gateway sungguhan, tidak ada uang yang berpindah.

1. Setelah `POST /api/orders`, pesanan berstatus `PENDING_PAYMENT`. Stok frame hanya dicek, belum dikurangi.
2. `GET /api/orders/:id/payment` mengembalikan `{ method: "QRIS", simulated: true, amount, status, qrString, paidAt }`. Tampilkan `qrString` sebagai gambar QR (misalnya dengan paket `qrcode.react`) beserta `amount`.
3. Tombol "Sudah bayar" memanggil `POST /api/orders/:id/pay`. Server mengurangi stok frame, mengisi `paidAt`, lalu memindahkan status ke `PROCESSING`, atau ke `PRESCRIPTION_REVIEW` bila resep dari OCR masih punya peringatan. Bila stok habis lebih dulu dibeli orang lain, hasilnya 409 `out_of_stock`.
4. Membayar dua kali atau membayar pesanan batal menghasilkan 409 `cannot_pay`. Pesanan lunas yang dibatalkan mengembalikan stok frame.

## Contoh pemakaian di frontend

Simpan sebagai `src/services/api.ts` di repo frontend. Fungsi ini melempar `{ code, message, details }` bila request gagal.

```ts
const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const res = await fetch(API + path, {
    ...init,
    headers: {
      ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  const data = await res.json();
  if (!res.ok) throw data.error;
  return data as T;
}
```

Contoh memanggil Face Match:

```ts
const form = new FormData();
form.append("image", file);
const hasil = await api("/api/face-match?explain=true", { method: "POST", body: form });
```

## CI/CD

Workflow ada di `.github/workflows/ci-cd.yml` dan berjalan di GitHub Actions setiap push ke `main` dan setiap pull request.

| Job | Isi |
|---|---|
| Cek komentar dan typecheck | `node scripts/check-comments.mjs` (gagal bila ada komentar di kode) dan `npm run typecheck` |
| Tes integrasi | PostgreSQL sementara, migrasi, seed, `npm test`, `npm run build` |
| Build image Docker | validasi `docker-compose.yml`, build image API, pastikan container menyala dan `/api/health` menjawab |
| Deploy ke server | hanya di push ke `main`, hanya bila tiga job di atas lolos dan deploy sudah diaktifkan |

### Mengaktifkan deploy

Deploy masuk ke server lewat SSH, menarik kode terbaru, lalu menjalankan `docker compose up -d --build`. Sebelum diaktifkan, job ini dilewati.

1. Siapkan server (sekali saja):

   ```sh
   git clone https://github.com/gilngns/backend-asah-2026.git ~/backend-asah-2026
   cd ~/backend-asah-2026
   cp .env.example .env
   docker compose up -d --build
   ```

   Server butuh Docker, Docker Compose, git, dan curl. Isi `.env` di server dengan `JWT_SECRET` dan `POSTGRES_PASSWORD` yang kuat, `CORS_ORIGINS` berisi domain frontend, dan `AI_SERVICE_URL_DOCKER` berisi alamat layanan AI.

2. Buat kunci SSH khusus deploy, pasang kunci publiknya di `~/.ssh/authorized_keys` server.

3. Di GitHub: Settings > Secrets and variables > Actions.

   | Jenis | Nama | Isi |
   |---|---|---|
   | Secret | `SSH_HOST` | IP atau domain server |
   | Secret | `SSH_USER` | user SSH di server |
   | Secret | `SSH_KEY` | isi kunci privat deploy |
   | Secret | `SSH_PORT` | opsional, default 22 |
   | Variable | `DEPLOY_PATH` | opsional, default `~/backend-asah-2026` |
   | Variable | `DEPLOY_ENABLED` | `true` untuk menyalakan deploy |

Setelah itu setiap push ke `main` yang lolos CI otomatis terpasang di server. Deploy berhenti dengan status gagal bila `/api/health` tidak melaporkan database `ok` dalam 60 detik.

## Catatan & yang belum

- Gaya (`style`) dua frame dummy yang belum punya `shape` di frontend (`kudus-titanium-light` → rimless, `kalimaya-honey-demi` → wayfarer) masih tebakan, cek di `prisma/seed.ts`.
- Pembayaran masih simulasi QRIS (lihat di atas), belum memakai payment gateway.
- Belum ada: data karyawan dan pengaturan toko, penyimpanan foto resep untuk admin, login Google, unggah gambar produk.
- `npm audit` melaporkan celah ReDoS di dependensi CLI Prisma (`effect`), hanya dipakai saat development. Jangan jalankan `npm audit fix --force` (menurunkan Prisma ke v6).
- Privasi: foto wajah dan resep tidak disimpan backend. Dengan `AI_OCR_ENGINE=auto|groq` foto resep dikirim layanan AI ke Groq; pakai `local` bila toko tidak mengizinkan.
