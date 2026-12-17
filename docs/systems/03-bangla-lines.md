# Bangla lines

Fighters shout funny one-liners in informal Bangladeshi Bangla. The pop-up and the voice always use the same line.

**Left out 2026-12-18** (still unclear after the retakes, so only the pop-up shows):

| Voice | Lines |
| --- | --- |
| `maleA` | বাপরে বাপ!, ওরে মা রে!, আয় আয়, কাছে আয়! |
| `femaleA` | খা থাপ্পড়!, ওরে মা রে!, দাঁত গেল রে!, আয় আয়, কাছে আয়! |
| `femaleB` | বাপরে বাপ! |

| Moment | Where it shows | Who says it |
| --- | --- | --- |
| Quick or heavy slap, counter | comic burst by the slapped head | the attacker (cries of pain: the slapped fighter) |
| Blocked, dodged | callout at the side | the defender |
| Missed slap | small floating text | the rival (voiced about 40% of the time) |
| Taunt | burst over the taunter's head | the taunter |
| K.O. | big banner | the winner |

## Files
- `apps/web/src/game/bangla/lines.ts`: every line, grouped by moment. `lineFor(event)` picks one and never repeats a line twice in a row.
- `apps/web/src/scene/effects/words.ts`: draws the pop-ups. It draws whole words, because splitting Bangla into letters breaks joined letters.
- `apps/web/src/audio/voice.ts`: plays the clips. One line at a time: a K.O. cuts off lesser lines, and other lines wait their turn by being skipped.
- `apps/web/src/audio/voice/`: four MP3s (`maleA`, `femaleA` for player 1, `maleB`, `femaleB` for player 2) and `clips.json` with each line's start and length. Only the two voices on stage are downloaded.

Each character has a `voice` (`male` or `female`), chosen in the creator under Body → Voice. Characters saved before this setting get a default guessed from their look.

A line without a clip still shows its pop-up, and the slap sounds play as usual.

Online, each player's browser picks its own lines, so two players can see different jokes for the same slap.

## Adding or changing a line
1. Edit `LINES` (and `POOLS`) in `lines.ts`.
2. Give the line a mood in `MOOD` in `tools/bangla-voice/build.py`.
3. Put these in one models folder: `parler` ([ai4bharat/indic-parler-tts](https://huggingface.co/ai4bharat/indic-parler-tts)), `flan` (the tokenizer of `google/flan-t5-large`) and `asr` (`arijitx/wav2vec2-xls-r-300m-bengali`).
4. In a Python 3.11 environment with `parler-tts`, `torch`, `transformers`, `sentencepiece==0.2.0` and `soundfile`, and with ffmpeg installed, run for each voice:
   ```bash
   python tools/bangla-voice/build.py record models work femaleA 1 2    # two takes of every line
   python tools/bangla-voice/build.py retake models work femaleA 4      # repeats unclear lines, up to 4 rounds
   ```
   Then `python tools/bangla-voice/build.py pack models work` keeps the clearest takes, leaves out lines scoring under 0.9, and writes the game files. Packing needs takes for every line in all four voices.

To use real human recordings instead, replace the MP3 files and the times in `clips.json`.

## Credits
- **Voices:** synthetic speech made with [Indic Parler-TTS](https://huggingface.co/ai4bharat/indic-parler-tts) by AI4Bharat and Hugging Face (Apache 2.0), using its built-in Bengali speakers Arjun, Tapan, Aditi and Rashmi. The clips were only trimmed and levelled.
- **Lettering:** [Baloo Da 2](https://github.com/EkType/Baloo2) by Ek Type, SIL Open Font License 1.1 (`apps/web/src/assets/fonts/OFL.txt`).
