#!/usr/bin/env python3
"""Build the personal Sileo repo in repo/.

Downloads the pinned rootless debs from their official sources, verifies
SHA-256 against the known-good copies, then regenerates Packages,
Packages.gz, Packages.bz2 and Release. Run by GitHub Actions; the binary
debs are committed by the workflow, not uploaded by hand.
"""
import bz2
import gzip
import hashlib
import io
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
DEBS = os.path.join(ROOT, "debs")
UA = {"User-Agent": "Mozilla/5.0 (compatible; hghub-plugins-repo-builder)"}

# (repo base URL, package id, version, output filename, sha256)
INDEX_SOURCES = [
    ("https://opa334.github.io/", "com.opa334.altlist", "1.0.11",
     "AltList-1.0.11-rootless.deb",
     "5835a6b0eacd5d99d272b3f74a744b28b1c4c16ada03aade36d0a636bca5e1f0"),
    ("https://opa334.github.io/", "com.opa334.libsandy", "1.1.6-4",
     "libSandy-1.1.6-4-rootless.deb",
     "568c98650d8b452d68a1f893ec87f02a4f7082848b1abeec80531c4c9d484065"),
    ("https://tigisoftware.com/repo/", "com.tigisoftware.filza64bit", "5.0.1-8",
     "Filza64-5.0.1-8-rootless.deb",
     "04c9fbf7583902268251c91bc1d247f19fec5a66f7b4737144e2934a4bb62f26"),
    ("https://cydia.ichitaso.com/", "com.exile90.icleanerpro", "7.10.0",
     "iCleanerPro-7.10.0-rootless.deb",
     "a1e8934fc9cb6eed5a1d39ba4c62fcf4e0125cbb1c085339fa4aa93d645e70fe"),
    ("https://dhinakg.github.io/repo/", "preferenceloader", "2.2.8",
     "PreferenceLoader-2.2.8-rootless.deb",
     "a22e3a248ea18a6fae3ea0ae8f55f5f31f246cd63041cf3ed0c756c2046671dd"),
    ("https://ios.jjolano.me/", "me.jjolano.shadow", "3.7.6",
     "Shadow-3.7.6-rootless.deb",
     "52fdf82c814ab67700a51a13de0ca2138b5942b8b2e949493e04614aeef523d4"),
    ("https://ios.jjolano.me/", "me.jjolano.fmwk.hookkit", "2.5.1-1",
     "HookKit-2.5.1-1-rootless.deb",
     "a18bc22f2887372e004e7387532cd5c90357d4b68bb24cbde13c5ce79bee1256"),
]

# (github repo candidates, tag, output filename, sha256)
RELEASE_SOURCES = [
    (["akemin-dayo/AppSync"], "116.0",
     "AppSyncUnified-116.0-rootless.deb",
     "2bdaac72a6d1b006309b7dd28f51b1e3d351d3d8758fc9f08ca670f1d71eb382"),
    (["jjolano/RootBridge", "jjolano/rootbridge", "jjolano/RootBridgeFramework"],
     "v1.0.2",
     "RootBridge-1.0.2-rootless.deb",
     "277e2bbb8ff8c04652ca141673a26b367a10e17145d613074c95e6ec302b4eb8"),
]


def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def save_verified(data, outname, sha):
    got = hashlib.sha256(data).hexdigest()
    if got != sha:
        raise SystemExit(f"SHA256 mismatch for {outname}: {got} != {sha}")
    path = os.path.join(DEBS, outname)
    with open(path, "wb") as f:
        f.write(data)
    print(f"OK {outname} ({len(data)} bytes)")


def parse_packages(text):
    stanzas = []
    for block in text.replace("\r\n", "\n").split("\n\n"):
        fields = {}
        key = None
        for line in block.split("\n"):
            if line.startswith((" ", "\t")) and key:
                fields[key] += "\n" + line
            elif ": " in line:
                key, value = line.split(": ", 1)
                fields[key] = value
        if fields:
            stanzas.append(fields)
    return stanzas


def from_index(base, package, version, outname, sha):
    text = fetch(urllib.parse.urljoin(base, "Packages")).decode("utf-8", "replace")
    for st in parse_packages(text):
        if (st.get("Package") == package and st.get("Version") == version
                and st.get("Architecture") == "iphoneos-arm64"):
            url = urllib.parse.urljoin(base, st["Filename"])
            print(f"{package} {version} <- {url}")
            save_verified(fetch(url), outname, sha)
            return
    raise SystemExit(f"Not found in {base}: {package} {version} iphoneos-arm64")


def from_release(repos, tag, outname, sha):
    for repo in repos:
        api = f"https://api.github.com/repos/{repo}/releases/tags/{tag}"
        try:
            release = json.loads(fetch(api))
        except Exception as e:
            print(f"skip {repo}@{tag}: {e}")
            continue
        for asset in release.get("assets", []):
            name = asset.get("name", "")
            if not name.endswith(".deb"):
                continue
            url = asset["browser_download_url"]
            print(f"try {url}")
            data = fetch(url)
            if hashlib.sha256(data).hexdigest() == sha:
                save_verified(data, outname, sha)
                return
    raise SystemExit(f"No release asset matched SHA256 for {outname}")


def main():
    os.makedirs(DEBS, exist_ok=True)
    for args in INDEX_SOURCES:
        from_index(*args)
    for args in RELEASE_SOURCES:
        from_release(*args)

    packages = subprocess.run(
        ["dpkg-scanpackages", "-m", "debs", "/dev/null"],
        cwd=ROOT, capture_output=True, text=True, check=True).stdout
    if packages.count("\nPackage:") + packages.startswith("Package:") < 9:
        raise SystemExit("Packages index has fewer than 9 entries")
    raw = packages.encode()
    files = {"Packages": raw}
    buf = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=buf, mtime=0) as gz:
        gz.write(raw)
    files["Packages.gz"] = buf.getvalue()
    files["Packages.bz2"] = bz2.compress(raw)
    for name, data in files.items():
        with open(os.path.join(ROOT, name), "wb") as f:
            f.write(data)

    lines = [
        "Origin: chunlei",
        "Label: chunlei",
        "Suite: stable",
        "Version: 1.0",
        "Codename: ios",
        "Architectures: iphoneos-arm64",
        "Components: main",
        "Description: Personal rootless tweak repo (AppSync, Filza, iCleaner Pro, Shadow)",
        "Date: " + datetime.now(timezone.utc).strftime("%a, %d %b %Y %H:%M:%S UTC"),
    ]
    for algo, func in (("MD5Sum", hashlib.md5), ("SHA256", hashlib.sha256)):
        lines.append(f"{algo}:")
        for name in ("Packages", "Packages.gz", "Packages.bz2"):
            data = files[name]
            lines.append(f" {func(data).hexdigest()} {len(data)} {name}")
    with open(os.path.join(ROOT, "Release"), "w") as f:
        f.write("\n".join(lines) + "\n")
    print("Repo built: 9 packages")


if __name__ == "__main__":
    sys.exit(main())
