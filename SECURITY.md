# Security Policy

## Supported Versions

Makkari AI is currently in active pre-1.0 development on the `main` branch. Security fixes are applied directly to `main`.

| Version / Branch | Supported |
| ---------------- | --------- |
| `main`           | Yes       |
| Older commits    | No        |

## Reporting a Vulnerability

If you discover a security vulnerability in Makkari AI, please **do not open a public GitHub issue**. Instead, report it privately so it can be assessed and patched before public disclosure:

1. **GitHub Security Advisories (Preferred)**: Open a private advisory via the **Security -> Advisories -> Report a vulnerability** tab on [Kanani-Shubham/Makkari-ai](https://github.com/Kanani-Shubham/Makkari-ai/security/advisories).
2. **What to Include**:
   - A clear description of the vulnerability and potential impact.
   - Steps to reproduce or a minimal proof-of-concept.
   - Affected files, API routes, or configuration settings.
   - Any suggested remediation if known.

### Response Timeline

- **Acknowledgment**: Within 72 hours of submission.
- **Triage & Assessment**: Within 7 days, including severity classification.
- **Patch & Disclosure**: Coordinated fix on `main` and credit to the reporter (if desired) once a release or patch commit is published.

## Security Architecture Highlights

Makkari AI is designed with defense-in-depth for self-hosted and cloud deployments:

- **BYOK Encryption (`lib/ai/encryption.ts`)**: User-supplied AI provider API keys are encrypted server-side using Web Crypto **AES-256-GCM** with PBKDF2 key derivation before storage in Supabase (`user_api_keys`). Plaintext keys are never stored in the database.
- **Database Row-Level Security (RLS)**: Supabase tables (`profiles`, `user_settings`, `user_api_keys`, `chats`, `messages`, `user_memories`, `artifacts`, `user_mcp_servers`) enforce per-user isolation via RLS policies in `supabase/migrations/`.
- **Sandboxed Artifact Execution**: Interactive HTML/CSS/JS artifacts are rendered in isolated sandboxed previews with strict Content Security Policy headers (`connect-src 'none'`) to prevent data exfiltration.
- **Untrusted Context Boundaries**: Persistent user memories and tool execution outputs are wrapped in explicit `<user_context>` and `<tool_result>` boundaries to mitigate prompt injection.
- **Capability Truth Layer**: Tools and MCP integrations are strictly validated at runtime against live connection status before being exposed to models.

## Deployment Security Checklist

Before deploying Makkari AI to production:

1. **Set a Strong `ENCRYPTION_SECRET`**: Never use a default or example secret. Generate a 32+ byte random secret (`openssl rand -base64 32`).
2. **Protect `SUPABASE_SERVICE_ROLE_KEY`**: Never prefix server-only secrets with `NEXT_PUBLIC_`.
3. **Keep Dependencies Updated**: Periodically run `npm audit` and review Next.js, Zod, and Supabase security advisories.
4. **Restrict Cron Endpoints**: Set a strong `CRON_SECRET` if exposing `/api/cron/post-chat`.
