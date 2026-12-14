import json
import os
import time
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageFilter, ImageStat

SITE_DIR = r"D:\ЗАПИСЬ ПАР ТОП СИКРЕТ\park-site"
SD_DIR = os.path.join(SITE_DIR, "assets", "sd")
MANIFEST_PATH = os.path.join(SITE_DIR, "assets", "manifest.json")

LAPLACIAN = ImageFilter.Kernel(
    (3, 3), (0, -1, 0, -1, 4, -1, 0, -1, 0), scale=1, offset=128
)


def measure_frame(i):
    path = os.path.join(SD_DIR, f"{i:04d}.webp")
    with Image.open(path) as im:
        g = im.convert("L")
        w, h = g.size
        # Измеряем резкость по центральной и нижней части кадра (без пустого неба сверху)
        crop = g.crop((int(w * 0.08), int(h * 0.22), int(w * 0.92), int(h * 0.92)))
        lap = crop.filter(LAPLACIAN)
        score = ImageStat.Stat(lap).stddev[0]
        return i, round(score, 2)


def main():
    t0 = time.time()
    with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    total = manifest["totalFrames"]
    with ThreadPoolExecutor(max_workers=12) as ex:
        results = list(ex.map(measure_frame, range(total)))

    results.sort(key=lambda x: x[0])
    scores = [s for _, s in results]

    manifest["sharpness"] = scores
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, separators=(",", ":"))

    ss = sorted(scores)
    print(
        f"Saved {len(scores)} sharpness scores in {time.time() - t0:.1f}s | "
        f"min={ss[0]:.1f} p25={ss[int(total*0.25)]:.1f} median={ss[total//2]:.1f} "
        f"p75={ss[int(total*0.75)]:.1f} max={ss[-1]:.1f}"
    )


if __name__ == "__main__":
    main()

