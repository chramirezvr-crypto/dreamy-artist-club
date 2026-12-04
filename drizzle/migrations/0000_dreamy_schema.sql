create type public.app_role as enum ('admin', 'member');
create type public.activity_type as enum ('daily', 'weekly', 'monthly');
create type public.participation_status as enum ('confirmed', 'attended', 'completed', 'absent');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  avatar_url text,
  bio text,
  totems integer not null default 0,
  created_at timestamptz not null default now()
);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role app_role not null,
  unique (user_id, role)
);
create index user_roles_user_id_idx on public.user_roles(user_id);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create policy "Roles visible to signed-in" on public.user_roles for select to authenticated using (true);
create policy "Profiles visible to signed-in" on public.profiles for select to authenticated using (true);
create policy "Users update own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- prevent members from changing totems/username directly
create or replace function public.protect_profile_fields()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_setting('app.totem_update', true) = 'on' then return new; end if;
  if auth.uid() is not null then
    new.totems := old.totems;
    new.username := old.username;
  end if;
  return new;
end $$;
create trigger protect_profile_fields before update on public.profiles
for each row execute function public.protect_profile_fields();

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  type activity_type not null default 'daily',
  deadline timestamptz not null,
  reward integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index activities_type_idx on public.activities(type);
create index activities_deadline_idx on public.activities(deadline);
create index activities_created_by_idx on public.activities(created_by);
grant select, insert, update, delete on public.activities to authenticated;
grant all on public.activities to service_role;
alter table public.activities enable row level security;
create policy "Activities visible" on public.activities for select to authenticated using (true);
create policy "Admins insert activities" on public.activities for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins update activities" on public.activities for update to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Admins delete activities" on public.activities for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

create table public.participations (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status participation_status not null default 'confirmed',
  rewarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (activity_id, user_id)
);
create index participations_activity_idx on public.participations(activity_id);
create index participations_user_idx on public.participations(user_id);
grant select, insert, delete on public.participations to authenticated;
grant all on public.participations to service_role;
alter table public.participations enable row level security;
create policy "Participations visible" on public.participations for select to authenticated using (true);
create policy "Members confirm own" on public.participations for insert to authenticated
  with check (auth.uid() = user_id and status = 'confirmed' and rewarded = false);
create policy "Members cancel own confirmed" on public.participations for delete to authenticated
  using ((auth.uid() = user_id and status = 'confirmed') or public.has_role(auth.uid(), 'admin'));

create table public.totem_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount integer not null,
  reason text not null,
  activity_id uuid references public.activities(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index totem_logs_user_idx on public.totem_logs(user_id, created_at desc);
create index totem_logs_activity_idx on public.totem_logs(activity_id);
create index totem_logs_created_by_idx on public.totem_logs(created_by);
grant select on public.totem_logs to authenticated;
grant all on public.totem_logs to service_role;
alter table public.totem_logs enable row level security;
create policy "Own logs or admin" on public.totem_logs for select to authenticated
  using (auth.uid() = user_id or public.has_role(auth.uid(), 'admin'));

-- internal helper
create or replace function public._apply_totems(_user uuid, _amount int, _reason text, _activity uuid, _by uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.totem_update', 'on', true);
  update public.profiles set totems = totems + _amount where id = _user;
  perform set_config('app.totem_update', 'off', true);
  insert into public.totem_logs(user_id, amount, reason, activity_id, created_by)
  values (_user, _amount, _reason, _activity, _by);
end $$;
revoke execute on function public._apply_totems(uuid, int, text, uuid, uuid) from public, anon, authenticated;

create or replace function public.admin_adjust_totems(_user_id uuid, _amount int, _reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Solo admins'; end if;
  if _amount = 0 then raise exception 'La cantidad no puede ser 0'; end if;
  if coalesce(trim(_reason), '') = '' then raise exception 'Indica un motivo'; end if;
  perform public._apply_totems(_user_id, _amount, trim(_reason), null, auth.uid());
end $$;
revoke execute on function public.admin_adjust_totems(uuid, int, text) from public, anon;
grant execute on function public.admin_adjust_totems(uuid, int, text) to authenticated;

-- admin sets status; 'completed' awards reward once
create or replace function public.admin_set_participation(_participation_id uuid, _status participation_status)
returns void language plpgsql security definer set search_path = public as $$
declare p record; a record;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Solo admins'; end if;
  select * into p from public.participations where id = _participation_id for update;
  if not found then raise exception 'Participación no encontrada'; end if;
  select * into a from public.activities where id = p.activity_id;
  update public.participations set status = _status, updated_at = now() where id = p.id;
  if _status = 'completed' and not p.rewarded and a.reward <> 0 then
    perform public._apply_totems(p.user_id, a.reward, 'Reto completado: ' || a.title, a.id, auth.uid());
    update public.participations set rewarded = true where id = p.id;
  elsif _status <> 'completed' and p.rewarded then
    perform public._apply_totems(p.user_id, -a.reward, 'Recompensa revertida: ' || a.title, a.id, auth.uid());
    update public.participations set rewarded = false where id = p.id;
  end if;
end $$;
revoke execute on function public.admin_set_participation(uuid, participation_status) from public, anon;
grant execute on function public.admin_set_participation(uuid, participation_status) to authenticated;

create or replace function public.admin_set_role(_user_id uuid, _make_admin boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Solo admins'; end if;
  if _make_admin then
    insert into public.user_roles(user_id, role) values (_user_id, 'admin') on conflict do nothing;
  else
    if _user_id = auth.uid() then raise exception 'No puedes quitarte tu propio rol admin'; end if;
    delete from public.user_roles where user_id = _user_id and role = 'admin';
  end if;
end $$;
revoke execute on function public.admin_set_role(uuid, boolean) from public, anon;
grant execute on function public.admin_set_role(uuid, boolean) to authenticated;

-- signup: profile + roles (first user becomes admin)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare uname text;
begin
  uname := coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1));
  insert into public.profiles(id, username) values (new.id, uname);
  insert into public.user_roles(user_id, role) values (new.id, 'member');
  if not exists (select 1 from public.user_roles where role = 'admin') then
    insert into public.user_roles(user_id, role) values (new.id, 'admin');
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

insert into public.activities (title, description, type, deadline, reward) values
  ('Boceto del día', 'Comparte un boceto rápido inspirado en tus sueños de anoche.', 'daily', now() + interval '1 day', 5),
  ('Paleta pastel', 'Crea una ilustración usando solo cinco colores pastel.', 'weekly', now() + interval '7 days', 20),
  ('Taller de acuarela en vivo', 'Únete a la sesión comunitaria de acuarela por videollamada.', 'weekly', now() + interval '5 days', 15),
  ('Mural de sueños', 'Proyecto colaborativo: cada miembro aporta una pieza al mural mensual.', 'monthly', now() + interval '28 days', 50),
  ('Reto de 30 lunas', 'Dibuja una luna distinta cada día del mes y publícala.', 'monthly', now() + interval '30 days', 80);