#!/usr/bin/env python3
"""Mochi writes a new instrumental track (varied styles: guitar folk, lo-fi, synthwave, fiddle, piano, ...). Free: ACE-Step on a Hugging Face Space (ZeroGPU quota) + ffmpeg.

  python scripts/mochi-music/make_mochi_track.py            # make one track, update manifest, prune to --keep
  python scripts/mochi-music/make_mochi_track.py --dry-run  # just show the prompt/title it would use

Prompt comes from Mochi's brain state (mood, weather, location, season, time-of-day slot).
Exit code 0 even when the free quota is out (writes generated=false to $GITHUB_OUTPUT) so the
scheduled workflow never turns red just because the free tier is empty. Never prints tokens.
"""
import argparse, datetime as dt, hashlib, json, os, random, re, sys, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import acelib  # noqa: E402

BRAIN = "https://mochi-brain.coreydman15.workers.dev/state"
SLOTS = ["day", "evening", "night"]

SLOT_FEEL = {  # slot atmosphere only; the instruments/style come from pick_style()
    "day": "bright and gentle, major key, light playful melody, cheerful but relaxed",
    "evening": "calm evening mood, gentle slow melody, golden dusk fading to night",
    "night": "calm night mood, gentle slow melody, peaceful starry night, sparse and airy",
}
# Mochi picks a style each time. id -> (prompt text, slot weights day/evening/night)
STYLES = {
    "piano":            ("gentle solo piano, soft piano chords", {"day": 1.0, "evening": 2.0, "night": 2.5}),
    "acoustic guitar folk": ("warm acoustic guitar folk, fingerpicked guitar, light upright bass", {"day": 3.0, "evening": 2.0, "night": 1.0}),
    "lo-fi hip hop":    ("chill lo-fi hip hop beat, mellow dusty drums, soft electric piano chords, vinyl warmth", {"day": 1.5, "evening": 2.5, "night": 2.0}),
    "chill synthwave":  ("chill dreamy synthwave, soft synth pads, gentle retro synth melody, slow drum machine", {"day": 1.0, "evening": 2.0, "night": 2.0}),
    "fiddle bluegrass": ("happy Montana bluegrass, bouncy fiddle lead, acoustic guitar, upright bass", {"day": 2.5, "evening": 1.0, "night": 0.3}),
    "ambient pads":     ("floating ambient pads, slow evolving textures, airy and spacious", {"day": 0.7, "evening": 2.0, "night": 3.0}),
    "jazzy keys":       ("smooth jazzy electric piano, walking upright bass, brushed drums, cozy jazz club", {"day": 1.2, "evening": 2.5, "night": 1.5}),
    "chiptune":         ("cute upbeat chiptune, 8-bit synth lead, bouncy square wave melody", {"day": 2.0, "evening": 0.8, "night": 0.4}),
    "music box":        ("delicate music box melody, twinkling bells, lullaby feel", {"day": 0.5, "evening": 1.2, "night": 2.5}),
    "banjo":            ("cheerful clawhammer banjo, front-porch folk, light acoustic guitar", {"day": 2.5, "evening": 1.2, "night": 0.4}),
    "cello":            ("warm expressive cello melody, soft strings, tender and slow", {"day": 0.8, "evening": 2.0, "night": 2.0}),
    "marimba":          ("playful marimba, light hand percussion, sunny and bouncy", {"day": 2.5, "evening": 1.0, "night": 0.3}),
    "soft rock":        ("easygoing soft rock, clean electric guitar, mellow drums, warm bass", {"day": 2.0, "evening": 1.5, "night": 0.4}),
    "ukulele":          ("sunny ukulele strumming, light shaker, carefree island-cabin feel", {"day": 2.5, "evening": 1.2, "night": 0.4}),
}
# multipliers keyed by substring in the season / weather / mood flavor
STYLE_BOOST = {
    "winter": {"music box": 1.6, "piano": 1.4, "ambient pads": 1.4, "cello": 1.3},
    "spring": {"ukulele": 1.5, "acoustic guitar folk": 1.4, "marimba": 1.3},
    "summer": {"banjo": 1.6, "fiddle bluegrass": 1.5, "ukulele": 1.5, "acoustic guitar folk": 1.3},
    "autumn": {"acoustic guitar folk": 1.6, "cello": 1.4, "jazzy keys": 1.3, "lo-fi hip hop": 1.3},
    "snow": {"music box": 1.6, "ambient pads": 1.5, "piano": 1.3},
    "rain": {"lo-fi hip hop": 1.8, "jazzy keys": 1.4, "piano": 1.2},
    "fog": {"ambient pads": 1.5, "cello": 1.3, "chill synthwave": 1.3},
    "storm": {"cello": 1.5, "ambient pads": 1.4, "soft rock": 1.2},
    "drowsy": {"music box": 1.8, "ambient pads": 1.6, "piano": 1.3},
    "bubbly": {"chiptune": 1.8, "marimba": 1.6, "ukulele": 1.4},
    "playful": {"chiptune": 1.6, "marimba": 1.5, "banjo": 1.4},
    "curious": {"chiptune": 1.4, "marimba": 1.4, "jazzy keys": 1.2},
    "wistful": {"cello": 1.7, "piano": 1.4, "ambient pads": 1.3},
    "triumphant": {"soft rock": 1.6, "fiddle bluegrass": 1.5},
    "grumpy": {"lo-fi hip hop": 1.4, "soft rock": 1.3},
    "cozy": {"acoustic guitar folk": 1.3, "lo-fi hip hop": 1.3, "jazzy keys": 1.2},
}
SEASON = {  # (prompt flavor, mild title words that fit any weather in that season)
    "winter": ("crisp cold winter air, cozy and still", ["crisp", "chilly", "cozy", "wintry", "pine-scented"]),
    "spring": ("fresh blossoms, hopeful and light", ["blossom", "budding", "dewy", "fresh", "green"]),
    "summer": ("warm lazy summer days, buzzing meadow", ["lazy", "golden", "warm", "buzzy", "huckleberry"]),
    "autumn": ("falling leaves, amber light, cozy", ["amber", "leafy", "crunchy", "cozy", "harvest"]),
}
# title words that follow the actual weather (Mochi's sunny days get sun words, not snowflakes). key = WEATHER category
WX_WORDS = {
    "snow": (["snowy", "frosty", "woolly", "snowflake", "hushed", "frozen"], ["snow day", "snowfall", "mitten walk", "sled hill"]),
    "rain": (["rainy", "drizzly", "puddle", "raindrop", "rain-soaked", "pitter-patter"], ["window", "puddle jump", "umbrella", "rainfall", "tin roof"]),
    "fog": (["misty", "foggy", "hazy", "hushed", "dreamy"], ["mist", "fog bank", "quiet river"]),
    "wind": (["breezy", "windy", "gusty", "whistling"], ["breeze", "kite string", "pine wind"]),
    "cloud": (["cloudy", "gray-sky", "drifting", "overcast", "soft"], ["cloud watch", "gray morning", "drift"]),
    "clear": (["clear-sky", "bluebird", "bright", "open-sky", "crisp"], ["blue sky", "big sky", "clear day"]),
    "sun": (["sunny", "sunlit", "golden", "bright", "sun-warmed"], ["sunbeam", "sunshine", "sunny porch"]),
    "storm": (["thundery", "stormy", "rumbly", "snug"], ["thunder", "storm watch", "rumble"]),
}
# at night the sky words swap to star/moon words
NIGHT_SKY = {"clear": (["starry", "moonlit", "clear-sky", "twinkly"], ["starlight", "big sky", "moonrise"]),
             "sun": (["starry", "moonlit", "twinkly"], ["starlight", "moonrise"])}
