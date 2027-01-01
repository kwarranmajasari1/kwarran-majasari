/**
 * pages-public.js — Halaman Publik Portal Resmi Kwarran Majasari
 * 1. Beranda (#/)
 * 2. Profil Organisasi (#/profil) — dengan Lightbox zoom Struktur Organisasi
 * 3. Berita & Kegiatan (#/berita) — pencarian, filter kategori, pagination
 * 4. Arsip Dokumen (#/arsip) — akses langsung & formulir permintaan email
 */

(function () {
  function kartuBeritaHtml(b) {
    var img = b.foto_drive_url
      ? '<img src="' + esc(b.foto_drive_url) + '" alt="' + esc(b.judul) + '" loading="lazy">'
      : ikon('newspaper', 40);
    var link = b.tautan_medsos
      ? '<a href="' + esc(b.tautan_medsos) + '" target="_blank" rel="noopener" class="btn btn-outline btn-block btn-sm">' + ikon('external-link', 15) + ' Lihat di Media Sosial</a>'
      : '<span class="badge">Dokumentasi Internal</span>';
    return '<article class="card news-card">'
      + '<div class="news-thumb">' + img + '</div>'
      + '<div class="news-meta"><span class="badge">' + esc(b.kategori || 'Kegiatan') + '</span><span>' + esc(fmtTanggal(b.tanggal)) + '</span></div>'
      + '<h3>' + esc(b.judul) + '</h3>'
      + '<p>' + esc(b.ringkasan || '') + '</p>'
      + link
      + '</article>';
  }

  // -------------------------------------------------------------------------
  // 1. BERANDA
  // -------------------------------------------------------------------------
  Router.daftar('beranda', {
    muat: function () { return [['publik.beranda', {}]]; },
    render: function (ctx) {
      return Q('publik.beranda', {}).then(function (d) {
        if (ctx.basi() || !d) return;
        var p = d.profil || {};
        Shell.perbaruiFooter(p);
        if (p.logo_url !== undefined) Shell.terapkanLogo(p.logo_url);

        var heroBg = p.hero_background_jpg
          ? '<img class="hero-bg-img" src="' + esc(p.hero_background_jpg) + '" alt="">'
          : '';
        var ketuaParts = String(p.sambutan_nama_jabatan || 'Ketua Kwarran Majasari').split('—');
        var ketuaNama = (ketuaParts[0] || '').trim();
        var ketuaJab = (ketuaParts[1] || 'Ketua Kwartir Ranting Majasari').trim();
        var ketuaFoto = p.sambutan_foto
          ? '<img src="' + esc(p.sambutan_foto) + '" alt="' + esc(ketuaNama) + '">'
          : ikon('users', 54);

        var berita = (d.beritaTerbaru || []).map(kartuBeritaHtml).join('')
          || '<div class="card empty-state" style="grid-column:1/-1">' + ikon('newspaper', 36) + '<h4>Belum ada berita tayang</h4><p>Berita terbaru akan segera ditampilkan di sini.</p></div>';

        ctx.el.innerHTML = ''
          + '<section class="hero">' + heroBg + '<div class="hero-overlay"></div>'
          + '  <div class="container"><div class="hero-content">'
          + '    <div class="hero-badge">' + ikon('shield-check', 15) + ' ' + esc(p.hero_badge || 'Portal Informasi Resmi') + '</div>'
          + '    <h1>' + esc(p.hero_judul || 'GERAKAN PRAMUKA KWARTIR RANTING MAJASARI') + '</h1>'
          + '    <p>' + esc(p.hero_deskripsi || 'Pusat informasi resmi, dokumentasi kegiatan kepramukaan, serta layanan arsip dokumen.') + '</p>'
          + '    <div class="hero-cta">'
          + '      <a href="#/berita" class="btn btn-accent">Jelajahi Portal ' + ikon('arrow-right', 17) + '</a>'
          + '      <a href="#/profil" class="btn btn-outline-light">Tentang Kwarran</a>'
          + '    </div>'
          + '  </div></div>'
          + '</section>'
          + '<section class="services-strip"><div class="container"><div class="services-grid">'
          + '  <a href="#/profil" class="service-card"><span class="service-ico">' + ikon('landmark', 22) + '</span><div class="service-body"><h3>Profil Organisasi</h3><p>Visi, misi, dan struktur kepengurusan</p></div>' + ikon('arrow-right', 18, 'text-muted') + '</a>'
          + '  <a href="#/berita" class="service-card"><span class="service-ico">' + ikon('newspaper', 22) + '</span><div class="service-body"><h3>Berita & Kegiatan</h3><p>Kabar terbaru dan agenda gugus depan</p></div>' + ikon('arrow-right', 18, 'text-muted') + '</a>'
          + '  <a href="#/arsip" class="service-card"><span class="service-ico">' + ikon('folder', 22) + '</span><div class="service-body"><h3>Arsip Dokumen</h3><p>Unduh SK, surat edaran, dan panduan</p></div>' + ikon('arrow-right', 18, 'text-muted') + '</a>'
          + '</div></div></section>'
          + '<section class="section"><div class="container">'
          + '  <div class="card sambutan-card">'
          + '    <div class="sambutan-avatar">' + ketuaFoto + '</div>'
          + '    <div style="flex:1;min-width:0">'
          + '      <div class="sambutan-role">' + esc(ketuaJab) + '</div>'
          + '      <h2 class="sambutan-name">' + esc(ketuaNama) + '</h2>'
          + '      <blockquote class="sambutan-quote">“' + esc(p.sambutan_teks || '') + '”</blockquote>'
          + '    </div>'
          + '  </div>'
          + '</div></section>'
          + '<section class="section" style="padding-top:8px"><div class="container">'
          + '  <div class="section-head"><h2>Berita Terbaru</h2><a href="#/berita" class="section-link">Lihat semua ' + ikon('arrow-right', 16) + '</a></div>'
          + '  <div class="news-grid">' + berita + '</div>'
          + '</div></section>';
      });
    }
  });

  // -------------------------------------------------------------------------
  // 2. PROFIL ORGANISASI (Struktur di paling atas + Lightbox Zoom)
  // -------------------------------------------------------------------------
  Router.daftar('profil', {
    muat: function () { return [['publik.profil', {}]]; },
    render: function (ctx) {
      return Q('publik.profil', {}).then(function (d) {
        if (ctx.basi() || !d) return;
        var p = d.profil || {};
        Shell.perbaruiFooter(p);
        if (p.logo_url !== undefined) Shell.terapkanLogo(p.logo_url);

        var misiItems = String(p.misi || '').split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
        var misiHtml = misiItems.length
          ? '<ul style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:8px">' + misiItems.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul>'
          : '<p class="text-muted">Belum diisi.</p>';

        var strukturUrl = p.struktur_organisasi_jpg || '';
        var strukturBox = strukturUrl
          ? '<div class="org-box" id="org-zoom-trigger" tabindex="0" role="button" aria-label="Perbesar gambar struktur organisasi">'
            + '<img src="' + esc(strukturUrl) + '" alt="Struktur Organisasi Kwarran Majasari">'
            + '<span class="org-zoom-btn">' + ikon('zoom-in', 16) + ' Ketuk untuk perbesar</span>'
            + '</div>'
          : '<div class="org-box"><div class="org-placeholder">' + ikon('users', 42) + '<p class="mt-1">Gambar Struktur Organisasi (JPG) belum diunggah.<br><span class="text-sm">Super Admin dapat mengunggahnya melalui Panel Admin → Konten Admin.</span></p></div></div>';

        var pengurusHtml = (d.pengurus || []).map(function (pg) {
          var ava = pg.foto_url ? '<img src="' + esc(pg.foto_url) + '" alt="' + esc(pg.nama) + '">' : esc(inisial(pg.nama));
          return '<div class="card pengurus-card"><div class="pengurus-ava">' + ava + '</div><div style="min-width:0"><div class="fw-700" style="font-size:15px">' + esc(pg.nama) + '</div><div class="text-sm text-muted">' + esc(pg.jabatan) + '</div><div class="text-sm" style="color:var(--primary)">' + esc(pg.periode || '') + '</div></div></div>';
        }).join('');

        ctx.el.innerHTML = ''
          + '<div class="page-banner"><div class="container">'
          + '  <div class="breadcrumb"><a href="#/">Beranda</a> / <strong>Profil Organisasi</strong></div>'
          + '  <h1>Profil Organisasi</h1>'
          + '  <p>Struktur kepengurusan, visi dan misi, serta legalitas resmi Kwartir Ranting Gerakan Pramuka Kecamatan Majasari.</p>'
          + '</div></div>'
          + '<section class="section"><div class="container" style="display:flex;flex-direction:column;gap:22px">'
          + '  <div class="card">'
          + '    <div class="row between mb-2"><div><h2 style="margin:0;font-size:22px">Struktur Organisasi</h2><p class="text-sm text-muted" style="margin:2px 0 0">Susunan Pengurus Kwartir Ranting Gerakan Pramuka Kecamatan Majasari</p></div>'
          + (strukturUrl ? '<span class="badge">' + ikon('zoom-in', 14) + ' Klik untuk perbesar</span>' : '')
          + '    </div>' + strukturBox
          + '  </div>'
          + '  <div class="card">'
          + '    <h2 style="margin:0 0 16px;font-size:22px">Visi & Misi</h2>'
          + '    <div class="vm-grid">'
          + '      <div class="vm-inner"><div class="vm-label">Visi</div><p style="margin:0;line-height:1.65">' + esc(p.visi || '-') + '</p></div>'
          + '      <div class="vm-inner"><div class="vm-label">Misi</div>' + misiHtml + '</div>'
          + '    </div>'
          + '  </div>'
          + '  <div class="card">'
          + '    <h2 style="margin:0 0 12px;font-size:22px">Legalitas & SK</h2>'
          + '    <div class="legal-row"><span class="legal-key">Nomor SK</span><span class="legal-val">' + esc(p.legalitas_nomor_sk || '-') + '</span></div>'
          + '    <div class="legal-row"><span class="legal-key">Status Tahun Aktif</span><span class="legal-val row">' + esc(p.legalitas_tahun_aktif || '-') + ' <span class="badge badge-success">Aktif</span></span></div>'
          + '    <div class="legal-row"><span class="legal-key">Ditetapkan Oleh</span><span class="legal-val">' + esc(p.legalitas_penetap || 'Kwartir Cabang Gerakan Pramuka Kabupaten Pandeglang') + '</span></div>'
          + '  </div>'
          + (pengurusHtml ? '<div><h2 style="margin:0 0 14px;font-size:22px">Pengurus Inti</h2><div class="pengurus-grid">' + pengurusHtml + '</div></div>' : '')
          + '</div></section>';

        ctx.strukturUrl = strukturUrl;
      });
    },
    bind: function (el, ctx) {
      var trig = el.querySelector('#org-zoom-trigger');
      if (trig && ctx.strukturUrl) {
        trig.addEventListener('click', function () {
          Modal.buka(
            '<div class="modal-head" style="color:#fff"><h3>Struktur Organisasi</h3><button data-close-modal style="color:#fff" aria-label="Tutup">' + ikon('x', 22) + '</button></div>'
            + '<img class="lightbox-img" src="' + esc(ctx.strukturUrl) + '" alt="Struktur Organisasi Kwarran Majasari">',
            true
          );
        });
      }
    }
  });

  // -------------------------------------------------------------------------
  // 3. BERITA & KEGIATAN (Search + Filter Kategori + Pagination)
  // -------------------------------------------------------------------------
  Router.daftar('berita', {
    muat: function () { return [['publik.berita', { page: 1, limit: 6, kategori: 'Semua', q: '' }]]; },
    render: function (ctx) {
      var st = HST.berita = HST.berita || { q: '', kategori: 'Semua', page: 1 };
      var params = { page: st.page, limit: 6, kategori: st.kategori, q: st.q };
      return Q('publik.berita', params).then(function (d) {
        if (ctx.basi() || !d) return;
        var kats = ['Semua', 'Penggalang', 'Penegak', 'Pembina', 'Kegiatan'];
        var chips = kats.map(function (k) {
          return '<button type="button" class="chip ' + (st.kategori === k ? 'active' : '') + '" data-kat="' + esc(k) + '">' + esc(k) + '</button>';
        }).join('');

        var grid = (d.items || []).length
          ? '<div class="news-grid">' + d.items.map(kartuBeritaHtml).join('') + '</div>'
          : '<div class="card empty-state">' + ikon('search', 36) + '<h4>Berita tidak ditemukan</h4><p>Coba kata kunci atau kategori lain.</p></div>';

        var pgHtml = '';
        if (d.totalPages > 1) {
          pgHtml = '<div class="pagination">'
            + '<button class="pg-btn" data-pg="' + (d.page - 1) + '" ' + (d.page <= 1 ? 'disabled' : '') + '>' + ikon('chevron-left', 16) + '</button>';
          for (var i = 1; i <= d.totalPages; i++) {
            pgHtml += '<button class="pg-btn ' + (i === d.page ? 'active' : '') + '" data-pg="' + i + '">' + i + '</button>';
          }
          pgHtml += '<button class="pg-btn" data-pg="' + (d.page + 1) + '" ' + (d.page >= d.totalPages ? 'disabled' : '') + '>' + ikon('chevron-right', 16) + '</button></div>';
        }

        ctx.el.innerHTML = ''
          + '<div class="page-banner"><div class="container">'
          + '  <div class="breadcrumb"><a href="#/">Beranda</a> / <strong>Berita & Kegiatan</strong></div>'
          + '  <h1>Berita & Kegiatan</h1>'
          + '  <p>Informasi terkini seputar kegiatan kepramukaan, pembinaan peserta didik, serta agenda resmi Kwarran Majasari.</p>'
          + '</div></div>'
          + '<section class="section"><div class="container">'
          + '  <div class="filter-bar">'
          + '    <div class="search-wrap">' + ikon('search', 18) + '<input class="input" id="berita-q" type="search" placeholder="Cari judul berita..." value="' + esc(st.q) + '"></div>'
          + '    <div class="chip-row">' + chips + '</div>'
          + '  </div>'
          + grid + pgHtml
          + '</div></section>';
      });
    },
    bind: function (el, ctx) {
      var st = HST.berita;
      var qInput = el.querySelector('#berita-q');
      if (qInput) {
        qInput.addEventListener('input', debounce(function () {
          st.q = qInput.value.trim();
          st.page = 1;
          ctx.muatUlang(true);
        }, 280));
      }
      el.querySelectorAll('[data-kat]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          st.kategori = btn.getAttribute('data-kat');
          st.page = 1;
          ctx.muatUlang(true);
        });
      });
      el.querySelectorAll('[data-pg]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var p = parseInt(btn.getAttribute('data-pg'), 10);
          if (p > 0) { st.page = p; ctx.muatUlang(false); }
        });
      });
    }
  });

  // -------------------------------------------------------------------------
  // 4. ARSIP DOKUMEN (Publik — Unduh Langsung & Minta Arsip via Email)
  // -------------------------------------------------------------------------
  Router.daftar('arsip', {
    muat: function () { return [['publik.arsip', { page: 1, limit: 10, jenis: 'Semua', q: '' }]]; },
    render: function (ctx) {
      var st = HST.arsip = HST.arsip || { q: '', jenis: 'Semua', page: 1 };
      return Q('publik.arsip', { page: st.page, limit: 10, jenis: st.jenis, q: st.q }).then(function (d) {
        if (ctx.basi() || !d) return;
        var jenisList = ['Semua', 'SK & Surat', 'Surat Edaran', 'Panduan', 'Laporan', 'Sertifikat', 'Formulir'];
        var opts = jenisList.map(function (j) {
          return '<option value="' + esc(j) + '" ' + (st.jenis === j ? 'selected' : '') + '>' + esc(j === 'Semua' ? 'Semua Jenis' : j) + '</option>';
        }).join('');

        var rows = (d.items || []).map(function (a) {
          var langsung = a.akses_unduh === 'Langsung';
          var rightHtml = langsung
            ? '<div class="arsip-action-row">'
              + '<span class="badge badge-success">' + ikon('check-circle', 13) + ' Langsung</span>'
              + '<a href="' + esc(a.tautan_unduh || '#') + '" target="_blank" rel="noopener" class="btn btn-primary btn-sm">' + ikon('download', 15) + ' Unduh</a>'
              + '</div>'
            : '<div class="arsip-action-row"><span class="badge badge-warn">' + ikon('clock', 13) + ' Melalui Persetujuan</span></div>'
              + '<form class="arsip-req-form" data-req-id="' + esc(a.id) + '">'
              + '  <input class="input" type="email" name="email" placeholder="Alamat email Anda" required>'
              + '  <input class="input" type="text" name="instansi" placeholder="Asal Gudep/Instansi">'
              + '  <button class="btn btn-outline btn-sm" type="submit">Minta Arsip</button>'
              + '</form>'
              + '<div class="field-hint">Berkas akan dikirim ke email Anda setelah disetujui admin.</div>';

          return '<article class="card arsip-card">'
            + '<div class="arsip-left">'
            + '  <div class="arsip-ico">' + ikon('file-text', 22) + '</div>'
            + '  <div style="min-width:0">'
            + '    <h3 class="arsip-title">' + esc(a.judul) + '</h3>'
            + '    <div class="arsip-meta">' + esc(a.nomor_dokumen || '-') + ' • ' + esc(fmtTanggal(a.tanggal)) + (a.ukuran_byte ? ' • ' + esc(fmtUkuran(a.ukuran_byte)) : '') + '</div>'
            + '    <span class="badge">' + esc(a.jenis) + '</span>'
            + '  </div>'
            + '</div>'
            + '<div class="arsip-right">' + rightHtml + '</div>'
            + '</article>';
        }).join('');

        if (!rows) {
          rows = '<div class="card empty-state">' + ikon('folder', 36) + '<h4>Dokumen tidak ditemukan</h4><p>Coba ubah kata kunci pencarian atau filter jenis dokumen.</p></div>';
        }

        ctx.el.innerHTML = ''
          + '<div class="page-banner"><div class="container">'
          + '  <div class="breadcrumb"><a href="#/">Beranda</a> / <strong>Arsip Dokumen</strong></div>'
          + '  <h1>Arsip Dokumen</h1>'
          + '  <p>Akses dan unduh surat keputusan, panduan pembina, laporan kegiatan, serta formulir resmi Kwarran Majasari.</p>'
          + '</div></div>'
          + '<section class="section"><div class="container">'
          + '  <div class="card mb-2"><div class="filter-bar inline" style="margin-bottom:0">'
          + '    <div class="search-wrap">' + ikon('search', 18) + '<input class="input" id="arsip-q" type="search" placeholder="Cari judul dokumen atau nomor surat..." value="' + esc(st.q) + '"></div>'
          + '    <select class="select" id="arsip-jenis" aria-label="Filter jenis dokumen">' + opts + '</select>'
          + '  </div></div>'
          + '  <div class="arsip-list">' + rows + '</div>'
          + '</div></section>';
      });
    },
    bind: function (el, ctx) {
      var st = HST.arsip;
      var qInput = el.querySelector('#arsip-q');
      if (qInput) {
        qInput.addEventListener('input', debounce(function () {
          st.q = qInput.value.trim();
          st.page = 1;
          ctx.muatUlang(true);
        }, 280));
      }
      var sel = el.querySelector('#arsip-jenis');
      if (sel) {
        sel.addEventListener('change', function () {
          st.jenis = sel.value;
          st.page = 1;
          ctx.muatUlang(true);
        });
      }
      el.querySelectorAll('.arsip-req-form').forEach(function (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var btn = form.querySelector('button[type="submit"]');
          var email = form.email.value.trim();
          var instansi = form.instansi.value.trim();
          var idArsip = form.getAttribute('data-req-id');
          btn.disabled = true;
          btn.textContent = 'Mengirim...';
          T('publik.mintaArsip', { id_arsip: idArsip, email_pemohon: email, asal_instansi: instansi })
            .then(function (res) {
              Toast.sukses(res.pesan || 'Permintaan arsip berhasil dikirim!');
              form.reset();
            })
            .catch(function (err) {
              Toast.error(err.message || 'Gagal mengirim permintaan arsip.');
            })
            .finally(function () {
              btn.disabled = false;
              btn.textContent = 'Minta Arsip';
            });
        });
      });
    }
  });
})();
