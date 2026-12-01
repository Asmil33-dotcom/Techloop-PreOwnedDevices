# Cloudinary media storage

## Configuration

Install the backend dependencies with `pip install -r requirements.txt`, then
set these variables in the backend environment:

```text
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
```

Do not put these credentials in frontend variables or commit a populated
`.env` file. Django's default media storage uses Cloudinary; static files
remain on Django's normal static-file storage. Uploaded image paths are stored
in the `techloop/products/`, `techloop/profiles/`, `techloop/categories/`, and
`techloop/banners/` Cloudinary folders. The `banners` folder is used for
combo-offer images.

## Migrate existing media safely

Run commands from the `backend` directory. First run the default dry run:

```text
python manage.py migrate_media_to_cloudinary
```

It lists database image references whose files are still under `MEDIA_ROOT`;
it does not contact Cloudinary, upload files, or change database references.
After reviewing the list and configuring Cloudinary credentials, run:

```text
python manage.py migrate_media_to_cloudinary --apply
```

For each image, the command checks whether its deterministic Cloudinary target
already exists, uploads only when it does not, and then updates that image
field's stored name. If an upload or database update fails, the command stops
and reports the error. It can be run again: already migrated references are
skipped and previously uploaded targets are reused. The command never deletes
files from `MEDIA_ROOT`; retain those originals until Cloudinary URLs have
been verified in the product, profile, category, and combo-offer APIs and
admin screens.

Legacy references continue to return their existing `/media/` URLs until they
are migrated. Keep the existing media-serving configuration available during
the transition. The model-field migrations only update upload paths and
validators; they do not alter or remove database rows.

## Image upload protections

Backend validation accepts actual JPEG, PNG, WebP, or AVIF image content up to
10 MB and 40 megapixels. Product-image create, replace, and delete operations
are restricted to store administrators. Profile image changes are scoped to
the authenticated user's own profile.