WEATHER = [  # (keyword in state.weather, prompt flavor, category in WX_WORDS); first match wins, so specific words go first
    ("thunder", "distant thunder far away, safe and snug", "storm"), ("storm", "distant thunder far away, safe and snug", "storm"),
    ("snow", "soft falling snow", "snow"), ("flurr", "soft falling snow", "snow"), ("sleet", "soft falling snow", "snow"),
    ("rain", "gentle rain on the roof", "rain"), ("drizzle", "gentle rain on the roof", "rain"), ("shower", "gentle rain on the roof", "rain"),
    ("fog", "misty and hushed", "fog"), ("mist", "misty and hushed", "fog"), ("haz", "misty and hushed", "fog"), ("smok", "misty and hushed", "fog"),
    ("wind", "a breeze through the pines", "wind"), ("breez", "a breeze through the pines", "wind"),
    ("cloud", "soft overcast light", "cloud"), ("overcast", "soft overcast light", "cloud"),
    ("sun", "warm bright sunshine", "sun"), ("clear", "clear open sky", "clear"), ("fair", "clear open sky", "clear"),
]
MOOD = [  # (keyword in state.mood, prompt flavor)
    ("hope", "hopeful"), ("cozy", "cozy and snug"), ("sleep", "drowsy and soft"), ("tired", "drowsy and soft"),
    ("excit", "bubbly and bright"), ("happy", "warm and happy"), ("joy", "warm and happy"), ("blush", "fluttery and tender"),
    ("sad", "wistful and tender"), ("lonely", "wistful and tender"), ("proud", "proud and glowing"), ("calm", "very calm"),
    ("silly", "playful"), ("brave", "gently triumphant"), ("grumpy", "mellow and a little grumpy"), ("curious", "curious and bouncy"),
]
PLACE = {  # state.location -> prompt/title flavor
    "nest": "a snug little nest", "dock": "a quiet wooden dock", "cliff": "a windy cliff", "treehouse": "a treehouse",
    "garden": "a little vegetable garden", "hut": "a tiny hut", "lake": "a still lake", "river": "a river", "boat": "a little boat",
}
NOUN = {
    "day": ["porch", "stroll", "picnic", "windowsill", "meadow", "pathway", "morning walk", "sunbeam"],
    "evening": ["dusk", "last light", "porch light", "walk home", "golden hour", "lantern glow"],
    "night": ["lullaby", "starlight", "moonlight", "sleepy nest", "night watch", "blanket fort", "lantern"],
}


