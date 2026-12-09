ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS instagram_handle text,
  ADD COLUMN IF NOT EXISTS is_banned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ban_reason text,
  ADD COLUMN IF NOT EXISTS banned_at timestamptz,
  ADD COLUMN IF NOT EXISTS banned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.clean_instagram(_handle text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = public AS $$
  SELECT lower(trim(both '@' from trim(coalesce(_handle, ''))));
$$;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_instagram_unique_idx
ON public.profiles (public.clean_instagram(instagram_handle))
WHERE instagram_handle IS NOT NULL AND instagram_handle <> '';

CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.instagram_handle IS NOT NULL THEN
    NEW.instagram_handle := nullif(public.clean_instagram(NEW.instagram_handle), '');
  END IF;
  IF current_setting('app.totem_update', true) = 'on' OR current_setting('app.admin_override', true) = 'on' THEN RETURN NEW; END IF;
  IF auth.uid() IS NOT NULL THEN
    NEW.totems := OLD.totems;
    NEW.username := OLD.username;
    NEW.is_banned := OLD.is_banned;
    NEW.ban_reason := OLD.ban_reason;
    NEW.banned_at := OLD.banned_at;
    NEW.banned_by := OLD.banned_by;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.admin_ban_user(_user_id uuid, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Solo administradores'; END IF;
  IF _user_id = auth.uid() THEN RAISE EXCEPTION 'No puedes banearte a ti mismo'; END IF;
  IF public.has_role(_user_id, 'admin') THEN RAISE EXCEPTION 'Quita su rol admin antes de banear'; END IF;
  IF coalesce(trim(_reason), '') = '' THEN RAISE EXCEPTION 'Indica un motivo'; END IF;
  PERFORM set_config('app.admin_override', 'on', true);
  UPDATE public.profiles SET is_banned = true, ban_reason = trim(_reason), banned_at = now(), banned_by = auth.uid() WHERE id = _user_id;
  PERFORM set_config('app.admin_override', 'off', true);
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_ban_user(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_ban_user(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_unban_user(_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Solo administradores'; END IF;
  PERFORM set_config('app.admin_override', 'on', true);
  UPDATE public.profiles SET is_banned = false, ban_reason = null, banned_at = null, banned_by = null WHERE id = _user_id;
  PERFORM set_config('app.admin_override', 'off', true);
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_unban_user(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_unban_user(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.instagram_available(_handle text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.profiles WHERE public.clean_instagram(instagram_handle) = public.clean_instagram(_handle));
$$;
GRANT EXECUTE ON FUNCTION public.instagram_available(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uname text; ig text;
BEGIN
  uname := coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1));
  ig := nullif(public.clean_instagram(new.raw_user_meta_data->>'instagram'), '');
  IF ig IS NULL THEN RAISE EXCEPTION 'La cuenta de Instagram es obligatoria'; END IF;
  INSERT INTO public.profiles(id, username, instagram_handle) VALUES (new.id, uname, ig);
  INSERT INTO public.user_roles(user_id, role) VALUES (new.id, 'member');
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') THEN
    INSERT INTO public.user_roles(user_id, role) VALUES (new.id, 'admin');
  END IF;
  RETURN new;
END $$;

DROP POLICY IF EXISTS "Members confirm own" ON public.participations;
CREATE POLICY "Members confirm own" ON public.participations FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id AND status = 'confirmed' AND rewarded = false
  AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_banned));

DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
CREATE POLICY "Users update own profile" ON public.profiles FOR UPDATE TO authenticated
USING (auth.uid() = id AND NOT is_banned) WITH CHECK (auth.uid() = id);