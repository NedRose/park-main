import io
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from PIL import Image

SRC_DIR = r"D:\ЗАПИСЬ ПАР ТОП СИКРЕТ\Video3"
SITE_DIR = r"D:\ЗАПИСЬ ПАР ТОП СИКРЕТ\park-site"
ASSETS_DIR = os.path.join(SITE_DIR, "assets")
HD_DIR = os.path.join(ASSETS_DIR, "hd")
SD_DIR = os.path.join(ASSETS_DIR, "sd")

HD_SIZE = (1600, 900)
HD_QUALITY = 80

SD_SIZE = (854, 480)
SD_QUALITY = 72

SCRUB_SIZE = (480, 270)
SCRUB_QUALITY = 52
SCRUB_STRIDE = 5


def process_one(args):
    idx, filename, is_scrub = args
    src_path = os.path.join(SRC_DIR, filename)
    frame_name = f"{idx:04d}.webp"
    hd_path = os.path.join(HD_DIR, frame_name)
    sd_path = os.path.join(SD_DIR, frame_name)

    with Image.open(src_path) as im:
        rgb = im.convert("RGB")

        # Tier 1: HD (1600x900)
        hd_im = rgb.resize(HD_SIZE, Image.Resampling.LANCZOS)
        hd_im.save(hd_path, format="WEBP", quality=HD_QUALITY, method=4)
        hd_bytes = os.path.getsize(hd_path)

        # Tier 2: SD (854x480) for mobile / fast fallback
        sd_im = hd_im.resize(SD_SIZE, Image.Resampling.LANCZOS)
        sd_im.save(sd_path, format="WEBP", quality=SD_QUALITY, method=4)
        sd_bytes = os.path.getsize(sd_path)

        # Tier 3: Scrub preview keyframe (480x270) packed into single binary
        scrub_data = None
        if is_scrub:
            sc_im = sd_im.resize(SCRUB_SIZE, Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            sc_im.save(buf, format="WEBP", quality=SCRUB_QUALITY, method=4)
            scrub_data = buf.getvalue()

    return idx, hd_bytes, sd_bytes, scrub_data


def main():
    os.makedirs(HD_DIR, exist_ok=True)
    os.makedirs(SD_DIR, exist_ok=True)

    files = sorted(f for f in os.listdir(SRC_DIR) if f.lower().endswith(".png"))
    total = len(files)
    if total == 0:
        print("ERROR: No PNG files found in", SRC_DIR)
        sys.exit(1)

    print(f"Found {total} source PNG frames. Starting parallel WebP optimization...")
    t0 = time.time()

    tasks = [
        (i, files[i], (i % SCRUB_STRIDE == 0 or i == total - 1))
        for i in range(total)
    ]

    workers = max(1, min(14, (os.cpu_count() or 8) - 2))
    print(f"Using {workers} worker processes...")

    hd_total = 0
    sd_total = 0
    scrub_blobs = {}
    done = 0

    with ProcessPoolExecutor(max_workers=workers) as ex:
        futures = [ex.submit(process_one, t) for t in tasks]
        for fut in as_completed(futures):
            idx, hb, sb, sdata = fut.result()
            hd_total += hb
            sd_total += sb
            if sdata is not None:
                scrub_blobs[idx] = sdata
            done += 1
            if done % 250 == 0 or done == total:
                elapsed = time.time() - t0
                rate = done / max(elapsed, 0.01)
                print(
                    f"  [{done:4d}/{total}] {elapsed:5.1f}s ({rate:5.1f} frames/s) | "
                    f"HD: {hd_total/1048576:6.1f} MB | SD: {sd_total/1048576:5.1f} MB",
                    flush=True,
                )

    # Pack scrub keyframes into one binary file for instant 1-request scrubbing
    scrub_bin_path = os.path.join(ASSETS_DIR, "scrub-pack.bin")
    scrub_entries = []
    offset = 0
    with open(scrub_bin_path, "wb") as bf:
        for idx in sorted(scrub_blobs.keys()):
            blob = scrub_blobs[idx]
            bf.write(blob)
            scrub_entries.append([idx, offset, len(blob)])
            offset += len(blob)

    manifest = {
        "totalFrames": total,
        "hd": {
            "width": HD_SIZE[0],
            "height": HD_SIZE[1],
            "pattern": "assets/hd/{id}.webp",
            "totalBytes": hd_total,
        },
        "sd": {
            "width": SD_SIZE[0],
            "height": SD_SIZE[1],
            "pattern": "assets/sd/{id}.webp",
            "totalBytes": sd_total,
        },
        "scrub": {
            "file": "assets/scrub-pack.bin",
            "width": SCRUB_SIZE[0],
            "height": SCRUB_SIZE[1],
            "stride": SCRUB_STRIDE,
            "totalBytes": offset,
            "entries": scrub_entries,
        },
    }

    manifest_path = os.path.join(ASSETS_DIR, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as mf:
        json.dump(manifest, mf, separators=(",", ":"))

    elapsed = time.time() - t0
    print("\n=== OPTIMIZATION COMPLETE ===")
    print(f"Time:       {elapsed:.1f}s")
    print(f"Frames:     {total} (all kept)")
    print(f"HD 1600x900: {hd_total/1048576:.1f} MB (avg {hd_total/total/1024:.1f} KB/frame)")
    print(f"SD 854x480:  {sd_total/1048576:.1f} MB (avg {sd_total/total/1024:.1f} KB/frame)")
    print(f"Scrub pack:  {offset/1048576:.2f} MB ({len(scrub_entries)} keyframes in 1 file)")
    print(f"Manifest:    {manifest_path}")


if __name__ == "__main__":
    main()

