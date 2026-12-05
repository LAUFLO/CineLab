#!/usr/bin/env python3
"""Import Shisei line-art poses into CineLab's docs/pose-library format.

Input:
  --source   extracted Shisei release directory (contains line/)
  --catalog  path to Shisei data/catalog.json
  --out      output directory (default: docs/pose-library)

The script filters std/upper/sexy series, drops duo, copies 900x1200 WebP
line art, and generates 300x400 covers plus poses.json.

Names are generated from Shisei's own CC0 `desc_en` field. The upstream
pose catalog (names, numbering, categories) is deliberately not used.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
from collections import Counter

from PIL import Image

SERIES = ("std", "upper", "sexy")
ANGLE_ORDER = ("front", "diag", "side", "above", "below")
ANGLE_CN = {
    "front": "正面",
    "diag": "斜侧",
    "side": "侧面",
    "above": "俯视",
    "below": "仰视",
}

# Ordered phrase rules. Earlier rules win; at most three phrases are used.
PHRASE_RULES = [
    ("both hands behind her head", "双手抱头"),
    ("hands clasped behind her head", "双手抱头"),
    ("both hands raised behind her head", "双手抱头"),
    ("hands on her hips", "手扶腰"),
    ("hand on her hip", "手扶腰"),
    ("both hands on her hips", "手扶腰"),
    ("hands on the floor behind her", "双手后撑"),
    ("hands placed behind her", "双手后撑"),
    ("propped up on both elbows", "双肘撑地"),
    ("propped up on her elbow", "单肘撑地"),
    ("one hand on the floor", "单手撑地"),
    ("both hands on the floor", "双手撑地"),
    ("hands resting on the floor", "双手撑地"),
    ("one knee raised and bent", "单膝立起"),
    ("both knees raised and bent", "双膝立起"),
    ("one knee raised", "单膝立起"),
    ("both knees raised", "双膝立起"),
    ("half-kneeling", "半跪"),
    ("kneeling on one knee", "单膝跪"),
    ("kneeling on both knees", "双膝跪"),
    ("cross-legged", "盘腿"),
    ("W-sit", "W坐"),
    ("leaning back", "后仰"),
    ("leaning forward", "前倾"),
    ("arching her back", "后弯"),
    ("backbend", "后弯"),
    ("chest pushed out", "挺胸"),
    ("hip pushed out", "顶胯"),
    ("arms stretched straight up", "双臂上举"),
    ("arms raised", "双臂上举"),
    ("arm raised", "单臂上举"),
    ("arms behind her back", "双臂后展"),
    ("hands clasped", "双手交握"),
    ("touching her hair", "手抚发"),
    ("fingers running through her hair", "手指梳发"),
    ("lifting it up", "撩发"),
    ("legs extended forward", "双腿前伸"),
    ("legs extended straight", "双腿伸直"),
    ("legs crossed", "双腿交叉"),
    ("legs apart", "分腿"),
    ("wide stance", "宽站距"),
    ("on tiptoe", "踮脚"),
    ("looking back", "回眸"),
    ("looking over her shoulder", "回眸"),
    ("lying prone", "俯卧"),
    ("lying on her back", "仰卧"),
    ("lying on her side", "侧卧"),
    # Upper-body gestures (Shisei upper series).
    ("finger heart", "比心"),
    ("heart shape", "比心"),
    ("heart", "比心"),
    ("peace sign", "比V"),
    ("v sign", "比V"),
    ("salute", "敬礼"),
    ("blowing a kiss", "飞吻"),
    ("blow a kiss", "飞吻"),
    ("covering her mouth", "掩口"),
    ("covering one eye", "遮眼"),
    ("covering one of her eyes", "遮眼"),
    ("palms together", "合十"),
    ("prayer", "合十"),
    ("thumbs up", "点赞"),
    ("waving", "挥手"),
    ("pointing", "指向"),
    ("fist", "握拳"),
    ("arms crossed", "抱臂"),
    ("hands on her chest", "抚胸"),
    ("chin", "托腮"),
    ("cheek", "托脸"),
    ("frame", "取景框"),
    ("index finger to her lips", "嘘声"),
    ("hair", "撩发"),
    ("both legs swept together toward front-left", "双腿斜向前伸"),
    ("legs folded beneath her in a triangle shape", "三角坐"),
    ("leaning over to her right side", "向右侧倾"),
    ("both legs extended straight forward", "双腿前伸"),
    ("relaxed contrapposto pose", "对立式平衡"),
    ("both hands placed firmly on her hips", "双手扶腰"),
    ("one hand resting on the back of her head", "手抚后脑"),
    ("one hand resting at her neck and collarbone", "手抚颈部"),
    ("standing balanced on one leg", "单腿平衡"),
    ("kneeling upright on both knees", "双膝跪立"),
    ("W-sit", "W坐"),
    ("side-saddle", "侧坐"),
    ("lying flat on her back", "仰卧"),
    ("both arms extended above head", "双臂过头"),
    ("both legs raised straight up", "双腿上举"),
    ("one arm extended above head", "单臂过头"),
    ("one hand placed flat on the floor beside", "单手撑地"),
    ("deep squat up on balls of feet", "踮脚深蹲"),
    ("upper body turned look back over shoulder", "回眸"),
    ("standing bent forward at the waist", "前屈"),
    ("both hands resting on her thighs", "双手扶腿"),
    ("upper body arched strongly backward", "后仰"),
    ("upper body twisted to one side", "扭身"),
    ("rabbit ears", "兔耳"),
    ("cat paws", "猫爪"),
    ("spread wide like claws", "爪形"),
    ("head tilted to one side", "歪头"),
    ("one hand stretched toward viewer", "伸手掌"),
    ("chin resting on both open palms", "双手托腮"),
    ("both hands held up together in front of lower half of face", "双手掩口"),
    ("palms pressed together in front of chest", "合十"),
    ("arms wrapped around own shoulders", "抱肩"),
    ("one hand raised beside head", "手举耳边"),
    ("cupping cheeks from both sides", "双手托脸"),
    ("both hands raised beside head", "双手举头侧"),
    ("both hands raised beside face", "双手举脸侧"),
    ("one hand resting on her thigh", "手放腿上"),
    ("both hands raised to her head", "双手抱头"),
    ("standing", "站立"),
    ("sitting", "坐"),
    ("kneeling", "跪"),
    ("squatting", "蹲"),
    ("lying", "卧"),
]

# Categories are ours, not the upstream catalog.
CATEGORY_RULES = [
    ("kneeling", "跪姿"),
    ("squatting", "蹲姿"),
    ("lying", "卧姿"),
    ("sitting", "坐姿"),
    ("standing", "站姿"),
]


def clean_en(text: str) -> str:
    text = text.strip().rstrip(".")
    text = re.sub(r"\b(her|his|the|a|an|with|and|on|in|at|to|of)\b", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def short_en(desc: str, limit: int = 12) -> str:
    # Use the first clause so the English name reads like a pose label.
    clause = desc.split(",", 1)[0].strip().rstrip(".")
    words = clean_en(clause).split()
    if len(words) < 4:
        words = clean_en(desc).split()
    picked = words[:limit]
    if not picked:
        return ""
    value = " ".join(picked)
    value = value[0].upper() + value[1:]
    return value


def category_of(desc: str) -> str:
    lower = desc.lower()
    for key, category in CATEGORY_RULES:
        if key in lower:
            return category
    if any(word in lower for word in ("hand", "finger", "gesture", "arm")):
        return "手部"
    return "动作"


def phrases_of(desc: str) -> list[str]:
    lower = desc.lower()
    found: list[str] = []
    for key, phrase in PHRASE_RULES:
        if key in lower and phrase not in found:
            found.append(phrase)
        if len(found) >= 6:
            break
    return found


GENERIC = {
    "坐地",
    "站立",
    "坐",
    "站",
    "跪",
    "蹲",
    "卧",
    "双手",
    "单手",
    "双臂",
    "双腿",
    "双膝",
    "侧身",
    "发丝",
    "手部",
    "动作",
}

FALLBACK_WORDS = [
    ("left", "左侧"),
    ("right", "右侧"),
    ("forward", "前伸"),
    ("backward", "后仰"),
    ("side", "侧向"),
    ("bent", "弯曲"),
    ("extended", "伸展"),
    ("raised", "抬起"),
    ("folded", "折叠"),
    ("crossed", "交叉"),
    ("tilted", "倾斜"),
    ("twisted", "扭转"),
    ("arched", "后弯"),
    ("straight", "伸直"),
    ("flat", "平放"),
    ("hips", "胯部"),
    ("waist", "腰部"),
    ("head", "头部"),
    ("neck", "颈部"),
    ("shoulders", "肩部"),
    ("chest", "胸部"),
    ("face", "面部"),
    ("cheek", "脸颊"),
    ("chin", "下巴"),
    ("hair", "头发"),
    ("thighs", "大腿"),
    ("ankle", "脚踝"),
    ("feet", "双脚"),
    ("floor", "地面"),
    ("viewer", "镜头"),
    ("camera", "镜头"),
]


def name_of(desc: str, group_id: str) -> str:
    category = category_of(desc)
    phrases = phrases_of(desc)
    parts = [category]
    for phrase in phrases:
        if phrase in GENERIC:
            continue
        if phrase not in parts:
            parts.append(phrase)
        if len(parts) >= 4:
            break
    if len(parts) < 2:
        lower = desc.lower()
        for key, phrase in FALLBACK_WORDS:
            if key in lower and phrase not in parts:
                parts.append(phrase)
            if len(parts) >= 3:
                break
    if len(parts) < 2:
        parts.append(group_id.split("_")[-1])
    name = "・".join(parts)
    return name


def cover_of(source: str, target: str) -> None:
    image = Image.open(source).convert("RGB")
    image.thumbnail((300, 400), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (300, 400), (255, 255, 255))
    left = (300 - image.width) // 2
    top = (400 - image.height) // 2
    canvas.paste(image, (left, top))
    canvas.save(target, "WEBP", quality=85, method=6)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True, help="extracted Shisei release directory")
    parser.add_argument("--catalog", required=True, help="path to Shisei data/catalog.json")
    parser.add_argument("--out", default=os.path.join("docs", "pose-library"))
    args = parser.parse_args()

    source_root = os.path.join(args.source, "line")
    if not os.path.isdir(source_root):
        raise SystemExit(f"line directory not found: {source_root}")

    catalog = json.load(open(args.catalog, encoding="utf-8"))
    selected = [item for item in catalog if item.get("series") in SERIES]

    overrides_path = os.path.join(args.out, "name-overrides.json")
    overrides = {}
    if os.path.isfile(overrides_path):
        overrides = json.load(open(overrides_path, encoding="utf-8"))

    images_dir = os.path.join(args.out, "images")
    covers_dir = os.path.join(args.out, "covers")
    os.makedirs(images_dir, exist_ok=True)
    os.makedirs(covers_dir, exist_ok=True)

    groups = []
    draft = []
    used_names: set[str] = set()
    skipped = []
    copied = 0

    for item in selected:
        series = item["series"]
        group_key = f"{series}_{item['id']}"
        views = []
        for angle in ANGLE_ORDER:
            file_name = (item.get("views") or {}).get(angle)
            if not isinstance(file_name, str):
                continue
            source = os.path.join(source_root, file_name)
            if not os.path.isfile(source):
                continue
            view_id = os.path.splitext(file_name)[0]
            image_target = os.path.join(images_dir, f"{view_id}.webp")
            cover_target = os.path.join(covers_dir, f"{view_id}.webp")
            if not os.path.exists(image_target):
                shutil.copy2(source, image_target)
                copied += 1
            if not os.path.exists(cover_target):
                cover_of(source, cover_target)
            views.append({
                "id": view_id,
                "angle": ANGLE_CN[angle],
                "image": f"images/{view_id}.webp",
                "cover": f"covers/{view_id}.webp",
            })

        if not views:
            skipped.append(group_key)
            continue

        desc = item.get("desc_en", "")
        base_name = overrides.get(group_key) or name_of(desc, group_key)
        name = base_name
        if name in used_names:
            name = f"{base_name}・{group_key.split('_')[-1]}"
        suffix = 2
        while name in used_names:
            name = f"{base_name}・{group_key.split('_')[-1]}-{suffix}"
            suffix += 1
        used_names.add(name)

        front = next((view for view in views if view["angle"] == "正面"), views[0])
        group = {
            "id": group_key,
            "name": name,
            "nameEn": short_en(desc),
            "series": series,
            "category": category_of(desc),
            "cover": front["cover"],
            "views": views,
            "source": "official",
            "version": 1,
        }
        groups.append(group)
        draft.append({
            "id": group_key,
            "series": series,
            "category": group["category"],
            "name": name,
            "nameEn": group["nameEn"],
            "desc_en": desc,
            "views": ", ".join(view["angle"] for view in views),
        })

    groups.sort(key=lambda group: (SERIES.index(group["series"]), group["id"]))
    with open(os.path.join(args.out, "poses.json"), "w", encoding="utf-8") as handle:
        json.dump(groups, handle, ensure_ascii=False, indent=2)
        handle.write("\n")

    with open(os.path.join(args.out, "names-draft.json"), "w", encoding="utf-8") as handle:
        json.dump(draft, handle, ensure_ascii=False, indent=2)
        handle.write("\n")

    for name in ("LICENSE-images", "NOTICE"):
        source = os.path.join(args.source, name)
        if os.path.isfile(source):
            shutil.copy2(source, os.path.join(args.out, name))

    print(f"groups: {len(groups)}")
    print(f"views: {sum(len(group['views']) for group in groups)}")
    print(f"images copied: {copied}")
    print(f"skipped groups: {skipped}")
    print("series:", dict(Counter(group["series"] for group in groups)))
    print("categories:", dict(Counter(group["category"] for group in groups)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
