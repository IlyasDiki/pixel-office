-- =====================================================================
-- PIXEL OFFICE: SKEMA DATABASE LENGKAP (keadaan akhir)
--
-- Untuk membangun project Supabase BARU dan KOSONG dalam satu kali jalan
-- (misalnya project pengembangan), sekaligus sebagai cadangan struktur.
--
-- CARA PAKAI
--   1. Ganti SEMUA '@perusahaan.com' di berkas ini dengan domain email
--      kantor yang sebenarnya (cari-ganti; ada di satu policy).
--   2. Supabase > SQL Editor > New query > tempel seluruh isi > Run.
--   3. Buat akun pertama di Authentication > Users, lalu jadikan admin
--      (lihat bagian paling bawah berkas ini).
--
-- JANGAN dijalankan di project yang sudah berisi tabel-tabel ini.
-- Berkas ini TIDAK menyalin data (karyawan, kursi, riwayat); hanya struktur.
-- =====================================================================


-- 0. EKSTENSI --------------------------------------------------------
-- pg_cron dipakai untuk check-out otomatis. Kalau baris ini error,
-- aktifkan dulu lewat Database > Extensions, lalu jalankan ulang.
create extension if not exists pg_cron;


-- 1. TABEL -----------------------------------------------------------

-- Profil pengguna (dibuat otomatis oleh trigger saat akun baru dibuat)
create table public.profiles (
  id           uuid primary key references auth.users on delete cascade,
  full_name    text not null,
  avatar_color text not null default '#4f46e5',  -- warna baju
  skin_color   text not null default '#ffd7b0',
  hair_color   text not null default '#3b2a20',
  hair_style   smallint not null default 0,
  constraint profiles_shirt_hex        check (avatar_color ~ '^#[0-9a-fA-F]{6}$'),
  constraint profiles_skin_hex         check (skin_color   ~ '^#[0-9a-fA-F]{6}$'),
  constraint profiles_hair_hex         check (hair_color   ~ '^#[0-9a-fA-F]{6}$'),
  constraint profiles_hair_style_range check (hair_style between 0 and 3)
);

-- Ruangan (ukuran dalam piksel dunia permainan)
create table public.rooms (
  id         serial primary key,
  name       text not null,
  sort_order int  not null default 0,
  width      int  not null default 1024,
  height     int  not null default 768,
  constraint rooms_width_range  check (width  between 640 and 2048),
  constraint rooms_height_range check (height between 640 and 2048)
);

-- Kursi/meja di dalam ruangan
create table public.seats (
  id      serial primary key,
  room_id int  not null references public.rooms(id) on delete cascade,
  label   text not null,
  x       int  not null,
  y       int  not null
);
create unique index seats_room_label on public.seats (room_id, label);

-- Siapa yang sedang ada (HANYA sesi aktif; riwayat ada di attendance_log)
create table public.attendance (
  id             bigserial primary key,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  seat_id        int references public.seats(id) on delete set null,  -- kosong = WFH
  status         text not null default 'at_desk'
                 check (status in ('at_desk', 'meeting', 'break', 'focus', 'wfh')),
  checked_in_at  timestamptz not null default now(),
  checked_out_at timestamptz,
  constraint attendance_active_only check (checked_out_at is null)
);
create unique index one_active_per_user on public.attendance (user_id) where checked_out_at is null;
create unique index one_active_per_seat on public.attendance (seat_id) where checked_out_at is null;

-- Daftar admin (hanya bisa diisi lewat SQL Editor)
create table public.admins (
  user_id uuid primary key references public.profiles(id) on delete cascade
);

-- Riwayat kehadiran (diisi otomatis oleh trigger saat sesi berakhir)
create table public.attendance_log (
  id             bigserial primary key,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  room_name      text,
  seat_label     text,
  is_wfh         boolean not null default false,
  checked_in_at  timestamptz not null,
  checked_out_at timestamptz not null
);
create index attendance_log_user_time on public.attendance_log (user_id, checked_in_at desc);
create index attendance_log_time      on public.attendance_log (checked_in_at desc);

