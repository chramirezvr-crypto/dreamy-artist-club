CREATE TABLE public.app_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  logo_url text,
  totem_emoji text NOT NULL DEFAULT '🪬',
  totem_image_url text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.app_settings TO authenticated;
GRANT ALL ON public.app_settings TO service_role;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Settings visible" ON public.app_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins insert settings" ON public.app_settings FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins update settings" ON public.app_settings FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin'));
INSERT INTO public.app_settings(id) VALUES (1);

CREATE TABLE public.themes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  primary_color text NOT NULL DEFAULT '#e9a3e0',
  glow_color text NOT NULL DEFAULT '#a9a6f0',
  accent_color text NOT NULL DEFAULT '#f3c27a',
  background_color text NOT NULL DEFAULT '#1a1530',
  background_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.themes TO authenticated;
GRANT ALL ON public.themes TO service_role;
ALTER TABLE public.themes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Themes visible" ON public.themes FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins insert themes" ON public.themes FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins update themes" ON public.themes FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins delete themes" ON public.themes FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));
INSERT INTO public.themes(name, primary_color, glow_color, accent_color, background_color) VALUES
 ('Noche Estrellada', '#7fb2ff', '#9b8cff', '#ffe08a', '#0d1430'),
 ('Atardecer Pastel', '#ff9fb2', '#ffb987', '#ffe3a3', '#2a1626'),
 ('Aurora Boreal', '#6ff0c8', '#7fb8ff', '#d8a8ff', '#0c1f24');

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS theme_id uuid REFERENCES public.themes(id) ON DELETE SET NULL;

CREATE TABLE public.tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tags TO authenticated;
GRANT ALL ON public.tags TO service_role;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tags visible" ON public.tags FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins insert tags" ON public.tags FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins update tags" ON public.tags FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins delete tags" ON public.tags FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));
INSERT INTO public.tags(name) VALUES ('IlustraciónDigital'),('Acuarela'),('PixelArt'),('3D'),('ConceptArt'),('Animación'),('FanArt');

CREATE TABLE public.profile_tags (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, tag_id)
);
GRANT SELECT, INSERT, DELETE ON public.profile_tags TO authenticated;
GRANT ALL ON public.profile_tags TO service_role;
ALTER TABLE public.profile_tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Profile tags visible" ON public.profile_tags FOR SELECT TO authenticated USING (true);
CREATE POLICY "Own tags insert" ON public.profile_tags FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Own tags delete" ON public.profile_tags FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "Branding readable" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'branding');
CREATE POLICY "Admins upload branding" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'branding' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins update branding" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'branding' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins delete branding" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'branding' AND public.has_role(auth.uid(),'admin'));