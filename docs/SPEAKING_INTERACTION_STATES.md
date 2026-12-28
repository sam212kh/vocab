# Speaking Interaction States

The review and speaking pages expose these states explicitly:

| State | Trigger | Learner-facing behavior |
| --- | --- | --- |
| Ready | Word is revealed, no attempt yet | Microphone action and instruction; no error is shown |
| Listening | Recognition promise is active | Active microphone treatment and listening status |
| Processing | Recognition has returned and validation is running | Existing recognition flow remains synchronous; result follows immediately |
| Recognized | Transcript exists | Transcript is shown as the actual recognized text |
| Correct | Pronunciation score passes | Positive feedback, score, meanings, audio, and continue actions |
| Incorrect | Transcript does not pass | Neutral/amber feedback, score, retry, and difficult actions |
| No speech | Attempt completed without transcript and an error exists | “No speech was detected”; no empty transcript is presented as an answer |
| Unsupported | Browser lacks recognition | Disabled microphone action and recovery-neutral explanation |

No audio-level animation is simulated. The interface only shows the listening state while the existing recognition service is active.
