# Terminal Art Collection

Twenty ASCII-art agents, one folder. Rockets, black holes, and a few things
that should not exist in this universe.

## Quick start

```powershell
# see everything
.\show.ps1 -List

# a still
.\show.ps1 rockets

# animation (loops until Ctrl+C)
.\show.ps1 rocket-liftoff -Animate
.\show.ps1 blackhole-spin -Animate -Delay 90

# play a sequence once
.\show.ps1 rocket-launch -Animate -Once -Delay 400
```

## What's here

| File | What it is |
| --- | --- |
| `rockets.txt` | Gallery: minimal rocket, Aether launch complex, retro BBS liftoff, Saturn V, Helion Lance, rocket family |
| `blackholes.txt` | Gallery: minimal, classic disk, spaghettification, quasar, wormhole, nocturne, Kerr anatomy diagram |
| `rocket-liftoff.frames.txt` | 4-frame animated liftoff |
| `rocket-launch.frames.txt` | 3-frame launch sequence (T-10 / ignition / liftoff) |
| `blackhole-spin.frames.txt` | 4-frame rotating accretion disk |
| `blackhole-gargantua.frames.txt` | 2-frame gravitational lensing |
| `rocket-ansi.txt` | ANSI 256-color rocket |
| `blackhole-ansi.txt` | ANSI 256-color black hole |

The `\x1b[...]` markers in the ANSI files are literal on purpose: `show.ps1`
converts them to real escape codes at display time, so the files stay readable
in any editor.

Frames are auto-padded to a common size before animation, so slightly ragged
frames still play without the art jumping around.

## Ultra collection (`ultra/`)

Twenty much larger pieces (160–320 columns wide, up to 160 rows tall) from a
second fleet of agents. At a typical terminal font that is 2,000–3,000+ pixels
wide, so view them in a maximized window or scroll horizontally:

```powershell
.\show.ps1 ultra-blackhole-10-gargantua
.\show.ps1 ultra-rocket-06-saturnv
```

`show.ps1` searches subfolders, so `ultra-*` names work from the collection
root. The ultra set is stills only: the animated pieces live in the small set.

