# DIY DJ Controller Explorer

An interactive 3D model of a DIY DJ controller. Hover a dot to see its name and click it to hear it to see what each part does, and press play to hear a longer explanation. Works in desktop and phone browsers, and in WebXR on VR headsets and Android Chrome (AR).

Built with [three.js](https://threejs.org/). No build step and no backend.

## Files

| File | What it does |
|---|---|
| `index.html` | Page layout |
| `src/main.js` | Loads the model, places markers, handles hover/tap, audio, and VR/AR |
| `src/style.css` | Styling |
| `src/annotations.json` | **All the content**: titles, short text, audio file, transcript, and 3D position for each part |
| `assets/controller.obj` | The 3D model (exported from Rhino) |
| `assets/audio/` | Put one MP3 per part here, named to match `annotations.json` |

## Publish on GitHub Pages

1. Delete the old 8th Wall files from the repo and add these.
2. Commit and push.
3. On GitHub: **Settings → Pages → Source: Deploy from a branch → `main` / root → Save**.
4. Your site appears at `https://<username>.github.io/<repo-name>/` after a minute or two.

## Labels

Each part has a floating text label (set by `label` and `labelOffset` in `annotations.json`). Labels appear when you hover a dot. The "Labels" button pins them all on. The text uses the Nunito font from Google Fonts.

## Placing the markers

Positions come from your reference images and the model's top view, so a few are best guesses (loop in/out/reverse, quantize, slip, and the stems). To fix any of them:

1. Open the site with `?pick` at the end of the URL.
2. Choose a part and a point from the two menus, click the spot on the model, then press **Set position**. The marker moves right away.
3. Press **Copy JSON**, then paste over `src/annotations.json`.

Parts with several positions (channel faders, EQ knobs, filter, stems) show one numbered marker and small dots for the rest. All of them open the same explanation.

## Adding audio

Save each explanation as an MP3 in `assets/audio/` using the file name in `annotations.json` (for example `jog-left.mp3`). Until a file exists, the page reads the transcript aloud with the browser's built-in voice, so it never breaks.

## Example sounds

Parts can have an `examples` list of "Hear the effect" buttons. See `JSON-GUIDE.md` and `RECORDING-LIST.md`.

## Learn JSON

New to JSON? Read `JSON-GUIDE.md`.

## Adding a part

Copy one block in `src/annotations.json`, give it a new `id`, `title`, `text`, `audio`, `transcript`, and a `positions` list. No code changes needed.

## Materials

The included `assets/controller.mtl` colors the wood, marble, and plastic parts. Edit the `Kd` numbers (red, green, blue from 0 to 1) to change a color.

## Testing locally

Browsers block loading files from `file://`, so run a tiny server from the folder:

```
python3 -m http.server 8000
```

Then open `http://localhost:8000`. VR/AR needs HTTPS, so test those on the GitHub Pages URL.

## Notes

- iPhone Safari doesn't support WebXR, so iPhone users get the regular 3D view (which works fine with taps).
- Audio only starts after a tap or click, because browsers block autoplay.
- The model is ~9.6 MB. For faster loading on phones, you can later convert it to a compressed `.glb`.

## Waveform display
Examples with a `bpm` field show a Waveform button in the callout. It draws a scrolling waveform from the MP3 with toggles for Beats, Bars, BPM and Camelot key, plus markers for loops and beat jumps. See JSON-GUIDE.md. 29 demo clips and one diagram video are included; credits are in CREDITS.md. Waveforms need the page served over http(s), such as GitHub Pages, not opened as a local file.

## Browser voice (off by default)
If a narration MP3 is missing, the page used to read the transcript in the browser's built-in robot voice. That is now off, so it can never talk over your recorded voice. To bring it back for testing, add `"speechFallback": true` at the top level of `src/annotations.json`.

## Beatmatching and wordplay

Two new examples use a two-deck waveform: "Beatmatch two songs" (tempo slider, jog wheel) and "Wordplay with two vocals" (crossfader, stems). See JSON-GUIDE.md. Regenerate with `python3 tools/make-examples.py`.
