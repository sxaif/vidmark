# Investigation Policy — Privacy & Scope

Applies to this and all future HoverNotes investigations. Standing rules, in force from 2026-12-17.

## Scope

- Investigate **only** publicly accessible website content (anonymous HTTP/CDP observation of public pages).
- No authentication, no account creation, no paywall or access-control bypass.
- No inspection or decompilation of browser-extension internals.
- No modification of the target site or its state.

## Personal data

- Never read, reproduce, store, or transmit personal email addresses, names of private individuals, or other PII.
- Do not inspect autofill, saved credentials, password managers, cookies, or storage values.
- Do not interact with authentication fields (no typing, focusing, or submitting login forms).
- Redact any sensitive value that appears incidentally; reference it only as `[redacted]` with a note that it existed.
- Screenshots must be reviewed for PII before being retained; crop or redact where needed.

## Evidence handling

- Retain only page structure, copy, asset URLs, and route inventories.
- Publicly displayed marketing figures are recorded as "displayed claims", not verified facts.
- Separate Confirmed / Inferences / Unknown in every report.

## Record of prior handling

- A pre-populated email address was observed once in the `/sign-in` email field during the 2026-12-17 capture. It was not recorded in any deliverable, not used, and is referenced in `02-page-inventory.md` only as a redaction note.
- `05-screenshots/02-sign-in-redirect.png` was re-checked: the field is empty and no PII is visible.
- The temporary Chrome profile created for CDP (`%TEMP%\opencode\hovernotes-chrome`) may contain saved browser data and is treated as out of scope; it should be purged when the browser session is no longer needed.