-- Benda dekorasi ruangan
create table public.decor (
  id         bigserial primary key,
  room_id    int  not null references public.rooms(id) on delete cascade,
  kind       text not null check (kind in
               ('plant', 'sofa', 'rug', 'bookshelf', 'coffee', 'whiteboard', 'window', 'door')),
  x          int  not null check (x between 0 and 4000),
  y          int  not null check (y between 0 and 4000),
  flip       boolean not null default false,
  created_at timestamptz not null default now()
);
create index decor_room on public.decor (room_id);

-- Pembatas kecepatan emote (hanya diakses fungsi send_emote)
create table public.emote_throttle (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_at timestamptz not null default now()
);


-- 2. FUNGSI DAN TRIGGER ----------------------------------------------

-- Profil otomatis dibuat setiap ada akun baru
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', initcap(split_part(new.email, '@', 1)))
  )
  on conflict (id) do nothing;
  return new;
end; $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Apakah pengguna yang sedang login adalah admin
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke execute on function public.is_admin() from public, anon;
grant  execute on function public.is_admin() to authenticated;

-- Saat sesi dihapus (Pulang atau check-out otomatis), salin ke riwayat
create or replace function public.log_attendance_on_delete()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_room text;
  v_seat text;
begin
  -- Akun sedang dihapus (cascade): tidak perlu dicatat
  if not exists (select 1 from public.profiles where id = old.user_id) then
    return old;
  end if;

  select s.label, r.name into v_seat, v_room
  from public.seats s join public.rooms r on r.id = s.room_id
  where s.id = old.seat_id;

  insert into public.attendance_log (user_id, room_name, seat_label, is_wfh, checked_in_at, checked_out_at)
  values (old.user_id, v_room, v_seat, old.status = 'wfh', old.checked_in_at, now());
  return old;
end; $$;

create trigger trg_log_attendance
  before delete on public.attendance
  for each row execute function public.log_attendance_on_delete();

