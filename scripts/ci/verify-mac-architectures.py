"""Check the freshly built macOS ZIPs and DMGs before upload.

Run python3 -B scripts/ci/verify-mac-architectures.py in the hosted macOS job.
The 0.0.5 x64 ZIP contained an arm64-only native module. Inspect file bytes,
including Electron's packed and unpacked ASAR entries, without launching the app.
"""

import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import zipfile


CPUS = {"arm64": 0x0100000C, "x64": 0x01000007}
CONTENTS = "QuillMD.app/Contents/"
MAIN = CONTENTS + "MacOS/QuillMD"
ASAR = CONTENTS + "Resources/app.asar"


def verify_macho(stream, arch, name, offset=0):
    stream.seek(offset)
    header = stream.read(32)
    # Universal Mach-O binaries have a big-endian index. Check the actual
    # target slice too, not just the CPU advertised in that index.
    if header[:4] in (b"\xca\xfe\xba\xbe", b"\xca\xfe\xba\xbf"):
        count = int.from_bytes(header[4:8], "big")
        if not 1 <= count <= 32:
            raise ValueError(f"{name}: invalid universal Mach-O header")
        spec = struct.Struct(">IIIII" if header[3] == 0xBE else ">IIQQII")
        stream.seek(offset + 8)
        for _ in range(count):
            cpu, _, start, size, *_ = spec.unpack(stream.read(spec.size))
            if cpu == CPUS[arch] and size >= 32:
                stream.seek(offset + start)
                header = stream.read(32)
                break
    if len(header) != 32 or header[:8] != struct.pack("<II", 0xFEEDFACF, CPUS[arch]):
        raise ValueError(f"{name}: expected a macOS {arch} Mach-O slice, got {header[:8].hex()}")


def native_entries(files, prefix=""):
    for name, entry in files.items():
        path = prefix + name
        if "files" in entry:
            yield from native_entries(entry["files"], path + "/")
        elif name.lower().endswith(".node"):
            yield path, entry


def verify_bundle(arch, names, open_entry):
    with open_entry(MAIN) as stream:
        verify_macho(stream, arch, MAIN)
    modules = {name for name in names if name.lower().endswith(".node")}
    for name in sorted(modules):
        with open_entry(name) as stream:
            verify_macho(stream, arch, name)
    with open_entry(ASAR) as stream:
        # ASAR stores two Chromium pickles, followed by the packed file data.
        width, length, payload, size = struct.unpack("<IIII", stream.read(16))
        if width != 4 or length != payload + 4 or not (0 < size <= payload - 4 <= 64 << 20):
            raise ValueError("Invalid app.asar header")
        files = json.loads(stream.read(size))["files"]
        for path, entry in native_entries(files):
            if entry.get("unpacked"):
                if ASAR + ".unpacked/" + path not in modules:
                    raise ValueError(f"Missing unpacked native module: {path}")
            else:
                if int(entry["size"]) < 32 or int(entry["offset"]) < 0:
                    raise ValueError(f"Invalid packed native module: {path}")
                verify_macho(stream, arch, path, 8 + length + int(entry["offset"]))
                modules.add(ASAR + "/" + path)
    return len(modules)


def verify_zip(path, arch):
    with zipfile.ZipFile(path) as archive:
        return verify_bundle(arch, archive.namelist(), archive.open)


def verify_dmg(path, arch):
    if sys.platform != "darwin" or os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted":
        raise RuntimeError("Only mount freshly built DMGs on the hosted macOS runner")
    with tempfile.TemporaryDirectory() as temp:
        mount = Path(temp)
        subprocess.run(["hdiutil", "attach", "-readonly", "-nobrowse", "-noautoopen",
                        "-mountpoint", temp, str(path)], check=True)
        try:
            names = (p.relative_to(mount).as_posix() for p in (mount / CONTENTS).rglob("*"))
            return verify_bundle(arch, names, lambda name: (mount / name).open("rb"))
        finally:
            subprocess.run(["hdiutil", "detach", temp], check=True)


if __name__ == "__main__":
    version = json.loads(Path("package.json").read_text(encoding="utf8"))["version"]
    for arch in CPUS:
        for ext, verify in (("zip", verify_zip), ("dmg", verify_dmg)):
            path = Path("dist") / f"QuillMD-{version}-{arch}.{ext}"
            print(f"Checking {path} for {arch}", flush=True)
            print(f"Verified main executable and {verify(path, arch)} native module(s)")
