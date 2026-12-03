"""CineLab vision worker.

Tasks:
  matte-image     RVM single image -> transparent PNG
  inpaint-image   LaMa masked image repair
  matte-video     RVM video -> transparent WebM
  repair-video    LaMa tiled region repair (rect / subtitle mask) -> MP4

The worker reuses the PyTorch environment shipped with the depth runtime.
All paths are UTF-8 and image IO uses imdecode/imencode so Chinese paths work.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from typing import Iterator, Optional

import cv2
import numpy as np
import torch

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, "inspyrenet"))

from transparent_background.InSPyReNet import InSPyReNet_SwinB  # noqa: E402

MAX_IMAGE_EDGE = 1280
MAX_VIDEO_EDGE = 480
MAX_VIDEO_SECONDS = 10.0
REPAIR_TILE = 448
REPAIR_PADDING = 64
REPAIR_MAX_TILES = 4
REPAIR_FEATHER = 2.0


def emit(payload: dict) -> None:
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def progress(percent: float, message: str) -> None:
    emit({"stage": "progress", "percent": max(0.0, min(100.0, percent)), "message": message})


def read_image(path: str, flags: int = cv2.IMREAD_COLOR) -> np.ndarray:
    data = np.fromfile(path, dtype=np.uint8)
    image = cv2.imdecode(data, flags)
    if image is None:
        raise RuntimeError(f"无法读取图片：{path}")
    return image


def write_image(path: str, image: np.ndarray) -> None:
    ext = os.path.splitext(path)[1] or ".png"
    ok, data = cv2.imencode(ext, image)
    if not ok:
        raise RuntimeError(f"无法编码图片：{path}")
    data.tofile(path)


def read_mask(path: str) -> np.ndarray:
    mask = read_image(path, cv2.IMREAD_UNCHANGED)
    if mask.ndim == 3:
        mask = mask[:, :, 3] if mask.shape[2] == 4 else cv2.cvtColor(mask, cv2.COLOR_BGR2GRAY)
    return (mask > 127).astype(np.uint8) * 255


def read_repair_mask(path: str, width: int, height: int) -> np.ndarray:
    """读取 255=需要修复 的蒙版。

    MaskEditor 导出的 PNG 是白底 + 透明笔迹，透明区域表示需要修复；
    没有 alpha 通道时按白色表示需要修复，兼容常见的修复蒙版。
    """
    data = read_image(path, cv2.IMREAD_UNCHANGED)
    if data.ndim == 3 and data.shape[2] == 4:
        mask = np.where(data[:, :, 3] <= 127, 255, 0).astype(np.uint8)
    elif data.ndim == 3:
        gray = cv2.cvtColor(data, cv2.COLOR_BGR2GRAY)
        mask = np.where(gray > 127, 255, 0).astype(np.uint8)
    else:
        mask = np.where(data > 127, 255, 0).astype(np.uint8)
    if mask.shape[:2] != (height, width):
        mask = cv2.resize(mask, (width, height), interpolation=cv2.INTER_NEAREST)
    return mask


def resize_max(image: np.ndarray, max_edge: int) -> tuple[np.ndarray, float]:
    h, w = image.shape[:2]
    scale = min(1.0, max_edge / max(h, w))
    if scale >= 1.0:
        return image, 1.0
    resized = cv2.resize(
        image,
        (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
        interpolation=cv2.INTER_AREA,
    )
    return resized, scale


class Vision:
    def __init__(self, models_dir: str) -> None:
        self.models_dir = models_dir
        self._inspyrenet = None
        self._lama = None

    def inspyrenet(self):
        if self._inspyrenet is None:
            progress(2, "加载抠像模型")
            model = InSPyReNet_SwinB(
                depth=64,
                pretrained=False,
                threshold=None,
                base_size=[384, 384],
            ).eval()
            state = torch.load(
                os.path.join(self.models_dir, "ckpt_fast.pth"),
                map_location="cpu",
                weights_only=True,
            )
            model.load_state_dict(state, strict=True)
            self._inspyrenet = model
        return self._inspyrenet

    def lama(self):
        if self._lama is None:
            progress(2, "加载修复模型")
            model = torch.jit.load(
                os.path.join(self.models_dir, "big-lama.pt"), map_location="cpu"
            )
            model.eval()
            self._lama = model
        return self._lama


def saliency_alpha(vision: Vision, image_bgr: np.ndarray) -> np.ndarray:
    h, w = image_bgr.shape[:2]
    rgb = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2RGB)
    resized = cv2.resize(rgb, (384, 384), interpolation=cv2.INTER_AREA)
    tensor = (
        torch.from_numpy(resized).permute(2, 0, 1).unsqueeze(0).float() / 255.0
    )
    mean = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
    std = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
    tensor = (tensor - mean) / std

    with torch.no_grad():
        pred = vision.inspyrenet()(tensor)

    pred = torch.nn.functional.interpolate(
        pred, (h, w), mode="bilinear", align_corners=True
    )
    return np.clip(pred[0, 0].numpy(), 0.0, 1.0)


def rect_region(args: argparse.Namespace, width: int, height: int) -> tuple[int, int, int, int]:
    """把可选的框选区域限制在图像范围内；没有框选时返回整图。"""
    rect_width = int(round(getattr(args, "rect_width", 0) or 0))
    rect_height = int(round(getattr(args, "rect_height", 0) or 0))
    if rect_width <= 0 or rect_height <= 0:
        return 0, 0, width, height

    x = max(0, min(int(round(getattr(args, "x", 0) or 0)), width - 2))
    y = max(0, min(int(round(getattr(args, "y", 0) or 0)), height - 2))
    rect_width = max(2, min(rect_width, width - x))
    rect_height = max(2, min(rect_height, height - y))
    return x, y, rect_width, rect_height


def saliency_alpha_in_rect(
    vision: Vision,
    image_bgr: np.ndarray,
    rect: tuple[int, int, int, int],
) -> np.ndarray:
    """只在框选区域内计算显著性，框外 alpha 为 0。"""
    h, w = image_bgr.shape[:2]
    x, y, rect_width, rect_height = rect
    if rect_width >= w and rect_height >= h:
        processed, _ = resize_max(image_bgr, MAX_IMAGE_EDGE)
        return np.clip(
            cv2.resize(
                saliency_alpha(vision, processed),
                (w, h),
                interpolation=cv2.INTER_LINEAR,
            ),
            0,
            1,
        )

    crop = image_bgr[y : y + rect_height, x : x + rect_width]
    processed, _ = resize_max(crop, MAX_IMAGE_EDGE)
    alpha_crop = np.clip(
        cv2.resize(
            saliency_alpha(vision, processed),
            (rect_width, rect_height),
            interpolation=cv2.INTER_LINEAR,
        ),
        0,
        1,
    )
    alpha_full = np.zeros((h, w), dtype=np.float32)
    alpha_full[y : y + rect_height, x : x + rect_width] = alpha_crop
    return alpha_full


def lama_inpaint(vision: Vision, image_bgr: np.ndarray, mask_u8: np.ndarray) -> np.ndarray:
    h, w = image_bgr.shape[:2]
    scale = min(1.0, MAX_IMAGE_EDGE / max(h, w))
    if scale < 1.0:
        image = cv2.resize(image_bgr, (max(8, int(w * scale)), max(8, int(h * scale))))
        mask = cv2.resize(mask_u8, (image.shape[1], image.shape[0]), interpolation=cv2.INTER_NEAREST)
    else:
        image = image_bgr
        mask = mask_u8

    h, w = image.shape[:2]
    pad_h = (8 - h % 8) % 8
    pad_w = (8 - w % 8) % 8
    if pad_h or pad_w:
        image = cv2.copyMakeBorder(image, 0, pad_h, 0, pad_w, cv2.BORDER_REFLECT_101)
        mask = cv2.copyMakeBorder(mask, 0, pad_h, 0, pad_w, cv2.BORDER_CONSTANT, value=0)

    image_t = (
        torch.from_numpy(image[:, :, ::-1].copy())
        .permute(2, 0, 1)
        .unsqueeze(0)
        .float()
        / 255.0
    )
    mask_t = torch.from_numpy((mask > 127).astype(np.float32)).unsqueeze(0).unsqueeze(0)

    with torch.no_grad():
        output = vision.lama()(image_t, mask_t)

    result = (
        output[0].permute(1, 2, 0).clamp(0, 1).mul(255).byte().numpy()[:, :, ::-1].copy()
    )
    result = result[:h, :w]
    if scale < 1.0:
        result = cv2.resize(result, (w_original := image_bgr.shape[1], image_bgr.shape[0]))
    else:
        w_original = w
    return result


def feather_mask(mask_u8: np.ndarray) -> np.ndarray:
    """把 mask 变成只向内的羽化 alpha，mask 外保持 0。"""
    binary = (mask_u8 > 8).astype(np.uint8)
    if not binary.any():
        return np.zeros(mask_u8.shape, dtype=np.float32)
    distance = cv2.distanceTransform(binary, cv2.DIST_L2, 3)
    alpha = np.clip(distance / max(REPAIR_FEATHER, 0.001), 0.0, 1.0)
    alpha = np.maximum(alpha, mask_u8.astype(np.float32) / 255.0)
    return np.where(mask_u8 > 0, alpha, 0.0).astype(np.float32)


def repair_region(
    vision: Vision,
    frame_bgr: np.ndarray,
    mask_u8: np.ndarray,
) -> np.ndarray:
    """只修复 mask_u8 > 8 的像素，mask 外严格保留原帧。"""
    height, width = frame_bgr.shape[:2]
    if mask_u8.shape[:2] != (height, width):
        mask_u8 = cv2.resize(
            mask_u8, (width, height), interpolation=cv2.INTER_NEAREST
        )
    # 字幕蒙版带渐变边缘，低值也属于笔画；保留它们，避免 LaMa 把周围亮边当成上下文。
    mask = (mask_u8 > 8).astype(np.uint8) * 255
    x, y, box_w, box_h = cv2.boundingRect(mask)
    if box_w <= 0 or box_h <= 0:
        return frame_bgr

    tiles_x = (box_w + REPAIR_TILE - 1) // REPAIR_TILE
    tiles_y = (box_h + REPAIR_TILE - 1) // REPAIR_TILE
    single_tile = tiles_x * tiles_y > REPAIR_MAX_TILES
    step_x = box_w if single_tile else REPAIR_TILE
    step_y = box_h if single_tile else REPAIR_TILE

    result = frame_bgr.copy()
    for tile_y in range(y, y + box_h, step_y):
        for tile_x in range(x, x + box_w, step_x):
            tile_w = min(step_x, x + box_w - tile_x)
            tile_h = min(step_y, y + box_h - tile_y)
            crop_x = max(0, tile_x - REPAIR_PADDING)
            crop_y = max(0, tile_y - REPAIR_PADDING)
            crop_right = min(width, tile_x + tile_w + REPAIR_PADDING)
            crop_bottom = min(height, tile_y + tile_h + REPAIR_PADDING)
            crop = frame_bgr[crop_y:crop_bottom, crop_x:crop_right]
            local_mask = np.zeros(crop.shape[:2], dtype=np.uint8)
            local_mask[
                tile_y - crop_y : tile_y - crop_y + tile_h,
                tile_x - crop_x : tile_x - crop_x + tile_w,
            ] = mask[
                tile_y : tile_y + tile_h,
                tile_x : tile_x + tile_w,
            ]
            if not local_mask.any():
                continue
            repaired = lama_inpaint(vision, crop, local_mask)
            alpha = feather_mask(local_mask)[..., None]
            result[crop_y:crop_bottom, crop_x:crop_right] = (
                crop.astype(np.float32) * (1.0 - alpha)
                + repaired.astype(np.float32) * alpha
            ).round().clip(0, 255).astype(np.uint8)
    return result


def task_matte_image(vision: Vision, args: argparse.Namespace) -> dict:
    image = read_image(args.input)
    h, w = image.shape[:2]
    alpha_full = saliency_alpha_in_rect(
        vision, image, rect_region(args, w, h)
    )

    rgba = np.dstack([image, alpha_full * 255]).astype(np.uint8)
    write_image(args.output, rgba)
    progress(100, "抠图完成")
    return {"output": args.output, "width": w, "height": h}


def task_inpaint_image(vision: Vision, args: argparse.Namespace) -> dict:
    image = read_image(args.input)
    if not args.mask:
        raise RuntimeError("缺少蒙版")
    mask = read_repair_mask(args.mask, image.shape[1], image.shape[0])
    result = repair_region(vision, image, mask)
    write_image(args.output, result)
    progress(100, "修复完成")
    return {"output": args.output, "width": image.shape[1], "height": image.shape[0]}


def ffmpeg_decode(
    ffmpeg: str, input_path: str, width: int, height: int
) -> Iterator[np.ndarray]:
    command = [
        ffmpeg,
        "-v",
        "error",
        "-i",
        input_path,
        "-an",
        "-vf",
        f"scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,setsar=1",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "bgr24",
        "-",
    ]
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    frame_size = width * height * 3
    try:
        while True:
            data = process.stdout.read(frame_size)
            if not data or len(data) < frame_size:
                break
            yield np.frombuffer(data, dtype=np.uint8).reshape((height, width, 3)).copy()
    finally:
        process.stdout.close()
        stderr = process.stderr.read().decode("utf-8", errors="replace")
        process.wait()
        if process.returncode != 0 and stderr and "Broken pipe" not in stderr:
            raise RuntimeError(f"ffmpeg 解码失败：{stderr[-600:]}")


def task_matte_video(vision: Vision, args: argparse.Namespace) -> dict:
    if not args.ffmpeg:
        raise RuntimeError("缺少 ffmpeg 路径")
    width = int(args.width)
    height = int(args.height)
    fps = float(args.fps or 24)
    frames = int(args.frames or 0)
    max_frames = int(max(1, round(MAX_VIDEO_SECONDS * fps)))
    if frames <= 0:
        frames = max_frames
    frames = min(frames, max_frames)

    command = [
        args.ffmpeg,
        "-y",
        "-v",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "bgra",
        "-s",
        f"{width}x{height}",
        "-r",
        str(fps),
        "-i",
        "-",
        "-an",
        "-c:v",
        "libvpx-vp9",
        "-pix_fmt",
        "yuva420p",
        "-b:v",
        "0",
        "-crf",
        "30",
        "-auto-alt-ref",
        "0",
        "-metadata:s:v:0",
        "alpha_mode=1",
        args.output,
    ]
    encoder = subprocess.Popen(command, stdin=subprocess.PIPE, stderr=subprocess.PIPE)

    rect = rect_region(args, width, height)
    processed = 0
    previous_alpha = None
    try:
        for frame in ffmpeg_decode(args.ffmpeg, args.input, width, height):
            if processed >= frames:
                break
            alpha = saliency_alpha_in_rect(vision, frame, rect)
            if previous_alpha is not None:
                alpha = alpha * 0.65 + previous_alpha * 0.35
            previous_alpha = alpha
            # frame 来自 ffmpeg 的 bgr24，alpha 追加后是 BGRA；
            # 编码器输入必须声明 bgra，否则按 rgba 解释会交换红蓝通道。
            bgra = np.dstack([frame, alpha * 255]).astype(np.uint8)
            encoder.stdin.write(bgra.tobytes())
            processed += 1
            progress(processed / frames * 100, f"抠像 {processed}/{frames} 帧")
    finally:
        if encoder.stdin:
            encoder.stdin.close()
        stderr = encoder.stderr.read().decode("utf-8", errors="replace")
        encoder.wait()
        if encoder.returncode != 0:
            raise RuntimeError(f"ffmpeg 编码失败：{stderr[-600:]}")

    progress(100, "视频抠像完成")
    return {"output": args.output, "frames": processed, "width": width, "height": height}


POPCOUNT = np.array([bin(value).count("1") for value in range(4096)], dtype=np.int32)


def _pair_contrast(center: np.ndarray, first: np.ndarray, second: np.ndarray) -> np.ndarray:
    high = np.maximum(first, second)
    low = np.minimum(first, second)
    return np.maximum(center - high, low - center).max(axis=2)


def _distance_units(seed: np.ndarray) -> np.ndarray:
    """到最近 seed 的距离，单位约为 1/3 像素。"""
    if not seed.any():
        return np.full(seed.shape, 255, dtype=np.uint8)
    source = np.where(seed, 0, 1).astype(np.uint8)
    distance = cv2.distanceTransform(source, cv2.DIST_L2, 5)
    return np.clip(np.round(distance * 3.0), 0, 255).astype(np.uint8)


def _color_center(bin_value: int) -> np.ndarray:
    return np.array(
        [
            (bin_value >> 8) * 16 + 8,
            ((bin_value >> 4) & 15) * 16 + 8,
            (bin_value & 15) * 16 + 8,
        ],
        dtype=np.int16,
    )


def _subtitle_mask_line(rgb: np.ndarray) -> np.ndarray:
    """移植 ToonFlow subtitleMask：在一行字幕内生成 255=修复 的笔画蒙版。"""
    height, width = rgb.shape[:2]
    if height < 4 or width < 4:
        return np.zeros((height, width), dtype=np.uint8)

    radius = max(2, min(12, int(round(height * 0.1))))
    radii = [1] if radius == 1 else [1, radius]
    contrast = np.zeros((height, width), dtype=np.float32)
    for r in radii:
        padded = cv2.copyMakeBorder(rgb, r, r, r, r, cv2.BORDER_REPLICATE).astype(
            np.int16
        )
        center = padded[r : r + height, r : r + width]
        left = padded[r : r + height, 0:width]
        right = padded[r : r + height, 2 * r : 2 * r + width]
        top = padded[0:height, r : r + width]
        bottom = padded[2 * r : 2 * r + height, r : r + width]
        top_left = padded[0:height, 0:width]
        bottom_right = padded[2 * r : 2 * r + height, 2 * r : 2 * r + width]
        top_right = padded[0:height, 2 * r : 2 * r + width]
        bottom_left = padded[2 * r : 2 * r + height, 0:width]
        strength = np.maximum.reduce(
            [
                _pair_contrast(center, left, right),
                _pair_contrast(center, top, bottom),
                _pair_contrast(center, top_left, bottom_right),
                _pair_contrast(center, top_right, bottom_left),
            ]
        )
        contrast = np.maximum(contrast, strength.astype(np.float32))

    edge = np.minimum(
        (np.arange(height) + 0.5) / height,
        (height - np.arange(height) - 0.5) / height,
    ).astype(np.float32)
    edge_2d = np.broadcast_to(edge[:, None], (height, width))
    margin = edge_2d < 0.15

    quantized = (rgb >> 4).astype(np.int32)
    bins = (quantized[:, :, 0] << 8) | (quantized[:, :, 1] << 4) | quantized[:, :, 2]
    flat_bins = bins.ravel()
    flat_strength = contrast.ravel()
    flat_edge = edge_2d.ravel()
    flat_margin = margin.ravel()

    margin_counts = np.bincount(
        flat_bins[flat_margin], minlength=4096
    ).astype(np.float64)
    valid = flat_strength >= 20
    weights = np.zeros(flat_bins.shape, dtype=np.float64)
    inner = valid & ~flat_margin
    border = valid & flat_margin
    weights[inner] = flat_strength[inner] * np.minimum(1.0, flat_edge[inner] * 4.0)
    weights[border] = -flat_strength[border] * 0.8
    votes = np.bincount(flat_bins, weights=weights, minlength=4096)

    columns = np.zeros(4096, dtype=np.int32)
    column_index = np.minimum(15, (np.arange(width) * 16 // width)).astype(np.int32)
    for column in range(16):
        xs = np.where(column_index == column)[0]
        if xs.size == 0:
            continue
        line_valid = valid.reshape(height, width)[:, xs]
        if not line_valid.any():
            continue
        line_bins = bins[:, xs][line_valid]
        columns[np.unique(line_bins)] |= 1 << column

    area = max(1, height * width)
    scores = votes * (0.4 + 0.6 * POPCOUNT / 16.0) / (
        1.0 + 36.0 * margin_counts / area
    )
    scores = np.nan_to_num(scores, nan=0.0, posinf=0.0, neginf=0.0)
    candidates = np.where(votes > 0)[0]
    if candidates.size == 0:
        return np.zeros((height, width), dtype=np.uint8)
    candidates = candidates[np.argsort(scores[candidates])[::-1]]
    primary_bin = int(candidates[0])
    primary_score = float(scores[primary_bin])
    primary_color = _color_center(primary_bin)
    secondary_bin: Optional[int] = None
    for candidate in candidates[1:]:
        candidate = int(candidate)
        if float(scores[candidate]) < primary_score * 0.12:
            break
        color = _color_center(candidate)
        if int(np.abs(color - primary_color).max()) > 65:
            secondary_bin = candidate
            break

    rgb16 = rgb.astype(np.int16)
    first_color = np.abs(rgb16 - primary_color).max(axis=2)
    first_distance = _distance_units((first_color <= 34) & (contrast >= 20))

    second_distance: Optional[np.ndarray] = None
    second_color: Optional[np.ndarray] = None
    if secondary_bin is not None:
        secondary_color = _color_center(secondary_bin)
        second_color = np.abs(rgb16 - secondary_color).max(axis=2)
        second_distance = _distance_units((second_color <= 34) & (contrast >= 20))

    reach = radius * 3
    pair_reach = max(2, int(round(height * 0.22))) * 3
    outlined = False
    if second_distance is not None:
        first_pixels = first_distance == 0
        second_pixels = second_distance == 0
        first_count = int(first_pixels.sum())
        second_count = int(second_pixels.sum())
        if first_count and second_count:
            first_near = int((first_pixels & (second_distance <= pair_reach)).sum())
            second_near = int((second_pixels & (first_distance <= pair_reach)).sum())
            outlined = (
                first_near > first_count * 0.35
                and second_near > second_count * 0.35
                and (
                    first_near > first_count * 0.7
                    or second_near > second_count * 0.7
                )
            )

    separate = False
    if secondary_bin is not None:
        separate = bool(
            (int(columns[secondary_bin]) & ~int(columns[primary_bin])) != 0
            and float(scores[secondary_bin]) > primary_score * 0.3
        )

    first_mask = (first_distance <= reach) & (first_color <= 42)
    if outlined and second_distance is not None:
        first_mask &= second_distance <= pair_reach
    if second_distance is not None and second_color is not None:
        second_mask = (second_distance <= reach) & (second_color <= 42)
        if outlined:
            second_mask &= first_distance <= pair_reach
        else:
            second_mask &= separate
    else:
        second_mask = np.zeros((height, width), dtype=bool)
    strokes = first_mask | second_mask
    if not strokes.any():
        return np.zeros((height, width), dtype=np.uint8)

    source = np.where(strokes, 0, 1).astype(np.uint8)
    distance = cv2.distanceTransform(source, cv2.DIST_L2, 5)
    outline = 1.35 if outlined else max(1.4, min(7.0, height * 0.055))
    alpha = np.clip(outline + 1.0 - distance, 0.0, 1.0)
    return np.round(alpha * 255).astype(np.uint8)


def _split_subtitle_rows(gray: np.ndarray) -> list[tuple[int, int]]:
    height, width = gray.shape[:2]
    if height < 12 or width < 12:
        return [(0, height)]
    gradient = np.abs(np.diff(gray.astype(np.int16), axis=1)).mean(axis=1)
    if float(gradient.max()) <= 0:
        return [(0, height)]
    active = gradient >= max(3.0, float(gradient.mean()) * 1.6)

    runs: list[list[int]] = []
    start: Optional[int] = None
    for y, value in enumerate(active):
        if value and start is None:
            start = y
        elif not value and start is not None:
            runs.append([start, y])
            start = None
    if start is not None:
        runs.append([start, height])

    merged: list[list[int]] = []
    for run in runs:
        if merged and run[0] - merged[-1][1] <= 2:
            merged[-1][1] = run[1]
        else:
            merged.append(run)

    min_height = max(4, int(round(height * 0.06)))
    rows = [
        (max(0, top - 2), min(height, bottom + 2))
        for top, bottom in merged
        if bottom - top >= min_height
    ]
    if not rows or len(rows) > 4:
        return [(0, height)]
    return rows


def subtitle_mask_for_frame(
    frame_bgr: np.ndarray,
    rect: tuple[int, int, int, int],
) -> np.ndarray:
    """在字幕矩形内生成 255=修复 的笔画蒙版。"""
    height, width = frame_bgr.shape[:2]
    x, y, rect_w, rect_h = rect
    x = max(0, min(width - 1, int(x)))
    y = max(0, min(height - 1, int(y)))
    rect_w = max(2, min(width - x, int(rect_w)))
    rect_h = max(2, min(height - y, int(rect_h)))
    roi = frame_bgr[y : y + rect_h, x : x + rect_w]
    if roi.size == 0:
        return np.zeros((height, width), dtype=np.uint8)

    rgb = cv2.cvtColor(roi, cv2.COLOR_BGR2RGB)
    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
    mask = np.zeros((rect_h, rect_w), dtype=np.uint8)
    for top, bottom in _split_subtitle_rows(gray):
        line = rgb[top:bottom]
        if line.shape[0] < 2:
            continue
        line_mask = _subtitle_mask_line(line)
        mask[top:bottom] = np.maximum(mask[top:bottom], line_mask)

    if mask.any():
        # 启发式笔画蒙版在细笔画末端和抗锯齿边缘会漏像素；LaMa 会把周围亮边当上下文，
        # 因此向外扩 6px 再合成，仍远小于整块矩形。
        mask = cv2.dilate(mask, np.ones((3, 3), np.uint8), iterations=6)
    full = np.zeros((height, width), dtype=np.uint8)
    full[y : y + rect_h, x : x + rect_w] = mask
    return full


def task_repair_video(vision: Vision, args: argparse.Namespace) -> dict:
    if not args.ffmpeg:
        raise RuntimeError("缺少 ffmpeg 路径")
    width = int(args.width)
    height = int(args.height)
    fps = float(args.fps or 24)
    frames = min(int(args.frames or 0) or int(MAX_VIDEO_SECONDS * fps), int(MAX_VIDEO_SECONDS * fps))
    x = max(0, min(width - 1, int(args.x)))
    y = max(0, min(height - 1, int(args.y)))
    rect_w = max(2, min(width - x, int(args.rect_width)))
    rect_h = max(2, min(height - y, int(args.rect_height)))

    mask_mode = getattr(args, "mask_mode", "rect") or "rect"

    temp_video = args.output + ".video.mp4"
    encode = subprocess.Popen(
        [
            args.ffmpeg,
            "-y",
            "-v",
            "error",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "bgr24",
            "-s",
            f"{width}x{height}",
            "-r",
            str(fps),
            "-i",
            "-",
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "20",
            "-pix_fmt",
            "yuv420p",
            temp_video,
        ],
        stdin=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    processed = 0
    previous_subject_alpha: Optional[np.ndarray] = None
    try:
        for frame in ffmpeg_decode(args.ffmpeg, args.input, width, height):
            if processed >= frames:
                break
            mask = np.zeros((height, width), dtype=np.uint8)
            if mask_mode == "subject":
                alpha = saliency_alpha_in_rect(
                    vision, frame, (x, y, rect_w, rect_h)
                )
                if previous_subject_alpha is not None:
                    alpha = alpha * 0.7 + previous_subject_alpha * 0.3
                previous_subject_alpha = alpha
                mask = np.where(alpha > 0.5, 255, 0).astype(np.uint8)
                if cv2.countNonZero(mask) < max(
                    64, int(rect_w * rect_h * 0.002)
                ):
                    mask.fill(0)
                    mask[y : y + rect_h, x : x + rect_w] = 255
                else:
                    mask = cv2.dilate(mask, np.ones((3, 3), np.uint8), iterations=2)
            elif mask_mode == "subtitle":
                try:
                    mask = subtitle_mask_for_frame(frame, (x, y, rect_w, rect_h))
                except Exception as error:  # noqa: BLE001
                    print(f"subtitle mask failed: {error}", file=sys.stderr)
                if cv2.countNonZero(mask) < max(16, int(width * height * 0.0005)):
                    mask.fill(0)
                    mask[y : y + rect_h, x : x + rect_w] = 255
            else:
                mask[y : y + rect_h, x : x + rect_w] = 255
            frame = repair_region(vision, frame, mask)
            encode.stdin.write(frame.tobytes())
            processed += 1
            progress(processed / frames * 100, f"修复 {processed}/{frames} 帧")
    finally:
        if encode.stdin:
            encode.stdin.close()
        stderr = encode.stderr.read().decode("utf-8", errors="replace")
        encode.wait()
        if encode.returncode != 0:
            raise RuntimeError(f"ffmpeg 编码失败：{stderr[-600:]}")

    # 把原视频音轨接回修复后的画面
    mux = subprocess.run(
        [
            args.ffmpeg,
            "-y",
            "-v",
            "error",
            "-i",
            temp_video,
            "-i",
            args.input,
            "-map",
            "0:v:0",
            "-map",
            "1:a?",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            "-movflags",
            "+faststart",
            args.output,
        ],
        capture_output=True,
    )
    os.remove(temp_video)
    if mux.returncode != 0:
        raise RuntimeError(
            f"音轨合并失败：{mux.stderr.decode('utf-8', errors='replace')[-600:]}"
        )

    progress(100, "视频修复完成")
    return {"output": args.output, "frames": processed, "width": width, "height": height}


def task_subject_candidates(vision: Vision, args: argparse.Namespace) -> dict:
    """在指定帧上识别显著性主体，返回候选 bbox 和缩略图。"""
    if not args.ffmpeg:
        raise RuntimeError("缺少 ffmpeg 路径")

    width = int(args.width)
    height = int(args.height)
    if width <= 0 or height <= 0:
        raise RuntimeError("缺少视频尺寸")
    fps = float(args.fps or 24)
    target = max(0.0, float(getattr(args, "time", 0) or 0))
    frame_index = int(round(target * fps))

    frame = None
    for index, current in enumerate(
        ffmpeg_decode(args.ffmpeg, args.input, width, height)
    ):
        if index >= frame_index:
            frame = current
            break
    if frame is None:
        raise RuntimeError("无法读取目标帧")

    x = int(round(getattr(args, "x", 0) or 0))
    y = int(round(getattr(args, "y", 0) or 0))
    rect_w = int(round(getattr(args, "rect_width", 0) or 0))
    rect_h = int(round(getattr(args, "rect_height", 0) or 0))
    point_x = getattr(args, "point_x", None)
    point_y = getattr(args, "point_y", None)

    if point_x is not None and point_y is not None:
        px = max(0, min(width - 1, int(round(float(point_x)))))
        py = max(0, min(height - 1, int(round(float(point_y)))))
        rect_w = max(32, int(width * 0.4))
        rect_h = max(32, int(height * 0.4))
        x = max(0, min(width - rect_w, px - rect_w // 2))
        y = max(0, min(height - rect_h, py - rect_h // 2))
    elif rect_w <= 0 or rect_h <= 0:
        x, y, rect_w, rect_h = 0, 0, width, height

    x = max(0, min(width - 2, x))
    y = max(0, min(height - 2, y))
    rect_w = max(2, min(width - x, rect_w))
    rect_h = max(2, min(height - y, rect_h))

    alpha = saliency_alpha_in_rect(vision, frame, (x, y, rect_w, rect_h))
    mask = np.where(alpha > 0.5, 255, 0).astype(np.uint8)
    count, _labels, stats, _centroids = cv2.connectedComponentsWithStats(mask, 8)

    candidates = []
    min_area = max(64, int(rect_w * rect_h * 0.002))
    for label in range(1, count):
        left, top, w, h, area = stats[label]
        if area < min_area or w < 8 or h < 8:
            continue
        crop = frame[top : top + h, left : left + w]
        ok, encoded = cv2.imencode(
            ".jpg", crop, [int(cv2.IMWRITE_JPEG_QUALITY), 85]
        )
        thumbnail = None
        if ok:
            import base64 as _base64

            thumbnail = (
                "data:image/jpeg;base64,"
                + _base64.b64encode(encoded.tobytes()).decode("ascii")
            )
        candidates.append(
            {
                "label": f"主体 {len(candidates) + 1}",
                "bbox": {
                    "x": int(left),
                    "y": int(top),
                    "width": int(w),
                    "height": int(h),
                },
                "score": float(area) / float(rect_w * rect_h),
                "thumbnail": thumbnail,
            }
        )

    candidates.sort(key=lambda item: item["score"], reverse=True)
    max_candidates = max(1, int(getattr(args, "max_candidates", 4) or 4))
    return {
        "candidates": candidates[:max_candidates],
        "width": width,
        "height": height,
    }


TASKS = {
    "matte-image": task_matte_image,
    "inpaint-image": task_inpaint_image,
    "matte-video": task_matte_video,
    "repair-video": task_repair_video,
    "subject-candidates": task_subject_candidates,
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--task", required=True, choices=sorted(TASKS))
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--mask")
    parser.add_argument("--models", required=True)
    parser.add_argument("--ffmpeg")
    parser.add_argument("--width", type=int, default=0)
    parser.add_argument("--height", type=int, default=0)
    parser.add_argument("--fps", type=float, default=0)
    parser.add_argument("--frames", type=int, default=0)
    parser.add_argument("--x", type=float, default=0)
    parser.add_argument("--y", type=float, default=0)
    parser.add_argument("--rect-width", type=float, default=0)
    parser.add_argument("--rect-height", type=float, default=0)
    parser.add_argument(
        "--mask-mode", choices=["rect", "subtitle", "subject"], default="rect"
    )
    parser.add_argument("--time", type=float, default=0)
    parser.add_argument("--point-x", type=float)
    parser.add_argument("--point-y", type=float)
    parser.add_argument("--max-candidates", type=int, default=4)
    # 旧版 worker 不认识新参数时不至于直接失败；新参数由 parse_known_args 识别。
    return parser.parse_known_args()[0]


def main() -> int:
    args = parse_args()
    started = time.time()
    try:
        vision = Vision(args.models)
        result = TASKS[args.task](vision, args)
        result["seconds"] = round(time.time() - started, 2)
        emit({"stage": "done", **result})
        return 0
    except Exception as error:  # noqa: BLE001
        emit({"stage": "error", "message": str(error)})
        import traceback

        traceback.print_exc(file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
