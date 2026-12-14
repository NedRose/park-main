import json
import os
from PIL import Image, ImageOps

DONE_DIR = r"C:\Users\Asus ROG\Desktop\Кадры парка для улучшения\уже готово"
OUT_HD = r"D:\ЗАПИСЬ ПАР ТОП СИКРЕТ\park-site\assets\scenes"
OUT_SD = r"D:\ЗАПИСЬ ПАР ТОП СИКРЕТ\park-site\assets\scenes-sd"

MAPPING = {
    93:   "Gemini_Generated_Image_foubuufoubuufoub.jfif",
    139:  "Gemini_Generated_Image_qxs65yqxs65yqxs6.jfif",
    201:  "Gemini_Generated_Image_fdy2imfdy2imfdy2.jfif",
    272:  "Gemini_Generated_Image_ojii32ojii32ojii.jfif",
    310:  "Gemini_Generated_Image_2lgjr62lgjr62lgj.jfif",
    351:  "Gemini_Generated_Image_7x6fn07x6fn07x6f.jfif",
    429:  "Gemini_Generated_Image_wvamiowvamiowvam.jfif",
    475:  "Gemini_Generated_Image_wv2qs0wv2qs0wv2q.jfif",
    757:  "Gemini_Generated_Image_qwjzvgqwjzvgqwjz.jfif",
    844:  "Gemini_Generated_Image_sbmmggsbmmggsbmm.jfif",
    900:  "Gemini_Generated_Image_2cq80v2cq80v2cq8.jfif",
    1103: "Gemini_Generated_Image_p8bsyvp8bsyvp8bs.jfif",
    1159: "Gemini_Generated_Image_ulfpvwulfpvwulfp.jfif",
    1179: "Gemini_Generated_Image_pr67rmpr67rmpr67.jfif",
    1185: "Gemini_Generated_Image_oz57kroz57kroz57.jfif",
    1446: "Gemini_Generated_Image_itguutitguutitgu.jfif",
    1471: "photo_2026-12-07_21-06-22.jpg",
    1488: "photo_2026-12-07_21-07-28.jpg",
}


def main():
    os.makedirs(OUT_HD, exist_ok=True)
    os.makedirs(OUT_SD, exist_ok=True)

    hd_total = 0
    sd_total = 0

    for frame_idx, fname in sorted(MAPPING.items()):
        src = os.path.join(DONE_DIR, fname)
        out_name = f"{frame_idx:04d}.webp"
        dst_hd = os.path.join(OUT_HD, out_name)
        dst_sd = os.path.join(OUT_SD, out_name)

        with Image.open(src) as im:
            rgb = im.convert("RGB")
            # Для 0351 (4:3 -> 16:9) центрируем чуть выше (0.5, 0.44), чтобы точно совпало с дорожкой и ракетой
            centering = (0.5, 0.44) if frame_idx == 351 else (0.5, 0.5)
            hd = ImageOps.fit(rgb, (1600, 900), method=Image.Resampling.LANCZOS, centering=centering)
            hd.save(dst_hd, format="WEBP", quality=88, method=4)

            sd = hd.resize((1024, 576), Image.Resampling.LANCZOS)
            sd.save(dst_sd, format="WEBP", quality=82, method=4)

        hb = os.path.getsize(dst_hd)
        sb = os.path.getsize(dst_sd)
        hd_total += hb
        sd_total += sb
        print(f"  {frame_idx:04d}.webp | HD {hb/1024:5.1f} KB | SD {sb/1024:5.1f} KB <- {fname}")

    meta_path = os.path.join(r"D:\ЗАПИСЬ ПАР ТОП СИКРЕТ\park-site\assets", "scenes.json")
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump({"enhancedScenes": sorted(MAPPING.keys())}, f, indent=2)

    print(f"\nConverted {len(MAPPING)} scenes | HD total: {hd_total/1048576:.2f} MB | SD total: {sd_total/1048576:.2f} MB")


if __name__ == "__main__":
    main()

