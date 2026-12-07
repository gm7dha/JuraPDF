# JuraPDF's font pack

Free fonts from Google Fonts (https://github.com/google/fonts), each under the SIL Open Font License 1.1 (the
`OFL.txt` beside it). They're used for words, watermarks, headers and typed signatures, and carried inside PDFs
(cut down to the letters used), which the licence allows.

Lato, Atkinson Hyperlegible, Comic Neue, Crimson Text, Courier Prime, Kalam, Indie Flower, Great Vibes,
Sacramento, Alex Brush, Pacifico, Bebas Neue, Anton, Archivo Black, Abril Fatface, Lobster.

To add one: put its static `.ttf` files and `OFL.txt` in a folder here, then add it to `PACK` in
`src/model/fontPack.ts` (with its hhea ascent and descent; `tests/fontPack.test.ts` checks them).
