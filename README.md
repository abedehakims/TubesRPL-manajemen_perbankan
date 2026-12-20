# DanaAlir --- Sistem Manajemen Perbankan

DanaAlir adalah proyek aplikasi manajemen perbankan yang dikembangkan
sebagai Tugas Besar Rekayasa Perangkat Lunak (RPL). Proyek ini
menyediakan aplikasi berbasis web dan aplikasi mobile untuk mendukung
proses layanan perbankan serta pengelolaan data nasabah.

Repository ini juga mengangkat penerapan algoritma **Sorting** dan
**Selection** sebagai bagian dari pengolahan dan pengelolaan data pada
sistem.

## Daftar Isi

-   [Gambaran Umum](#gambaran-umum)
-   [Komponen Aplikasi](#komponen-aplikasi)
-   [Fitur dan Ruang Lingkup](#fitur-dan-ruang-lingkup)
-   [Teknologi](#teknologi)
-   [Struktur Repository](#struktur-repository)
-   [Persyaratan](#persyaratan)
-   [Instalasi dan Menjalankan
    Aplikasi](#instalasi-dan-menjalankan-aplikasi)
-   [Menjalankan Mobile di Perangkat
    Fisik](#menjalankan-mobile-di-perangkat-fisik)
-   [Pengujian](#pengujian)
-   [Keamanan](#keamanan)
-   [Kontributor](#kontributor)

## Gambaran Umum

DanaAlir dikembangkan untuk mendemonstrasikan sistem manajemen perbankan
dengan dua kanal aplikasi, yaitu web dan mobile. Pemisahan kanal ini
memungkinkan pengelolaan layanan melalui antarmuka web serta akses
melalui aplikasi mobile.

Fokus pembelajaran proyek meliputi:

-   Perancangan dan implementasi sistem manajemen perbankan.
-   Integrasi aplikasi web dan mobile dengan layanan backend.
-   Pengelolaan data serta proses layanan nasabah.
-   Penerapan konsep algoritma Sorting dan Selection.
-   Pengujian integrasi dan fungsionalitas aplikasi.

> **Catatan:** Detail fitur yang tersedia dapat berbeda mengikuti versi
> implementasi pada masing-masing folder aplikasi.

## Komponen Aplikasi

  -----------------------------------------------------------------------------------------------
  Komponen                Direktori                                       Keterangan
  ----------------------- ----------------------------------------------- -----------------------
  Aplikasi Web            `web-manajemen-perbankan/`                      Antarmuka web untuk
                                                                          sistem manajemen
                                                                          perbankan.

  Aplikasi Mobile         `mobile-manajemen-perbankan/danaalir-mobile/`   Aplikasi mobile
                                                                          DanaAlir.

  Konfigurasi dependensi  `package.json`                                  Memuat dependensi
  root                                                                    Node.js pada root
                                                                          repository.
  -----------------------------------------------------------------------------------------------

## Fitur dan Ruang Lingkup

Ruang lingkup proyek yang tercermin dari repository dan dokumentasi
pengujiannya mencakup:

-   Pengelolaan layanan dan data nasabah.
-   Dukungan akses melalui web dan mobile.
-   Proses autentikasi dan penggunaan PIN pada alur layanan tertentu.
-   Integrasi aplikasi dengan layanan backend.
-   Pengolahan data menggunakan konsep Sorting dan Selection.

Untuk daftar fitur operasional yang paling akurat, silakan merujuk
langsung pada implementasi dan antarmuka di folder aplikasi.

## Teknologi

Teknologi yang dapat diidentifikasi dari konfigurasi repository:

-   **Node.js / npm** --- pengelolaan dependensi JavaScript.
-   **Expo** --- menjalankan aplikasi mobile (berdasarkan prosedur
    pengembangan yang tersedia).
-   **Nodemailer** --- dependensi untuk kebutuhan pengiriman email.

Teknologi framework web, database, dan layanan backend mengikuti
konfigurasi pada folder masing-masing aplikasi.

## Struktur Repository

``` text
TubesRPL-manajemen_perbankan/
├── mobile-manajemen-perbankan/
│   └── danaalir-mobile/
├── web-manajemen-perbankan/
├── package.json
├── package-lock.json
├── Command center.txt
├── Proses testing.txt
├── UI Website Baru.PNG
├── UI Website Lama.jpeg
└── Vercel recovery.txt
```

`node_modules/` dapat muncul pada salinan repository lokal, tetapi
direktori tersebut merupakan hasil instalasi dependensi dan tidak perlu
dikelola secara manual.

## Persyaratan

Sebelum menjalankan proyek, siapkan:

-   Git.
-   Node.js versi 20 atau lebih baru untuk dependensi root yang
    mensyaratkannya.
-   npm.
-   Expo Go pada ponsel, jika ingin menjalankan aplikasi mobile secara
    langsung.
-   Browser modern untuk aplikasi web.

Pastikan juga layanan backend dan database yang dibutuhkan aplikasi
telah tersedia dan dikonfigurasi.

## Instalasi dan Menjalankan Aplikasi

### 1. Clone repository

``` bash
git clone https://github.com/abedehakims/TubesRPL-manajemen_perbankan.git
cd TubesRPL-manajemen_perbankan
```

### 2. Instal dependensi root

``` bash
npm install
```

### 3. Menjalankan aplikasi web

Masuk ke direktori web:

``` bash
cd web-manajemen-perbankan
```

Instal dependensi aplikasi web:

``` bash
npm install
```

Jalankan server pengembangan menggunakan script yang tersedia pada
`package.json` di direktori tersebut. Jika script pengembangannya
bernama `dev`, jalankan:

``` bash
npm run dev
```

Ikuti alamat lokal yang ditampilkan oleh terminal untuk membuka aplikasi
di browser.

### 4. Menjalankan aplikasi mobile

Buka terminal baru dari direktori root repository, kemudian jalankan:

``` bash
cd mobile-manajemen-perbankan/danaalir-mobile
npm install
npx expo start
```

Pindai QR code menggunakan Expo Go atau jalankan pada emulator yang
telah disiapkan.

> Nama script, variabel lingkungan, dan konfigurasi layanan dapat
> berbeda sesuai versi kode. Periksa file `package.json` dan konfigurasi
> `.env` pada masing-masing aplikasi sebelum menjalankan perintah.

## Menjalankan Mobile di Perangkat Fisik

Untuk menghubungkan aplikasi mobile ke server web/backend yang berjalan
di komputer:

1.  Hubungkan komputer dan ponsel ke jaringan Wi-Fi yang sama.
2.  Cari alamat IPv4 komputer melalui `ipconfig` (Windows) atau perintah
    jaringan yang sesuai pada sistem operasi Anda.
3.  Buat atau sesuaikan file `.env` di direktori
    `mobile-manajemen-perbankan/danaalir-mobile/`.
4.  Atur URL API menggunakan alamat IP komputer dan port backend yang
    benar. Contoh format:

``` env
EXPO_PUBLIC_API_URL=http://192.168.1.10:3000
```

5.  Pastikan server dapat menerima koneksi dari perangkat lain di
    jaringan lokal.
6.  Jalankan server web/backend dengan host yang dapat diakses dari
    jaringan lokal. Untuk server pengembangan yang mendukung opsi ini,
    contoh perintahnya:

``` bash
npm run dev -- --hostname 0.0.0.0
```

7.  Mulai ulang Expo dengan cache bersih:

``` bash
npx expo start -c
```

Ganti alamat IP dan port pada contoh sesuai konfigurasi lingkungan Anda.
Jangan menggunakan `localhost` sebagai alamat API dari ponsel fisik
karena alamat tersebut menunjuk ke ponsel itu sendiri.

## Pengujian

Repository menyertakan dokumen `Proses testing.txt` yang berisi prosedur
pengujian program. Pengujian yang dijelaskan mencakup persiapan data uji
dan integration testing pada titik integrasi aplikasi web/mobile dengan
layanan server.

Saat melakukan pengujian, catat sekurang-kurangnya:

-   ID atau skenario pengujian.
-   Platform yang diuji (web atau mobile).
-   Data input.
-   Hasil yang diharapkan.
-   Hasil aktual.
-   Status (Pass/Fail).
-   Bukti berupa screenshot atau log.

Gunakan data uji khusus dan lingkungan pengujian. Hindari menggunakan
data nasabah atau kredensial produksi.

## Keamanan

-   **Jangan menyimpan password, PIN, token, API key, atau data pribadi
    di README maupun repository publik.**
-   Gunakan file `.env` untuk konfigurasi lokal dan pastikan file
    tersebut masuk ke `.gitignore`.
-   Jika kredensial pernah terlanjur dipublikasikan di repository,
    segera ganti atau cabut kredensial tersebut. Menghapus teks dari
    commit terbaru saja tidak menghilangkan riwayat Git.
-   Jangan gunakan akun atau data uji yang tercantum pada dokumen
    internal untuk layanan produksi.
-   Pastikan endpoint backend dan database menerapkan autentikasi serta
    otorisasi yang sesuai.

## Kontributor

Proyek ini dikembangkan sebagai tugas besar mata kuliah Rekayasa
Perangkat Lunak.

-   Repository:
    [TubesRPL-manajemen_perbankan](https://github.com/abedehakims/TubesRPL-manajemen_perbankan)
-   Pemilik repository: [@abedehakims](https://github.com/abedehakims)

## Lisensi

Belum ada informasi lisensi yang dapat dipastikan dari dokumentasi
repository. Penggunaan ulang dan distribusi kode mengikuti ketentuan
yang ditetapkan oleh pemilik proyek.
