# Telegram groups and scheduled messaging — technical design

## Scope
This foundation adds group management, opted-in private contacts, reusable templates, campaign scheduling, delivery idempotency, and audit history. It does not yet change either bot's runtime behavior.

## Data model
- `telegram_groups`: Telegram group/supergroup identity and active membership.
- `telegram_group_settings`: per-group welcome and announcement switches/text.
- `telegram_contacts`: people who have opened the Member Bot in private chat.
- `telegram_contact_consents`: explicit, revocable MARKETING consent. Private campaign recipients must have a current consent row (`revoked_at IS NULL`) and must not be blocked.
- `message_templates`: reusable message bodies.
- `message_campaigns`: campaign content, active date window, time, timezone, schedule mode and lifecycle.
- `message_campaign_fixed_dates`: selected dates for FIXED_DATES campaigns.
- `message_campaign_recipients`: recipient snapshot for one campaign; GROUP or PRIVATE, never both.
- `message_campaign_schedules`: one row per exact send occurrence.
- `message_delivery_logs`: one row per schedule/recipient pair, protected by a unique key.
- `message_campaign_audit_logs`: Admin actions and campaign changes.

## Scheduling rules
All user-facing campaign times default to `Asia/Ho_Chi_Minh`; store `scheduled_at` as a timezone-normalized MySQL DATETIME value (UTC recommended for runtime comparisons) and convert to/from the campaign timezone at the service boundary. Never rely on the database server's local timezone.

- INTERVAL: generate dates from `start_date` through `end_date` inclusive, stepping by `interval_days`, at `send_time`.
- FIXED_DATES: every selected date must be within the inclusive start/end range; create one occurrence per selected date at `send_time`.
- Generate occurrence rows once when a campaign is activated; unique `(campaign_id, scheduled_at)` prevents duplicates.
- **Missed-run policy: SKIP.** Scheduler polling runs frequently. A PENDING occurrence is eligible only from `scheduled_at` through `scheduled_at + 60 seconds`. After that deadline, atomically mark it `MISSED`, set `missed_at` and `missed_reason`, and never create or send a catch-up occurrence. This applies after downtime/restart too. Later scheduled occurrences remain eligible.
- A run claimed within the 60-second grace window may finish delivery after the window; the deadline governs claiming, not aborting a send already in progress.
- Do not mark a campaign failed merely because one occurrence is MISSED. Complete the campaign when no future PENDING/PROCESSING occurrences remain.
- Pause/cancel must atomically prevent claiming new occurrences; already SENT deliveries remain unchanged.

## Worker and delivery safety
- Use database transactions and row locks (or conditional state updates) to claim due occurrences. Only one worker may change PENDING to PROCESSING.
- Create delivery rows with INSERT IGNORE / unique-key handling before sending.
- Use bounded retries for transient Telegram/network failures and honor Telegram `retry_after` for rate limits. Do not retry permanent failures such as bot blocked by recipient or bot removed from group; record them.
- Telegram sendMessage does not provide an idempotency key. A process crash after Telegram accepts a message but before the database records SENT can cause an ambiguous delivery. Keep this limitation explicit; do not claim exactly-once delivery. Use SENDING state, attempt metadata, and conservative recovery/manual review for ambiguous sends.
- Never send private marketing messages unless the user has explicitly consented and has not revoked consent. Provide /stop (revoke) and a clear opt-in action in private chat.
- Never expose member account, login, favorites, or other private data in groups. Group handlers must be isolated from the existing Member authorization/command flow.
- Admin Bot remains private-chat-only and whitelist/PIN protected. Campaign actions must pass the existing Admin authorization middleware.

## Migration
Apply `database/migrations/006_telegram_campaign_foundation.sql` to the existing database once, after backing up the database. The migration is additive and does not modify existing catalogue/authentication tables. Keep `database/schema.sql` synchronized for fresh installations.

## Acceptance checks for this phase
1. Migration runs on the project's supported MySQL/MariaDB versions.
2. Existing catalogue, inventory, Member and Admin data remain unchanged.
3. Foreign keys, uniqueness and CHECK constraints reject invalid campaign recipients/schedules.
4. INTERVAL and FIXED_DATES occurrence generation produce the expected dates.
5. A pending occurrence >60 seconds late becomes MISSED and is not sent after restart.
6. A later occurrence in the same campaign remains eligible.
7. Duplicate scheduler workers cannot claim the same occurrence.
8. Private recipient selection excludes contacts without active consent or with blocked status.


## Runtime commands (implementation branch)
Member Bot private chat:
- `/consent`: explicitly opt in to MARKETING campaign messages.
- `/stop`: revoke active MARKETING consent. Delivery rechecks consent immediately before each private send.

Admin Bot (private chat, existing whitelist and PIN session required):
- `/campaigns`: list recent campaigns.
- `/campaign_create name|start|end|HH:mm|INTERVAL|days|message`
- `/campaign_create name|start|end|HH:mm|FIXED_DATES|date1,date2|message`
- `/campaign_activate id|group_ids|private_0_or_1`
- `/campaign_pause id`, `/campaign_resume id`, `/campaign_cancel id`

The scheduler polls every five seconds. It claims only occurrences in the 60-second window, marks older PENDING occurrences MISSED, and never creates catch-up occurrences. It retries only selected transient transport/rate-limit failures up to three attempts. A process interrupted while Telegram send outcome is unknown is marked FAILED without automatic resend, because Telegram sendMessage has no idempotency key.

## Operational limitations before production rollout
- A campaign's recipient set is snapshotted at activation. Private MARKETING consent is checked again at actual delivery, so revocation takes effect even after activation.
- Group welcome currently uses a default per-group setting; a separate Admin UI for changing each group's welcome text/toggle is not yet included.
- Admin campaign management currently uses text commands, not a visual wizard.
- Telegram may accept a message while the process loses the response; the system avoids automatic resend in this ambiguous case, but cannot guarantee exactly-once delivery.
- Verify the bot is an administrator/member in each target group with permission to send messages.
