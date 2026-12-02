"""Monta build/icon.ico e os PNGs a partir de assets/icon/ (spec, seção 5).

Roda uma vez; o resultado é versionado. Requer Pillow: python3 scripts/build-icon.py
"""
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

root = Path(__file__).resolve().parent.parent
main = Image.open(root / "assets/icon/conceito-a.png").convert("RGBA")
small = Image.open(root / "assets/icon/conceito-a-pequeno.png").convert("RGBA")


def only_square(image):
    """Mantém a mancha do quadrado (a que passa pelo centro) e apaga os pixels soltos."""
    solid = image.getchannel("A").point(lambda a: 255 if a > 16 else 0)
    center = (image.width // 2, image.height // 2)
    assert solid.getpixel(center) == 255, "o centro da arte deveria ser opaco"
    ImageDraw.floodfill(solid, center, 128)
    keep = solid.point(lambda v: 255 if v == 128 else 0)
    clean = image.copy()
    clean.putalpha(ImageChops.darker(image.getchannel("A"), keep))
    return clean


small = only_square(small)
SMALL, LARGE = (16, 20, 24), (32, 40, 48, 64, 128, 256)
frames = [(small if s in SMALL else main).resize((s, s), Image.LANCZOS) for s in SMALL + LARGE]

(root / "build").mkdir(exist_ok=True)
# O Pillow só aproveita um quadro pronto se o tamanho coincide; a imagem base precisa ser a maior.
frames[-1].save(root / "build/icon.ico", sizes=[f.size for f in frames], append_images=frames[:-1])
main.resize((1024, 1024), Image.LANCZOS).save(root / "build/icon.png")
frames[-1].save(root / "build/icon-256.png")
