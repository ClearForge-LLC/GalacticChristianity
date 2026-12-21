Words of Jesus — Human Narration Recording Kit
==============================================

Passages: 329 | Total words: 22,896 | Estimated runtime (@ 145 wpm): ~2h 40m 42s

Recommended studio specs:
  - Format: 48 kHz mono WAV for archival masters; 128 kbps MP3 or 96 kbps Opus/OGG for web.
  - Loudness: -16 LUFS integrated, -1 dBTP true peak.
  - Delivery: calm, unhurried, conversational human voice — no churchy cadence.

How to wire recordings into the web app:
  1. Open audio-manifest.template.json to find the exact UUID and filename for each passage.
  2. Copy completed entries into site/src/audio-manifest.json.
  3. Run `python3 build.py` — the build validates every UUID and act key fail-closed.
  4. The Continuous Listening player automatically uses human recordings wherever present
     and falls back to browser speech preview for unrecorded passages.

Source SHA-256 hashes:
  - WordsOfJesus/data/enrichments.jsonl: b97e8616a15e945bcb680e7350436bd60a097c00119405289b52da83d724a5ff
  - WordsOfJesus/data/passages.jsonl: a8fe09707e7098066f9e44b82dee6b299cd68508628463f6aefd0dfc941c35cd
  - WordsOfJesus/docs/notes/misunderstandings-and-hidden-themes.md: 47abe5323dbdcb2bbd3e622cd03686226d6673c3c6292fc53ac307686ac474ac
  - WordsOfJesus/docs/one-thing.md: 91b168d39c14c6e046ba61080a5556ce5a0b036937771b11c0a0d77420aafe34
