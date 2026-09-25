# Theme banner image upload

## Build
- Add an optional PNG banner image field to themes.
- Create a public theme-banner storage area where only system admins can upload, replace, or remove images.
- Add image selection, validation, preview, replacement, and removal controls to the theme editor.
- Save the uploaded image with the theme and show it as a prominent dashboard banner background with readable text treatment.
- Keep the existing text-only banner as the fallback when no image is supplied.

## Technical details
- Limit uploads to PNG files and enforce a sensible file-size limit in both the admin screen and storage configuration.
- Use unique image paths so replacement images are not hidden by device or CDN caching.
- Update generated database types and theme data interfaces for the image URL.
- Validate the admin flow and dashboard banner at mobile and desktop sizes.
