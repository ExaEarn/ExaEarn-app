import json
import re
from pathlib import Path

import argostranslate.translate


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "src" / "locales" / "en" / "translation.json"

LANGUAGES = {
    "fi": "fi",
    "cs": "cs",
}

BRANDS = (
    "ExaEarn", "ExaAI", "ExaCard", "ExaPay", "ExaSkills", "ExaToken",
    "Google Play", "App Store", "Apple", "Google", "Web3", "NFT",
    "NFTs", "P2P", "AML", "KYC", "KYB", "2FA", "24h", "P&L",
    "MAX", "API", "WebSocket", "SPOT", "Spot", "Futures",
)


def protect(text):
    protected = text
    replacements = []

    def add(kind, value):
        marker = f"ZZ{kind}{chr(ord('a') + len(replacements))}ZZ"
        replacements.append((marker, value))
        return marker

    for match in sorted(re.finditer(r"\{\{\s*[^}]+?\s*\}\}", protected), key=lambda item: item.start(), reverse=True):
        protected = protected[:match.start()] + add("PH", match.group(0)) + protected[match.end():]

    for brand in sorted(BRANDS, key=len, reverse=True):
        for match in sorted(re.finditer(re.escape(brand), protected, flags=re.I), key=lambda item: item.start(), reverse=True):
            protected = protected[:match.start()] + add("BR", match.group(0)) + protected[match.end():]

    for match in sorted(re.finditer(r"\b\d+(?:[.,]\d+)*(?:%|h)?\b", protected), key=lambda item: item.start(), reverse=True):
        protected = protected[:match.start()] + add("NUM", match.group(0)) + protected[match.end():]

    return protected, replacements


def restore(text, replacements):
    for marker, value in replacements:
        text = text.replace(marker, value)
    return text


with SOURCE.open("r", encoding="utf-8") as handle:
    source = json.load(handle)

for folder, model_code in LANGUAGES.items():
    bundle = {}
    protected_entries = []
    replacement_entries = []
    for key in source:
        protected_key, replacements = protect(key)
        protected_entries.append(protected_key)
        replacement_entries.append(replacements)

    joined = "\n".join(protected_entries)
    translated_joined = argostranslate.translate.translate(joined, "en", model_code)
    translated_entries = translated_joined.split("\n")
    if len(translated_entries) != len(protected_entries):
        raise RuntimeError(
            f"{folder}: expected {len(protected_entries)} translated lines, got {len(translated_entries)}"
        )

    for key, translated, replacements in zip(source, translated_entries, replacement_entries):
        bundle[key] = restore(translated.strip(), replacements)

    target_dir = ROOT / "src" / "locales" / folder
    target_dir.mkdir(parents=True, exist_ok=True)
    with (target_dir / "translation.json").open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(bundle, handle, ensure_ascii=False, indent=2)
        handle.write("\n")

for folder in ("sv", "no", "da", *LANGUAGES):
    target_file = ROOT / "src" / "locales" / folder / "translation.json"
    if not target_file.exists():
        continue
    with target_file.open("r", encoding="utf-8") as handle:
        bundle = json.load(handle)
    for key, value in bundle.items():
        _protected_key, replacements = protect(key)
        for marker, original in replacements:
            value = value.replace(marker, original)
        bundle[key] = value
    with target_file.open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(bundle, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