-- Ubah ukuran ruangan sekaligus menggeser benda yang jatuh di luar batas baru
create or replace function public.resize_room(p_room_id int, p_width int, p_height int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Hanya admin yang boleh mengubah ukuran ruangan';
  end if;
  if p_width not between 640 and 2048 or p_height not between 640 and 2048 then
    raise exception 'Ukuran ruangan harus antara 640 dan 2048';
  end if;

  update public.rooms set width = p_width, height = p_height where id = p_room_id;
  if not found then
    raise exception 'Ruangan tidak ditemukan';
  end if;

  update public.seats set x = least(x, p_width - 80),  y = least(y, p_height - 120) where room_id = p_room_id;
  update public.decor set x = least(x, p_width - 24),  y = least(y, p_height - 70)  where room_id = p_room_id;
end; $$;
revoke execute on function public.resize_room(int, int, int) from public, anon;
grant  execute on function public.resize_room(int, int, int) to authenticated;

-- Kirim emote ke semua orang (pengirim diambil dari akun yang login, maksimal 1 per 2 detik)
create or replace function public.send_emote(p_emote text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Belum login';
  end if;
  if p_emote not in ('wave', 'coffee', 'party', 'thumbsup', 'heart') then
    raise exception 'Emote tidak dikenal';
  end if;

  insert into public.emote_throttle (user_id, last_at) values (auth.uid(), now())
  on conflict (user_id) do update set last_at = now()
    where public.emote_throttle.last_at < now() - interval '2 seconds';
  if not found then
    return;
  end if;

  perform realtime.send(
    payload => jsonb_build_object('userId', auth.uid(), 'emote', p_emote),
    event   => 'emote',
    topic   => 'emotes',
    private => true
  );
end; $$;
revoke execute on function public.send_emote(text) from public, anon;
grant  execute on function public.send_emote(text) to authenticated;


-- 3. HAK AKSES DAN ATURAN BARIS (RLS) --------------------------------

-- Pengguna anonim tidak boleh menyentuh apa pun
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Pengguna login: hak dasar (barisnya tetap dibatasi RLS di bawah)
grant usage on schema public to authenticated;
grant select on public.profiles, public.rooms, public.seats, public.attendance,
                public.admins, public.attendance_log, public.decor to authenticated;
grant insert, update, delete on public.rooms, public.seats, public.decor to authenticated;
grant insert, update, delete on public.attendance to authenticated;
grant usage on all sequences in schema public to authenticated;

-- Profil: hanya kolom tampilan avatar yang boleh diubah sendiri (nama tidak)
revoke update on public.profiles from authenticated;
grant  update (avatar_color, skin_color, hair_color, hair_style) on public.profiles to authenticated;

alter table public.profiles       enable row level security;
alter table public.rooms          enable row level security;
alter table public.seats          enable row level security;
alter table public.attendance     enable row level security;
alter table public.admins         enable row level security;
alter table public.attendance_log enable row level security;
alter table public.decor          enable row level security;
alter table public.emote_throttle enable row level security;  -- tanpa policy: hanya fungsi send_emote

-- Profil
create policy "baca profiles" on public.profiles
  for select to authenticated using (true);
create policy "ubah avatar sendiri" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Ruangan dan kursi: semua boleh baca, hanya admin yang mengubah
create policy "baca rooms" on public.rooms
  for select to authenticated using (true);
create policy "admin kelola rooms" on public.rooms
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "baca seats" on public.seats
  for select to authenticated using (true);
create policy "admin kelola seats" on public.seats
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Dekorasi: semua boleh baca, hanya admin yang mengubah
create policy "baca decor" on public.decor
  for select to authenticated using (true);
create policy "admin kelola decor" on public.decor
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Kehadiran: semua boleh melihat siapa yang ada; tiap orang hanya mengurus miliknya
-- GANTI '@perusahaan.com' dengan domain email kantor yang sebenarnya.
create policy "baca attendance" on public.attendance
  for select to authenticated using (true);
create policy "check-in sendiri" on public.attendance
  for insert to authenticated
  with check (user_id = auth.uid() and (auth.jwt() ->> 'email') like '%@perusahaan.com');
create policy "update milik sendiri" on public.attendance
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "hapus milik sendiri" on public.attendance
  for delete to authenticated using (user_id = auth.uid());

-- Admin: setiap orang hanya bisa melihat barisnya sendiri
create policy "baca admin sendiri" on public.admins
  for select to authenticated using (user_id = auth.uid());

-- Riwayat: karyawan melihat miliknya sendiri, admin melihat semua
-- (tidak ada policy tulis: hanya trigger yang mengisi tabel ini)
create policy "baca riwayat sendiri atau admin" on public.attendance_log
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- Emote: izin MENERIMA saja; klien tidak boleh mengirim langsung
create policy "authenticated menerima emote" on realtime.messages
  for select to authenticated
  using ((select realtime.topic()) = 'emotes' and realtime.messages.extension = 'broadcast');


-- 4. REALTIME --------------------------------------------------------
alter publication supabase_realtime add table
  public.attendance, public.seats, public.rooms, public.profiles, public.decor;


-- 5. DATA AWAL -------------------------------------------------------
insert into public.rooms (name) values ('Kantor Utama');


-- 6. CHECK-OUT OTOMATIS ----------------------------------------------
-- Setiap hari pukul 20.00 WIB (13.00 UTC) semua sesi aktif ditutup;
-- trigger trg_log_attendance mencatatnya ke riwayat.
select cron.schedule('auto-checkout-malam', '0 13 * * *', $$ delete from public.attendance $$);


-- =====================================================================
-- LANGKAH SETELAH SKRIP INI BERHASIL
--
-- A. Buat akun pertama: Authentication > Users > Add user > Create new user
--    (centang Auto Confirm). Email harus memakai domain yang kamu tulis
--    di policy "check-in sendiri" di atas.
--
-- B. Jadikan akun itu admin (ganti emailnya), jalankan sendiri:
--
--      insert into public.admins (user_id)
--      select id from auth.users where email = 'emailkamu@domain.com'
--      on conflict do nothing;
--
-- C. Authentication > Sign In / Providers: matikan pendaftaran publik
--    ("Allow new users to sign up") bila project ini dipakai orang lain.
--
-- D. Authentication > URL Configuration: isi Site URL dan Redirect URLs
--    dengan alamat aplikasi (alamat Vercel dan http://localhost:8080).
--
-- E. Isi .env.local (atau Environment Variables di Vercel) dengan
--    Project URL dan publishable key project BARU ini.
-- =====================================================================
