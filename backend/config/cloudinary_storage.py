import cloudinary
import cloudinary.uploader
import cloudinary.api
import cloudinary.exceptions
from django.core.files.storage import Storage
from django.utils.deconstruct import deconstructible


IMAGE_EXTENSIONS = {
    "jpg", "jpeg", "png", "webp", "gif", "bmp", "tiff", "svg",
}
VIDEO_EXTENSIONS = {
    "mp4", "webm", "mov", "m4v", "ogg", "avi", "mkv",
}
# Anything else falls back to "raw" (Cloudinary's generic file bucket).
RAW_EXTENSIONS = {
    "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
    "txt", "csv", "zip", "rar", "7z", "json", "xml",
}


def _resource_type(name: str) -> str:
    """Pick Cloudinary resource type from a file name's extension."""
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if ext in IMAGE_EXTENSIONS:
        return "image"
    if ext in VIDEO_EXTENSIONS:
        return "video"
    if ext in RAW_EXTENSIONS:
        return "raw"
    # Default to "auto" so Cloudinary decides (image/video/raw) itself.
    return "auto"


@deconstructible
class MediaCloudinaryStorage(Storage):
    """
    Store user-uploaded media (product images, videos, appeal docs) on Cloudinary.

    Strategy:
      - resource_type is chosen from the file extension (image / video / raw).
      - Cloudinary stores `format` separately, so we round-trip the
        "public_id.format" string in Django's FileField.
      - URLs are built with the correct endpoint (/image/upload/...,
        /video/upload/..., /raw/upload/...) so <img> and <video> both work.
    """

    # ------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------
    def _normalize(self, name: str) -> str:
        """
        Convert Django file names to Cloudinary-friendly public_ids:
          - backslashes -> forward slashes
          - strip leading 'media/' if present
          - strip the file extension (Cloudinary stores format separately)
        """
        name = name.replace("\\", "/")
        if name.startswith("media/"):
            name = name[len("media/"):]
        if "." in name.rsplit("/", 1)[-1]:
            name = name.rsplit(".", 1)[0]
        return name

    def _split(self, name: str):
        """Return (public_id, format_or_empty) from 'foo/bar.png'."""
        if "." in name.rsplit("/", 1)[-1]:
            public_id, fmt = name.rsplit(".", 1)
            return public_id, fmt.lower()
        return name, ""

    def _upload(self, name, content):
        content.seek(0)
        public_id = self._normalize(name)
        rtype = _resource_type(name)

        params = dict(
            public_id=public_id,
            resource_type=rtype,
            overwrite=True,
            unique_filename=False,
            use_filename=False,
        )

        # NOTE: Removed the unsupported 'eager' streaming profile block 
        # that caused the BadRequest exception on standard Cloudinary plans.

        return cloudinary.uploader.upload(content, **params)

    # ------------------------------------------------------------
    # Django Storage interface
    # ------------------------------------------------------------
    def _save(self, name, content):
        result = self._upload(name, content)
        # Return "public_id.format" so url() / delete() can round-trip it.
        # For raw files Cloudinary may omit `format` -> fall back to original ext.
        fmt = result.get("format") or self._split(name)[1]
        return f"{result['public_id']}.{fmt}" if fmt else result["public_id"]

    def _open(self, name, mode="rb"):
        raise NotImplementedError(
            "Files are served directly from Cloudinary's CDN."
        )

    def exists(self, name):
        public_id, _ = self._split(name)
        # Try the most likely resource types; NotFound means it doesn't exist.
        for rtype in ("image", "video", "raw"):
            try:
                cloudinary.api.resource(public_id, resource_type=rtype)
                return True
            except cloudinary.exceptions.NotFound:
                continue
            except Exception:
                return False
        return False

    def url(self, name):
        public_id, fmt = self._split(name)
        rtype = _resource_type(name)

        # `raw` files need the format re-attached to the public_id
        if rtype == "raw":
            target = f"{public_id}.{fmt}" if fmt else public_id
            return cloudinary.utils.cloudinary_url(
                target, resource_type="raw", secure=True
            )[0]

        # Images and videos use separate URL builders
        if rtype == "video":
            return cloudinary.CloudinaryVideo(public_id).build_url(
                resource_type="video", secure=True
            )
        # Image (default) — also covers "auto" that resolves to image
        return cloudinary.CloudinaryImage(public_id).build_url(secure=True)

    def delete(self, name):
        public_id, _ = self._split(name)
        for rtype in ("image", "video", "raw"):
            try:
                cloudinary.uploader.destroy(public_id, resource_type=rtype)
            except Exception:
                # Ignore: wrong resource type just raises NotFound-like errors
                pass

    def get_available_name(self, name, max_length=None):
        # Cloudinary allows overwrite=True, so return the name unchanged.
        return name

