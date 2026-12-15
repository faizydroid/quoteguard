"""Speak docs/video/narration.json with Kokoro (local, Apache-2.0 model) and lay out the timeline.

Writes:
  <out>/lines/<scene>-<n>.wav   one file per caption line
  <out>/narration.wav           all lines placed on the video timeline
  docs/video/timeline.js        scene and caption timings for scenes.html

Usage: python tts.py --models <dir with kokoro-v1.0.onnx and voices-v1.0.bin> --out <work dir>
"""
import argparse
import json
import pathlib

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

HERE = pathlib.Path(__file__).resolve().parent
SR = 24000


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--reuse", action="store_true", help="keep existing line wavs whose text is unchanged")
    a = ap.parse_args()
    models, out = pathlib.Path(a.models), pathlib.Path(a.out)
    (out / "lines").mkdir(parents=True, exist_ok=True)
    spec = json.loads((HERE / "narration.json").read_text(encoding="utf-8"))
    tts = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))

    t = 0.0
    scenes, clips = [], []
    for scene in spec["scenes"]:
        start = t
        t += scene["lead"]
        lines = []
        for n, line in enumerate(scene["lines"]):
            wav = out / "lines" / f"{scene['id']}-{n}.wav"
            meta = wav.with_suffix(".txt")
            if not (a.reuse and wav.exists() and meta.exists() and meta.read_text(encoding="utf-8") == line["say"]):
                samples, sr = tts.create(line["say"], voice=spec["voice"], speed=spec["speed"], lang="en-us")
                assert sr == SR, sr
                sf.write(wav, samples, SR)
                meta.write_text(line["say"], encoding="utf-8")
            samples, _ = sf.read(wav, dtype="float32")
            dur = len(samples) / SR
            lines.append({"start": round(t, 3), "end": round(t + dur, 3), "text": line["text"], "say": line["say"]})
            clips.append((t, samples))
            t += dur + (scene["gap"] if n < len(scene["lines"]) - 1 else 0)
            print(f"{scene['id']}-{n}: {dur:5.2f}s  {line['text'][:70]}")
        t += scene["tail"]
        t = max(t, start + scene.get("minDur", 0))
        scenes.append({"id": scene["id"], "start": round(start, 3), "end": round(t, 3), "lines": lines})

    total = t
    mix = np.zeros(int(total * SR) + SR, dtype=np.float32)
    for at, samples in clips:
        i = int(round(at * SR))
        mix[i:i + len(samples)] += samples
    peak = float(np.abs(mix).max())
    mix *= 0.89 / peak  # about -1 dBFS peak; loudness is normalised again when muxing
    sf.write(out / "narration.wav", mix[: int(total * SR)], SR, subtype="PCM_16")
    timeline = {"duration": round(total, 3), "fps": 30, "scenes": scenes}
    (HERE / "timeline.js").write_text("window.TL = " + json.dumps(timeline, indent=1) + ";\n", encoding="utf-8")
    print(f"total {total:.2f}s -> {out / 'narration.wav'}, {HERE / 'timeline.js'}")


if __name__ == "__main__":
    main()
