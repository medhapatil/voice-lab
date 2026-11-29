# Llama

Mobile-first assistive speech recognition **research prototype**.

## Safety and scope
Llama supports multiple local speaker profiles, each with up to 20 labeled audio examples. Existing v2 recordings are imported into the initial profile on first visit. A new recording may be submitted with those examples to an OpenAI audio model to test whether few-shot context helps speech intelligibility. **No model is trained or fine-tuned. Results can be wrong. Always review text before speaking it aloud.**

**Privacy:** recordings are kept on the device in IndexedDB; pressing Translate sends selected examples and the new recording to OpenAI. The server uses `store: false` and does not deliberately log audio. This is not a medical device. Obtain the speaker's informed consent. Never commit recordings or API keys.

## Local setup

1. `npm install`
2. Copy `.env.example` to `.env.local`.
3. Set `OPENAI_API_KEY`. `OPENAI_AUDIO_MODEL` is optional.
4. `npm run dev`, then open http://localhost:3000

## Deploy
Import this repository into Vercel and add `OPENAI_API_KEY` (and optionally `OPENAI_AUDIO_MODEL`) in Vercel's project settings. Only invite trusted testers. Mobile microphone capture needs HTTPS (Vercel provides it). Add to Home Screen from Safari/Chrome.

## Important limitations
- **API integration is untested with the speaker's real recordings.** The integration uses the current Chat Completions audio input shape and `gpt-audio-1.5`. If the API rejects text-only output, inspect and update the model options.
- **Caching is best-effort, not guaranteed.** Reference items are always sent in a stable order ahead of fresh audio; inspect returned cached-token counts. Stored local examples are **not** the same as OpenAI's prompt cache.
- Vercel's request limits can prevent submission of 20 long WAV recordings. The app enforces a payload size limit and recommends brief clips; it never silently drops reference audio.
- This MVP is *push-to-talk*, not a low-latency phone-call assistant.
- The local session-only request count is not a real billing hard cap. Protect the access code, restrict sharing and monitor API usage on OpenAI's dashboard.
- Each profile stays on this browser only, and profiles do not offer authentication or isolation between people using the same device. Browser storage can be cleared by the OS. Recordings do not sync between devices. Private browsing may not persist.
- The original GitHub repository was publicly visible when development began; make it private in GitHub settings. **Never commit recordings.**

## Verify
Run `npm run typecheck` and `npm run build`. Test audio recording on iOS Safari and Android Chrome, then compare baseline vs personalized outputs on unseen utterances. Inspect cached input tokens in the results instead of assuming savings.
