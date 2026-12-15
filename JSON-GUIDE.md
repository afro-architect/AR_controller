# JSON crash course for this project

JSON is a plain text list of facts. This project keeps every label, explanation, and audio file name in one JSON file, `src/annotations.json`, so you can change the content without touching the code.

## The four building blocks

| Piece | Looks like | Think of it as |
|---|---|---|
| Object | `{ ... }` | A recipe card with labeled lines |
| Array | `[ ... ]` | A list, in order |
| Key and value | `"title": "Crossfader"` | A label and what goes on it |
| Text | `"in quotes"` | Words; numbers have no quotes |

## One part, line by line

```json
{
  "id": "crossfader",
  "title": "Crossfader",
  "positions": [[-10.72, 1.2, 15.0]],
  "text": "Slide left or right to blend between the two decks.",
  "audio": "assets/audio/crossfader.mp3",
  "transcript": "The crossfader is the sideways slider closest to you..."
}
```

- `id`: a short unique name with no spaces. Keep it the same as the audio file name.
- `title`: what shows on hover and at the top of the panel.
- `positions`: where the marker sits on the model, as `[x, height, depth]`. A control with four copies has four sets, such as `[[..], [..], [..], [..]]`. Use the `?pick` tool instead of typing these.
- `text`: the short line under the title.
- `audio`: the path to the MP3, starting from the main folder of the repo.
- `transcript`: the words spoken in the audio, shown when someone clicks ">> Transcript" in the callout. It is also read aloud by the browser if the MP3 is missing.

## Adding audio

1. Record the explanation and export it as an MP3.
2. Name it exactly like the `id`, for example `crossfader.mp3`.
3. Put it in the `assets/audio/` folder.
4. That's it. The `audio` line already points there. If you use a different file name, change the `audio` line to match.

Capital letters and spaces matter. `Crossfader.mp3` and `crossfader.mp3` are different files on GitHub Pages.

## The rules that break it

1. Every line in an object ends with a comma, except the last one.
2. Use straight quotes `"`, not curly quotes. Word processors swap them, so edit in a code editor or on GitHub directly.
3. Every `{` needs a closing `}`, and every `[` needs a closing `]`.
4. A quote inside text needs a backslash: `\"`. It is easier to use an apostrophe.
5. No comments are allowed in JSON.

If the page shows nothing after an edit, paste the file into [jsonlint.com](https://jsonlint.com) to find the broken line.

## Adding a new part

Copy a whole `{ ... }` block, paste it right after another block's closing `}` with a comma between them, and change the `id`, `title`, `positions`, `text`, `audio`, and `transcript`. The numbered marker and the "All parts" list update on their own.

## Adding example sounds ("Hear the effect")

Some parts have an optional `examples` list. Each item becomes a small play button in the callout, so a learner can hear what the control does.

```json
"examples": [
  {
    "label": "Bass cut",
    "audio": "assets/audio/examples/bass-cut.mp3",
    "caption": "The kick and bassline drop out and the sound gets thin."
  },
  {
    "label": "Bass boost",
    "audio": "assets/audio/examples/bass-boost.mp3",
    "caption": "The kick and bassline get bigger and heavier."
  }
]
```

- `examples` is a list `[ ... ]` of cards `{ ... }`, with a comma between cards (but not after the last one).
- `label` is the button text. `caption` shows under the buttons while the sound plays.
- `audio` is the MP3 path. Put the file in `assets/audio/examples/`.
- **A button only appears if its MP3 exists.** You can leave the list in the JSON and add sounds one at a time. Nothing broken shows on the live page.
- Left and right decks share the same example files, so record each sound once. `RECORDING-LIST.md` lists every file to record.
- To add an example to a part that has none, add an `"examples": [ ... ]` line to that part, after `"transcript"`, with a comma after the transcript line.

## Label colors (purple headings and white controls)

Add `"labelTone": "heading"` to a part to make its floating label purple, like a section heading. Parts without it get white labels, like the individual control names.

Optional: add `"labelScale": 0.8` to a part to make its label smaller (or 1.3 for larger).

## Waveform, beats, bars, BPM and key

An example can show a scrolling waveform like Serato or rekordbox. Add these fields to an entry in `examples`:

```json
{
  "label": "4 beat loop",
  "audio": "assets/audio/examples/loop-4-beat.mp3",
  "caption": "The shaded area repeats the same 4 beats.",
  "bpm": 108,
  "key": "8A",
  "firstBeat": 0,
  "beatsPerBar": 4,
  "marks": [
    { "beat": 16, "type": "loop-in",  "label": "Loop in" },
    { "beat": 32, "type": "loop-out", "label": "Loop out" }
  ],
  "credit": "Original demo loop made for this project",
  "license": "CC0"
}
```

- `bpm` turns the waveform on for that example. Leave it out and the example has no waveform.
- `key` is the Camelot code (1A to 12B). The page shows the musical key and which keys blend with it.
- `firstBeat` is the second where beat 1 lands. Change it if the grid sits a little early or late.
- `marks` use a beat number, counting from 0 at the first beat. Types: `loop-in`, `loop-out` (shaded between them), `jump` (orange), `cue` (green).
- `credit` and `license` appear under the example. Fill them in for every track.
- The learner can switch Beats, Bars, BPM and Key on and off. Preview in the page with `?wave&t=14` (opens the waveform at 14 seconds).