def log(m):
    print(f"[mochi-music] {m}", flush=True)


def season_of(d):
    return {12: "winter", 1: "winter", 2: "winter", 3: "spring", 4: "spring", 5: "spring", 6: "summer", 7: "summer",
            8: "summer", 9: "autumn", 10: "autumn", 11: "autumn"}[d.month]


def load_state(url, path):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "mochi-music/1"}), timeout=15) as r:
            s = json.loads(r.read().decode())
            if isinstance(s, dict) and s:
                log("state: live brain worker")
                return s
    except Exception as e:
        log(f"brain worker unavailable ({type(e).__name__}); trying {path}")
    try:
        s = json.load(open(path))
        log("state: public/state.json snapshot")
        return s
    except Exception as e:
        log(f"no state ({type(e).__name__}); using generic prompt")
        return {}


def load_manifest(path):
    try:
        m = json.load(open(path))
        if isinstance(m, dict) and isinstance(m.get("tracks"), list):
            return m
    except Exception:
        pass
    return {"version": 1, "tracks": []}


def pick_slot(manifest, forced):
    if forced in SLOTS:
        return forced
    counts = {s: sum(1 for t in manifest["tracks"] if t.get("slot") == s) for s in SLOTS}
    last = manifest["tracks"][-1].get("slot") if manifest["tracks"] else None
    # least-represented slot, never the same one twice in a row; day first on ties (it has the longest listening hours)
    order = sorted(SLOTS, key=lambda s: (counts[s], SLOTS.index(s)))
    return next(s for s in order if s != last)


def track_style(t):
    """Style of a manifest track; older entries have no 'style' field, so guess from the prompt."""
    if t.get("style"):
        return t["style"]
    # the style text leads the prompt; fall back to the first instrument keyword found anywhere
    p = str(t.get("prompt") or "").lower()
    best = None
    for sid, (txt, _) in STYLES.items():
        i = p.find(txt.split(",")[0].lower())
        if i >= 0 and (best is None or i < best[0]):
            best = (i, sid)
    if best:
        return best[1]
    # tie-break: an instrument word beats a generic "ambient" descriptor ("ambient piano" -> piano)
    keys = {"piano": "piano", "guitar": "acoustic guitar folk", "lo-fi": "lo-fi hip hop", "synth": "chill synthwave",
            "fiddle": "fiddle bluegrass", "pads": "ambient pads", "jazz": "jazzy keys", "chiptune": "chiptune",
            "music box": "music box", "banjo": "banjo", "cello": "cello", "marimba": "marimba", "ukulele": "ukulele"}
    hits = [(p.find(k), v) for k, v in keys.items() if k in p]
    return min(hits)[1] if hits else None


