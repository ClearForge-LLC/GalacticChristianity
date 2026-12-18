Words of Jesus — Human Narration Recording Kit
==============================================

Passages: 329 | Total words: 23,163 | Estimated runtime (@ 145 wpm): ~2h 42m 29s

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
  - WordsOfJesus/data/enrichments.jsonl: a45a56cf37e4c459eb36d9781710e9e049a78949810c43508230ae7ca7a46575
  - WordsOfJesus/data/passages.jsonl: a8fe09707e7098066f9e44b82dee6b299cd68508628463f6aefd0dfc941c35cd
  - WordsOfJesus/docs/notes/misunderstandings-and-hidden-themes.md: 44c0eb38e0c680b1ebf92ce820709fc5ae90338774062607f2426eef73763d4a
  - WordsOfJesus/docs/one-thing.md: 6132ba0a4e479958970fdb245dce477ea6aa6e9a032d439199d63fce5d22675f
