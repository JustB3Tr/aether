# Meme Sound Pack — zip parts

`meme-sound-pack.zip` is 607 MB, which exceeds GitHub's 100 MB per-file limit,
so it's stored split into 95 MB parts.

Rejoin (it's a plain binary split — no archive volumes):

- macOS / Linux:
  `cat meme-sound-pack.zip.part-* > meme-sound-pack.zip`
- Windows (cmd):
  `copy /b meme-sound-pack.zip.part-00+meme-sound-pack.zip.part-01+meme-sound-pack.zip.part-02+meme-sound-pack.zip.part-03+meme-sound-pack.zip.part-04+meme-sound-pack.zip.part-05+meme-sound-pack.zip.part-06 meme-sound-pack.zip`

Expected size: 606,7xx,xxx bytes. Unzips to `meme-sound-pack/` with 4,924 mp3s,
`index.json`, and `README.md`.

Personal use only — see the README inside the zip for the legal note.
