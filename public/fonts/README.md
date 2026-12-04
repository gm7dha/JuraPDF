# Fonts JuraPDF carries

Free look-alikes of common fonts, for words added to or changed on a page (see `src/model/lookAlikes.ts`). Each is
fetched the first time it's used.

| Files | Looks like | Licence | From |
| --- | --- | --- | --- |
| LiberationSans-*.ttf | Arial, Helvetica | SIL OFL 1.1 (LICENSE-Liberation.txt) | Liberation Fonts 2.1.5 |
| LiberationSerif-*.ttf | Times New Roman | SIL OFL 1.1 (LICENSE-Liberation.txt) | Liberation Fonts 2.1.5 |
| LiberationMono-*.ttf | Courier New | SIL OFL 1.1 (LICENSE-Liberation.txt) | Liberation Fonts 2.1.5 |
| Carlito-*.ttf | Calibri | SIL OFL 1.1 (OFL-Carlito.txt) | google/fonts, ofl/carlito (1.104) |
| Caladea-*.ttf | Cambria | SIL OFL 1.1 (OFL-Caladea.txt) | google/fonts, ofl/caladea (1.001) |
| Selawik-*.ttf | Segoe UI | SIL OFL 1.1 (OFL-Selawik.txt) | Microsoft Selawik 1.01 |

The Carlito files were opened and saved again with fontTools (`glyf.padding = 4`, nothing else changed) so each
letter's drawing is an even number of bytes long: pdf-lib's subsetter garbles letters otherwise.
