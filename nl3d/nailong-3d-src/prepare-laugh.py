"""Prepare offline laugh assets from the supplied MP4 (requires FFmpeg and NumPy)."""
from pathlib import Path
import argparse
import json
import subprocess

import numpy as np

FPS, RATE, WIDTH, HEIGHT = 24, 24000, 144, 166
DEST = Path(__file__).resolve().parent


def decode(source, arguments):
    """Read a selected decoded stream from FFmpeg without a temporary media file."""
    command = ['ffmpeg', '-v', 'error', '-i', str(source), *arguments, 'pipe:1']
    return subprocess.run(command, check=True, stdout=subprocess.PIPE).stdout


def soften(values, taps):
    """Smooth short measurement noise without imposing an artificial loop."""
    kernel = np.array(taps, dtype=float)
    pad = len(kernel) // 2
    return np.convolve(np.pad(values, pad, mode='edge'), kernel / kernel.sum(), mode='valid')


def head_motion(source):
    """Track the crown, relative to its observed low and high positions in this clip."""
    data = decode(source, ['-an', '-vf', f'fps={FPS},scale={WIDTH}:{HEIGHT}', '-pix_fmt', 'rgb24', '-f', 'rawvideo'])
    frames = np.frombuffer(data, dtype=np.uint8).reshape(-1, HEIGHT, WIDTH, 3)
    centers = []
    for frame in frames:
        r, g, b = frame.astype(np.int16).transpose(2, 0, 1)
        yellow = (r > 140) & (g > 93) & (r - b > 65) & (g - b > 41) & (r >= .9 * g)
        rows = np.flatnonzero(yellow.sum(axis=1) >= 6)
        if len(rows):
            top = int(rows[0])
            _, xs = np.where(yellow[top:top + 13])
            centers.append((top, xs.mean()))
        else:
            centers.append(centers[-1] if centers else (0, WIDTH / 2))
    y, x = np.array(centers).T
    lo, hi = np.percentile(y, [5, 96])
    bow = np.clip((y - lo) / max(hi - lo, 1), 0, 1)
    lo, hi = np.percentile(x, [4, 96])
    sway = np.clip((hi - x) / max(hi - lo, 1), 0, 1)
    return [soften(v, [1, 2, 3, 2, 1]) for v in (bow, sway)]


def loudness(source):
    """Measure syllable energy from a downmix used for analysis, never for playback."""
    data = decode(source, ['-map', '0:a:0', '-vn', '-ac', '1', '-ar', str(RATE), '-f', 's16le'])
    samples = np.frombuffer(data, dtype='<i2').astype(float) / 32768
    count = int(np.ceil(len(samples) * FPS / RATE))
    centers = np.rint(np.arange(count) * RATE / FPS).astype(int)
    radius = round(RATE * .024)
    windows = [samples[max(0, c - radius):min(len(samples), c + radius + 1)] for c in centers]
    db = 10 * np.log10([max(1e-10, np.mean(w * w)) for w in windows])
    floor, ceiling = np.percentile(db, [4, 95])
    energy = np.clip((db - floor) / max(ceiling - floor, 1), 0, 1) ** 1.35
    return len(samples) / RATE, soften(energy, [1, 7, 1])


def prepare(source):
    """Keep the original stereo AAC packets and write envelope/bow/sway triplets."""
    duration, strength = loudness(source)
    bow, sway = head_motion(source)
    extend = lambda channel: np.interp(np.arange(len(strength)), np.arange(len(channel)), channel)
    frames = np.rint(255 * np.stack([strength, extend(bow), extend(sway)], axis=1)).astype('uint8')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(source), '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-c:a', 'copy', '-movflags', '+faststart', str(DEST / 'laugh.m4a')], check=True)
    cue = {'fps': FPS, 'duration': round(duration, 6), 'frames': frames.ravel().tolist()}
    (DEST / 'laugh-cues.json').write_text(json.dumps(cue, separators=(',', ':')) + '\n', encoding='utf-8')
    print(f'{len(frames)} motion samples, {FPS} Hz, {duration:.6f} s. Original AAC copied without re-encoding.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('video', type=Path)
    prepare(parser.parse_args().video)