def pick_style(manifest, slot, season, wx, mood, rng):
    """Weighted pick over STYLES by slot/season/weather/mood; never the style of the most recent track,
    and styles used in the last 3 tracks are damped so he keeps mixing it up."""
    recent = [track_style(t) for t in manifest["tracks"]]
    last = recent[-1] if recent else None
    recent3 = [r for r in recent[-3:] if r]
    ctx = " ".join([season, (wx[0] + " " + wx[1]) if wx else "", mood or ""]).lower()
    ids, weights = [], []
    for sid, (_, sw) in STYLES.items():
        if sid == last:
            continue
        w = sw.get(slot, 1.0)
        for key, boosts in STYLE_BOOST.items():
            if key in ctx and sid in boosts:
                w *= boosts[sid]
        if sid in recent3:
            w *= 0.35
        ids.append(sid)
        weights.append(max(w, 0.01))
    return rng.choices(ids, weights=weights, k=1)[0]


def title_pools(season, cat, slot):
    """(adjectives, nouns) for a title. Weather words lead (~3 of 4 picks), with a few mild season words;
    snow/frost words only show up when it is actually snowing."""
    sky = NIGHT_SKY.get(cat) if slot == "night" else None
    wadj, wnoun = sky or WX_WORDS.get(cat, ([], []))
    nouns = list(NOUN[slot])
    if cat and cat not in ("sun", "clear"):
        nouns = [n for n in nouns if "sun" not in n and "golden" not in n and n != "picnic"]  # no 'rainy sunbeam'
    if cat == "sun" and slot == "night":
        nouns = [n for n in nouns if "sun" not in n]
    return wadj, list(SEASON[season][1]), nouns + list(wnoun)


def make_title(season, cat, slot, used, rng):
    wadj, sadj, nouns = title_pools(season, cat, slot)
    title = None
    for _ in range(60):
        adj = rng.choice(wadj) if wadj and rng.random() < 0.75 else rng.choice(sadj)
        noun = rng.choice(nouns)
        if adj[:3] in noun:  # 'sunny sunbeam', 'stormy storm watch', 'golden golden hour'
            continue
        title = f"{adj} {noun}"
        if title not in used:
            break
    return title or f"{rng.choice(sadj)} {rng.choice(nouns)}"


def build(state, manifest, slot, now, rng, forced_style=None):
    season = season_of(now)
    wtxt = str(state.get("weather") or "").lower()
    wx = next(((p, t) for k, p, t in WEATHER if k in wtxt), None)
    mtxt = str(state.get("mood") or "").lower()
    mood = next((p for k, p in MOOD if k in mtxt), None)
    place = PLACE.get(str(state.get("location") or "").lower())
    if wx and slot == "day" and wx[1] == "storm":
        wx = (wx[0], "storm")  # still a cozy day track, but the title can say it's stormy
    style = forced_style if forced_style in STYLES else pick_style(manifest, slot, season, wx, mood, rng)
    sfeel = SEASON[season][0]
    if season == "winter" and wx and wx[1] == "snow":
        sfeel = "quiet snowy stillness, crisp cozy air"
    parts = [STYLES[style][0], SLOT_FEEL[slot], sfeel]
    if wx:
        parts.append(wx[0] if not (slot == "night" and wx[1] == "sun") else "clear starry sky")
    if mood:
        parts.append(mood)
    if place and rng.random() < 0.5:
        parts.append(f"feels like {place}")
    parts.append("instrumental, no vocals")
    prompt = ", ".join(parts)
    # title: lowercase, Mochi-ish, and it follows the real weather/season/slot
    title = make_title(season, wx[1] if wx else None, slot, {t.get("title") for t in manifest["tracks"]}, rng)
    return prompt, title, (mood or "chill"), style


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:40]


