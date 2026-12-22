# Security — android-retrofit

- /links is a read-only route under the existing token, Host and Origin guard; ids are validated by zod (max 64 chars) and only filter existing data.
- Retrofit URLs pass through the existing secret redaction in FactsBuilder.httpCall.
- No new writes to user repositories.
