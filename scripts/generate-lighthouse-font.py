"""Build the local U+1F6D9 fallback using HarfBuzz CLI and fontTools."""

import argparse
import hashlib
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from urllib.request import urlopen

from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables.sbixGlyph import Glyph
from fontTools.ttLib.tables.sbixStrike import Strike


SOURCE = "https://fonts.gstatic.com/l/font?kit=Yq6P-KqIXTD0t4D9z1ESnKM3-HpFab507yAtaBQ&skey=a373f7129eaba270&v=v50"
SHA256 = "a16902de420e97191c4dac88f7393949b1a9c637c741a997abe1476ba0e9df1a"
OUTPUT = Path(__file__).resolve().parents[1] / "src/web/fonts/lighthouse.ttf"
PPEM = 256


def build(source, output):
    if hashlib.sha256(source).hexdigest() != SHA256:
        raise ValueError("Unexpected SHA-256 for the Noto Color Emoji source")

    with TemporaryDirectory() as folder:
        original = Path(folder) / "source.ttf"
        subset = Path(folder) / "subset.ttf"
        bitmap = Path(folder) / "lighthouse.png"
        original.write_bytes(source)
        subprocess.run(["hb-subset", "--unicodes=1F6D9", "-o", subset, original], check=True)
        subprocess.run(
            ["hb-view", f"--font-size={PPEM}", "--logical", "--margin=0", "--background=none",
             "-u", "1F6D9", "-o", bitmap, subset],
            check=True,
        )

        # Keep the original COLRv1 glyph for Chromium. Safari reads the PNG strike.
        with TTFont(subset, recalcTimestamp=False) as font:
            glyph = font.getBestCmap()[0x1F6D9]
            strike = Strike(ppem=PPEM)
            # hb-view used the logical box: place its lower edge at the descender.
            descent = round(PPEM * font["hhea"].descent / font["head"].unitsPerEm)
            strike.glyphs[glyph] = Glyph(
                glyphName=glyph, graphicType="png ", originOffsetX=0, originOffsetY=descent,
                imageData=bitmap.read_bytes(),
            )
            font["sbix"] = newTable("sbix")
            font["sbix"].strikes[PPEM] = strike
            names = {1: "Lighthouse Emoji", 3: "LighthouseEmoji-Regular",
                     4: "Lighthouse Emoji Regular", 6: "LighthouseEmoji-Regular"}
            for record in font["name"].names:
                if record.nameID in names:
                    record.string = names[record.nameID].encode(record.getEncoding())
            font.save(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="Local copy of the pinned Google Fonts build")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    if args.source:
        build(args.source.read_bytes(), args.output)
    else:
        with urlopen(SOURCE, timeout=60) as response:
            build(response.read(), args.output)
