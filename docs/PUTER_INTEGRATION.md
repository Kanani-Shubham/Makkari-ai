# Makkari AI — Puter.js Image Generation Integration

## Overview

Makkari AI integrates **Puter.js** as a first-class, client-side image generation provider. Puter operates on a **User-Pays model**, enabling users to authenticate with their own Puter accounts and use their personal AI allowances without requiring Makkari to maintain developer API keys or billing balances.

---

## Key Principles & Architecture

### 1. User-Pays Architecture (Zero Developer Keys)
- **No Server API Keys**: Puter does not use a developer `PUTER_API_KEY` or backend secret.
- **Client-Side Authentication**: Generations execute directly in the browser under the user's active Puter session via `@heyputer/puter.js`.
- **Allowance Attribution**: All AI compute credits and rate limits belong to the user's Puter account.

### 2. Client / Server Boundary
```
Browser / Client (Makkari Chat UI)
  │
  ├──► Check Puter Auth (puter.auth.isSignedIn)
  │      └── If not signed in: Interactive Puter modal / sign-in (puter.auth.signIn)
  │
  ├──► Invoke Puter txt2img: puter.ai.txt2img(prompt, options)
  │      └── Returns HTMLImageElement (data URL / base64)
  │
  ├──► Image Normalization (ImageNormalizer.normalizeUrlOrData)
  │
  ├──► Image Storage & Persistence (ImageStorageService.storeGeneratedImages)
  │      └── Persists to Supabase Storage bucket 'chat-attachments'
  │
  └──► Chat Message Persistence (Supabase messages table & useChatStore)
```

Server-side streaming routes (`/api/chat/stream`) remain intact and dedicated to server-backed providers (OpenRouter, Google Gemini, Ollama, Groq, Anthropic), while Puter executes cleanly on the client side.

---

## Supported Puter Image Models

| Model ID | Display Name | Quality Support | Aspect Ratio Support | Image-to-Image / Editing | Badge |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `google/gemini-2.5-flash-image` | Nano Banana | `1K`, `2K` | `{ w, h }` | ✅ Yes | `Fast & Versatile` |
| `google/gemini-3.1-flash-image-preview` | Gemini 3.1 Flash Image | `1K`, `2K`, `4K` | `{ w, h }` | ✅ Yes | `Next Gen` |
| `google/gemini-3-pro-image-preview` | Gemini 3 Pro Image | `1K`, `2K`, `4K` | `{ w, h }` | ✅ Yes | `Ultra High Res` |
| `openai/gpt-image-2` | GPT Image 2 | `low`, `medium`, `high`, `auto` | `{ w, h }` | ✅ Yes | `OpenAI Image` |
| `openai/gpt-image-1.5` | GPT Image 1.5 | `low`, `medium`, `high`, `auto` | `{ w, h }` | ✅ Yes | `OpenAI Image` |
| `openai/gpt-image-1-mini` | GPT Image 1 Mini | `low`, `medium`, `high`, `auto` | `{ w, h }` | ✅ Yes | `Lightweight` |
| `x-ai/grok-imagine-image` | Grok Imagine | Provider Default | Provider Default | ✅ Yes (up to 3) | `Creative AI` |
| `x-ai/grok-imagine-image-quality` | Grok Imagine HQ | Provider Default | Provider Default | ✅ Yes (up to 3) | `Creative HQ` |
| `qwen/qwen-image-2.0` | Qwen Image 2.0 | `1K`, `2K` | `{ w, h }` | ✅ Yes | `Multimodal` |
| `qwen/qwen-image-2.0-pro` | Qwen Image 2.0 Pro | `1K`, `2K`, `4K` | `{ w, h }` | ✅ Yes | `Pro Quality` |
| `google/imagen-4.0-fast` | Imagen 4 Fast | `1K`, `2K` | `{ w, h }` | ❌ No | `Photoreal` |
| `google/imagen-4.0` | Imagen 4 | `1K`, `2K`, `4K` | `{ w, h }` | ❌ No | `Studio Quality` |
| `google/imagen-4.0-ultra` | Imagen 4 Ultra | `1K`, `2K`, `4K` | `{ w, h }` | ❌ No | `Ultra HD` |
| `black-forest-labs/flux-2-pro` | FLUX.2 Pro | Diffusion Default | `{ w, h }` | ❌ No | `Cinematic Art` |
| `bytedance-seed/seedream-4.0` | Seedream 4.0 | Diffusion Default | `{ w, h }` | ❌ No | `Artistic Style` |

---

## Error Handling & Classification

| Error Code | Trigger Condition | User Message | Action Button |
| :--- | :--- | :--- | :--- |
| `AUTH_REQUIRED` | User not authenticated with Puter | *"Connect Puter to continue. Puter requires your Puter account to use its AI services."* | `[Connect Puter]` |
| `USER_QUOTA_EXHAUSTED` | User's Puter AI allowance exhausted | *"Puter usage limit reached. Your Puter account has used its available AI allowance."* | `[Manage Puter account]` |
| `RATE_LIMITED` | Temporary concurrency / rate limit | *"Puter is temporarily rate limited. Please wait a moment and try again."* | `[Retry]` |
| `MODEL_UNAVAILABLE` | Specific model down on Puter | *"This Puter image model is temporarily unavailable. Please choose another model."* | `[Switch model]` |
| `SAFETY_REJECTED` | Prompt blocked by moderation | *"This image generation request was blocked by Puter safety filters."* | `[Switch model]` |
| `NETWORK_ERROR` | Connection failure | *"Unable to connect to Puter. Please check your internet connection."* | `[Retry]` |

---

## Security & Safety Guarantees

1. **No Token Logging**: Session tokens and credentials are never logged to console or persisted in storage.
2. **No Data URL Dumps**: Large base64 image strings are not dumped into development stdout.
3. **Turn Isolation**: Turn controllers (`AbortSignal`) ensure cancelled generations or fast refreshes discard obsolete image responses without polluting subsequent chat turns.
4. **Duplicate Protection**: Component state machine locks prevent double-dispatch in React Strict Mode.
