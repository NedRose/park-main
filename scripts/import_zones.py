import json
import os
from PIL import Image, ImageOps

SITE_DIR = r"D:\ЗАПИСЬ ПАР ТОП СИКРЕТ\park-site"
RAW_DIR = os.path.join(SITE_DIR, "zones-raw")
OUT_DIR = os.path.join(SITE_DIR, "assets", "zones")
ZONES_JSON = os.path.join(SITE_DIR, "assets", "zones.json")

TARGET_SIZE = (1600, 900)
WEBP_QUALITY = 86

# Все выбранные пользователем ключевые зоны парка (по номерам кадров)
ALL_ZONE_FRAMES = [
    0, 93, 139, 201, 272, 310, 351, 429, 475,
    757, 844, 900, 1103, 1159, 1179, 1185, 1446, 1471, 1488,
]


def import_all():
    os.makedirs(RAW_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)

    # Конвертируем любые картинки из zones-raw (например 0201.jpg, Video3_0201.png, 0201_deblurred.jpg)
    valid_ext = {".jpg", ".jpeg", ".png", ".webp"}
    converted = 0
    for fname in sorted(os.listdir(RAW_DIR)):
        ext = os.path.splitext(fname)[1].lower()
        if ext not in valid_ext:
            continue
        # Извлекаем 4-значный номер кадра из имени файла
        digits = "".join(ch if ch.isdigit() else " " for ch in os.path.splitext(fname)[0]).split()
        frame_num = None
        for tok in digits:
            if len(tok) == 4 and int(tok) < 1750:
                frame_num = int(tok)
                break
        if frame_num is None:
            for tok in digits:
                if int(tok) < 1750:
                    frame_num = int(tok)
                    break
        if frame_num is None:
            print(f"Skipping unrecognized filename: {fname}")
            continue

        src = os.path.join(RAW_DIR, fname)
        dst = os.path.join(OUT_DIR, f"{frame_num:04d}.webp")
        with Image.open(src) as im:
            rgb = im.convert("RGB")
            fitted = ImageOps.fit(rgb, TARGET_SIZE, method=Image.Resampling.LANCZOS)
            fitted.save(dst, format="WEBP", quality=WEBP_QUALITY, method=4)
        converted += 1
        print(f"  Converted {fname} -> assets/zones/{frame_num:04d}.webp ({os.path.getsize(dst)//1024} KB)")

    # Собираем список всех готовых чётких WebP-зон
    ready_frames = []
    for fname in sorted(os.listdir(OUT_DIR)):
        if fname.endswith(".webp") and len(fname) == 9 and fname[:4].isdigit():
            ready_frames.append(int(fname[:4]))

    data = {
        "plannedZones": ALL_ZONE_FRAMES,
        "readyZones": sorted(set(ready_frames)),
        "pattern": "assets/zones/{id}.webp",
    }
    with open(ZONES_JSON, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)

    print(f"\nDone! Converted {converted} files. Active sharp zones: {data['readyZones']}")


if __name__ == "__main__":
    import_all()

