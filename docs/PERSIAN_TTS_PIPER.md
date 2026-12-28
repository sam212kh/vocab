# Persian TTS integration

## Discovered infrastructure

The existing executable is Piper (`/home/sam/.local/bin/piper`; the service
configuration also supports `/opt/piper/venv/bin/piper`). The discovered Persian
ONNX voices are:

- `/home/sam/.persian-speech/models/fa_IR-mana-medium.onnx`
- `/home/sam/.persian-speech/models/fa_IR-amir-medium.onnx`
- `/home/sam/.persian-speech/models/fa_IR-gyro-medium.onnx`

Each has its matching `.onnx.json` configuration file. Piper synthesized
`این یک آزمایش صدای فارسی است.` successfully from `fa_IR-mana-medium`; the WAV
was PCM 16-bit, mono, 22050 Hz. FFmpeg remains the existing WAV-to-MP3 step.

## Integration

Persian now uses the existing `tts-service/server.mjs` endpoint with
`lang: "fa-IR"` and the separate `TTS_PIPER_FA_VOICES` map. English keeps its
existing `TTS_PIPER_VOICES` configuration and behavior. `SpeechButton`,
`AudioPlayer`, vocabulary, review, session, and expression components all reach
the shared `playPersianPronunciation` path.

The browser cache key contains language, text, voice, and rate. The service disk
cache additionally contains provider and format, and concurrent requests share
one generation. Audio is not stored in localStorage.

The former static `/audio/fa/<filename>.mp3` path is no longer the primary path;
this avoids failures for punctuation, spaces, and mixed Unicode text. Displayed
Persian content is not changed; only the service's NFC/whitespace normalization
is applied before synthesis.

## Deployment (corrected — the path above is NOT usable in production)

**Correction to this doc's earlier version**: the Persian ONNX voices above
were located at `/home/sam/.persian-speech/models/` — that's a path under
the *developer's* home directory on the dev machine, found while testing
locally. The actual production TTS host (`tts.tetrahost.ir`, per
`.env.production`'s `VITE_TTS_API_BASE_URL`) runs the service via
`tts-service/english-upgrade-tts.service.example`, which sets
**`ProtectHome=true`** and a dedicated `User=english-tts`. Under that
systemd hardening, the service process cannot read anything under `/home`
at all — pointing `TTS_PIPER_FA_VOICES` at a `/home/...` path would fail on
the real production host even if copied there verbatim.

**Also fixed in `server.mjs` this session**: `lang` was already parsed from
the request and used to pick a default voice name, but was never actually
passed into the Google Translate or Azure synthesis calls — a request for
Persian audio on a Google- or Azure-configured server would have silently
synthesized in English. Piper was unaffected (voice *name* alone already
selects the right model, independent of `lang`), which is why this wasn't
caught by local Piper testing.

### To actually enable Persian in production

1. **Get the three Persian voice files onto the production host** (not
   this dev machine) at a path the `english-tts` service account can read —
   follow the existing English-voice convention,
   `/opt/piper/voices/<name>.onnx` (+ matching `.onnx.json`), not `/home/...`:
   ```sh
   # on the production host, as a user who can write /opt/piper/voices
   sudo mkdir -p /opt/piper/voices
   sudo cp fa_IR-mana-medium.onnx fa_IR-mana-medium.onnx.json /opt/piper/voices/
   sudo chown -R english-tts:english-tts /opt/piper/voices
   ```
   The `.onnx` files aren't tracked in this repo (they're ~60 MB each) —
   transfer them from wherever they were downloaded (e.g. `scp` from this
   dev machine's `/home/sam/.persian-speech/models/`, or re-download from
   the Piper voices source — see "Installing Piper's Persian voices from
   scratch" below if starting clean on a new host).

2. **Update the production environment file**
   (`/etc/english-upgrade-tts.env`, per the `.service.example`) to add:
   ```env
   TTS_PROVIDER=piper
   PIPER_BIN=/opt/piper/venv/bin/piper
   FFMPEG_BIN=/usr/bin/ffmpeg
   TTS_PIPER_VOICES=en_US-lessac-medium=/opt/piper/voices/en_US-lessac-medium.onnx
   TTS_PIPER_FA_VOICES=fa_IR-mana-medium=/opt/piper/voices/fa_IR-mana-medium.onnx
   ```
   This switches the *whole* service from Google to Piper — if you want to
   keep Google for English and only add Persian via Piper, you'd need a
   second TTS endpoint/provider selection in the client instead; the server
   is single-provider by design (see `config.provider`, one value for the
   whole process). Simpler alternative: stay on `TTS_PROVIDER=google` and
   just rely on the `lang`-threading fix above — Persian requests will go to
   Google Translate's `fa` endpoint with **zero** voice files to install,
   at the cost of the existing unofficial-endpoint caveats (no SLA, can be
   rate-limited). Given the deliberate effort already spent locating/testing
   dedicated Persian neural voices, Piper is almost certainly the intended
   path — but it's a real choice, not a foregone one.

3. **Deploy the updated `tts-service/server.mjs`** (this repo's working
   copy now has the `lang`-threading fix) to the production host, replacing
   whatever's currently running there — the version in production was
   missing `lang`/`TTS_PIPER_FA_VOICES` support entirely (an older copy, not
   this one).

4. **Restart the service**: `sudo systemctl restart english-upgrade-tts`
   (or whatever the actual unit name is on that host).

5. **Verify** before trusting it:
   ```sh
   curl -s http://127.0.0.1:8787/health   # neuralConfigured should be true
   curl -s -X POST http://127.0.0.1:8787/api/tts \
     -H 'Content-Type: application/json' \
     -d '{"text":"این یک آزمایش صدای فارسی است.","lang":"fa-IR"}' \
     --output /tmp/fa-test.mp3
   file /tmp/fa-test.mp3   # should report a real MPEG audio file, not an error JSON blob
   ```

### Installing Piper's Persian voices from scratch (if a host doesn't have them yet)

```sh
pip install piper-tts   # or use the prebuilt binary release for the host's OS/arch
# Persian voices (rhasspy/piper-voices on Hugging Face):
curl -LO https://huggingface.co/rhasspy/piper-voices/resolve/main/fa/fa_IR/mana/medium/fa_IR-mana-medium.onnx
curl -LO https://huggingface.co/rhasspy/piper-voices/resolve/main/fa/fa_IR/mana/medium/fa_IR-mana-medium.onnx.json
```
Confirm Piper itself is reachable from the service's `PIPER_BIN` path and
that `ffmpeg` is installed (`apt install ffmpeg` on Debian/Ubuntu) — both
are plain OS packages, not Node dependencies, so they don't come from
`npm install`.

## Limitations

Piper does not provide phoneme-level assessment. Browser autoplay policies may
still require a direct user gesture, and a browser without HTML audio falls back
to its installed Persian system voice.
