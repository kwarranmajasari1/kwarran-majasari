/**
 * core.js — Mesin Performa Frontend "gas-scale-turbo2" + Sesi + Router + Error Reporter
 * - POST text/plain;charset=utf-8 (tanpa CORS preflight OPTIONS)
 * - SWR cache 30 detik + dedupe in-flight + epoch tulis + batcher per tik (maks 10)
 * - Prefetch idle + prefetch niat (mouseover/touchstart/focusin)
 * - sessionStorage per pengguna untuk F5 tanpa menunggu
 * - Delayed skeleton (hanya jika > 90 ms) & penjaga seq
 * - Pelapor error global yang jelas (toast & banner)
 */

(function () {
  var CFG = window.CONFIG || {};
  var DEMO_MODE = !CFG.GAS_API_URL || String(CFG.GAS_API_URL).trim() === '';

  // Daftar aksi baca (boleh diulang otomatis & digabung menjadi 1 batch)
  var BACA = {};
  'auth.config auth.boot publik.beranda publik.profil publik.berita publik.arsip admin.dashboard admin.permintaan admin.berita admin.profil admin.pengurus admin.arsip admin.daftar admin.log notif.kuras'
    .split(/\s+/).forEach(function (a) { BACA[a] = 1; });

  // Utilitas umum
  window.esc = function (s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  window.debounce = function (fn, ms) {
    var t;
    return function () {
      var a = arguments, s = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(s, a); }, ms);
    };
  };

  window.fmtTanggal = function (str) {
    if (!str) return '-';
    var s = String(str).slice(0, 10);
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return str;
    var bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return parseInt(m[3], 10) + ' ' + (bulan[parseInt(m[2], 10) - 1] || m[2]) + ' ' + m[1];
  };

  window.fmtUkuran = function (b) {
    var n = Number(b || 0);
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(0) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  };

  window.inisial = function (nama) {
    var parts = String(nama || 'KM').trim().split(/\s+/);
    return ((parts[0] || '')[0] || 'K').toUpperCase() + ((parts[1] || '')[0] || '').toUpperCase();
  };

  function hashData(d) {
    var s = JSON.stringify(d || ''), h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return h;
  }

  function jeda(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }

  // Baca berkas sebagai base64 untuk upload ke Drive
  window.bacaFileBase64 = function (file, maxMb) {
    maxMb = maxMb || 15;
    return new Promise(function (ok, gagal) {
      if (!file) return ok(null);
      if (file.size > maxMb * 1024 * 1024) {
        return gagal(new Error('Ukuran berkas "' + file.name + '" melebihi batas ' + maxMb + ' MB.'));
      }
      var r = new FileReader();
      r.onload = function () { ok({ base64: r.result, nama: file.name, mime: file.type || 'application/octet-stream', size: file.size }); };
      r.onerror = function () { gagal(new Error('Gagal membaca berkas.')); };
      r.readAsDataURL(file);
    });
  };

  // Pelapor error & Toast
  window.Toast = {
    tampil: function (pesan, jenis, durasi) {
      jenis = jenis || 'info';
      durasi = durasi || (jenis === 'error' ? 5000 : 3200);
      var root = document.getElementById('toast-root');
      if (!root) return;
      var el = document.createElement('div');
      el.className = 'toast ' + jenis;
      var ico = jenis === 'success' ? 'check-circle' : jenis === 'error' ? 'alert-circle' : 'shield-check';
      el.innerHTML = ikon(ico, 18) + '<span>' + esc(pesan) + '</span>';
      root.appendChild(el);
      setTimeout(function () {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.2s ease';
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
      }, durasi);
    },
    sukses: function (p) { this.tampil(p, 'success'); },
    error: function (p) { this.tampil(p, 'error', 6000); },
    info: function (p) { this.tampil(p, 'info'); },
    warn: function (p) { this.tampil(p, 'warn', 4500); }
  };

  // Tangkap error tak tertangani agar user selalu tahu bila ada error
  window.addEventListener('error', function (ev) {
    if (ev && ev.message) {
      console.error('[Error Aplikasi]', ev.message, ev.filename, ev.lineno);
    }
  });
  window.addEventListener('unhandledrejection', function (ev) {
    var msg = (ev && ev.reason && ev.reason.message) || 'Terjadi gangguan yang tidak terduga.';
    console.error('[Unhandled Rejection]', msg);
    if (msg.indexOf('Script error') === -1) {
      Toast.error(msg);
    }
  });

  // Bilah progres atas
  var Muat = {
    n: 0,
    el: function () { return document.getElementById('top-progress'); },
    mulai: function () {
      this.n++;
      var el = this.el();
      if (el) { el.classList.remove('selesai'); el.classList.add('aktif'); }
    },
    selesai: function () {
      this.n = Math.max(0, this.n - 1);
      if (this.n > 0) return;
      var el = this.el();
      if (el) {
        el.classList.remove('aktif');
        el.classList.add('selesai');
        setTimeout(function () { if (Muat.n === 0) el.classList.remove('selesai'); }, 350);
      }
    }
  };

  // Modal helper
  window.Modal = {
    buka: function (html, wide) {
      var root = document.getElementById('modal-root');
      root.innerHTML = '<div class="modal-backdrop" id="active-modal"><div class="modal-box ' + (wide ? 'wide' : '') + '" role="dialog" aria-modal="true">' + html + '</div></div>';
      var bd = document.getElementById('active-modal');
      bd.addEventListener('click', function (e) { if (e.target === bd) Modal.tutup(); });
      var xBtns = bd.querySelectorAll('[data-close-modal]');
      xBtns.forEach(function (b) { b.addEventListener('click', function () { Modal.tutup(); }); });
      return bd;
    },
    tutup: function () {
      var root = document.getElementById('modal-root');
      if (root) root.innerHTML = '';
    }
  };

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') Modal.tutup();
  });

  // =========================================================================
  // DATA PRATINJAU (Hanya dipakai jika GAS_API_URL di config.js masih kosong)
  // =========================================================================
  var DEMO_DB = {
    profil: {
      nama_organisasi: 'Kwarran Majasari',
      hero_badge: 'Portal Informasi Resmi',
      hero_judul: 'GERAKAN PRAMUKA KWARTIR RANTING MAJASARI',
      hero_deskripsi: 'Pusat informasi resmi, dokumentasi kegiatan kepramukaan, serta layanan arsip dokumen bagi pembina, peserta didik, dan masyarakat di Kecamatan Majasari, Kabupaten Pandeglang.',
      hero_background_jpg: '',
      struktur_organisasi_jpg: '',
      visi: 'Terwujudnya Kwartir Ranting Majasari yang unggul, berkarakter, mandiri, dan berdaya saing dalam membina generasi muda Pramuka yang beriman, bertakwa, serta berwawasan kebangsaan di Kabupaten Pandeglang.',
      misi: 'Menyelenggarakan pendidikan kepramukaan yang relevan, menarik, dan sesuai perkembangan zaman bagi peserta didik.\nMeningkatkan kualitas dan kapasitas pembina serta pengurus gugus depan di wilayah Kecamatan Majasari.\nMemperkuat tata kelola organisasi yang transparan, tertib administrasi, dan berbasis layanan digital.\nMenggerakkan bakti masyarakat dan kepedulian lingkungan sebagai wujud pengamalan Tri Satya dan Dasa Darma.',
      sambutan_foto: '',
      sambutan_nama_jabatan: 'Kak H. Ahmad Fauzi, S.Pd., M.M. — Ketua Kwartir Ranting Majasari',
      sambutan_teks: 'Salam Pramuka! Kehadiran portal resmi Kwarran Majasari merupakan langkah nyata kami dalam menghadirkan keterbukaan informasi, mempercepat layanan administrasi gugus depan, serta mendokumentasikan semangat pengabdian generasi muda di Kecamatan Majasari.',
      legalitas_nomor_sk: '014/28.01.14-A/SK/2023',
      legalitas_tahun_aktif: '2023 – 2026',
      legalitas_penetap: 'Kwartir Cabang Gerakan Pramuka Kabupaten Pandeglang',
      kontak_alamat: 'Jl. Raya Majasari No. 12, Kecamatan Majasari, Kabupaten Pandeglang, Banten 42211',
      kontak_email: 'sekretariat@kwarranmajasari.or.id',
      kontak_ig: 'https://instagram.com',
      kontak_yt: 'https://youtube.com',
      kontak_web: 'https://kwarranmajasari.or.id'
    },
    berita: [
      { id: 'BRT-001', judul: 'Lomba Tingkat II Penggalang Kwarran Majasari Berlangsung Meriah', ringkasan: 'Ratusan peserta Penggalang dari berbagai gugus depan mengikuti perlombaan ketangkasan, pionering, dan wawasan kepramukaan di Lapangan Majasari.', tautan_medsos: 'https://instagram.com', foto_drive_url: '', kategori: 'Penggalang', tanggal: '2025-05-14', status_tayang: 'Tampil' },
      { id: 'BRT-002', judul: 'Karang Pamitran Pembina Gugus Depan Se-Majasari', ringkasan: 'Forum silaturahmi dan peningkatan kapasitas pembina dalam menyusun program latihan peserta didik yang menarik dan menantang.', tautan_medsos: 'https://instagram.com', foto_drive_url: '', kategori: 'Pembina', tanggal: '2025-05-08', status_tayang: 'Tampil' },
      { id: 'BRT-003', judul: 'Aksi Bakti Sosial & Penanaman Pohon Dewan Kerja Ranting', ringkasan: 'Dewan Kerja Ranting Majasari mengajak Pramuka Penegak dan Pandega menanam 250 bibit pohon produktif sebagai wujud kepedulian lingkungan.', tautan_medsos: 'https://instagram.com', foto_drive_url: '', kategori: 'Penegak', tanggal: '2025-05-02', status_tayang: 'Tampil' },
      { id: 'BRT-004', judul: 'Rapat Kerja Ranting (Rakerran) Kwarran Majasari Tahun 2025', ringkasan: 'Pengurus Kwarran bersama seluruh Ketua Mabigus menyusun program kerja strategis dan kalender kegiatan tahunan.', tautan_medsos: 'https://instagram.com', foto_drive_url: '', kategori: 'Kegiatan', tanggal: '2025-04-25', status_tayang: 'Tampil' },
      { id: 'BRT-005', judul: 'Pelatihan Pionering & Tali-Temali Tingkat Ranting Majasari', ringkasan: 'Regu-regu Penggalang berlatih membuat konstruksi menara pandang dan jembatan darurat bersama tim pelatih Kwarran.', tautan_medsos: 'https://instagram.com', foto_drive_url: '', kategori: 'Penggalang', tanggal: '2025-04-18', status_tayang: 'Tampil' },
      { id: 'BRT-006', judul: 'Draf Jadwal Kursus Mahir Dasar (KMD) Pembina 2025', ringkasan: 'Draft rencana pelaksanaan KMD angkatan ke-4 yang masih menunggu konfirmasi jadwal Pusdiklatcab.', tautan_medsos: 'https://instagram.com', foto_drive_url: '', kategori: 'Pembina', tanggal: '2025-04-10', status_tayang: 'Sembunyi' }
    ],
    pengurus: [
      { id: 'PGR-001', nama: 'Kak H. Ahmad Fauzi, S.Pd., M.M.', jabatan: 'Ketua Kwartir Ranting', periode: '2023–2026', foto_url: '', urutan: 1, status_aktif: 'Aktif' },
      { id: 'PGR-002', nama: 'Kak Budi Santoso, S.Pd.', jabatan: 'Sekretaris Kwarran', periode: '2023–2026', foto_url: '', urutan: 2, status_aktif: 'Aktif' },
      { id: 'PGR-003', nama: 'Kak Hj. Dede Rosita, S.E.', jabatan: 'Bendahara Kwarran', periode: '2023–2026', foto_url: '', urutan: 3, status_aktif: 'Aktif' },
      { id: 'PGR-004', nama: 'Kak Siti Aminah, S.Pd.', jabatan: 'Andalan Ranting Bidang Humas & Informasi', periode: '2023–2026', foto_url: '', urutan: 4, status_aktif: 'Aktif' }
    ],
    arsip: [
      { id: 'ARS-001', judul: 'Surat Keputusan Susunan Pengurus Kwarran Majasari Masa Bakti 2023–2026', jenis: 'SK & Surat', nomor_dokumen: '014/28.01.14-A/SK/2023', tanggal: '2025-01-12', tautan_unduh: 'https://drive.google.com', akses_unduh: 'Langsung', ukuran_byte: 420000 },
      { id: 'ARS-002', judul: 'Panduan Teknis Pelaksanaan Lomba Tingkat II (LT-II) Penggalang', jenis: 'Panduan', nomor_dokumen: 'Juknis No. 003/2025', tanggal: '2025-02-04', tautan_unduh: 'https://drive.google.com', akses_unduh: 'Langsung', ukuran_byte: 890000 },
      { id: 'ARS-003', judul: 'Laporan Pertanggungjawaban Keuangan Jambore Ranting Majasari 2024', jenis: 'Laporan', nomor_dokumen: 'LPJ No. 008/2024', tanggal: '2024-12-28', tautan_unduh: '', akses_unduh: 'Melalui Persetujuan', ukuran_byte: 1240000 },
      { id: 'ARS-004', judul: 'Formulir Pendaftaran Gugus Depan & Pendataan Potensi Anggota 2025', jenis: 'Formulir', nomor_dokumen: 'Form No. 001/2025', tanggal: '2025-01-18', tautan_unduh: 'https://drive.google.com', akses_unduh: 'Langsung', ukuran_byte: 180000 },
      { id: 'ARS-005', judul: 'Notulensi Rapat Kerja Ranting (Rakerran) Kwarran Majasari 2025', jenis: 'Laporan', nomor_dokumen: 'BA No. 002/2025', tanggal: '2025-02-10', tautan_unduh: '', akses_unduh: 'Melalui Persetujuan', ukuran_byte: 640000 }
    ],
    permintaan: [
      { id: 'REQ-2505-A1B2', id_arsip: 'ARS-003', judul_arsip: 'Laporan Pertanggungjawaban Keuangan Jambore Ranting Majasari 2024', email_pemohon: 'rina.wulandari@gmail.com', asal_instansi: 'Gudep SMAN 1 Majasari', tanggal: '2025-05-14', status: 'Menunggu', catatan_admin: '' },
      { id: 'REQ-2505-C3D4', id_arsip: 'ARS-005', judul_arsip: 'Notulensi Rapat Kerja Ranting (Rakerran) Kwarran Majasari 2025', email_pemohon: 'ahmad.fauzi@smpn2majasari.sch.id', asal_instansi: 'SMPN 2 Majasari', tanggal: '2025-05-13', status: 'Menunggu', catatan_admin: '' }
    ],
    admins: [
      { id: 'ADM-001', email: 'superadmin@kwarranmajasari.or.id', nama: 'Kak Budi Santoso', peran: 'Super Admin', status_aktif: 'Aktif' },
      { id: 'ADM-002', email: 'humas@kwarranmajasari.or.id', nama: 'Kak Siti Aminah', peran: 'Editor', status_aktif: 'Aktif' }
    ],
    logs: [
      { id: 'LOG-1', waktu: '2025-05-14 14:32', email_pelaku: 'superadmin@kwarranmajasari.or.id', aksi: 'Tambah Berita', objek: 'Lomba Tingkat II Penggalang' },
      { id: 'LOG-2', waktu: '2025-05-13 10:15', email_pelaku: 'humas@kwarranmajasari.or.id', aksi: 'Unggah Dokumen', objek: 'Juknis LT-II 2025' }
    ]
  };

  function demoDispatch(action, p) {
    p = p || {};
    if (action === 'batch') {
      return { ok: true, data: (p.calls || []).map(function (c) { return demoDispatch(c.action, c.payload); }), ms: 12, v: 'demo' };
    }
    if (action === 'auth.config') return { ok: true, data: { appName: 'Portal Resmi Kwarran Majasari', googleEnabled: false, googleClientId: '' }, ms: 5 };
    if (action === 'publik.beranda') {
      var bt = DEMO_DB.berita.filter(function (b) { return b.status_tayang === 'Tampil'; }).slice(0, 3);
      return { ok: true, data: { profil: DEMO_DB.profil, beritaTerbaru: bt, statistik: { berita: bt.length, arsip: DEMO_DB.arsip.length, pengurus: DEMO_DB.pengurus.length } }, ms: 8 };
    }
    if (action === 'publik.profil') return { ok: true, data: { profil: DEMO_DB.profil, pengurus: DEMO_DB.pengurus }, ms: 8 };
    if (action === 'publik.berita') {
      var kw = String(p.q || '').toLowerCase(), kat = p.kategori || 'Semua';
      var list = DEMO_DB.berita.filter(function (b) {
        if (b.status_tayang !== 'Tampil') return false;
        if (kat !== 'Semua' && b.kategori !== kat) return false;
        if (kw && (b.judul + ' ' + b.ringkasan).toLowerCase().indexOf(kw) === -1) return false;
        return true;
      });
      var pg = Math.max(1, parseInt(p.page, 10) || 1), lim = parseInt(p.limit, 10) || 6;
      return { ok: true, data: { items: list.slice((pg - 1) * lim, pg * lim), page: pg, limit: lim, total: list.length, totalPages: Math.max(1, Math.ceil(list.length / lim)) }, ms: 10 };
    }
    if (action === 'publik.arsip') {
      var akw = String(p.q || '').toLowerCase(), j = p.jenis || 'Semua';
      var alist = DEMO_DB.arsip.filter(function (a) {
        if (j !== 'Semua' && a.jenis !== j) return false;
        if (akw && (a.judul + ' ' + a.nomor_dokumen).toLowerCase().indexOf(akw) === -1) return false;
        return true;
      });
      return { ok: true, data: { items: alist, page: 1, limit: 20, total: alist.length, totalPages: 1 }, ms: 9 };
    }
    if (action === 'publik.mintaArsip') {
      return { ok: false, error: { code: 'DEMO_MODE', message: 'Mode Pratinjau aktif: isi GAS_API_URL di js/config.js agar permintaan arsip benar-benar tersimpan dan terkirim via email.' } };
    }
    return { ok: false, error: { code: 'DEMO_MODE', message: 'Mode Pratinjau hanya menampilkan data contoh publik. Hubungkan backend GAS di js/config.js untuk mengakses fitur Admin penuh.' } };
  }

  // =========================================================================
  // API CLIENT (gas-scale-turbo2 §4.1)
  // =========================================================================
  function ApiError(code, message, fields) {
    this.code = code || 'SERVER';
    this.message = message || 'Terjadi kesalahan.';
    this.fields = fields || null;
  }
  ApiError.prototype = Object.create(Error.prototype);

  window.API = {
    token: '',
    demoMode: DEMO_MODE,
    lastMs: 0,
    versiServer: '',
    panggil: function (action, payload, o) {
      o = o || {};
      var self = this;
      if (this.demoMode) {
        return jeda(60).then(function () {
          var res = demoDispatch(action, payload);
          if (!res.ok) throw new ApiError((res.error || {}).code, (res.error || {}).message);
          return o.lengkap ? res : res.data;
        });
      }
      var req = { action: action, token: this.token, payload: payload || {} };
      if (o.sesudah) req.payload._sesudah = o.sesudah;
      if (!o.diam) Muat.mulai();

      return this._kirim(req, o, 0).then(function (res) {
        if (!o.diam) Muat.selesai();
        if (res.tokenBaru) { self.token = res.tokenBaru; Sesi.simpanToken(res.tokenBaru); }
        if (res.ms != null) self.lastMs = res.ms;
        if (res.v) self.versiServer = res.v;
        if (res.nq > 0) kurasNotif();
        if (!res.ok) {
          var er = res.error || {};
          if (er.code === 'AUTH_REQUIRED' && action !== 'auth.loginDarurat' && action !== 'auth.loginGoogle') {
            Sesi.berakhir(er.message);
          }
          throw new ApiError(er.code, er.message, er.fields);
        }
        if (!BACA[action] && action !== 'batch') Data.setelahTulis(o.sesudah, res.sesudah);
        return o.lengkap ? res : res.data;
      }, function (err) {
        if (!o.diam) Muat.selesai();
        throw err instanceof ApiError ? err : new ApiError('JARINGAN', (err && err.message) || 'Tidak dapat terhubung ke server.');
      });
    },
    _kirim: function (req, o, coba) {
      var self = this;
      var ctrl = window.AbortController ? new AbortController() : null;
      var batas = setTimeout(function () { if (ctrl) ctrl.abort(); }, o.batasMs || 45000);
      var bolehUlang = BACA[req.action] || req.action === 'batch';

      return fetch(CFG.GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // simple request: TANPA preflight CORS
        body: JSON.stringify(req),
        redirect: 'follow',
        signal: ctrl ? ctrl.signal : undefined
      })
        .then(function (r) {
          clearTimeout(batas);
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        })
        .then(function (t) {
          try { return JSON.parse(t); }
          catch (e) { throw new Error('Respons server bukan JSON. Pastikan URL /exec benar dan akses deploy "Anyone".'); }
        })
        .then(function (res) {
          if (!res.ok && res.error && res.error.code === 'SERVER_BUSY' && coba < 2) {
            return jeda(700 * (coba + 1)).then(function () { return self._kirim(req, o, coba + 1); });
          }
          return res;
        }, function (err) {
          clearTimeout(batas);
          if (bolehUlang && coba < 2) {
            return jeda(600 * (coba + 1)).then(function () { return self._kirim(req, o, coba + 1); });
          }
          throw new ApiError('JARINGAN', err && err.name === 'AbortError'
            ? 'Server tidak merespons (batas waktu habis). Silakan coba lagi.'
            : 'Tidak dapat terhubung ke server GAS. Periksa koneksi internet Anda.');
        });
    },
    hangatkan: function (lingkup) {
      if (this.demoMode) return;
      try {
        var k = 'warm_' + lingkup, t = +sessionStorage.getItem(k) || 0;
        if (Date.now() - t < 240000) return;
        sessionStorage.setItem(k, String(Date.now()));
        fetch(CFG.GAS_API_URL + '?w=' + encodeURIComponent(lingkup), { mode: 'no-cors' }).catch(function () {});
      } catch (e) {}
    }
  };

  var kurasNotif = debounce(function () {
    API.panggil('notif.kuras', {}, { diam: true }).catch(function () {});
  }, 600);

  // =========================================================================
  // LAPISAN DATA: SWR + Dedupe + Epoch + Batcher + Prefetch (turbo2 §4.2)
  // =========================================================================
  window.Data = {
    c: {},
    inflight: {},
    epoch: 0,
    dipakai: {},
    antre: null,
    SEGAR: 30000,
    kunci: function (a, p) { return a + '|' + JSON.stringify(p || {}); },
    ambil: function (a, p, o) {
      o = o || {};
      var k = this.kunci(a, p), e = this.c[k], segar = o.ttl == null ? this.SEGAR : o.ttl;
      this.dipakai[k] = 1;
      if (e && !o.paksa && !e.tulis) {
        if (e.basi || Date.now() - e.t > segar) this._jaringan(a, p, k, true);
        return Promise.resolve(e.d);
      }
      return this._jaringan(a, p, k, false);
    },
    _jaringan: function (a, p, k, latar) {
      var self = this, ep = this.epoch;
      if (this.inflight[k]) return this.inflight[k];
      var pr = this._antre(a, p, latar).then(function (d) {
        delete self.inflight[k];
        if (ep !== self.epoch && latar) return d;
        var lama = self.c[k], h = hashData(d);
        self.c[k] = { d: d, t: Date.now(), h: h };
        self.simpanSesi();
        if (latar && lama && lama.h !== h && self.dipakai[k]) Router.segarkanDiam();
        return d;
      }, function (er) {
        delete self.inflight[k];
        if (latar) return null;
        throw er;
      });
      this.inflight[k] = pr;
      return pr;
    },
    _antre: function (a, p, diam) {
      var self = this;
      return new Promise(function (ok, gagal) {
        if (!self.antre) {
          self.antre = [];
          setTimeout(function () { self._kirimAntre(); }, 0);
        }
        self.antre.push({ a: a, p: p, ok: ok, gagal: gagal, diam: diam });
      });
    },
    _kirimAntre: function () {
      var q = this.antre;
      this.antre = null;
      while (q && q.length) {
        var paket = q.splice(0, 10);
        if (paket.length === 1) {
          var j = paket[0];
          API.panggil(j.a, j.p, { diam: j.diam }).then(j.ok, j.gagal);
          continue;
        }
        (function (paket) {
          API.panggil('batch', { calls: paket.map(function (x) { return { action: x.a, payload: x.p }; }) }, {
            diam: paket.every(function (x) { return x.diam; })
          }).then(function (hasil) {
            paket.forEach(function (x, i) {
              var r = hasil[i] || {};
              if (r.tokenBaru) { API.token = r.tokenBaru; Sesi.simpanToken(r.tokenBaru); }
              if (r.ok) x.ok(r.data);
              else x.gagal(new ApiError((r.error || {}).code, (r.error || {}).message));
            });
          }, function (er) {
            paket.forEach(function (x) { x.gagal(er); });
          });
        })(paket);
      }
    },
    setelahTulis: function (minta, hasil) {
      this.epoch++;
      var c = this.c, self = this;
      Object.keys(c).forEach(function (k) { c[k].basi = true; c[k].tulis = true; });
      (hasil || []).forEach(function (r, i) {
        var q = minta && minta[i];
        if (r && r.ok && q) self.c[self.kunci(q[0], q[1])] = { d: r.data, t: Date.now(), h: hashData(r.data) };
      });
      this.simpanSesi();
    },
    hapusSemua: function () {
      this.c = {};
      this.inflight = {};
      this.epoch++;
      try { sessionStorage.removeItem('kw_swr_' + Sesi.uid()); } catch (e) {}
    },
    prefetch: function (daftar, segera) {
      var self = this;
      var f = function () {
        (daftar || []).forEach(function (x) {
          var k = self.kunci(x[0], x[1]);
          if (!self.c[k] && !self.inflight[k]) self._jaringan(x[0], x[1] || {}, k, true);
        });
      };
      if (segera) f();
      else if (window.requestIdleCallback) requestIdleCallback(f, { timeout: 2200 });
      else setTimeout(f, 800);
    },
    simpanSesi: debounce(function () {
      try {
        var o = {};
        Object.keys(Data.c)
          .sort(function (a, b) { return Data.c[b].t - Data.c[a].t; })
          .slice(0, 25)
          .forEach(function (k) { o[k] = Data.c[k]; });
        sessionStorage.setItem('kw_swr_' + Sesi.uid(), JSON.stringify(o));
      } catch (e) {}
    }, 800),
    pulihkanSesi: function () {
      try {
        var o = JSON.parse(sessionStorage.getItem('kw_swr_' + Sesi.uid()) || '{}');
        Object.keys(o).forEach(function (k) { o[k].basi = true; Data.c[k] = o[k]; });
      } catch (e) {}
    }
  };

  window.Q = function (a, p, o) { return Data.ambil(a, p, o); };
  window.T = function (a, p, o) { return API.panggil(a, p, o); };

  // =========================================================================
  // MANAJEMEN SESI (sessionStorage — tidak menyimpan data sensitif di localStorage)
  // =========================================================================
  window.Sesi = {
    boot: null,
    me: null,
    uid: function () { return (this.me && this.me.id) || 'publik'; },
    simpan: function (token, me) {
      API.token = token;
      this.me = me;
      try {
        sessionStorage.setItem('kw_token', token);
        sessionStorage.setItem('kw_me', JSON.stringify(me));
      } catch (e) {}
    },
    simpanToken: function (token) {
      API.token = token;
      try { sessionStorage.setItem('kw_token', token); } catch (e) {}
    },
    terapkanBoot: function (b) {
      this.boot = b;
      this.me = b.me;
      if (b.branding && b.branding.logo_url !== undefined) Shell.terapkanLogo(b.branding.logo_url);
      try {
        sessionStorage.setItem('kw_boot', JSON.stringify(b));
        sessionStorage.setItem('kw_me', JSON.stringify(b.me));
      } catch (e) {}
    },
    muatDariStorage: function () {
      try {
        var tok = sessionStorage.getItem('kw_token');
        var me = sessionStorage.getItem('kw_me');
        var bt = sessionStorage.getItem('kw_boot');
        if (tok) API.token = tok;
        if (me) this.me = JSON.parse(me);
        if (bt) this.boot = JSON.parse(bt);
      } catch (e) {}
    },
    hapus: function () {
      Data.hapusSemua();
      API.token = '';
      this.boot = null;
      this.me = null;
      try {
        sessionStorage.removeItem('kw_token');
        sessionStorage.removeItem('kw_me');
        sessionStorage.removeItem('kw_boot');
      } catch (e) {}
    },
    berakhir: function (pesan) {
      this.hapus();
      Toast.warn(pesan || 'Sesi Anda berakhir. Silakan masuk kembali.');
      Router.ke('login');
    }
  };

  // =========================================================================
  // ROUTER INSTAN (Skeleton tertunda 90ms + penjaga seq + prefetch niat)
  // =========================================================================
  window.Halaman = {};
  window.HST = {}; // State filter/tab per halaman

  window.Router = {
    seq: 0,
    aktif: null,
    daftar: function (id, def) { Halaman[id] = def; },
    parseHash: function () {
      var raw = (location.hash || '#/').replace(/^#\/?/, '');
      var parts = raw.split('?');
      var path = (parts[0] || '').replace(/\/+$/, '');
      var id = path ? path.replace(/\//g, '-') : 'beranda';
      if (!Halaman[id]) id = 'beranda';
      var q = {};
      if (parts[1]) {
        parts[1].split('&').forEach(function (kv) {
          var p = kv.split('=');
          if (p[0]) q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
        });
      }
      return { id: id, q: q };
    },
    ke: function (id, q) {
      var path = id === 'beranda' ? '' : id.replace(/-/g, '/');
      var qs = '';
      if (q && Object.keys(q).length) {
        qs = '?' + Object.keys(q).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(q[k]); }).join('&');
      }
      var target = '#/' + path + qs;
      if (location.hash === target) this.tampilkan();
      else location.hash = target;
    },
    tampilkan: function (opsi) {
      opsi = opsi || {};
      var r = this.parseHash();
      var def = Halaman[r.id];
      if (!def) return;

      // Proteksi halaman Admin
      if (def.perluAuth && !API.token) {
        return this.ke('login');
      }
      if (def.hanyaSuper && (!Sesi.me || Sesi.me.peran !== 'Super Admin')) {
        Toast.warn('Halaman ini khusus Super Admin.');
        return this.ke('admin');
      }

      var mySeq = ++this.seq;
      this.aktif = { id: r.id, q: r.q, def: def };
      Data.dipakai = {};

      var app = document.getElementById('app');
      var scrollLama = window.scrollY;
      if (!opsi.diam) window.scrollTo(0, 0);

      // Siapkan shell (Publik / Login / Admin)
      var shellHost = def.layout === 'admin'
        ? Shell.pastikanAdmin(r.id)
        : def.layout === 'blank'
          ? Shell.pastikanBlank()
          : Shell.pastikanPublik(r.id);

      // Skeleton tertunda 90ms (data dari cache tampil tanpa kedip!)
      var selesai = false;
      var skelTimer = null;
      if (!opsi.diam) {
        skelTimer = setTimeout(function () {
          if (!selesai && mySeq === Router.seq) {
            shellHost.innerHTML = '<div class="container section"><div class="skel skel-card"></div><div class="skel skel-line w-60"></div><div class="skel skel-line w-40"></div></div>';
          }
        }, 90);
      } else {
        shellHost.classList.add('memuat-ulang');
      }

      var elBaru = document.createElement('div');
      var ctx = {
        id: r.id,
        q: r.q,
        el: elBaru,
        basi: function () { return mySeq !== Router.seq; },
        muatUlang: function (diam) { Router.tampilkan({ diam: diam !== false }); },
        nanti: function (fn) { setTimeout(function () { if (mySeq === Router.seq) fn(); }, 0); }
      };

      Promise.resolve().then(function () {
        return def.render(ctx);
      }).then(function () {
        selesai = true;
        if (skelTimer) clearTimeout(skelTimer);
        if (mySeq !== Router.seq) return;
        shellHost.classList.remove('memuat-ulang');
        shellHost.innerHTML = '';
        if (!opsi.diam) elBaru.classList.add('page-enter');
        shellHost.appendChild(elBaru);
        if (def.bind) def.bind(elBaru, ctx);
        if (opsi.diam) window.scrollTo(0, scrollLama);
      }).catch(function (err) {
        selesai = true;
        if (skelTimer) clearTimeout(skelTimer);
        if (mySeq !== Router.seq) return;
        shellHost.classList.remove('memuat-ulang');
        var msg = (err && err.message) || 'Gagal memuat halaman.';
        shellHost.innerHTML = '<div class="container section"><div class="card empty-state">'
          + ikon('alert-circle', 40)
          + '<h4>Gagal Memuat Data</h4>'
          + '<p>' + esc(msg) + '</p>'
          + '<button class="btn btn-primary mt-2" id="btn-retry-page">' + ikon('refresh', 16) + ' Coba Lagi</button>'
          + '</div></div>';
        var rb = document.getElementById('btn-retry-page');
        if (rb) rb.addEventListener('click', function () { Router.tampilkan(); });
        Toast.error(msg);
      });
    },
    segarkanDiam: debounce(function () {
      if (Router.aktif) Router.tampilkan({ diam: true });
    }, 140)
  };

  // Prefetch saat kursor/jari/fokus mendekati tautan menu (gas-scale-turbo2 §4.4)
  var niatTerakhir = {};
  ['mouseover', 'touchstart', 'focusin'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      var a = e.target && e.target.closest && e.target.closest('a[href^="#/"]');
      if (!a) return;
      var raw = a.getAttribute('href').slice(2).split('?')[0].replace(/\/+$/, '');
      var id = raw ? raw.replace(/\//g, '-') : 'beranda';
      var d = Halaman[id];
      if (!d || !d.muat || (d.perluAuth && !API.token)) return;
      if (Date.now() - (niatTerakhir[id] || 0) < 30000) return;
      niatTerakhir[id] = Date.now();
      Data.prefetch(d.muat({}), true);
    }, { passive: true });
  });

  // =========================================================================
  // SHELL (Publik Header/Drawer/Footer & Admin Sidebar/Bottom Nav)
  // =========================================================================
  window.Shell = {
    mode: '',
    bannerHtml: function () {
      if (!API.demoMode) return '';
      return '<div class="sys-banner">' + ikon('alert-circle', 16)
        + '<span>Mode Pratinjau: isi <code>GAS_API_URL</code> di <code>js/config.js</code> untuk menghubungkan ke database Google Sheets.</span></div>';
    },
    pastikanBlank: function () {
      var app = document.getElementById('app');
      this.mode = 'blank';
      app.innerHTML = this.bannerHtml() + '<div id="view-host"></div>';
      return document.getElementById('view-host');
    },
    pastikanPublik: function (aktifId) {
      var app = document.getElementById('app');
      if (this.mode !== 'publik') {
        this.mode = 'publik';
        app.innerHTML = this.bannerHtml()
          + '<header class="pub-header"><div class="container pub-header-inner">'
          + '  <a href="#/" class="brand"><span class="brand-badge">' + ikon('logo', 20) + '</span><span>Kwarran Majasari</span></a>'
          + '  <nav class="pub-nav" id="pub-nav">'
          + '    <a href="#/" data-nav="beranda">Beranda</a>'
          + '    <a href="#/profil" data-nav="profil">Profil Organisasi</a>'
          + '    <a href="#/berita" data-nav="berita">Berita & Kegiatan</a>'
          + '    <a href="#/arsip" data-nav="arsip">Arsip Dokumen</a>'
          + '  </nav>'
          + '  <div class="row">'
          + '    <button type="button" class="btn-admin-nav btn-pwa-install" data-pwa-install style="display:none;background:rgba(253,241,223,0.16);color:#FDF1DF;border:1px solid rgba(253,241,223,0.35)">' + ikon('download', 15) + ' Pasang</button>'
          + '    <a href="#/login" class="btn-admin-nav">' + ikon('shield-check', 16) + ' Panel Admin</a>'
          + '    <button class="hamburger-btn" id="btn-drawer-open" aria-label="Buka menu">' + ikon('menu', 22) + '</button>'
          + '  </div>'
          + '</div></header>'
          + '<div class="drawer-backdrop" id="drawer-bd"></div>'
          + '<aside class="mobile-drawer" id="mobile-drawer" aria-label="Menu navigasi">'
          + '  <div class="drawer-head"><span class="brand"><span class="brand-badge">' + ikon('logo', 18) + '</span>Kwarran Majasari</span><button id="btn-drawer-close" style="color:#fff" aria-label="Tutup menu">' + ikon('x', 22) + '</button></div>'
          + '  <div class="drawer-links" id="drawer-links">'
          + '    <a href="#/" data-nav="beranda">' + ikon('home', 18) + ' Beranda</a>'
          + '    <a href="#/profil" data-nav="profil">' + ikon('landmark', 18) + ' Profil Organisasi</a>'
          + '    <a href="#/berita" data-nav="berita">' + ikon('newspaper', 18) + ' Berita & Kegiatan</a>'
          + '    <a href="#/arsip" data-nav="arsip">' + ikon('folder', 18) + ' Arsip Dokumen</a>'
          + '  </div>'
          + '  <div class="drawer-foot" style="display:flex;flex-direction:column;gap:8px">'
          + '    <button type="button" class="btn btn-secondary btn-block btn-pwa-install" data-pwa-install style="display:none">' + ikon('download', 17) + ' Pasang Aplikasi</button>'
          + '    <a href="#/login" class="btn btn-primary btn-block">' + ikon('shield-check', 17) + ' Panel Admin</a>'
          + '  </div>'
          + '</aside>'
          + '<main id="view-host"></main>'
          + '<footer class="pub-footer" id="pub-footer"><div class="container">'
          + '  <div class="footer-grid">'
          + '    <div><h4>Kwartir Ranting Majasari</h4><p id="ft-alamat">Jl. Raya Majasari No. 12, Kecamatan Majasari, Kabupaten Pandeglang, Banten 42211</p></div>'
          + '    <div><h4>Email Resmi</h4><p id="ft-email">sekretariat@kwarranmajasari.or.id</p></div>'
          + '    <div><h4>Media Sosial</h4><div class="social-row"><a id="ft-ig" class="social-btn" href="https://instagram.com" target="_blank" rel="noopener" aria-label="Instagram">' + ikon('instagram', 18) + '</a><a id="ft-yt" class="social-btn" href="https://youtube.com" target="_blank" rel="noopener" aria-label="YouTube">' + ikon('youtube', 18) + '</a><a id="ft-web" class="social-btn" href="#/" aria-label="Website">' + ikon('globe', 18) + '</a></div></div>'
          + '    <div><h4>Navigasi</h4><ul><li><a href="#/">Beranda</a></li><li><a href="#/profil">Profil Organisasi</a></li><li><a href="#/berita">Berita & Kegiatan</a></li><li><a href="#/arsip">Arsip Dokumen</a></li></ul></div>'
          + '  </div>'
          + '  <div class="footer-bottom" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px"><span>© ' + new Date().getFullYear() + ' Kwartir Ranting Gerakan Pramuka Kecamatan Majasari, Kabupaten Pandeglang.</span><span class="row"><a href="./privacy.html">Kebijakan Privasi</a> · <a href="./terms.html">Syarat &amp; Ketentuan</a></span></div>'
          + '</div></footer>';

        var openBtn = document.getElementById('btn-drawer-open');
        var closeBtn = document.getElementById('btn-drawer-close');
        var bd = document.getElementById('drawer-bd');
        var dr = document.getElementById('mobile-drawer');
        var tutup = function () { dr.classList.remove('open'); bd.classList.remove('open'); };
        openBtn.addEventListener('click', function () { dr.classList.add('open'); bd.classList.add('open'); });
        closeBtn.addEventListener('click', tutup);
        bd.addEventListener('click', tutup);
        dr.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', tutup); });
        PWA.sinkronTombol();
      }

      this.terapkanLogo(this.logoTersimpan());
      document.querySelectorAll('[data-nav]').forEach(function (a) {
        a.classList.toggle('active', a.getAttribute('data-nav') === aktifId);
      });
      return document.getElementById('view-host');
    },
    pastikanAdmin: function (aktifId) {
      var app = document.getElementById('app');
      if (this.mode !== 'admin') {
        this.mode = 'admin';
        app.innerHTML = this.bannerHtml()
          + '<div class="admin-shell">'
          + '  <aside class="admin-sidebar">'
          + '    <div class="admin-brand"><span class="brand-badge">' + ikon('logo', 20) + '</span><div><div class="admin-brand-title">Panel Admin</div><div class="admin-brand-sub">Kwarran Majasari</div></div></div>'
          + '    <nav class="admin-nav" id="admin-nav"></nav>'
          + '    <div class="admin-sidebar-foot">'
          + '      <a href="#/" style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:10px;font-size:14px;color:rgba(255,255,255,.82)">' + ikon('external-link', 17) + ' Lihat Situs Publik</a>'
          + '      <button id="btn-logout" style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:10px;font-size:14px;color:#FFD3B8;text-align:left;width:100%">' + ikon('log-out', 17) + ' Keluar</button>'
          + '    </div>'
          + '  </aside>'
          + '  <div class="admin-main">'
          + '    <header class="admin-topbar">'
          + '      <div class="admin-topbar-title" id="admin-title">Dashboard</div>'
          + '      <div class="row">'
          + '        <button class="btn btn-outline btn-sm" id="btn-refresh-admin" title="Segarkan data">' + ikon('refresh', 15) + '</button>'
          + '        <div class="admin-user"><div class="admin-avatar" id="adm-ava">KM</div><div class="admin-user-info"><div class="admin-user-name" id="adm-name">Admin</div><div class="admin-user-role" id="adm-role">Pengurus</div></div></div>'
          + '      </div>'
          + '    </header>'
          + '    <main class="admin-body" id="view-host"></main>'
          + '  </div>'
          + '  <nav class="admin-bottom-nav" id="admin-bottom-nav"></nav>'
          + '</div>';

        document.getElementById('btn-logout').addEventListener('click', function () {
          Sesi.hapus();
          Toast.info('Anda telah keluar dari Panel Admin.');
          Router.ke('beranda');
        });
        document.getElementById('btn-refresh-admin').addEventListener('click', function () {
          Data.hapusSemua();
          Router.tampilkan({ diam: false });
          Toast.info('Memuat ulang data terbaru...');
        });
      }

      this.gambarMenuAdmin(aktifId);
      this.terapkanLogo(this.logoTersimpan());
      return document.getElementById('view-host');
    },
    logoTersimpan: function () {
      try { return sessionStorage.getItem('kw_logo') || ''; } catch (e) { return ''; }
    },
    terapkanLogo: function (url) {
      if (url === undefined || url === null) return;
      try { sessionStorage.setItem('kw_logo', url); } catch (e) {}
      var html20 = url ? '<img src="' + esc(url) + '" alt="Logo" style="width:100%;height:100%;object-fit:cover;border-radius:50%">' : ikon('logo', 20);
      var html30 = url ? '<img src="' + esc(url) + '" alt="Logo" style="width:100%;height:100%;object-fit:cover;border-radius:16px">' : ikon('logo', 30);
      document.querySelectorAll('.brand-badge').forEach(function (el) { el.innerHTML = html20; });
      document.querySelectorAll('.login-logo').forEach(function (el) { el.innerHTML = html30; });
      if (url) {
        var fav = document.querySelector('link[rel="icon"]');
        if (fav) fav.href = url;
      }
    },
    gambarMenuAdmin: function (aktifId) {
      var me = Sesi.me || { nama: 'Admin', peran: 'Editor' };
      var badge = (Sesi.boot && Sesi.boot.badge && Sesi.boot.badge.permintaanMenunggu) || 0;
      var isSuper = me.peran === 'Super Admin';
      var menus = [
        { id: 'admin', label: 'Dashboard', short: 'Dashboard', ikon: 'layout-dashboard', href: '#/admin' },
        { id: 'admin-permintaan', label: 'Permintaan Arsip', short: 'Permintaan', ikon: 'inbox', href: '#/admin/permintaan', badge: badge },
        { id: 'admin-konten', label: 'Konten Admin', short: 'Konten', ikon: 'file-edit', href: '#/admin/konten' },
        { id: 'admin-arsip', label: 'Arsip Admin', short: 'Arsip', ikon: 'folder', href: '#/admin/arsip' }
      ];
      if (isSuper) menus.push({ id: 'admin-log', label: 'Admin & Log', short: 'Lainnya', ikon: 'shield', href: '#/admin/log' });

      var nav = document.getElementById('admin-nav');
      if (nav) {
        nav.innerHTML = menus.map(function (m) {
          return '<a href="' + m.href + '" class="' + (aktifId === m.id ? 'active' : '') + '">'
            + ikon(m.ikon, 18) + '<span>' + esc(m.label) + '</span>'
            + (m.badge > 0 ? '<span class="nav-badge">' + m.badge + '</span>' : '')
            + '</a>';
        }).join('');
      }
      var bnav = document.getElementById('admin-bottom-nav');
      if (bnav) {
        bnav.innerHTML = menus.map(function (m) {
          return '<a href="' + m.href + '" class="' + (aktifId === m.id ? 'active' : '') + '">'
            + ikon(m.ikon, 20) + '<span>' + esc(m.short) + '</span>'
            + (m.badge > 0 ? '<span class="bnav-dot">' + m.badge + '</span>' : '')
            + '</a>';
        }).join('');
      }
      var titleMap = {
        admin: 'Dashboard',
        'admin-permintaan': 'Permintaan Arsip',
        'admin-konten': 'Konten Admin',
        'admin-arsip': 'Arsip Admin',
        'admin-log': 'Admin & Log Aktivitas'
      };
      var t = document.getElementById('admin-title');
      if (t) t.textContent = titleMap[aktifId] || 'Panel Admin';
      var ava = document.getElementById('adm-ava');
      if (ava) ava.textContent = inisial(me.nama);
      var nm = document.getElementById('adm-name');
      if (nm) nm.textContent = me.nama;
      var rl = document.getElementById('adm-role');
      if (rl) rl.textContent = me.peran;
    },
    perbaruiFooter: function (profil) {
      if (!profil) return;
      var al = document.getElementById('ft-alamat');
      if (al && profil.kontak_alamat) al.textContent = profil.kontak_alamat;
      var em = document.getElementById('ft-email');
      if (em && profil.kontak_email) em.textContent = profil.kontak_email;
      var ig = document.getElementById('ft-ig');
      if (ig && profil.kontak_ig) ig.href = profil.kontak_ig;
      var yt = document.getElementById('ft-yt');
      if (yt && profil.kontak_yt) yt.href = profil.kontak_yt;
      var wb = document.getElementById('ft-web');
      if (wb && profil.kontak_web) wb.href = profil.kontak_web;
    }
  };

  // =========================================================================
  // INSTALL PROMPT PWA (gas-pwa-github: Add to Home Screen + Panduan iOS)
  // =========================================================================
  window.PWA = {
    promptEvent: null,
    isIos: function () { return /iphone|ipad|ipod/i.test(navigator.userAgent); },
    isStandalone: function () {
      return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    },
    sinkronTombol: function () {
      var tampil = !this.isStandalone() && (!!this.promptEvent || this.isIos());
      document.querySelectorAll('[data-pwa-install]').forEach(function (btn) {
        btn.style.display = tampil ? '' : 'none';
      });
    },
    pasang: function () {
      var self = this;
      if (self.promptEvent) {
        self.promptEvent.prompt();
        self.promptEvent.userChoice.then(function (res) {
          if (res && res.outcome === 'accepted') Toast.sukses('Portal Resmi Kwarran Majasari berhasil dipasang!');
          self.promptEvent = null;
          self.sinkronTombol();
        });
      } else if (self.isIos()) {
        Modal.buka(
          '<div class="modal-head"><h3>Pasang di Layar Utama (iPhone/iPad)</h3><button data-close-modal aria-label="Tutup">' + ikon('x', 20) + '</button></div>'
          + '<ol style="margin:0;padding-left:20px;line-height:1.75">'
          + '  <li>Ketuk ikon <strong>Bagikan (Share)</strong> di bilah bawah Safari.</li>'
          + '  <li>Gulir ke bawah lalu pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.</li>'
          + '  <li>Ketuk <strong>Tambah (Add)</strong> di pojok kanan atas.</li>'
          + '</ol>'
          + '<div class="modal-foot"><button type="button" class="btn btn-primary" data-close-modal>Mengerti</button></div>'
        );
      }
    }
  };

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    PWA.promptEvent = e;
    PWA.sinkronTombol();
  });
  window.addEventListener('appinstalled', function () {
    PWA.promptEvent = null;
    PWA.sinkronTombol();
    Toast.sukses('Aplikasi berhasil dipasang di perangkat Anda!');
  });
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest && e.target.closest('[data-pwa-install]');
    if (btn) PWA.pasang();
  });

  // Bootstrap aplikasi saat DOM siap
  document.addEventListener('DOMContentLoaded', function () {
    Sesi.muatDariStorage();
    Data.pulihkanSesi();

    // Hangatkan backend GAS secara ringan (no-cors)
    API.hangatkan('publik');

    // Registrasi Service Worker (path relatif ./ agar aman di sub-folder GitHub Pages)
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('./sw.js').catch(function (err) {
        console.warn('PWA Service Worker gagal didaftarkan:', err);
      });
    }

    window.addEventListener('hashchange', function () { Router.tampilkan(); });
    Router.tampilkan();

    // Idle prefetch halaman publik teratas agar perpindahan menu 0 ms
    Data.prefetch([
      ['publik.profil', {}],
      ['publik.berita', { page: 1, limit: 6, kategori: 'Semua', q: '' }],
      ['publik.arsip', { page: 1, limit: 10, jenis: 'Semua', q: '' }]
    ]);

    // Jika ada sesi aktif, segarkan auth.boot diam-diam (F5 tanpa menunggu!)
    if (API.token && !API.demoMode) {
      API.panggil('auth.boot', {}, { diam: true }).then(function (b) {
        Sesi.terapkanBoot(b);
        if (Shell.mode === 'admin' && Router.aktif) Shell.gambarMenuAdmin(Router.aktif.id);
      }).catch(function () {});
    }
  });
})();