def set_output(**kw):
    p = os.environ.get("GITHUB_OUTPUT")
    if p:
        with open(p, "a") as f:
            for k, v in kw.items():
                f.write(f"{k}={v}\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="public/music/mochi")
    ap.add_argument("--keep", type=int, default=12)
    ap.add_argument("--state-url", default=BRAIN)
    ap.add_argument("--state-file", default="public/state.json")
    ap.add_argument("--slot", default="auto", choices=["auto"] + SLOTS)
    ap.add_argument("--seed", type=int, default=None)
    ap.add_argument("--style", default=None, choices=list(STYLES), help="force a style (testing)")
    ap.add_argument("--dur", type=float, default=60.0)
    ap.add_argument("--bitrate", default="96k")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--wav", default=None, help="skip generation, use this wav (testing)")
    a = ap.parse_args()

    os.makedirs(a.out, exist_ok=True)
    mpath = os.path.join(a.out, "manifest.json")
    manifest = load_manifest(mpath)
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=-7)))  # Mochi lives in Montana (MT)
    state = load_state(a.state_url, a.state_file)
    seed = a.seed if a.seed is not None else int(hashlib.sha256(now.isoformat().encode()).hexdigest()[:8], 16) % 1000000
    rng = random.Random(seed)
    slot = pick_slot(manifest, a.slot)
    prompt, title, mood, style = build(state, manifest, slot, now, rng, a.style)
    log(f"slot={slot} style={style!r} seed={seed} title={title!r}")
    log(f"prompt: {prompt}")
    if a.dry_run:
        set_output(generated="false")
        return 0

    base = f"mochi-{now:%Y-%m-%d}-{slug(title)}"
    tmp_wav = os.path.join(a.out, f".{base}.wav")
    mp3 = os.path.join(a.out, base + ".mp3")
    try:
        if a.wav:
            tmp_wav = a.wav
        else:
            acelib.generate_wav(prompt, seed, a.dur, tmp_wav)
        acelib.to_mp3(tmp_wav, mp3, bitrate=a.bitrate)
    except acelib.QuotaOut as e:
        log(f"SKIPPED: free ACE-Step quota/Space unavailable right now ({e}). Will try again next scheduled run.")
        set_output(generated="false", reason="quota")
        return 0
    finally:
        if not a.wav and os.path.exists(tmp_wav):
            os.remove(tmp_wav)

    info = acelib.measure(mp3)
    dur = float(info.get("dur") or 0)
    if dur < 30 or os.path.getsize(mp3) < 150_000:
        os.remove(mp3)
        log(f"SKIPPED: generated audio looked broken ({info})")
        set_output(generated="false", reason="bad-audio")
        return 0

    track = {"id": base, "file": os.path.basename(mp3), "title": title, "slot": slot, "style": style, "mood": mood,
             "created": now.isoformat(timespec="minutes"), "seed": seed, "prompt": prompt, "dur": round(dur, 1)}
    manifest["tracks"] = [t for t in manifest["tracks"] if t.get("id") != base] + [track]
    # cap: keep the newest N, delete the rest from disk
    drop = manifest["tracks"][:-a.keep] if a.keep > 0 else []
    manifest["tracks"] = manifest["tracks"][-a.keep:] if a.keep > 0 else manifest["tracks"]
    for t in drop:
        f = os.path.join(a.out, t.get("file", ""))
        if t.get("file") and os.path.isfile(f):
            os.remove(f)
            log(f"pruned {t['file']}")
    manifest["updated"] = now.isoformat(timespec="minutes")
    json.dump(manifest, open(mpath, "w"), indent=2)
    open(mpath, "a").write("\n")
    log(f"OK {mp3} ({os.path.getsize(mp3) // 1024} KB, {info.get('lufs')} LUFS) -> manifest has {len(manifest['tracks'])} tracks")
    set_output(generated="true", title=title.replace("\n", " "), file=os.path.basename(mp3))
    return 0


if __name__ == "__main__":
    sys.exit(main())
