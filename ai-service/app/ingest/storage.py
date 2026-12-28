"""Reads shared files from where the backend saved them.

With S3_BUCKET set (in backend/.env) that is cloud storage, otherwise the
upload folder. We only ever read.
"""

from functools import lru_cache

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from .. import config


class StorageUnavailable(Exception):
    """Cloud storage did not answer. Worth trying again later."""


@lru_cache(maxsize=1)
def _s3():
    return boto3.client(
        "s3",
        endpoint_url=config.S3_ENDPOINT,
        region_name=config.S3_REGION,
        aws_access_key_id=config.S3_ACCESS_KEY_ID,
        aws_secret_access_key=config.S3_SECRET_ACCESS_KEY,
        config=Config(s3={"addressing_style": "path"}, connect_timeout=5, read_timeout=30),
    )


def _from_disk(key: str) -> bytes | None:
    path = config.UPLOAD_DIR / key
    return path.read_bytes() if path.is_file() else None


def read_file(key: str) -> bytes | None:
    """None means the file does not exist."""
    if not config.S3_BUCKET:
        return _from_disk(key)
    try:
        return _s3().get_object(Bucket=config.S3_BUCKET, Key=key)["Body"].read()
    except ClientError as error:
        # older files may still be only on disk
        if error.response.get("Error", {}).get("Code") == "NoSuchKey":
            return _from_disk(key)
        raise StorageUnavailable(str(error)) from error
    except BotoCoreError as error:
        raise StorageUnavailable(str(error)) from error
