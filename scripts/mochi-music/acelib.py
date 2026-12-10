"""Shared helpers for making Mochi's music tracks with the free ACE-Step Hugging Face Space.

Same Space + settings as the original soundtrack (victor/ace-step-jam, /generate, 8 steps,
guidance 7, lyrics "[instrumental]"). Never prints tokens.
"""
import base64, json, os, re, subprocess, sys, tempfile, time

SPACE = os.environ.get("MOCHI_ACE_SPACE", "victor/ace-step-jam")


class QuotaOut(Exception):
    """Free ZeroGPU quota (or Space) is out; caller should skip gracefully."""


def log(msg):
    print(f"[mochi-music] {msg}", flush=True)


def _tokens():
    # HF_TOKEN first, HF_TOKEN_2 as an optional spare; anonymous last (tiny quota, but free).
    toks = [os.environ.get(k) for k in ("HF_TOKEN", "HF_TOKEN_2")]
    toks = [t for t in toks if t]
    return toks + [None]


def generate_wav(prompt, seed, dur=60.0, out_wav="out.wav", retries=2):
    """Call the Space; write a wav. Raises QuotaOut if quota/Space is unavailable."""
    from gradio_client import Client
    last = None
    for ti, tok in enumerate(_tokens()):
        label = f"token#{ti + 1}" if tok else "anonymous"
        try:
            c = Client(SPACE, token=tok, verbose=False) if tok else Client(SPACE, verbose=False)
        except Exception as e:  # Space asleep / broken / token rejected
            last = e
            log(f"connect failed ({label}): {type(e).__name__}: {str(e)[:160]}")
            continue
        for attempt in range(retries):
            try:
                r = c.predict(prompt, "[instrumental]", float(dur), 8, 7.0, int(seed), "", 0.8, api_name="/generate")
                if isinstance(r, str) and r.startswith("data:"):
                    open(out_wav, "wb").write(base64.b64decode(r.split(",", 1)[1]))
                    log(f"generated {os.path.getsize(out_wav)} bytes via {label}")
                    return out_wav
                if isinstance(r, str) and os.path.exists(r):
                    open(out_wav, "wb").write(open(r, "rb").read())
                    return out_wav
                last = RuntimeError(f"unexpected result type {type(r).__name__}")
                time.sleep(4)
            except Exception as e:
                last = e
                msg = str(e)
                log(f"generate error ({label}, try {attempt + 1}): {type(e).__name__}: {msg[:200]}")
                if "ZeroGPU" in msg or "quota" in msg.lower() or "runs limit" in msg:
                    break  # this token is out; try the next one
                time.sleep(6)
    raise QuotaOut(f"{type(last).__name__ if last else 'no-client'}: {str(last)[:200]}")


def to_mp3(wav, mp3, bitrate="128k", target_lufs=-16.0, tp=-1.5, fade_in=0.4, fade_out=2.5):
    """Two-pass loudnorm to ~-16 LUFS, 44.1 kHz stereo CBR mp3, gentle fades (matches the day/night tracks)."""
    lufs, _ = _ebur128(wav)
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav],
                               capture_output=True, text=True).stdout.strip())
    # plain gain to the target (loudnorm's linear mode can undershoot/overshoot on sparse piano), then a soft limiter
    gain = (target_lufs - 0.1) - lufs
    fx = (f"volume={gain:.2f}dB,alimiter=limit=0.84:attack=5:release=80:level=0,"
          f"afade=t=in:st=0:d={fade_in},afade=t=out:st={max(0, dur - fade_out):.2f}:d={fade_out}")
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", wav, "-af", fx, "-ar", "44100", "-ac", "2",
                    "-c:a", "libmp3lame", "-b:a", bitrate, "-map_metadata", "-1", mp3], check=True)
    return mp3


def _ebur128(path):
    p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True)
    tail = p.stderr.split("Summary:")[-1]
    i = re.search(r"I:\s+(-?[\d.]+) LUFS", tail)
    tp = re.search(r"Peak:\s+(-?[\d.]+) dBFS", tail)
    if not i:
        raise RuntimeError("ebur128 failed: " + p.stderr[-300:])
    return float(i.group(1)), (float(tp.group(1)) if tp else None)


def measure(mp3):
    """Integrated loudness (ebur128 LUFS), true peak dBFS, duration/bitrate."""
    lufs, tp = _ebur128(mp3)
    d = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=bit_rate", "-of", "json", mp3],
                       capture_output=True, text=True).stdout
    j = json.loads(d) if d else {}
    return {"lufs": lufs, "tp": tp, "dur": j.get("format", {}).get("duration"),
            "kbps": (j.get("streams") or [{}])[0].get("bit_rate")}
