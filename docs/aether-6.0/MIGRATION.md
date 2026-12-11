# Aether 6.0 data preservation and migration

Principle: nothing is deleted. 6.0 adds fields and copies data; it never rewrites or
removes legacy saves. Every migration is additive, idempotent and reversible by ignoring
the new fields.

## 1. Storage inventory

| Store | Location | Owner | 6.0 treatment |
| --- | --- | --- | --- |
| Profile saves | `userdata/<uuid>.json` (`version: 2`, `saves`) | Legacy anonymous profile | Read as-is; `schemaVersion: 3`, `saveMeta`, `accountId` added only on the next write |
| Local browser prefs | `localStorage`: `aether_settings`, `aether_v5_settings`, `aether_favorites`, `aether_recents`, `aether_focus_notes`, `aether_todos`, `aether_v5_timer`, `aether_v54_routes`, `aether_v5_profile_*`, arcade/tool keys | Device | Left in place; 6.0 reads old settings, favorites and recents once into `aether6_*` keys |
| Catalog cache | `sessionStorage: aether_catalog_v5` | Tab | Ignored; 6.0 fetches `/api/games` |
| Party name | `aether_v5_party_name` | Device | Preserved; Party is not in 6.0 navigation |
| Account data (new) | `userdata/accounts/<id>.json` | 6.0 account | New; contains no plaintext password or token |
| Sessions (new) | `userdata/system/sessions.json` | 6.0 | Hashed tokens only |
| Audit (new) | `userdata/system/audit.jsonl` | 6.0 | Redacted actor/action/time |
| Catalog overrides (new) | `userdata/system/catalog-overrides.json` | Admin | Overlay only; `data/games.json` is never mutated |
| Flags, reports, analytics (new) | `userdata/system/*.json` | Admin | Aggregate counters only |

## 2. Profile schema migration

Legacy document:

```json
{ "uuid": "...", "version": 2, "created": "...", "updated": "...", "saves": { "aether.arcade.snake": { "best": 12 } } }
```

6.0 document (fields added, `saves` byte-for-byte preserved):

```json
{ "uuid": "...", "version": 3, "schemaVersion": 3, "accountId": "...", "created": "...", "updated": "...",
  "saves": { "aether.arcade.snake": { "best": 12 } }, "saveMeta": { "aether.arcade.snake": { "updatedAt": 0, "clientId": "legacy-import" } } }
```

A 5.x reader ignores the added fields and still reads `saves`. A read never writes:
`test/profile.test.mjs` asserts the file is unchanged after `readProfile`.

## 3. Importing a legacy profile into an account

`POST /api/profile/import { recoveryKey, dryRun }`

1. Validate the UUID and read the legacy profile (no write).
2. Dry run returns save count, bytes, SHA-256 checksum and timestamps without touching disk.
3. On confirm, saves are copied into the account profile. A key that already exists in the
   account is kept (the account wins) and counted as skipped.
4. The source file is never modified or deleted.
5. `system/legacy-claims.json` records the claim, so a second account cannot import the same
   profile and a retry is idempotent (`alreadyImported: true`).

Covered by tests: dry run writes nothing, import copies, source is preserved, retry is
idempotent, and another account is rejected.

## 4. Sync conflict rule

Per save key, the newest client `updatedAt` wins. Equal timestamps keep the server value,
which makes retries idempotent. The rule is returned by the API and documented in the UI.
The client keeps unsent changes in a per-account journal (`aether6_pending_<account>`),
replays them when online, and only removes a journal entry after the server acknowledges
that exact timestamp.

## 5. Archived features and restoration

Originals, the Focus workspace, the tools shelf and the old eight-page shell live under
`archive/5.x/` (not served, not copied into the image). To restore one:

1. Copy the relevant folder back into `public/` (for example `archive/5.x/arcade` to
   `public/arcade`).
2. Re-register its routes in the 6.0 client or mount the archived shell separately.
3. Clear any catalog quarantine for the restored entries in the admin catalog panel (the
   overlay is stored in `userdata/system/catalog-overrides.json`). Entries that are no longer in
   `data/games.json` must be re-added to the catalog before the panel can manage them.
4. Run the archived test suite from the restored path: `node --test public/arcade/tests/*.test.mjs`.
   One test fails until the 5.x catalog is restored: `core.test.mjs` expects the 26 Aether
   Originals entries that 6.0 removed from `data/games.json` (39 of 40 pass on a clean restore).

The server API for saves is compatible, so arcade/tool saves continue to work.

## 6. No private-data migration

No real user records were copied anywhere during development. All drills use synthetic
fixtures. Migrating real user data to a hosted instance requires separate owner approval.
