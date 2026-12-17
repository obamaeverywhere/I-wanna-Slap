"""
Records the Bangla voice lines (see docs/systems/03-bangla-lines.md).

Reads LINES from apps/web/src/game/bangla/lines.ts, has Indic Parler-TTS act each line in four voices,
keeps the take a Bangla speech recogniser understands best, and writes apps/web/src/audio/voice/*.mp3 and
clips.json.

  python build.py record <models dir> <work dir> <voice> <first seed> <takes> [line ids]
  python build.py retake <models dir> <work dir> <voice> <rounds>      re-records unclear lines in varied styles
  python build.py pack   <models dir> <work dir>

The models dir holds `parler` (ai4bharat/indic-parler-tts), `flan` (tokenizer of google/flan-t5-large) and
`asr` (arijitx/wav2vec2-xls-r-300m-bengali). Needs ffmpeg, parler-tts, torch, transformers, soundfile.
"""
import difflib, json, re, subprocess, sys, unicodedata
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'apps/web/src/audio/voice'
RATE = 32000
GAP = 0.25  # silence between clips: covers the small offsets some browsers add when decoding MP3
SPEAKERS = {'maleA': 'Arjun', 'maleB': 'Tapan', 'femaleA': 'Aditi', 'femaleB': 'Rashmi'}
CLEAN = 'The recording is very high quality and close up, with very clear pronunciation and no background noise.'
MOODS = {
    'angry': '{n} shouts with anger and excitement, in a highly expressive, energetic voice at a moderate pace.',
    'tease': '{n} speaks in a playful, mocking, highly expressive tone, like teasing a friend, at a moderate pace.',
    'happy': '{n} speaks with happiness and excitement, in a loud, highly expressive voice at a moderate pace.',
    'shock': '{n} cries out with surprise and fear, in a loud, highly expressive voice at a moderate pace.',
}
# Styles the retakes cycle through: clarity first, still lively.
RETAKE_MOODS = [
    '{n} speaks loudly and clearly with excitement, in an expressive voice at a slightly slow pace.',
    '{n} speaks in a conversational, expressive and slightly high-pitched tone, pronouncing every word, at a slow pace.',
    '{n} speaks with anger in a clear, expressive voice at a slightly slow pace.',
]
GOOD = 0.93
LEAVE_OUT = 0.9  # a line still less clear than this after the retakes is not shipped; the game shows only its pop-up
MOOD = {
    'thash': 'angry', 'chotash': 'angry', 'khaThappor': 'angry', 'kemonLage': 'tease', 'abarMar': 'angry', 'arektaNe': 'angry',
    'joreMar': 'angry', 'bapReBap': 'shock', 'oreMaRe': 'shock', 'datGelo': 'shock', 'kanGorom': 'happy', 'seiMair': 'happy',
    'dhoraKhaichos': 'tease', 'mojaBujh': 'angry', 'hoiloNa': 'tease', 'lageNai': 'tease', 'etoSojaNa': 'tease',
    'missMama': 'tease', 'koiMaros': 'tease', 'dhortePareNa': 'tease', 'moshaMaros': 'tease', 'batase': 'tease',
    'kacheAy': 'angry', 'ayAy': 'tease', 'sahosThakle': 'angry', 'bhoyPaichos': 'tease', 'ashoMama': 'tease',
    'khelaShesh': 'happy', 'ghumaEibar': 'tease', 'kait': 'happy',
}

src = (ROOT / 'apps/web/src/game/bangla/lines.ts').read_text()
block = src[src.index('export const LINES'):src.index('} as const')]
LINES = dict(re.findall(r"^\s+(\w+): '([^']+)',$", block, re.M))
assert set(LINES) == set(MOOD), set(LINES) ^ set(MOOD)

cmd, models, work = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
work.mkdir(parents=True, exist_ok=True)


def ff(x, rate, out_rate, *args):
    p = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(rate), '-ac', '1', '-i', '-', *args,
                        '-ar', str(out_rate), '-f', 'f32le', '-'], input=x.astype('<f4').tobytes(), capture_output=True, check=True)
    return np.frombuffer(p.stdout, '<f4').copy()


def polish(x, rate):
    """Trims silence and evens out loudness. No pitch or character effects, so the voice stays natural."""
    x = ff(x, rate, RATE, '-af', 'highpass=f=70')
    env = np.sqrt(np.convolve(x ** 2, np.ones(320) / 320, 'same'))
    loud = np.flatnonzero(env > 0.06 * env.max())
    x = x[max(0, loud[0] - int(0.03 * RATE)):loud[-1] + int(0.08 * RATE)]
    active = np.sqrt((x[np.abs(x) > 0.05 * np.abs(x).max()] ** 2).mean())
    x = np.tanh(x * 0.17 / active / 0.95) * 0.95
    a, b = int(0.008 * RATE), int(0.05 * RATE)
    x[:a] *= np.linspace(0, 1, a); x[-b:] *= np.linspace(1, 0, b)
    return x.astype('f4')


letters = lambda s: re.sub(r'[^\u0980-\u09ff]', '', unicodedata.normalize('NFC', s))
# Spellings that sound the same in Bangla count as equal.
SAME = str.maketrans({'ী': 'ি', 'ূ': 'ু', 'ণ': 'ন', 'শ': 'স', 'ষ': 'স', 'ছ': 'স', 'ঁ': '', 'ো': '', 'ঃ': ''})
for_ear = lambda s: letters(s).translate(SAME)


