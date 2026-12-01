"""Build storefront favicons from the actual OHO logo. Supply a temporary output directory."""
import argparse
import base64
from pathlib import Path

from PIL import Image, ImageOps


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("logo", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with Image.open(args.logo) as image:
        logo = image.convert("RGBA")
    bounds = logo.getchannel("A").getbbox()
    if not bounds:
        raise ValueError("Logo has no visible pixels")
    logo = ImageOps.contain(logo.crop(bounds), (472, 472), Image.Resampling.LANCZOS)
    icon = Image.new("RGBA", (512, 512), "white")
    icon.alpha_composite(logo, ((512 - logo.width) // 2, (512 - logo.height) // 2))
    for size in (32, 48, 180, 192, 512):
        filename = "apple-touch-icon.png" if size == 180 else f"favicon-{size}.png"
        icon.resize((size, size), Image.Resampling.LANCZOS).save(args.output / filename)
    icon.save(args.output / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
    png = base64.b64encode((args.output / "favicon-192.png").read_bytes()).decode("ascii")
    (args.output / "favicon.svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">'
        f'<image width="192" height="192" href="data:image/png;base64,{png}"/></svg>'
    )


if __name__ == "__main__":
    main()
