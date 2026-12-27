"""Offline fixtures. Run python3 -B scripts/ci/verify-mac-architectures.test.py."""

import io
import json
import os
from pathlib import Path
import runpy
import struct
import sys
import unittest
from unittest.mock import patch
import zipfile


check = runpy.run_path(str(Path(__file__).with_name("verify-mac-architectures.py")))
X64 = bytes.fromhex("cffaedfe070000010300008002000000") + bytes(16)
ARM = bytes.fromhex("cffaedfe0c0000010000000002000000") + bytes(16)
NODE = "node_modules/@napi-rs/canvas/node_modules/@napi-rs/canvas-darwin-arm64/skia.darwin-arm64.node"


def bundle(main, module=None, packed=False, missing=False):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as package:
        package.writestr("QuillMD.app/Contents/MacOS/QuillMD", main)
        path = "QuillMD.app/Contents/Resources/app.asar"
        index = {"files": {}}
        body = b"padding"
        if module is not None:
            parent = index
            for part in NODE.split("/")[:-1]:
                parent = parent["files"].setdefault(part, {"files": {}})
            entry = {"size": len(module)}
            parent["files"][NODE.split("/")[-1]] = entry
            if packed:
                entry["offset"] = str(len(body))
                body += module
            else:
                entry["unpacked"] = True
                if not missing:
                    package.writestr(path + ".unpacked/" + NODE, module)
        data = json.dumps(index).encode()
        padded = data + bytes(-len(data) % 4)
        package.writestr(path, struct.pack("<IIII", 4, 8 + len(padded), 4 + len(padded), len(data))
                         + padded + body)
    return buf


class MacArtifactTests(unittest.TestCase):
    def test_both_architectures_without_native_dependencies(self):
        for arch, header in (("x64", X64), ("arm64", ARM)):
            self.assertEqual(check["verify_zip"](bundle(header), arch), 0)

    def test_wrong_main_executable(self):
        with self.assertRaisesRegex(ValueError, "MacOS/QuillMD"):
            check["verify_zip"](bundle(X64), "arm64")

    def test_nested_native_module_is_checked_inside_and_outside_asar(self):
        for packed in (False, True):
            with self.subTest(packed=packed):
                self.assertEqual(check["verify_zip"](bundle(ARM, ARM, packed), "arm64"), 1)
                with self.assertRaisesRegex(ValueError, "skia.*expected a macOS x64"):
                    check["verify_zip"](bundle(X64, ARM, packed), "x64")

    def test_missing_unpacked_file(self):
        with self.assertRaisesRegex(ValueError, "Missing unpacked"):
            check["verify_zip"](bundle(ARM, ARM, missing=True), "arm64")

    def test_universal_module_requires_real_target_slice(self):
        table = bytes.fromhex("cafebabe00000002") + struct.pack(
            ">10I", 0x01000007, 3, 48, 32, 0, 0x0100000C, 0, 80, 32, 0)
        for arch, main in (("x64", X64), ("arm64", ARM)):
            self.assertEqual(check["verify_zip"](bundle(main, table + X64 + ARM), arch), 1)
        with self.assertRaisesRegex(ValueError, "skia"):
            check["verify_zip"](bundle(X64, table + ARM + ARM), "x64")

    def test_dmg_detached_on_failed_inspection(self):
        # A simulated mount contains no app. This must fail and still detach.
        with patch.object(sys, "platform", "darwin"), patch.dict(os.environ, RUNNER_ENVIRONMENT="github-hosted"), \
                patch("subprocess.run") as run:
            with self.assertRaises(FileNotFoundError):
                check["verify_dmg"]("fixture.dmg", "x64")
        attach, detach = (call.args[0] for call in run.call_args_list)
        self.assertIn("-readonly", attach)
        self.assertEqual(detach, ["hdiutil", "detach", attach[attach.index("-mountpoint") + 1]])


if __name__ == "__main__":
    unittest.main()
