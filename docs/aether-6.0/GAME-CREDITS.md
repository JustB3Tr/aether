# Game mirror — credits and licensing

The directories beside this file are **local copies** of third-party browser games.
Aether stores and serves the files; it does not own the games.

## Attribution

Every game keeps its origin on disk. Each `<game>/manifest.json` records the exact
`entryUrl`, `source`, `sourceUrl` and the URL each file was fetched from, so provenance
is recoverable per file. Obligations to individual authors and publishers stay with
them; the mirror is a convenience copy, not a transfer of rights.

Aether's own contribution — the crawl, the local serving path, the catalog entries,
the artwork handling and the player — is part of Aether and is covered by Aether's
own license.

## Where the copies came from

| Source | Role | Catalog host |
| --- | --- | --- |
| `selenite.cc` | mirror | https://selenite.cc |
| `truffled.lol` | mirror | https://truffled.lol |
| `gn-math` (`raw.githubusercontent.com/gn-math`) | mirror | https://github.com/gn-math |
| `duckmath.global.ssl.fastly.net` | portal mirror | https://duckmath.global.ssl.fastly.net |
| `calcsolver.net` (Code Mode) | portal mirror | https://calcsolver.net |
| `gointospace.app` | aggregator over selenite/truffled/velara/gn-math | https://gointospace.app |

`velara.cc` was dropped as a source: the host serves in short bursts and then refuses
connections for long stretches. The 53 games already mirrored from it are kept (a copy
no longer needs the host); the remaining entries were removed rather than left dangling.

Portals such as Poki, CrazyGames, Coolmath, Armor Games, itch.io and the individual
developer sites are **not** mirrored: those entries still launch through the Aether
proxy against the publisher's own page. See `data/games.json`.

## What a copy is not

- Not redistributable-by-Aether-licensed. Re-hosting elsewhere should credit the
  original authors, not Aether.
- Not guaranteed current. Upstream may update or remove a game after a copy was taken.
- Not complete for every title: engine payloads can be behind a login, an ad server or
  a domain that refused the crawl. Partial copies are recorded in each manifest's
  `failures`.

## Takedown

An author or publisher who wants a copy removed only needs to say so. Delete the
entry's directory here and the id from `data/games.json`; the catalog falls back to
the proxied launch because the mirror is what marks a title local.

## Reproducing the mirror

```bash
node tools/import-portals.mjs                       # refresh upstream entry lists
node tools/merge-catalog.mjs <entry files>          # add them to the catalog
node tools/mirror-games.mjs --concurrency=10        # pull the files (resumable)
node tools/fix-mirror-paths.mjs                      # repair out-of-root references
```

`tools/mirror-games.mjs` sets a per-file and per-game size ceiling and records every
failure rather than aborting the run.
