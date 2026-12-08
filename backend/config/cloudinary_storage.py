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
RAW_EXTENSIONS = {
    "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
    "txt", "csv", "zip", "rar", "7z", "json", "xml",
}

def _resource_type(name: str) -> str:
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if ext in IMAGE_EXTENSIONS:
        return "image"
    if ext in VIDEO_EXTENSIONS:
        return "video"
    if ext in RAW_EXTENSIONS:
        return "raw"
    return "auto"

@deconstructible
class MediaCloudinaryStorage(Storage):
    def _normalize(self, name: str) -> str:
        name = name.replace("\\", "/")
        if name.startswith("media/"):
            name = name[len("media/"):]
        if "." in name.rsplit("/", 1)[-1]:
            name = name.rsplit(".", 1)[0]
        return name

    def _split(self, name: str):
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

        return cloudinary.uploader.upload(content, **params)

    def _save(self, name, content):
        result = self._upload(name, content)
        # Cloudinary returns the public_id WITHOUT the extension for raw files.
        # We ONLY want to append the format for images/videos.
        rtype = _resource_type(name)
        fmt = result.get("format") or self._split(name)[1]
        
        if rtype in ("image", "video") and fmt:
            return f"{result['public_id']}.{fmt}"
        
        # For raw files, keep the public_id exactly as Cloudinary returned it.
        return result['public_id']

    def _open(self, name, mode="rb"):
        raise NotImplementedError("Files are served directly from Cloudinary's CDN.")

    def exists(self, name):
        public_id, _ = self._split(name)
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

        if rtype == "raw":
            # For raw files, append the format directly to the public_id
            # and DO NOT pass the format kwarg to cloudinary_url.
            target = f"{public_id}.{fmt}" if fmt else public_id
            return cloudinary.utils.cloudinary_url(
                target, 
                resource_type="raw", 
                secure=True
            )[0]

        if rtype == "video":
            return cloudinary.CloudinaryVideo(public_id).build_url(
                resource_type="video", secure=True
            )
            
        return cloudinary.CloudinaryImage(public_id).build_url(secure=True)

    def delete(self, name):
        public_id, _ = self._split(name)
        for rtype in ("image", "video", "raw"):
            try:
                cloudinary.uploader.destroy(public_id, resource_type=rtype)
            except Exception:
                pass

    def get_available_name(self, name, max_length=None):
        return name