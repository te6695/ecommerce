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

    def _upload(self, name, content):
        # `content` may be a Django UploadedFile — read bytes
        content.seek(0)
        result = cloudinary.uploader.upload(
            content,
            folder="media",
            public_id=name.rsplit(".", 1)[0],
            resource_type="image",
            overwrite=True,
        )
        return result

    def _save(self, name, content):
        result = self._upload(name, content)
        # Store the full public_id (with folder) so we can find it later
        return f"{result['public_id']}.{result['format']}"

    def _open(self, name, mode="rb"):
        raise NotImplementedError(
            "Files are served directly from Cloudinary's CDN."
        )

    def exists(self, name):
        try:
            cloudinary.api.resource(name, resource_type="image")
            return True
        except cloudinary.exceptions.NotFound:
            return False

    def url(self, name):
        # `name` here is the public_id we returned from _save()
        # Cloudinary generates the full CDN URL.
        return cloudinary.CloudinaryImage(name).build_url(
            secure=True,
        )

    def delete(self, name):
        try:
            cloudinary.uploader.destroy(name, resource_type="image")
        except Exception:
            pass

    def get_available_name(self, name, max_length=None):
        return name