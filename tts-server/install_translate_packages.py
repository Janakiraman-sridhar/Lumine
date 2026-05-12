"""
Install Argos Translate packages for all languages (en -> *).
Run once so "Read in [language]" works offline for all supported languages without rate limits.

  pip install -r requirements.txt
  python install_translate_packages.py

Installs every available en->* package from the Argos index (e.g. ar, bn, de, es, fr, hi, ja, ko, pt, ru, th, zh, ...).
Optional: install only specific targets: python install_translate_packages.py hi bn fr de es

Note: Tamil (ta), Telugu (te), Malayalam (ml), Kannada (kn) are NOT in the official Argos index.
      For those, use "Pre-translate book" in the app to avoid rate limits.

Then restart the TTS server (python main.py).
"""

from __future__ import annotations

import sys

# Languages NOT in the official Argos index (no en_ta, en_te, etc.). Use "Pre-translate book" in the app.
NOT_IN_INDEX = frozenset({"ta", "te", "ml", "kn", "mr", "gu", "pa", "or", "as", "ne", "sa"})


def main() -> None:
    try:
        import argostranslate.package
    except ImportError:
        print("Install Argos Translate first: pip install argostranslate")
        sys.exit(1)

    want_targets = [c.strip().lower() for c in sys.argv[1:]] if len(sys.argv) > 1 else None

    print("Updating Argos package index...")
    argostranslate.package.update_package_index()
    available = argostranslate.package.get_available_packages()
    en_packages = [p for p in available if getattr(p, "from_code", None) == "en"]
    if want_targets:
        missing = [t for t in want_targets if t in NOT_IN_INDEX]
        if missing:
            print(f"Note: {', '.join(missing)} not in official index (e.g. Tamil). Use 'Pre-translate book' in the app.")
        en_packages = [p for p in en_packages if getattr(p, "to_code", None) in want_targets]
    if not en_packages:
        if want_targets:
            not_found = [t for t in want_targets if t not in NOT_IN_INDEX]
            if not_found:
                print(f"No en->* packages in index for: {', '.join(not_found)}.")
        else:
            print("No en->* packages found.")
        return

    print(f"Installing {len(en_packages)} translation package(s) (en -> ...)...")
    installed = 0
    for i, pkg in enumerate(en_packages):
        to_code = getattr(pkg, "to_code", "?")
        to_name = getattr(pkg, "to_name", to_code)
        code = getattr(pkg, "code", f"en_{to_code}")
        print(f"  [{i+1}/{len(en_packages)}] {code} ({to_name})...", end=" ", flush=True)
        try:
            path = pkg.download()
            argostranslate.package.install_from_path(path)
            print("OK")
            installed += 1
        except Exception as e:
            print(f"Skip: {e}")
    print(f"Done. Installed {installed} package(s). Restart the TTS server to use them.")
    if want_targets and any(t in NOT_IN_INDEX for t in want_targets):
        print("For Tamil/Telugu/Malayalam/Kannada: use 'Pre-translate book' in the reader (Read in → Pre-translate book).")


if __name__ == "__main__":
    main()
