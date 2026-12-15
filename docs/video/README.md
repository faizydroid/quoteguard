# Demo video build

`docs/demo.mp4` (1920x1080, 30 fps, narrated, 2:54) is generated from the files in this folder.

| File | What it does |
|---|---|
| `narration.json` | The script. `text` is the on-screen caption; `say` is what the voice reads, with acronyms spelled out where the speech model needs it. |
| `tts.py` | Speaks each line locally with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0) through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx), voice `af_heart`. Writes the narration track and `timeline.js`, the start and end of every scene and caption. |
| `scenes.html` | The motion graphics. `render(t)` draws the frame at `t` seconds from `timeline.js`, so the picture follows the voice. Open it with `?t=12.5` to see one frame. |
| `render.mjs` | Opens `scenes.html` in headless Edge or Chrome over the DevTools protocol, captures every frame and pipes it to ffmpeg. It uses no npm packages and a throwaway browser profile. |

Everything shown on screen comes from the recorded runs in [`docs/capture`](../capture) (live Jupiter, CoinGecko and Solana mainnet data, 14 Dec 2026), plus one CoinGecko `simple/token_price` response for BONK recorded on 15 Dec 2026. Nothing is signed.

## Rebuild

```powershell
python -m venv .venv
.venv\Scripts\pip install kokoro-onnx soundfile
# kokoro-v1.0.onnx and voices-v1.0.bin from
# https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
.venv\Scripts\python docs\video\tts.py --models <model dir> --out <work dir>
node docs\video\render.mjs --video <work dir>\video.mp4 --jobs 5
ffmpeg -i <work dir>\video.mp4 -i <work dir>\narration.wav -map 0:v -map 1:a -c:v copy `
  -af "highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=11" -ar 48000 -c:a aac -b:a 160k -movflags +faststart docs\demo.mp4
```

`render.mjs --png <dir> --at 3,40.5` writes still frames instead, for checking a layout without rendering the whole video. `--jobs N` renders N ranges in parallel browsers and joins them. Set `BROWSER` to use a browser other than Edge.
