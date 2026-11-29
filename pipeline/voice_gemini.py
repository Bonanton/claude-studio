"""Stage 1b (paid, cheap): narrate a storyboard with Gemini TTS. Spends Gemini API credits.
Writes projects/<name>/voice/<shot>.wav and voice/voice.json (durations + word timings), like voice.py.

  python voice_gemini.py <project dir> <transcribe python> <transcribe models dir>

Storyboard: "voice": {"provider": "gemini", "voice": "Kore", "model": "gemini-3.8-flash-tts", "speed": 1.1,
                      "style": "Leggi in italiano, tono pratico e un po' ironico, ritmo da Short, senza enfasi esagerata:"}
- "model": gemini-3.8-flash-tts (qualità) o gemini-3.8-flash-lite-tts (economico). Cambia nome se Google lo aggiorna.
- "style" is a plain-language direction put in front of each line (Gemini TTS is steered by the prompt).
- Gemini returns no word timings, so each line is transcribed locally with Whisper (Italian) to get them;
  if that fails the words are spread evenly over the line.
Key: GEMINI_API_KEY (or GOOGLE_API_KEY) in the environment, or in .env.local at the repository root. Never printed.
Endpoint override: GEMINI_API_BASE (default https://generativelanguage.googleapis.com/v1beta).
"""
import base64, hashlib, json, os, re, subprocess, sys, tempfile, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = os.environ.get('GEMINI_API_BASE', 'https://generativelanguage.googleapis.com/v1beta')


def api_key():
    for name in ('GEMINI_API_KEY', 'GOOGLE_API_KEY'):
        if os.environ.get(name): return os.environ[name].strip()
    env = ROOT / '.env.local'
    if env.exists():
        for line in env.read_text().splitlines():
            k, _, v = line.partition('=')
            if k.strip().removeprefix('export ').strip() in ('GEMINI_API_KEY', 'GOOGLE_API_KEY'): return v.strip().strip('"\'')
    sys.exit('No Gemini key: set GEMINI_API_KEY or add GEMINI_API_KEY=... to .env.local')


def synthesize(text, s):
    prompt = f"{s['style'].strip()} {text}" if s.get('style') else text
    body = {'contents': [{'parts': [{'text': prompt}]}],
            'generationConfig': {'responseModalities': ['AUDIO'],
                                 'speechConfig': {'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': s['voice']}}}}}
    req = urllib.request.Request(f"{API}/models/{s['model']}:generateContent", data=json.dumps(body).encode(),
                                 headers={'x-goog-api-key': api_key(), 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=180) as r: data = json.loads(r.read())
    except urllib.error.HTTPError as refused:
        sys.exit(f'Gemini {refused.code}: {refused.read().decode(errors="replace")[:400]}')
    for part in data.get('candidates', [{}])[0].get('content', {}).get('parts', []):
        inline = part.get('inlineData') or part.get('inline_data')
        if inline: return inline.get('mimeType') or inline.get('mime_type') or '', inline['data']
    sys.exit(f'Gemini returned no audio: {json.dumps(data)[:400]}')


def to_wav(mime, b64, target, speed):
    raw = base64.b64decode(b64)
    with tempfile.NamedTemporaryFile(suffix='.bin') as tmp:
        tmp.write(raw); tmp.flush()
        if 'l16' in mime.lower() or 'pcm' in mime.lower() or not mime:      # raw 16-bit little-endian PCM
            rate = int((re.search(r'rate=(\d+)', mime) or [None, 24000])[1])
            src = ['-f', 's16le', '-ar', str(rate), '-ac', '1', '-i', tmp.name]
        else: src = ['-i', tmp.name]
        subprocess.run(['ffmpeg', '-v', 'error', '-y', *src, '-af', f'atempo={speed}', '-ar', '44100', '-ac', '1', str(target)], check=True)


def duration_of(path):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(path)],
                                capture_output=True, text=True).stdout)


def timings(wav, text, duration, py, models):
    tokens = text.split()
    try:
        with tempfile.NamedTemporaryFile(suffix='.json') as out:
            subprocess.run([py, str(ROOT / 'pipeline/transcribe.py'), str(wav), out.name, models, '--clean'],
                           check=True, capture_output=True)
            words = json.loads(Path(out.name).read_text())['words']
        if len(words) == len(tokens):                     # same count: keep the script's spelling for captions
            for w, t in zip(words, tokens): w['text'] = t
        if words: return words, 'whisper'
    except Exception as e:
        print(f'    (Whisper timing failed, spreading words evenly: {e})', flush=True)
    step = duration / max(len(tokens), 1)
    return [{'text': t, 'start': round(i * step, 3), 'end': round((i + 1) * step, 3)} for i, t in enumerate(tokens)], 'even'


def main():
    if len(sys.argv) < 4: sys.exit(__doc__)
    project, py, models = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
    storyboard = json.loads((project / 'storyboard.json').read_text())
    s = {'provider': 'gemini', 'voice': 'Kore', 'model': 'gemini-3.8-flash-tts', 'speed': 1.0, 'style': '', **storyboard.get('voice', {})}
    out = project / 'voice'; out.mkdir(exist_ok=True)
    speed, shots, paid = float(s['speed']), {}, 0
    voice_key = hashlib.sha1(json.dumps([s['voice'], s['model'], s['style']]).encode()).hexdigest()[:12]
    for shot in storyboard['shots']:
        text = (shot.get('narration') or '').strip()
        if not text: continue
        raw = out / f"{shot['id']}.gemini.json"
        old = json.loads(raw.read_text()) if raw.exists() else None
        if not (old and old.get('text') == text and old.get('key') == voice_key):
            mime, audio = synthesize(text, s)
            old = {'text': text, 'key': voice_key, 'mime': mime, 'audio': audio}
            raw.write_text(json.dumps(old)); paid += len(text)
        file = out / f"{shot['id']}.wav"
        to_wav(old['mime'], old['audio'], file, speed)
        duration = duration_of(file)
        words, how = timings(file, text, duration, py, models)
        shots[shot['id']] = {'text': text, 'file': file.name, 'duration': round(duration, 3), 'timing': how, 'words': words}
        print(f"  {shot['id']}: {duration:.2f}s, {len(words)} words ({how})", flush=True)
    (out / 'voice.json').write_text(json.dumps({**s, 'shots': shots}, indent=2) + '\n')
    print(f"Narrated {len(shots)} shots with Gemini {s['model']} ({s['voice']}) at x{speed}  ({paid} characters sent this run)")


if __name__ == '__main__':
    main()