def record(voice, seed, takes, only, rounds=0):
    import torch
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer, Wav2Vec2FeatureExtractor, Wav2Vec2ForCTC
    tts = ParlerTTSForConditionalGeneration.from_pretrained(models / 'parler').eval()
    words, desc = AutoTokenizer.from_pretrained(models / 'parler'), AutoTokenizer.from_pretrained(models / 'flan')
    words.padding_side = 'left'
    fe, asr = Wav2Vec2FeatureExtractor.from_pretrained(models / 'asr'), Wav2Vec2ForCTC.from_pretrained(models / 'asr').eval()
    vocab = {i: c for c, i in json.load(open(models / 'asr/vocab.json')).items()}

    def hear(x):
        x = np.concatenate([np.zeros(6400, 'f4'), ff(x, RATE, 16000), np.zeros(6400, 'f4')])
        with torch.no_grad():
            ids = asr(fe(x, sampling_rate=16000, return_tensors='pt').input_values).logits[0].argmax(-1).tolist()
        s = ''.join(vocab.get(i, '') for k, i in enumerate(ids) if i != asr.config.pad_token_id and (k == 0 or i != ids[k - 1]))
        return s.replace('|', ' ').strip()

    def perform(jobs, torch_seed):
        """jobs: (line id, take number, style). Similar lengths together: a batch runs until its longest line ends."""
        jobs = sorted(jobs, key=lambda job: len(LINES[job[0]]))
        for i in range(0, len(jobs), 10):
            batch = jobs[i:i + 10]
            d = desc([style.format(n=SPEAKERS[voice]) + ' ' + CLEAN for _, _, style in batch], return_tensors='pt', padding=True)
            p = words([LINES[k] for k, _, _ in batch], return_tensors='pt', padding=True)
            torch.manual_seed(torch_seed + i)
            with torch.no_grad():
                o = tts.generate(input_ids=d.input_ids, attention_mask=d.attention_mask, prompt_input_ids=p.input_ids,
                                 prompt_attention_mask=p.attention_mask, do_sample=True, return_dict_in_generate=True, max_new_tokens=280)
            for j, (k, take, _) in enumerate(batch):
                raw = o.sequences[j, :o.audios_length[j]].float().numpy()
                if len(raw) < 4000 or np.abs(raw).max() < 0.01:
                    continue
                x = polish(raw, tts.config.sampling_rate)
                h = hear(x)
                score = difflib.SequenceMatcher(None, for_ear(LINES[k]), for_ear(h)).ratio()
                np.save(work / f'{voice}-{k}-{take}.npy', x)
                (work / f'{voice}-{k}-{take}.json').write_text(json.dumps({'score': score, 'heard': h, 'seconds': len(x) / RATE}, ensure_ascii=False))
                print(f'{score:.2f} | {voice} | {k} | {LINES[k]} | {h} | {len(x) / RATE:.2f}s', flush=True)

    if not rounds:
        for take in range(seed, seed + takes):
            perform([(k, take, MOODS[MOOD[k]]) for k in LINES if not only or k in only], take * 100)
        return
    for n in range(rounds):
        weak = [k for k in LINES if best_take(voice, k)[0]['score'] < GOOD]
        print(f'retake {voice} round {n + 1}: {len(weak)} unclear lines', flush=True)
        if not weak:
            return
        start = 1 + max(int(f.stem.split('-')[-1]) for f in work.glob(f'{voice}-*.json'))
        perform([(k, start + m, style) for k in weak for m, style in enumerate(RETAKE_MOODS)], start * 100)


def best_take(voice, key):
    """Clearest take; among equally clear ones, the one closest to the line's usual length."""
    takes = [(json.loads(f.read_text()), f) for f in sorted(work.glob(f'{voice}-{key}-*.json'))]
    usual = np.median([t['seconds'] for t, _ in takes])
    t, f = max(takes, key=lambda t: (round(t[0]['score'], 2), -abs(t[0]['seconds'] - usual)))
    return t, np.load(f.with_suffix('.npy'))


def pack():
    table = {}
    gap = np.zeros(int(GAP * RATE), 'f4')
    for voice in SPEAKERS:
        sprite, table[voice] = [gap], {}
        for key, text in LINES.items():
            t, x = best_take(voice, key)
            if t['score'] < LEAVE_OUT:
                print(f"left out {t['score']:.2f} | {voice} | {key} | {text} | {t['heard']}")
                continue
            table[voice][key] = [round(sum(map(len, sprite)) / RATE, 3), round(len(x) / RATE, 3)]
            sprite += [x, gap]
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame',
                        '-b:a', '64k', '-map_metadata', '-1', str(OUT / f'{voice}.mp3')], input=np.concatenate(sprite).astype('<f4').tobytes(), check=True)
    (OUT / 'clips.json').write_text(json.dumps(table, indent=1) + '\n')


if __name__ == '__main__':
    if cmd == 'pack':
        pack()
    elif cmd == 'retake':
        record(sys.argv[4], 0, 0, set(), int(sys.argv[5]))
    else:
        record(sys.argv[4], int(sys.argv[5]), int(sys.argv[6]), set(sys.argv[7:]))
