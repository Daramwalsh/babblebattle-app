ALTER TABLE public.game_themes
ADD COLUMN banner_image_path text;

CREATE POLICY "Signed-in players can view theme banners"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'theme-banners');

CREATE POLICY "Admins can upload PNG theme banners"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'theme-banners'
  AND public.has_role(auth.uid(), 'admin')
  AND lower(name) LIKE '%.png'
);

CREATE POLICY "Admins can replace PNG theme banners"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'theme-banners'
  AND public.has_role(auth.uid(), 'admin')
)
WITH CHECK (
  bucket_id = 'theme-banners'
  AND public.has_role(auth.uid(), 'admin')
  AND lower(name) LIKE '%.png'
);

CREATE POLICY "Admins can remove theme banners"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'theme-banners'
  AND public.has_role(auth.uid(), 'admin')
);