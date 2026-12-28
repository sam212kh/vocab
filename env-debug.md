# Server still running provider=piper — fix the real env file

Root cause found: `/etc/english-upgrade-tts.env` (the file systemd actually loads via
`EnvironmentFile=`) still has `TTS_PROVIDER=piper`. Earlier edits were made to a different
file (the repo's `.env.example`), which has no effect on the running service.

Run on the server:

```sh
sudo sed -i 's/^TTS_PROVIDER=.*/TTS_PROVIDER=google/' /etc/english-upgrade-tts.env
grep -q '^TTS_GOOGLE_LANG=' /etc/english-upgrade-tts.env || echo 'TTS_GOOGLE_LANG=en' | sudo tee -a /etc/english-upgrade-tts.env
grep -q '^FFMPEG_BIN=' /etc/english-upgrade-tts.env || echo 'FFMPEG_BIN=/usr/bin/ffmpeg' | sudo tee -a /etc/english-upgrade-tts.env
sudo cat /etc/english-upgrade-tts.env | grep -E 'TTS_PROVIDER|TTS_GOOGLE_LANG|FFMPEG_BIN|TTS_ALLOWED_ORIGINS'
sudo systemctl restart english-upgrade-tts.service
curl https://tts.tetrahost.ir/health
```

Expected final output: `{"status":"ok","provider":"google","neuralConfigured":true}`.

If `TTS_ALLOWED_ORIGINS` is missing or doesn't contain `*`, add it too:

```sh
grep -q '^TTS_ALLOWED_ORIGINS=' /etc/english-upgrade-tts.env \
  && sudo sed -i 's/^TTS_ALLOWED_ORIGINS=.*/TTS_ALLOWED_ORIGINS=*/' /etc/english-upgrade-tts.env \
  || echo 'TTS_ALLOWED_ORIGINS=*' | sudo tee -a /etc/english-upgrade-tts.env
sudo systemctl restart english-upgrade-tts.service
```

Then in the browser: hard refresh (Ctrl+Shift+R) and check the "Voice" dropdown in the
sidebar — it should show `en-US` instead of `en_US-lessac-high`.
