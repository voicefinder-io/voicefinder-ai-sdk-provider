<!-- Draft for the PR to vercel/ai. Not sent. -->

Files to add/change in vercel/ai:

1. `content/providers/05-community-providers/60-voicefinder.mdx` <- `docs-pr/voicefinder.mdx`
   (59 is the highest number in use on 2026-12-18; check again before opening the PR.)
2. `content/docs/02-foundations/02-providers-and-models.mdx`, community list, add at the end:

   - [Voicefinder Provider](/providers/community-providers/voicefinder) (`@voicefinder/ai-sdk-provider`)

Title: `docs: add Voicefinder community provider`

## Background

Voicefinder provides realistic text to speech (Voyager 1 model, 800+ voices in 55+ languages) with an AI SDK community provider that implements `SpeechModelV4`.

## Summary

Adds a community provider documentation page for Voicefinder at `content/providers/05-community-providers/60-voicefinder.mdx` and lists it in the providers overview.

- **Package**: [@voicefinder/ai-sdk-provider](https://www.npmjs.com/package/@voicefinder/ai-sdk-provider)
- **Repository**: [voicefinder-io/voicefinder-ai-sdk-provider](https://github.com/voicefinder-io/voicefinder-ai-sdk-provider)
- **AI SDK version**: AI SDK 7 / Provider V4 (`SpeechModelV4`)
- **Node.js**: >= 22

## Checklist

- [ ] Code published on GitHub
- [ ] Package published to npm (with provenance)
- [ ] Examples verified against the live API with the published package
