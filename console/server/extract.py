"""Extract regular files and directories into a private staging directory."""
import os
import re
import shutil
import stat
import sys
import tarfile
import zipfile
from pathlib import Path

MAX_FILES = 10_000
MAX_BYTES = 512 * 1024 * 1024
TEMP_PREFIX = ".front-console-upload-"


class ArchiveError(Exception):
    pass


class Extraction:
    def __init__(self, directory):
        self.directory = Path(directory)
        self.count = 0
        self.remaining = MAX_BYTES

    def add(self, name, directory, size, source=None):
        self.count += 1
        self.remaining -= size
        if self.count > MAX_FILES or self.remaining < 0:
            raise ArchiveError("L’archivio supera il limite di 10.000 elementi o 512 MiB estratti.")

        parts = name.split("/")
        if name.startswith("/") or re.match(r"^(\./)*[A-Za-z]:", name) or "\\" in name:
            raise ArchiveError("L’archivio contiene un percorso non consentito.")
        parts = [part for part in parts if part and part != "."]
        if any(part == ".." or part.startswith(TEMP_PREFIX) for part in parts):
            raise ArchiveError("L’archivio contiene un percorso non consentito.")
        if directory:
            self.directory.joinpath(*parts).mkdir(parents=True, exist_ok=True)
            return
        if not parts or source is None:
            raise ArchiveError("L’archivio contiene un elemento non valido.")
        destination = self.directory.joinpath(*parts)
        destination.parent.mkdir(parents=True, exist_ok=True)
        with destination.open("xb") as target:
            shutil.copyfileobj(source, target, 64 * 1024)


def extract(stream, kind, output):
    extraction = Extraction(output)
    if kind == "zip":
        with zipfile.ZipFile(stream) as archive:
            for entry in archive.infolist():
                mode = stat.S_IFMT(entry.external_attr >> 16)
                if mode not in (0, stat.S_IFREG, stat.S_IFDIR):
                    raise ArchiveError("L’archivio contiene link o elementi speciali.")
                if entry.is_dir():
                    extraction.add(entry.filename, True, 0)
                else:
                    with archive.open(entry) as source:
                        extraction.add(entry.filename, False, entry.file_size, source)
        return
    with tarfile.open(fileobj=stream, mode="r|gz") as archive:
        for entry in archive:
            if entry.isdir():
                extraction.add(entry.name, True, 0)
            elif entry.isfile() and entry.sparse is None:
                with archive.extractfile(entry) as source:
                    extraction.add(entry.name, False, entry.size, source)
            else:
                raise ArchiveError("L’archivio contiene link o elementi speciali.")


if __name__ == "__main__":
    try:
        archive_path, kind, output = sys.argv[1:]
        fd = os.open(archive_path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as stream:
            if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
                raise ArchiveError("Seleziona un archivio regolare.")
            extract(stream, kind, output)
    except ArchiveError as error:
        sys.exit(str(error))
    except (OSError, EOFError, ValueError, RuntimeError, tarfile.TarError, zipfile.BadZipFile):
        sys.exit("Archivio non leggibile o impossibile da estrarre. Controlla formato, permessi e spazio libero.")
