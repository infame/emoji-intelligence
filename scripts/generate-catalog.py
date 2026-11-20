"""Build Explorer records from the parser's canonical sequences and CLDR 49."""

import argparse
import hashlib
import io
import json
from pathlib import Path
from urllib.request import urlopen
from xml.etree import ElementTree
from zipfile import ZipFile

DATA = Path(__file__).resolve().parents[1] / "src" / "data"
SOURCE = "https://www.unicode.org/Public/cldr/49/cldr-common-49.zip"
SHA256 = "78403d8d6fb1fed6e208bf9001bf5be00bb5abfd9f8110dae062bf49309d6a89"
LOCALES = ("en", "ru")


def read_annotations(archive, locale):
    annotations = {}
    for directory in ("annotations", "annotationsDerived"):
        root = ElementTree.fromstring(archive.read(f"common/{directory}/{locale}.xml"))
        for row in root.findall("annotations/annotation"):
            # The CLDR join key ignores VS16. The published ID retains it.
            key = row.attrib["cp"].replace("\uFE0F", "")
            fields = annotations.setdefault(key, {})
            field = "name" if row.get("type") == "tts" else "keywords"
            if field in fields:
                raise ValueError(f"Duplicate {field} for {ascii(key)} in {locale}")
            value = (row.text or "").strip()
            if not value or value in {"\u2191\u2191\u2191", "\u2205\u2205\u2205"}:
                raise ValueError(f"Missing or inherited {field} for {ascii(key)} in {locale}")
            fields[field] = value if field == "name" else [word.strip() for word in value.split("|")]
    return annotations


def generate(cldr_bytes):
    if hashlib.sha256(cldr_bytes).hexdigest() != SHA256:
        raise ValueError("Unexpected SHA-256 for the CLDR 49 archive")

    with ZipFile(io.BytesIO(cldr_bytes)) as archive:
        locales = {locale: read_annotations(archive, locale) for locale in LOCALES}

    groups = json.loads((DATA / "emoji-18.0.json").read_text(encoding="utf-8"))
    rows = []
    for canonical, *_ in groups:
        identifier = "-".join(f"{ord(char):x}" for char in canonical)
        record = {"id": identifier, "emoji": canonical}
        key = canonical.replace("\uFE0F", "")
        for locale, entries in locales.items():
            fields = entries.get(key, {})
            if not fields.get("name") or not fields.get("keywords") or not all(fields["keywords"]):
                raise ValueError(f"Incomplete CLDR fields for {identifier} in {locale}")
            record[locale] = {"name": fields["name"], "keywords": fields["keywords"]}
        rows.append("  " + json.dumps(record, ensure_ascii=True, separators=(",", ":")))

    (DATA / "catalog-49.json").write_text("[\n" + ",\n".join(rows) + "\n]\n", encoding="utf-8")
    print(f"Generated {len(rows)} catalog entries for {len(LOCALES)} locales.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", nargs="?", type=Path, help="Local copy of the pinned CLDR zip")
    args = parser.parse_args()
    if args.archive:
        generate(args.archive.read_bytes())
    else:
        with urlopen(SOURCE, timeout=60) as response:
            generate(response.read())
