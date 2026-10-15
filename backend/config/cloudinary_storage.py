"""
Minimal Cloudinary media storage for Django 4.2+ (works on 5.x and 6.x).
The `django-cloudinary-storage` package on PyPI is abandoned and
crashes on Django 6 because it references the removed STATICFILES_STORAGE.
This adapter uses the `cloudinary` SDK directly via the STORAGES setting.
"""

import cloudinary
import cloudinary.uploader
from django.core.files.storage import Storage
from django.utils.deconstruct import deconstructible


@deconstructible
class MediaCloudinaryStorage(Storage):
    """Store user-uploaded media (product images, appeal docs) on Cloudinary."""

    def _normalize(self, name: str) -> str:
        """
        Convert Windows-style paths to Cloudinary-friendly public_ids.
          - backslashes -> forward slashes
          - strip leading 'media/' if present
          - strip the file extension (Cloudinary stores format separately)
        """
        name = name.replace("\\", "/")
        if name.startswith("media/"):
            name = name[len("media/"):]
        # Remove extension: "products/images.png" -> "products/images"
        if "." in name.rsplit("/", 1)[-1]:
            name = name.rsplit(".", 1)[0]
        return name

    def _upload(self, name, content):
        content.seek(0)
        public_id = self._normalize(name)

        result = cloudinary.uploader.upload(
            content,
            public_id=public_id,
            resource_type="image",
            overwrite=True,
            unique_filename=False,
        )
        return result

    def _save(self, name, content):
        result = self._upload(name, content)
        # Store "public_id.format" so url() and delete() can use it consistently
        return f"{result['public_id']}.{result['format']}"

    def _open(self, name, mode="rb"):
        raise NotImplementedError(
            "Files are served directly from Cloudinary's CDN."
        )

    def exists(self, name):
        try:
            public_id = name.rsplit(".", 1)[0] if "." in name else name
            cloudinary.api.resource(public_id, resource_type="image")
            return True
        except cloudinary.exceptions.NotFound:
            return False
        except Exception:
            return False

    def url(self, name):
        # `name` is "public_id.format" from _save()
        # Strip extension so CloudinaryImage can build the URL correctly
        public_id = name.rsplit(".", 1)[0] if "." in name else name
        return cloudinary.CloudinaryImage(public_id).build_url(secure=True)

    def delete(self, name):
        try:
            public_id = name.rsplit(".", 1)[0] if "." in name else name
            cloudinary.uploader.destroy(public_id, resource_type="image")
        except Exception:
            pass

    def get_available_name(self, name, max_length=None):
        return name