// Render scenes.html frame by frame in headless Edge/Chrome (DevTools protocol, no npm packages) and pipe the frames to ffmpeg.
//
//   node render.mjs --video out/video.mp4 --jobs 5   all frames -> H.264 (no audio), 5 browsers in parallel
//   node render.mjs --png out/review --at 3,12.5,40   still frames for review
//   node render.mjs --video part.mp4 --from 30 --to 45
//
// Env: BROWSER = path to msedge.exe or chrome.exe (default: Edge on Windows). Needs ffmpeg on PATH for --video.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BROWSER = process.env.BROWSER || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const tl = JSON.parse(readFileSync(path.join(HERE, "timeline.js"), "utf8").replace(/^window\.TL = /, "").replace(/;\s*$/, ""));
const fps = Number(arg("fps", tl.fps || 30));
const from = Number(arg("from", 0)), to = Number(arg("to", tl.duration));
const videoOut = arg("video"), pngDir = arg("png");
if (!videoOut && !pngDir) throw new Error("pass --video <file> or --png <dir> --at t1,t2");

// --jobs N: split the frames into N ranges, render them in parallel browsers, then join the parts without re-encoding.
const jobs = Number(arg("jobs", 1));
if (videoOut && jobs > 1) {
  const f0 = Math.round(from * fps), f1 = Math.round(to * fps);
  const cuts = Array.from({ length: jobs + 1 }, (_, k) => f0 + Math.round(((f1 - f0) * k) / jobs));
  const parts = cuts.slice(0, -1).map((a, k) => ({ a, b: cuts[k + 1], file: `${videoOut}.part${k}.mp4` }));
  const t0 = Date.now();
  await Promise.all(parts.map((p) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--video", p.file, "--from", String(p.a / fps), "--to", String(p.b / fps), "--fps", String(fps)], { stdio: ["ignore", "inherit", "inherit"] });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`part ${p.file} failed (${code})`))));
  })));
  const list = `${videoOut}.parts.txt`;
  writeFileSync(list, parts.map((p) => `file '${path.resolve(p.file).replace(/\\/g, "/")}'`).join("\n") + "\n");
  const cat = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", videoOut], { stdio: "inherit" });
  const [code] = await once(cat, "exit");
  if (code !== 0) throw new Error(`concat failed (${code})`);
  for (const p of parts) rmSync(p.file, { force: true });
  rmSync(list, { force: true });
  console.log(`wrote ${videoOut}: ${f1 - f0} frames with ${jobs} jobs in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  process.exit(0);
}

const profile = mkdtempSync(path.join(tmpdir(), "qg-render-"));   // throwaway profile: no cookies, no extensions
const browser = spawn(BROWSER, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run",
  "--no-default-browser-check", "--disable-extensions", "--disable-sync", "--hide-scrollbars", "--mute-audio",
  "--force-device-scale-factor=1", "--window-size=1920,1080", "--disable-background-timer-throttling",
  "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--disable-features=CalculateNativeWinOcclusion",
  // Software compositing: on Windows, GPU readback made every screenshot take ~0.5 s; without the GPU it takes ~50 ms.
  "--disable-gpu", "--disable-gpu-vsync", "--disable-frame-rate-limit",
  "--force-color-profile=srgb", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((resolve, reject) => {
  let buf = "";
  browser.stderr.on("data", (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); });
  browser.on("exit", (code) => reject(new Error(`browser exited (${code}): ${buf.slice(-400)}`)));
  setTimeout(() => reject(new Error("browser did not start")), 30000);
});

const ws = new WebSocket(wsUrl);
await once(ws, "open");
let seq = 0;
const pending = new Map();
ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(`${msg.error.message} ${msg.error.data || ""}`)) : resolve(msg.result);
  }
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

// Use the browser's own first tab: a tab opened with Target.createTarget counts as a background tab,
// and headless Chrome then paints it about once a second, which made each frame take ~1 s.
const { targetInfos } = await send("Target.getTargets");
let page = targetInfos.find((t) => t.type === "page");
const targetId = page ? page.targetId : (await send("Target.createTarget", { url: "about:blank" })).targetId;
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);
await S("Page.enable");
await S("Page.bringToFront");
await S("Emulation.setFocusEmulationEnabled", { enabled: true });
await S("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await S("Page.navigate", { url: pathToFileURL(path.join(HERE, "scenes.html")).href });
async function evaluate(expression, awaitPromise = false) {
  const r = await S("Runtime.evaluate", { expression, awaitPromise, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`page error: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
  return r.result.value;
}
for (let i = 0; i < 100 && !(await evaluate("typeof window.ready !== 'undefined' && typeof window.render === 'function'")); i++) {
  await new Promise((r) => setTimeout(r, 100));
}
await evaluate("window.ready", true);

async function frame(t, format = "jpeg") {
  await evaluate(`render(${t.toFixed(5)})`);
  const shot = await S("Page.captureScreenshot", format === "png" ? { format: "png" } : { format: "jpeg", quality: 93, optimizeForSpeed: true });
  return Buffer.from(shot.data, "base64");
}

try {
  if (pngDir) {
    mkdirSync(pngDir, { recursive: true });
    for (const t of arg("at", "0").split(",").map(Number)) {
      const file = path.join(pngDir, `t${t.toFixed(2).padStart(7, "0")}.png`);
      writeFileSync(file, await frame(t, "png"));
      console.log(file);
    }
  } else {
    const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
      "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(fps), videoOut], { stdio: ["pipe", "inherit", "inherit"] });
    const f0 = Math.round(from * fps), f1 = Math.round(to * fps);
    const t0 = Date.now();
    for (let f = f0; f < f1; f++) {
      const buf = await frame(f / fps);
      if (!ff.stdin.write(buf)) await once(ff.stdin, "drain");
      if ((f - f0) % 300 === 0) console.log(`frame ${f - f0}/${f1 - f0}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    ff.stdin.end();
    const [code] = await once(ff, "exit");
    if (code !== 0) throw new Error(`ffmpeg exited ${code}`);
    console.log(`wrote ${videoOut}: ${f1 - f0} frames in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
} finally {
  ws.close();
  browser.kill();
  await new Promise((r) => setTimeout(r, 500));
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold a lock */ }
}
