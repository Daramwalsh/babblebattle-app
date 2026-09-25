# Project Architecture Decisions

- Theme banner images use a private `theme-banners` Supabase Storage bucket and short-lived signed URLs, because workspace policy blocks public buckets while authenticated players still need reliable image access.