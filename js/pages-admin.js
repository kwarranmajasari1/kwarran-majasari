/**
 * pages-admin.js — Panel Administrasi Terpadu Kwarran Majasari
 * 1. Login Admin (#/login)
 * 2. Dashboard Admin (#/admin)
 * 3. Permintaan Arsip (#/admin/permintaan)
 * 4. Konten Admin Accordion (#/admin/konten)
 * 5. Arsip Admin (#/admin/arsip)
 * 6. Admin & Log Aktivitas + Pengaturan & Migrasi (#/admin/log)
 */

(function () {
  function isSuper() { return Sesi.me && Sesi.me.peran === 'Super Admin'; }

  // -------------------------------------------------------------------------
  // 1. LOGIN ADMIN (Google OAuth + Akses Darurat)
  // -------------------------------------------------------------------------
  Router.daftar('login', {
    layout: 'blank',
    render: function (ctx) {
      if (API.token && Sesi.me) {
        Router.ke('admin');
        return;
      }
      API.hangatkan('admin');
      return Q('auth.config', {}).then(function (cfg) {
        if (ctx.basi()) return;
        ctx.googleEnabled = cfg && cfg.googleEnabled && cfg.googleClientId;
        ctx.googleClientId = (cfg && cfg.googleClientId) || '';

        ctx.el.innerHTML = ''
          + '<div class="login-shell"><div class="card login-card">'
          + '  <div class="login-logo">' + (Shell.logoTersimpan() ? '<img src="' + esc(Shell.logoTersimpan()) + '" alt="Logo" style="width:100%;height:100%;object-fit:cover;border-radius:16px">' : ikon('logo', 30)) + '</div>'
          + '  <h1>Panel Admin</h1>'
          + '  <p>Portal Resmi Kwarran Majasari<br><span class="text-sm">Khusus email terdaftar sebagai Super Admin atau Editor.</span></p>'
          + (API.demoMode ? '<div class="badge badge-warn mb-2" style="white-space:normal;text-align:left">' + ikon('alert-circle', 15) + ' Mode Pratinjau aktif. Hubungkan backend GAS di <code>js/config.js</code> untuk login admin asli.</div>' : '')
          + '  <div id="gis-slot" class="mb-2">'
          + (ctx.googleEnabled
              ? '<div id="g_id_signin" style="display:flex;justify-content:center;min-height:44px"></div>'
              : '<button class="btn btn-outline btn-block" disabled>' + ikon('shield', 17) + ' Login Google (belum diatur Client ID)</button>')
          + '  </div>'
          + '  <div class="login-divider">atau Akses Darurat Super Admin</div>'
          + '  <form id="form-login-darurat" style="text-align:left">'
          + '    <div class="field"><label for="lg-user">Username</label><input class="input" id="lg-user" name="username" autocomplete="username" placeholder="darurat" required></div>'
          + '    <div class="field"><label for="lg-pass">Kata Sandi</label><input class="input" id="lg-pass" name="password" type="password" autocomplete="current-password" placeholder="Masukkan kata sandi darurat" required></div>'
          + '    <div id="lg-err" class="field-err mb-2" style="display:none"></div>'
          + '    <button type="submit" class="btn btn-primary btn-block" id="btn-lg-submit">Masuk ke Panel Admin</button>'
          + '  </form>'
          + '  <div class="mt-2"><a href="#/" class="text-sm text-muted">← Kembali ke Beranda Publik</a></div>'
          + '</div></div>';
      });
    },
    bind: function (el, ctx) {
      var form = el.querySelector('#form-login-darurat');
      var errEl = el.querySelector('#lg-err');
      var btn = el.querySelector('#btn-lg-submit');

      function masukDengan(action, payload) {
        errEl.style.display = 'none';
        btn.disabled = true;
        btn.textContent = 'Memverifikasi...';
        Data.hapusSemua();
        // Login 1 panggilan dengan _sesudah (gas-scale-turbo2 §4.3)
        return T(action, payload, {
          lengkap: true,
          sesudah: [['auth.boot', {}], ['admin.dashboard', {}]]
        }).then(function (res) {
          Sesi.simpan(res.data.token, res.data.me);
          var boot = res.sesudah && res.sesudah[0];
          if (boot && boot.ok) Sesi.terapkanBoot(boot.data);
          var dash = res.sesudah && res.sesudah[1];
          if (dash && dash.ok) Data.c[Data.kunci('admin.dashboard', {})] = { d: dash.data, t: Date.now(), h: 0 };
          Toast.sukses('Selamat datang, ' + res.data.me.nama + '!');
          Router.ke('admin');
        }).catch(function (err) {
          errEl.textContent = err.message || 'Gagal masuk. Periksa kembali kredensial Anda.';
          errEl.style.display = 'block';
          Toast.error(errEl.textContent);
        }).finally(function () {
          btn.disabled = false;
          btn.textContent = 'Masuk ke Panel Admin';
        });
      }

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        masukDengan('auth.loginDarurat', {
          username: form.username.value.trim(),
          password: form.password.value
        });
      });

      // Muat Google Identity Services hanya bila Client ID sudah diatur
      if (ctx.googleEnabled && !API.demoMode) {
        window.__onKwGoogleSignIn = function (resp) {
          if (resp && resp.credential) masukDengan('auth.loginGoogle', { id_token: resp.credential });
        };
        var mount = function () {
          if (!window.google || !google.accounts || !google.accounts.id) return;
          google.accounts.id.initialize({
            client_id: ctx.googleClientId,
            callback: window.__onKwGoogleSignIn
          });
          var slot = el.querySelector('#g_id_signin');
          if (slot) google.accounts.id.renderButton(slot, { theme: 'outline', size: 'large', width: 320, text: 'signin_with' });
        };
        if (window.google && google.accounts) mount();
        else {
          var s = document.createElement('script');
          s.src = 'https://accounts.google.com/gsi/client';
          s.async = true;
          s.onload = mount;
          document.head.appendChild(s);
        }
      }
    }
  });

  // -------------------------------------------------------------------------
  // 2. DASHBOARD ADMIN
  // -------------------------------------------------------------------------
  Router.daftar('admin', {
    layout: 'admin',
    perluAuth: true,
    muat: function () { return [['admin.dashboard', {}]]; },
    render: function (ctx) {
      return Q('admin.dashboard', {}).then(function (d) {
        if (ctx.basi() || !d) return;
        var st = d.statistik || {};
        if (Sesi.boot) {
          Sesi.boot.badge = { permintaanMenunggu: st.permintaanMenunggu || 0 };
          Shell.gambarMenuAdmin('admin');
        }

        var reqRows = (d.permintaanTerbaru || []).map(function (r) {
          return '<tr><td><strong>' + esc(r.judul_arsip) + '</strong><div class="text-sm text-muted">' + esc(r.asal_instansi || '-') + '</div></td><td>' + esc(r.email_pemohon) + '</td><td>' + esc(fmtTanggal(r.tanggal)) + '</td></tr>';
        }).join('') || '<tr><td colspan="3" class="text-muted" style="text-align:center;padding:24px">Tidak ada permintaan menunggu.</td></tr>';

        var brtRows = (d.beritaTerbaru || []).map(function (b) {
          var cls = b.status_tayang === 'Tampil' ? 'badge-success' : 'badge-warn';
          return '<div class="legal-row"><div style="min-width:0;flex:1"><div class="fw-700" style="font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(b.judul) + '</div><div class="text-sm text-muted">' + esc(fmtTanggal(b.tanggal)) + ' • ' + esc(b.kategori) + '</div></div><span class="badge ' + cls + '">' + esc(b.status_tayang) + '</span></div>';
        }).join('') || '<div class="empty-state"><p>Belum ada berita.</p></div>';

        ctx.el.innerHTML = ''
          + '<div class="stat-grid">'
          + '  <div class="card stat-card"><div><div class="stat-label">Jumlah Berita</div><div class="stat-val">' + (st.jumlahBerita || 0) + '</div></div><div class="stat-ico">' + ikon('newspaper', 24) + '</div></div>'
          + '  <div class="card stat-card"><div><div class="stat-label">Jumlah Arsip</div><div class="stat-val">' + (st.jumlahArsip || 0) + '</div></div><div class="stat-ico">' + ikon('folder', 24) + '</div></div>'
          + '  <div class="card stat-card"><div><div class="stat-label">Permintaan Menunggu</div><div class="stat-val">' + (st.permintaanMenunggu || 0) + '</div></div><div class="stat-ico">' + ikon('inbox', 24) + '</div></div>'
          + '</div>'
          + '<div class="dash-grid">'
          + '  <div class="card"><div class="row between mb-2"><h3 style="margin:0">Permintaan Arsip Terbaru</h3><a href="#/admin/permintaan" class="section-link">Lihat semua</a></div><div class="table-wrap"><table class="tbl"><thead><tr><th>Judul Arsip</th><th>Email Pemohon</th><th>Tanggal</th></tr></thead><tbody>' + reqRows + '</tbody></table></div></div>'
          + '  <div class="card"><div class="row between mb-2"><h3 style="margin:0">Berita Terbaru</h3><a href="#/admin/konten" class="section-link">Kelola</a></div>' + brtRows + '</div>'
          + '</div>';
      });
    }
  });

  // -------------------------------------------------------------------------
  // 3. PERMINTAAN ARSIP ADMIN
  // -------------------------------------------------------------------------
  Router.daftar('admin-permintaan', {
    layout: 'admin',
    perluAuth: true,
    muat: function () { return [['admin.permintaan', { status: 'Menunggu' }]]; },
    render: function (ctx) {
      var st = HST.req = HST.req || { status: 'Menunggu' };
      return Q('admin.permintaan', { status: st.status }).then(function (d) {
        if (ctx.basi() || !d) return;
        var counts = d.counts || {};
        if (Sesi.boot) {
          Sesi.boot.badge = { permintaanMenunggu: counts.Menunggu || 0 };
          Shell.gambarMenuAdmin('admin-permintaan');
        }
        var tabs = ['Menunggu', 'Disetujui', 'Ditolak', 'Semua'].map(function (t) {
          return '<button class="chip ' + (st.status === t ? 'active' : '') + '" data-tab="' + t + '">' + t + ' (' + (counts[t] || 0) + ')</button>';
        }).join('');

        var rows = (d.items || []).map(function (r) {
          var badge = r.status === 'Disetujui' ? 'badge-success' : r.status === 'Ditolak' ? 'badge-danger' : 'badge-warn';
          var aksi = (r.status === 'Menunggu' && isSuper())
            ? '<div class="row"><button class="btn btn-primary btn-sm" data-setujui="' + esc(r.id) + '" data-judul="' + esc(r.judul_arsip) + '">' + ikon('check', 15) + ' Setujui</button>'
              + '<button class="btn btn-danger-soft btn-sm" data-tolak="' + esc(r.id) + '" data-judul="' + esc(r.judul_arsip) + '">' + ikon('x', 15) + ' Tolak</button></div>'
            : '<span class="badge ' + badge + '">' + esc(r.status) + '</span>';

          return '<tr>'
            + '<td><strong>' + esc(r.id) + '</strong></td>'
            + '<td><strong>' + esc(r.judul_arsip) + '</strong><div class="text-sm text-muted">' + esc(r.asal_instansi || '-') + '</div>' + (r.catatan_admin ? '<div class="text-sm" style="color:var(--primary)">Catatan: ' + esc(r.catatan_admin) + '</div>' : '') + '</td>'
            + '<td>' + esc(r.email_pemohon) + '</td>'
            + '<td>' + esc(fmtTanggal(r.tanggal)) + '</td>'
            + '<td>' + aksi + '</td>'
            + '</tr>';
        }).join('') || '<tr><td colspan="5" class="text-muted" style="text-align:center;padding:28px">Tidak ada permintaan pada status ini.</td></tr>';

        ctx.el.innerHTML = ''
          + '<div class="mb-2"><p class="text-muted" style="margin:0">Kelola permohonan akses dokumen arsip resmi dari gugus depan dan instansi.' + (!isSuper() ? ' <strong>(Hanya Super Admin yang dapat menyetujui/menolak)</strong>' : '') + '</p></div>'
          + '<div class="chip-row mb-2">' + tabs + '</div>'
          + '<div class="card"><div class="table-wrap"><table class="tbl"><thead><tr><th>ID</th><th>Judul Arsip</th><th>Email Pemohon</th><th>Tanggal</th><th>Aksi / Status</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
      });
    },
    bind: function (el, ctx) {
      el.querySelectorAll('[data-tab]').forEach(function (b) {
        b.addEventListener('click', function () {
          HST.req.status = b.getAttribute('data-tab');
          ctx.muatUlang(true);
        });
      });
      el.querySelectorAll('[data-setujui]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-setujui');
          var judul = b.getAttribute('data-judul');
          if (!confirm('Setujui permintaan untuk "' + judul + '" dan kirim dokumen via email?')) return;
          b.disabled = true;
          T('admin.prosesPermintaan', { id: id, keputusan: 'Disetujui' }, {
            sesudah: [['admin.permintaan', { status: HST.req.status }], ['admin.dashboard', {}]]
          }).then(function (r) {
            Toast.sukses(r.pesan || 'Permintaan disetujui.');
            ctx.muatUlang(true);
          }).catch(function (err) { Toast.error(err.message); b.disabled = false; });
        });
      });
      el.querySelectorAll('[data-tolak]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-tolak');
          var judul = b.getAttribute('data-judul');
          var m = Modal.buka(
            '<div class="modal-head"><h3>Tolak Permintaan</h3><button data-close-modal aria-label="Tutup">' + ikon('x', 20) + '</button></div>'
            + '<p class="text-sm text-muted" style="margin-top:0">' + esc(id) + ' • ' + esc(judul) + '</p>'
            + '<form id="form-tolak">'
            + '  <div class="field"><label for="cat-tolak">Catatan Admin (alasan penolakan)</label><textarea class="textarea" id="cat-tolak" name="catatan_admin" placeholder="Tuliskan alasan penolakan agar pemohon dapat menindaklanjuti..." required></textarea></div>'
            + '  <div class="modal-foot"><button type="button" class="btn btn-outline" data-close-modal>Batal</button><button type="submit" class="btn btn-danger">Tolak</button></div>'
            + '</form>'
          );
          m.querySelector('#form-tolak').addEventListener('submit', function (e) {
            e.preventDefault();
            var sb = m.querySelector('button[type="submit"]');
            sb.disabled = true;
            T('admin.prosesPermintaan', { id: id, keputusan: 'Ditolak', catatan_admin: e.target.catatan_admin.value.trim() }, {
              sesudah: [['admin.permintaan', { status: HST.req.status }], ['admin.dashboard', {}]]
            }).then(function (r) {
              Modal.tutup();
              Toast.sukses(r.pesan || 'Permintaan ditolak.');
              ctx.muatUlang(true);
            }).catch(function (err) { Toast.error(err.message); sb.disabled = false; });
          });
        });
      });
    }
  });

  // -------------------------------------------------------------------------
  // 4. KONTEN ADMIN (Akordeon: Berita, Profil & Beranda, Pengurus)
  // -------------------------------------------------------------------------
  Router.daftar('admin-konten', {
    layout: 'admin',
    perluAuth: true,
    muat: function () {
      var list = [['admin.berita', {}], ['admin.pengurus', {}]];
      if (isSuper()) list.push(['admin.profil', {}]);
      return list;
    },
    render: function (ctx) {
      var openAcc = HST.openAcc || 'berita';
      var calls = [Q('admin.berita', {}), Q('admin.pengurus', {})];
      if (isSuper()) calls.push(Q('admin.profil', {}));
      return Promise.all(calls).then(function (res) {
        if (ctx.basi()) return;
        var berita = res[0] || [];
        var pengurus = res[1] || [];
        var profil = res[2] || {};
        ctx.berita = berita;
        ctx.pengurus = pengurus;
        ctx.profil = profil;

        var brtRows = berita.map(function (b) {
          var on = b.status_tayang === 'Tampil';
          return '<tr>'
            + '<td><strong>' + esc(b.judul) + '</strong></td>'
            + '<td><span class="badge">' + esc(b.kategori) + '</span></td>'
            + '<td>' + esc(fmtTanggal(b.tanggal)) + '</td>'
            + '<td><button class="switch ' + (on ? 'on' : '') + '" data-toggle-brt="' + esc(b.id) + '" data-next="' + (on ? 'Sembunyi' : 'Tampil') + '"><span class="switch-track"></span><span>' + esc(b.status_tayang) + '</span></button></td>'
            + '<td><div class="row"><button class="btn btn-outline btn-sm" data-edit-brt="' + esc(b.id) + '" aria-label="Edit">' + ikon('edit', 15) + '</button><button class="btn btn-danger-soft btn-sm" data-del-brt="' + esc(b.id) + '" data-judul="' + esc(b.judul) + '" aria-label="Hapus">' + ikon('trash', 15) + '</button></div></td>'
            + '</tr>';
        }).join('') || '<tr><td colspan="5" class="text-muted" style="text-align:center;padding:24px">Belum ada berita.</td></tr>';

        var profilBody = !isSuper()
          ? '<p class="text-muted">Bagian ini hanya dapat diubah oleh <strong>Super Admin</strong>.</p>'
          : '<form id="form-profil">'
            + '<div class="field"><label>Logo Organisasi (PNG/JPG — tampil di Header, Dashboard &amp; Login)</label><input class="input" type="file" name="file_logo" accept="image/*">' + (profil.logo_url ? '<img class="img-preview" style="max-height:96px;width:96px;object-fit:contain" src="' + esc(profil.logo_url) + '" alt="Logo">' : '') + '</div>'
            + '<div class="grid-2">'
            + '  <div class="field"><label>Background Hero (JPG)</label><input class="input" type="file" name="file_hero" accept="image/*">' + (profil.hero_background_jpg ? '<img class="img-preview" src="' + esc(profil.hero_background_jpg) + '" alt="Hero">' : '') + '</div>'
            + '  <div class="field"><label>Gambar Struktur Organisasi (JPG)</label><input class="input" type="file" name="file_struktur" accept="image/*">' + (profil.struktur_organisasi_jpg ? '<img class="img-preview" src="' + esc(profil.struktur_organisasi_jpg) + '" alt="Struktur">' : '') + '</div>'
            + '</div>'
            + '<div class="grid-2">'
            + '  <div class="field"><label>Badge Hero</label><input class="input" name="hero_badge" value="' + esc(profil.hero_badge || '') + '"></div>'
            + '  <div class="field"><label>Judul Utama Hero</label><input class="input" name="hero_judul" value="' + esc(profil.hero_judul || '') + '"></div>'
            + '</div>'
            + '<div class="field"><label>Deskripsi Hero</label><textarea class="textarea" name="hero_deskripsi" style="min-height:72px">' + esc(profil.hero_deskripsi || '') + '</textarea></div>'
            + '<div class="grid-2">'
            + '  <div class="field"><label>Foto Ketua Kwarran</label><input class="input" type="file" name="file_sambutan" accept="image/*">' + (profil.sambutan_foto ? '<img class="img-preview" src="' + esc(profil.sambutan_foto) + '" alt="Ketua">' : '') + '</div>'
            + '  <div class="field"><label>Nama & Jabatan Ketua (pisahkan dengan —)</label><input class="input" name="sambutan_nama_jabatan" value="' + esc(profil.sambutan_nama_jabatan || '') + '"></div>'
            + '</div>'
            + '<div class="field"><label>Teks Sambutan Ketua Kwarran</label><textarea class="textarea" name="sambutan_teks">' + esc(profil.sambutan_teks || '') + '</textarea></div>'
            + '<div class="grid-2">'
            + '  <div class="field"><label>Visi</label><textarea class="textarea" name="visi">' + esc(profil.visi || '') + '</textarea></div>'
            + '  <div class="field"><label>Misi (1 poin per baris)</label><textarea class="textarea" name="misi">' + esc(profil.misi || '') + '</textarea></div>'
            + '</div>'
            + '<div class="grid-2">'
            + '  <div class="field"><label>Nomor SK Legalitas</label><input class="input" name="legalitas_nomor_sk" value="' + esc(profil.legalitas_nomor_sk || '') + '"></div>'
            + '  <div class="field"><label>Tahun Aktif</label><input class="input" name="legalitas_tahun_aktif" value="' + esc(profil.legalitas_tahun_aktif || '') + '"></div>'
            + '</div>'
            + '<div class="grid-2">'
            + '  <div class="field"><label>Alamat Sekretariat</label><input class="input" name="kontak_alamat" value="' + esc(profil.kontak_alamat || '') + '"></div>'
            + '  <div class="field"><label>Email Resmi</label><input class="input" name="kontak_email" value="' + esc(profil.kontak_email || '') + '"></div>'
            + '</div>'
            + '<div class="row" style="justify-content:flex-end"><button type="submit" class="btn btn-primary">Simpan Perubahan Profil</button></div>'
            + '</form>';

        var pgrRows = pengurus.map(function (pg) {
          return '<tr><td><strong>' + esc(pg.nama) + '</strong></td><td>' + esc(pg.jabatan) + '</td><td>' + esc(pg.periode || '') + '</td>'
            + (isSuper() ? '<td><div class="row"><button class="btn btn-outline btn-sm" data-edit-pgr="' + esc(pg.id) + '">' + ikon('edit', 14) + '</button><button class="btn btn-danger-soft btn-sm" data-del-pgr="' + esc(pg.id) + '" data-nama="' + esc(pg.nama) + '">' + ikon('trash', 14) + '</button></div></td>' : '')
            + '</tr>';
        }).join('') || '<tr><td colspan="4" class="text-muted" style="text-align:center;padding:20px">Belum ada pengurus.</td></tr>';

        ctx.el.innerHTML = ''
          + '<p class="text-muted mb-2" style="margin-top:0">Kelola berita kegiatan, tampilan beranda, profil organisasi, dan susunan pengurus Kwarran Majasari.</p>'
          + '<div class="accordion">'
          + '  <div class="card acc-item ' + (openAcc === 'berita' ? 'open' : '') + '" data-acc="berita">'
          + '    <button type="button" class="acc-head"><div><h3>Kelola Berita</h3><p>' + berita.length + ' artikel berita & dokumentasi kegiatan</p></div>' + ikon('chevron-down', 20, 'acc-chevron') + '</button>'
          + '    <div class="acc-body">'
          + '      <div class="row between mb-2"><span class="text-sm text-muted">Atur berita dari media sosial resmi</span><button class="btn btn-primary btn-sm" id="btn-add-brt">' + ikon('plus', 15) + ' Tambah Berita</button></div>'
          + '      <div class="table-wrap"><table class="tbl"><thead><tr><th>Judul</th><th>Kategori</th><th>Tanggal</th><th>Status Tayang</th><th>Aksi</th></tr></thead><tbody>' + brtRows + '</tbody></table></div>'
          + '    </div>'
          + '  </div>'
          + '  <div class="card acc-item ' + (openAcc === 'profil' ? 'open' : '') + '" data-acc="profil">'
          + '    <button type="button" class="acc-head"><div><h3>Profil & Tampilan Beranda</h3><p>Background Hero (JPG) • Struktur Organisasi (JPG) • Visi & Misi • Sambutan Ketua</p></div>' + ikon('chevron-down', 20, 'acc-chevron') + '</button>'
          + '    <div class="acc-body">' + profilBody + '</div>'
          + '  </div>'
          + '  <div class="card acc-item ' + (openAcc === 'pengurus' ? 'open' : '') + '" data-acc="pengurus">'
          + '    <button type="button" class="acc-head"><div><h3>Kelola Pengurus</h3><p>' + pengurus.length + ' pengurus inti & andalan ranting</p></div>' + ikon('chevron-down', 20, 'acc-chevron') + '</button>'
          + '    <div class="acc-body">'
          + (isSuper() ? '<div class="row between mb-2"><span></span><button class="btn btn-primary btn-sm" id="btn-add-pgr">' + ikon('plus', 15) + ' Tambah Pengurus</button></div>' : '')
          + '      <div class="table-wrap"><table class="tbl"><thead><tr><th>Nama</th><th>Jabatan</th><th>Periode</th>' + (isSuper() ? '<th>Aksi</th>' : '') + '</tr></thead><tbody>' + pgrRows + '</tbody></table></div>'
          + '    </div>'
          + '  </div>'
          + '</div>';
      });
    },
    bind: function (el, ctx) {
      // Accordion toggle
      el.querySelectorAll('.acc-item').forEach(function (item) {
        item.querySelector('.acc-head').addEventListener('click', function () {
          var isOpen = item.classList.contains('open');
          el.querySelectorAll('.acc-item').forEach(function (x) { x.classList.remove('open'); });
          if (!isOpen) {
            item.classList.add('open');
            HST.openAcc = item.getAttribute('data-acc');
          } else {
            HST.openAcc = '';
          }
        });
      });

      function bukaFormBerita(b) {
        b = b || {};
        var m = Modal.buka(
          '<div class="modal-head"><h3>' + (b.id ? 'Edit Berita' : 'Tambah Berita') + '</h3><button data-close-modal>' + ikon('x', 20) + '</button></div>'
          + '<form id="form-brt">'
          + '  <div class="field"><label>Judul Berita</label><input class="input" name="judul" value="' + esc(b.judul || '') + '" required></div>'
          + '  <div class="grid-2">'
          + '    <div class="field"><label>Kategori</label><select class="select" name="kategori">' + ['Penggalang', 'Penegak', 'Pembina', 'Kegiatan'].map(function (k) { return '<option ' + (b.kategori === k ? 'selected' : '') + '>' + k + '</option>'; }).join('') + '</select></div>'
          + '    <div class="field"><label>Tanggal</label><input class="input" type="date" name="tanggal" value="' + esc((b.tanggal || new Date().toISOString().slice(0, 10)).slice(0, 10)) + '"></div>'
          + '  </div>'
          + '  <div class="field"><label>Ringkasan</label><textarea class="textarea" name="ringkasan">' + esc(b.ringkasan || '') + '</textarea></div>'
          + '  <div class="field"><label>Tautan Media Sosial (Instagram/YouTube/Web)</label><input class="input" type="url" name="tautan_medsos" placeholder="https://instagram.com/p/..." value="' + esc(b.tautan_medsos || '') + '"></div>'
          + '  <div class="field"><label>Upload Foto Berita (opsional)</label><input class="input" type="file" name="foto_file" accept="image/*"></div>'
          + '  <div class="field"><label>Status Tayang</label><select class="select" name="status_tayang"><option ' + (b.status_tayang !== 'Sembunyi' ? 'selected' : '') + '>Tampil</option><option ' + (b.status_tayang === 'Sembunyi' ? 'selected' : '') + '>Sembunyi</option></select></div>'
          + '  <div class="modal-foot"><button type="button" class="btn btn-outline" data-close-modal>Batal</button><button type="submit" class="btn btn-primary">Simpan Berita</button></div>'
          + '</form>'
        );
        m.querySelector('#form-brt').addEventListener('submit', function (e) {
          e.preventDefault();
          var f = e.target;
          var sb = f.querySelector('button[type="submit"]');
          sb.disabled = true;
          sb.textContent = 'Menyimpan...';
          bacaFileBase64(f.foto_file.files[0], 5).then(function (up) {
            var payload = {
              id: b.id || '', judul: f.judul.value.trim(), kategori: f.kategori.value,
              tanggal: f.tanggal.value, ringkasan: f.ringkasan.value.trim(),
              tautan_medsos: f.tautan_medsos.value.trim(), status_tayang: f.status_tayang.value,
              foto_drive_url: b.foto_drive_url || ''
            };
            if (up) { payload.foto_base64 = up.base64; payload.foto_nama = up.nama; payload.foto_mime = up.mime; }
            return T('admin.simpanBerita', payload, { sesudah: [['admin.berita', {}]] });
          }).then(function (r) {
            Modal.tutup();
            Toast.sukses(r.pesan || 'Berita tersimpan.');
            ctx.muatUlang(true);
          }).catch(function (err) {
            Toast.error(err.message);
            sb.disabled = false;
            sb.textContent = 'Simpan Berita';
          });
        });
      }

      var addBrt = el.querySelector('#btn-add-brt');
      if (addBrt) addBrt.addEventListener('click', function () { bukaFormBerita(null); });
      el.querySelectorAll('[data-edit-brt]').forEach(function (b) {
        b.addEventListener('click', function () {
          var found = ctx.berita.find(function (x) { return x.id === b.getAttribute('data-edit-brt'); });
          if (found) bukaFormBerita(found);
        });
      });
      el.querySelectorAll('[data-toggle-brt]').forEach(function (b) {
        b.addEventListener('click', function () {
          T('admin.toggleBerita', { id: b.getAttribute('data-toggle-brt'), status_tayang: b.getAttribute('data-next') }, {
            sesudah: [['admin.berita', {}]]
          }).then(function (r) {
            Toast.sukses(r.pesan);
            ctx.muatUlang(true);
          }).catch(function (err) { Toast.error(err.message); });
        });
      });
      el.querySelectorAll('[data-del-brt]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (!confirm('Hapus berita "' + b.getAttribute('data-judul') + '"?')) return;
          T('admin.hapusBerita', { id: b.getAttribute('data-del-brt') }, { sesudah: [['admin.berita', {}]] })
            .then(function (r) { Toast.sukses(r.pesan); ctx.muatUlang(true); })
            .catch(function (err) { Toast.error(err.message); });
        });
      });

      // Simpan Profil
      var fp = el.querySelector('#form-profil');
      if (fp) {
        fp.addEventListener('submit', function (e) {
          e.preventDefault();
          var sb = fp.querySelector('button[type="submit"]');
          sb.disabled = true;
          sb.textContent = 'Menyimpan...';
          Promise.all([
            bacaFileBase64(fp.file_hero.files[0], 5),
            bacaFileBase64(fp.file_struktur.files[0], 6),
            bacaFileBase64(fp.file_sambutan.files[0], 5),
            bacaFileBase64(fp.file_logo.files[0], 3)
          ]).then(function (files) {
            var data = {
              hero_badge: fp.hero_badge.value.trim(),
              hero_judul: fp.hero_judul.value.trim(),
              hero_deskripsi: fp.hero_deskripsi.value.trim(),
              sambutan_nama_jabatan: fp.sambutan_nama_jabatan.value.trim(),
              sambutan_teks: fp.sambutan_teks.value.trim(),
              visi: fp.visi.value.trim(),
              misi: fp.misi.value.trim(),
              legalitas_nomor_sk: fp.legalitas_nomor_sk.value.trim(),
              legalitas_tahun_aktif: fp.legalitas_tahun_aktif.value.trim(),
              kontak_alamat: fp.kontak_alamat.value.trim(),
              kontak_email: fp.kontak_email.value.trim()
            };
            var payload = { data: data };
            if (files[0]) payload.upload_hero_background_jpg = files[0];
            if (files[1]) payload.upload_struktur_organisasi_jpg = files[1];
            if (files[2]) payload.upload_sambutan_foto = files[2];
            if (files[3]) payload.upload_logo_url = files[3];
            return T('admin.simpanProfil', payload, { sesudah: [['admin.profil', {}]] });
          }).then(function (r) {
            Toast.sukses(r.pesan || 'Profil disimpan.');
            ctx.muatUlang(true);
            Q('publik.beranda', {}, { paksa: true }).then(function (b) {
              if (b && b.profil) Shell.terapkanLogo(b.profil.logo_url);
            }).catch(function () {});
          }).catch(function (err) {
            Toast.error(err.message);
          }).finally(function () {
            sb.disabled = false;
            sb.textContent = 'Simpan Perubahan Profil';
          });
        });
      }

      // Pengurus
      function bukaFormPengurus(pg) {
        pg = pg || {};
        var m = Modal.buka(
          '<div class="modal-head"><h3>' + (pg.id ? 'Edit Pengurus' : 'Tambah Pengurus') + '</h3><button data-close-modal>' + ikon('x', 20) + '</button></div>'
          + '<form id="form-pgr">'
          + '  <div class="field"><label>Nama Lengkap</label><input class="input" name="nama" value="' + esc(pg.nama || '') + '" required></div>'
          + '  <div class="field"><label>Jabatan</label><input class="input" name="jabatan" value="' + esc(pg.jabatan || '') + '" required></div>'
          + '  <div class="grid-2"><div class="field"><label>Periode</label><input class="input" name="periode" value="' + esc(pg.periode || '2023–2026') + '"></div><div class="field"><label>Urutan Tampil</label><input class="input" type="number" name="urutan" value="' + esc(pg.urutan || 1) + '"></div></div>'
          + '  <div class="field"><label>Foto Pengurus (opsional)</label><input class="input" type="file" name="foto_file" accept="image/*"></div>'
          + '  <div class="modal-foot"><button type="button" class="btn btn-outline" data-close-modal>Batal</button><button type="submit" class="btn btn-primary">Simpan</button></div>'
          + '</form>'
        );
        m.querySelector('#form-pgr').addEventListener('submit', function (e) {
          e.preventDefault();
          var f = e.target;
          var sb = f.querySelector('button[type="submit"]');
          sb.disabled = true;
          bacaFileBase64(f.foto_file.files[0], 4).then(function (up) {
            var payload = {
              id: pg.id || '', nama: f.nama.value.trim(), jabatan: f.jabatan.value.trim(),
              periode: f.periode.value.trim(), urutan: Number(f.urutan.value) || 99, foto_url: pg.foto_url || ''
            };
            if (up) { payload.foto_base64 = up.base64; payload.foto_nama = up.nama; payload.foto_mime = up.mime; }
            return T('admin.simpanPengurus', payload, { sesudah: [['admin.pengurus', {}]] });
          }).then(function (r) {
            Modal.tutup(); Toast.sukses(r.pesan); ctx.muatUlang(true);
          }).catch(function (err) { Toast.error(err.message); sb.disabled = false; });
        });
      }
      var addPgr = el.querySelector('#btn-add-pgr');
      if (addPgr) addPgr.addEventListener('click', function () { bukaFormPengurus(null); });
      el.querySelectorAll('[data-edit-pgr]').forEach(function (b) {
        b.addEventListener('click', function () {
          var found = ctx.pengurus.find(function (x) { return x.id === b.getAttribute('data-edit-pgr'); });
          if (found) bukaFormPengurus(found);
        });
      });
      el.querySelectorAll('[data-del-pgr]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (!confirm('Hapus pengurus "' + b.getAttribute('data-nama') + '"?')) return;
          T('admin.hapusPengurus', { id: b.getAttribute('data-del-pgr') }, { sesudah: [['admin.pengurus', {}]] })
            .then(function (r) { Toast.sukses(r.pesan); ctx.muatUlang(true); })
            .catch(function (err) { Toast.error(err.message); });
        });
      });
    }
  });

  // -------------------------------------------------------------------------
  // 5. ARSIP ADMIN
  // -------------------------------------------------------------------------
  Router.daftar('admin-arsip', {
    layout: 'admin',
    perluAuth: true,
    muat: function () { return [['admin.arsip', { q: '', jenis: 'Semua' }]]; },
    render: function (ctx) {
      var st = HST.admArsip = HST.admArsip || { q: '', jenis: 'Semua' };
      return Q('admin.arsip', { q: st.q, jenis: st.jenis }).then(function (list) {
        if (ctx.basi()) return;
        ctx.items = list || [];
        var jenisList = ['Semua', 'SK & Surat', 'Surat Edaran', 'Panduan', 'Laporan', 'Sertifikat', 'Formulir'];
        var opts = jenisList.map(function (j) { return '<option ' + (st.jenis === j ? 'selected' : '') + '>' + j + '</option>'; }).join('');
        var rows = ctx.items.map(function (a) {
          var badge = a.akses_unduh === 'Langsung' ? 'badge-success' : 'badge-warn';
          return '<tr>'
            + '<td><strong>' + esc(a.judul) + '</strong><div class="text-sm text-muted">' + esc(a.nomor_dokumen || '-') + ' • ' + esc(fmtTanggal(a.tanggal)) + '</div></td>'
            + '<td><span class="badge">' + esc(a.jenis) + '</span></td>'
            + '<td><span class="badge ' + badge + '">' + esc(a.akses_unduh) + '</span></td>'
            + '<td><div class="row"><button class="btn btn-outline btn-sm" data-edit-ars="' + esc(a.id) + '">' + ikon('edit', 14) + '</button><button class="btn btn-danger-soft btn-sm" data-del-ars="' + esc(a.id) + '" data-judul="' + esc(a.judul) + '">' + ikon('trash', 14) + '</button></div></td>'
            + '</tr>';
        }).join('') || '<tr><td colspan="4" class="text-muted" style="text-align:center;padding:24px">Belum ada dokumen arsip.</td></tr>';

        ctx.el.innerHTML = ''
          + '<div class="row between mb-2"><p class="text-muted" style="margin:0">Unggah dan atur hak akses dokumen arsip resmi.</p><button class="btn btn-primary" id="btn-add-ars">' + ikon('upload', 16) + ' + Unggah Dokumen Baru</button></div>'
          + '<div class="card mb-2"><div class="filter-bar inline" style="margin-bottom:0"><div class="search-wrap">' + ikon('search', 18) + '<input class="input" id="adm-ars-q" placeholder="Cari judul atau nomor..." value="' + esc(st.q) + '"></div><select class="select" id="adm-ars-jenis">' + opts + '</select></div></div>'
          + '<div class="card"><div class="table-wrap"><table class="tbl"><thead><tr><th>Dokumen</th><th>Jenis</th><th>Akses Unduh</th><th>Aksi</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
      });
    },
    bind: function (el, ctx) {
      var st = HST.admArsip;
      el.querySelector('#adm-ars-q').addEventListener('input', debounce(function (e) { st.q = e.target.value.trim(); ctx.muatUlang(true); }, 280));
      el.querySelector('#adm-ars-jenis').addEventListener('change', function (e) { st.jenis = e.target.value; ctx.muatUlang(true); });

      function bukaFormArsip(a) {
        a = a || {};
        var m = Modal.buka(
          '<div class="modal-head"><h3>' + (a.id ? 'Edit Dokumen' : 'Unggah Dokumen Baru') + '</h3><button data-close-modal>' + ikon('x', 20) + '</button></div>'
          + '<form id="form-ars">'
          + '  <div class="field"><label>Judul Dokumen</label><input class="input" name="judul" value="' + esc(a.judul || '') + '" required></div>'
          + '  <div class="grid-2">'
          + '    <div class="field"><label>Jenis</label><select class="select" name="jenis">' + ['SK & Surat', 'Surat Edaran', 'Panduan', 'Laporan', 'Sertifikat', 'Formulir'].map(function (j) { return '<option ' + (a.jenis === j ? 'selected' : '') + '>' + j + '</option>'; }).join('') + '</select></div>'
          + '    <div class="field"><label>Akses Unduh</label><select class="select" name="akses_unduh"><option ' + (a.akses_unduh !== 'Melalui Persetujuan' ? 'selected' : '') + '>Langsung</option><option ' + (a.akses_unduh === 'Melalui Persetujuan' ? 'selected' : '') + '>Melalui Persetujuan</option></select></div>'
          + '  </div>'
          + '  <div class="grid-2">'
          + '    <div class="field"><label>Nomor Dokumen</label><input class="input" name="nomor_dokumen" value="' + esc(a.nomor_dokumen || '') + '"></div>'
          + '    <div class="field"><label>Tanggal</label><input class="input" type="date" name="tanggal" value="' + esc((a.tanggal || new Date().toISOString().slice(0, 10)).slice(0, 10)) + '"></div>'
          + '  </div>'
          + '  <div class="field"><label>Unggah Berkas ke Google Drive (maks 20 MB)</label><input class="input" type="file" name="file_doc"></div>'
          + '  <div class="field"><label>Atau Tautan Drive Manual</label><input class="input" type="url" name="tautan_drive" value="' + esc(a.tautan_drive || '') + '" placeholder="https://drive.google.com/..."></div>'
          + '  <div class="modal-foot"><button type="button" class="btn btn-outline" data-close-modal>Batal</button><button type="submit" class="btn btn-primary">Simpan Dokumen</button></div>'
          + '</form>'
        );
        m.querySelector('#form-ars').addEventListener('submit', function (e) {
          e.preventDefault();
          var f = e.target;
          var sb = f.querySelector('button[type="submit"]');
          sb.disabled = true; sb.textContent = 'Menyimpan...';
          bacaFileBase64(f.file_doc.files[0], 20).then(function (up) {
            var payload = {
              id: a.id || '', judul: f.judul.value.trim(), jenis: f.jenis.value,
              akses_unduh: f.akses_unduh.value, nomor_dokumen: f.nomor_dokumen.value.trim(),
              tanggal: f.tanggal.value, tautan_drive: f.tautan_drive.value.trim(),
              file_id: a.file_id || '', ukuran_byte: a.ukuran_byte || 0
            };
            if (up) { payload.file_base64 = up.base64; payload.file_nama = up.nama; payload.file_mime = up.mime; }
            return T('admin.simpanArsip', payload, { sesudah: [['admin.arsip', st], ['admin.dashboard', {}]] });
          }).then(function (r) {
            Modal.tutup(); Toast.sukses(r.pesan); ctx.muatUlang(true);
          }).catch(function (err) { Toast.error(err.message); sb.disabled = false; sb.textContent = 'Simpan Dokumen'; });
        });
      }

      el.querySelector('#btn-add-ars').addEventListener('click', function () { bukaFormArsip(null); });
      el.querySelectorAll('[data-edit-ars]').forEach(function (b) {
        b.addEventListener('click', function () {
          var found = ctx.items.find(function (x) { return x.id === b.getAttribute('data-edit-ars'); });
          if (found) bukaFormArsip(found);
        });
      });
      el.querySelectorAll('[data-del-ars]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (!confirm('Hapus dokumen "' + b.getAttribute('data-judul') + '"?')) return;
          T('admin.hapusArsip', { id: b.getAttribute('data-del-ars') }, { sesudah: [['admin.arsip', st], ['admin.dashboard', {}]] })
            .then(function (r) { Toast.sukses(r.pesan); ctx.muatUlang(true); })
            .catch(function (err) { Toast.error(err.message); });
        });
      });
    }
  });

  // -------------------------------------------------------------------------
  // 6. ADMIN & LOG AKTIVITAS + KEAMANAN & MIGRASI (SUPER ADMIN)
  // -------------------------------------------------------------------------
  Router.daftar('admin-log', {
    layout: 'admin',
    perluAuth: true,
    hanyaSuper: true,
    muat: function () { return [['admin.daftar', {}], ['admin.log', { page: 1, limit: 15, aksi: 'Semua' }]]; },
    render: function (ctx) {
      var st = HST.log = HST.log || { aksi: 'Semua', page: 1 };
      return Promise.all([Q('admin.daftar', {}), Q('admin.log', { page: st.page, limit: 15, aksi: st.aksi })]).then(function (res) {
        if (ctx.basi()) return;
        var daftar = res[0] || { admins: [], rahasia: {} };
        var log = res[1] || { items: [], daftarAksi: [], page: 1, totalPages: 1 };
        ctx.admins = daftar.admins || [];

        var admRows = ctx.admins.map(function (a) {
          var badge = a.peran === 'Super Admin' ? 'badge-dark' : '';
          var stBadge = a.status_aktif === 'Nonaktif' ? '<span class="badge badge-danger">Nonaktif</span>' : '<span class="badge badge-success">Aktif</span>';
          return '<tr><td>' + esc(a.email) + '</td><td><strong>' + esc(a.nama) + '</strong></td><td><span class="badge ' + badge + '">' + esc(a.peran) + '</span> ' + stBadge + '</td>'
            + '<td><button class="btn btn-outline btn-sm" data-edit-adm="' + esc(a.id) + '">Edit</button></td></tr>';
        }).join('');

        var logRows = (log.items || []).map(function (l) {
          return '<tr><td style="white-space:nowrap">' + esc(l.waktu) + '</td><td>' + esc(l.email_pelaku) + '</td><td><span class="badge">' + esc(l.aksi) + '</span></td><td>' + esc(l.objek) + '</td></tr>';
        }).join('') || '<tr><td colspan="4" class="text-muted" style="text-align:center;padding:24px">Belum ada aktivitas tercatat.</td></tr>';

        var aksiOpts = ['Semua'].concat(log.daftarAksi || []).map(function (x) {
          return '<option ' + (st.aksi === x ? 'selected' : '') + '>' + esc(x) + '</option>';
        }).join('');

        var gid = (daftar.rahasia && daftar.rahasia.GOOGLE_CLIENT_ID) || {};

        ctx.el.innerHTML = ''
          + '<div class="card mb-2">'
          + '  <div class="row between mb-2"><div><h3 style="margin:0">Daftar Admin</h3><p class="text-sm text-muted" style="margin:2px 0 0">Pengurus yang memiliki akses ke Panel Admin Kwarran Majasari.</p></div><button class="btn btn-primary btn-sm" id="btn-add-adm">' + ikon('plus', 15) + ' Tambah Admin</button></div>'
          + '  <div class="table-wrap"><table class="tbl"><thead><tr><th>Email</th><th>Nama</th><th>Peran & Status</th><th>Aksi</th></tr></thead><tbody>' + admRows + '</tbody></table></div>'
          + '</div>'
          + '<div class="card mb-2">'
          + '  <div class="row between mb-2"><h3 style="margin:0">Log Aktivitas</h3><select class="select" id="log-aksi" style="width:auto;min-width:180px">' + aksiOpts + '</select></div>'
          + '  <div class="table-wrap"><table class="tbl"><thead><tr><th>Waktu</th><th>Email Pelaku</th><th>Aksi</th><th>Objek</th></tr></thead><tbody>' + logRows + '</tbody></table></div>'
          + '</div>'
          + '<div class="grid-2">'
          + '  <div class="card">'
          + '    <h3 style="margin:0 0 8px">' + ikon('lock', 18) + ' Keamanan & Cache</h3>'
          + '    <p class="text-sm text-muted">Google Client ID saat ini: <strong>' + (gid.ada ? esc(gid.tersamar) : 'Belum diatur') + '</strong></p>'
          + '    <form id="form-gid" class="row"><input class="input" style="flex:1" name="nilai" placeholder="Tempel Google OAuth Client ID..."><button class="btn btn-primary btn-sm" type="submit">Simpan</button></form>'
          + '    <div class="mt-2"><button class="btn btn-outline btn-sm" id="btn-clear-cache">' + ikon('refresh', 15) + ' Segarkan Cache Server</button></div>'
          + '  </div>'
          + '  <div class="card">'
          + '    <h3 style="margin:0 0 8px">' + ikon('database', 18) + ' Migrasi Database</h3>'
          + '    <p class="text-sm text-muted">Pindai/sinkronkan data dari spreadsheet versi lama (read-only, aman diulang).</p>'
          + '    <form id="form-migrasi"><div class="field" style="margin-bottom:10px"><input class="input" name="source_id" placeholder="ID atau URL Spreadsheet lama..." required></div>'
          + '      <div class="row"><button type="submit" class="btn btn-secondary btn-sm" data-dry="1">Pindai (Dry-Run)</button><button type="button" class="btn btn-primary btn-sm" id="btn-run-mig">Jalankan Migrasi</button></div>'
          + '    </form><div id="mig-out" class="text-sm mt-1"></div>'
          + '  </div>'
          + '</div>';
      });
    },
    bind: function (el, ctx) {
      el.querySelector('#log-aksi').addEventListener('change', function (e) {
        HST.log.aksi = e.target.value; HST.log.page = 1; ctx.muatUlang(true);
      });

      function bukaFormAdmin(a) {
        a = a || {};
        var m = Modal.buka(
          '<div class="modal-head"><h3>' + (a.id ? 'Edit Admin' : 'Tambah Admin') + '</h3><button data-close-modal>' + ikon('x', 20) + '</button></div>'
          + '<form id="form-adm">'
          + '  <div class="field"><label>Email Google</label><input class="input" type="email" name="email" value="' + esc(a.email || '') + '" required></div>'
          + '  <div class="field"><label>Nama Lengkap</label><input class="input" name="nama" value="' + esc(a.nama || '') + '" required></div>'
          + '  <div class="grid-2"><div class="field"><label>Peran</label><select class="select" name="peran"><option ' + (a.peran === 'Super Admin' ? 'selected' : '') + '>Super Admin</option><option ' + (a.peran !== 'Super Admin' ? 'selected' : '') + '>Editor</option></select></div>'
          + '  <div class="field"><label>Status</label><select class="select" name="status_aktif"><option ' + (a.status_aktif !== 'Nonaktif' ? 'selected' : '') + '>Aktif</option><option ' + (a.status_aktif === 'Nonaktif' ? 'selected' : '') + '>Nonaktif</option></select></div></div>'
          + '  <div class="modal-foot"><button type="button" class="btn btn-outline" data-close-modal>Batal</button><button type="submit" class="btn btn-primary">Simpan</button></div>'
          + '</form>'
        );
        m.querySelector('#form-adm').addEventListener('submit', function (e) {
          e.preventDefault();
          var f = e.target;
          T('admin.simpanAdmin', { id: a.id || '', email: f.email.value.trim(), nama: f.nama.value.trim(), peran: f.peran.value, status_aktif: f.status_aktif.value }, {
            sesudah: [['admin.daftar', {}]]
          }).then(function (r) { Modal.tutup(); Toast.sukses(r.pesan); ctx.muatUlang(true); })
            .catch(function (err) { Toast.error(err.message); });
        });
      }
      el.querySelector('#btn-add-adm').addEventListener('click', function () { bukaFormAdmin(null); });
      el.querySelectorAll('[data-edit-adm]').forEach(function (b) {
        b.addEventListener('click', function () {
          var found = ctx.admins.find(function (x) { return x.id === b.getAttribute('data-edit-adm'); });
          if (found) bukaFormAdmin(found);
        });
      });

      el.querySelector('#form-gid').addEventListener('submit', function (e) {
        e.preventDefault();
        var v = e.target.nilai.value.trim();
        if (!v) return Toast.warn('Masukkan Google Client ID terlebih dahulu.');
        T('admin.simpanRahasia', { kunci: 'GOOGLE_CLIENT_ID', nilai: v }, { sesudah: [['admin.daftar', {}]] })
          .then(function (r) { Toast.sukses(r.pesan); ctx.muatUlang(true); })
          .catch(function (err) { Toast.error(err.message); });
      });

      el.querySelector('#btn-clear-cache').addEventListener('click', function () {
        T('admin.bersihkanCache', {}).then(function (r) { Data.hapusSemua(); Toast.sukses(r.pesan); })
          .catch(function (err) { Toast.error(err.message); });
      });

      function jalankanMigrasi(dry) {
        var id = el.querySelector('#form-migrasi input[name="source_id"]').value.trim();
        var out = el.querySelector('#mig-out');
        if (!id) return Toast.warn('Masukkan ID atau URL spreadsheet lama.');
        if (!dry && !confirm('Jalankan migrasi data dari spreadsheet lama sekarang? Data baru akan ditambahkan secara idempoten.')) return;
        out.textContent = dry ? 'Memindai spreadsheet lama...' : 'Menjalankan migrasi...';
        T('admin.migrasi', { source_id: id, dry_run: dry }).then(function (r) {
          out.innerHTML = '<strong>' + esc(r.pesan) + '</strong><br>Tambah: ' + r.ringkasan.inserted + ' • Perbarui: ' + r.ringkasan.updated + ' • Lewati: ' + r.ringkasan.skipped;
          Toast.sukses(r.pesan);
        }).catch(function (err) { out.innerHTML = '<span style="color:var(--danger)">' + esc(err.message) + '</span>'; Toast.error(err.message); });
      }
      el.querySelector('#form-migrasi').addEventListener('submit', function (e) { e.preventDefault(); jalankanMigrasi(true); });
      el.querySelector('#btn-run-mig').addEventListener('click', function () { jalankanMigrasi(false); });
    }
  });
})();
