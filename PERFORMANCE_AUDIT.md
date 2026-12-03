# Performance and Safety Audit

## Baseline complexity

- TXT recipient parsing: O(N).
- Deduplication: O(N) average time and O(U) memory using Set, where U is the number of unique recipients.
- Excel row processing: O(N) average after workbook parsing.
- Sending: O(N) network/browser operations, executed sequentially.
- Per-recipient loaded-chat history inspection: O(H) in the number of loaded messages in that chat.

There is no bubble sort in the recipient-loading path. End-to-end time is dominated by WhatsApp Web operations, media upload, acknowledgement polling and pauses, not recipient sorting.

## Changes in this branch

- Cache custom video payloads by resolved path for the duration of a run, avoiding repeated disk reads and base64 conversion when the same video is reused.
- Set conservative 8–13 second default inter-recipient pacing. A delay cannot guarantee protection from restrictions.
- Require an explicit --confirm-consent acknowledgement before sending. This is an operator assertion, not automated proof of opt-in.
- Keep sends sequential. No parallel fan-out, anti-detection behaviour, private API tricks or rate-limit evasion has been added.

## Run

```bash
npm install
node send.js --confirm-consent
```

For an unattended run, the explicit consent acknowledgement is still required:

```bash
node send.js --confirm-consent --yes
```

## Production recommendation

This project uses whatsapp-web.js and undocumented WhatsApp Web internals. They are not an official supported bulk-messaging interface. No delay value can guarantee an account will never be restricted. For business messaging at scale, migrate to the official WhatsApp Business Platform / Cloud API, obtain recipient opt-in, use approved templates where required, and honour current quality, throughput and messaging limits.

## Validation status

The changes were inspected but have not been executed in a live WhatsApp session. Test with an account and recipients that have explicitly opted in. Validate text, link previews, image/video attachments, duplicate handling, disconnect behaviour and acknowledgement reporting before any production use.
