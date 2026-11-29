# Anything2PNG

[Open Anything2PNG](https://louis2495.github.io/anything2png/). The home page opens the PNG editor. Pick **All tools** to open the file toolkit.

## Use it

- **Images** — Convert browser-supported images, HEIC, and TIFF to PNG, JPEG, WebP, ICO, or BMP. Use the image editor for live-snapped cutouts, brush strokes, shapes, text, and markup erasing. Extend any side with white, transparent, or custom-colored space. Crop, rotate, flip, resize, or adjust brightness, contrast, and saturation. Preview the result and export it at the edited dimensions. Use Ctrl+Z to undo and Ctrl+Y to redo.
- **PDF** — Open Edit PDF and select an action. Apply several edits to the same PDF, then download it. Merge, split, reorder, rotate, crop, redact, compare, compress, flatten, and rebuild PDFs. Add text, page numbers, watermarks, and visible signatures. Fill interactive forms, set or remove a known password, extract text or images, scan images, run OCR, or present a PDF.
- **Media** — Convert between common video and audio formats, export GIFs, extract audio, and read text aloud with your browser's voices.
- **Documents** — Convert DOCX, TXT, HTML, Markdown, EPUB, XLSX, CSV, JSON, XML, and PPTX. Export PDFs to DOCX, XLSX, PPTX, HTML, EPUB, and TXT.
- **Archives** — Create ZIP or TAR archives, extract common archives including RAR, convert archives, and identify file types from their contents.

The Pages app processes files in the browser. Media conversion and OCR download engine data or language packs from jsDelivr. Speech playback uses the voices your device or browser provides. Converting documents can simplify layouts, and some PDF operations rasterize pages. OCR supports English, Spanish, French, and German. PDF watermark removal handles toolkit watermarks and PDF watermark annotations. It cannot reliably separate marks embedded in page artwork. Signatures are visual. Audio transcription, legacy Office formats, and some proprietary image formats are unsupported.

## GitHub Pages

In **Settings → Pages**, choose **Deploy from a branch**, then **main** and **/ (root)**. The root `index.html` is served as the site. The checked-in browser bundles and relative paths let the site run directly from a project URL such as `/anything2png/`.

## Develop

Requires Node.js 20 or later. ImageMagick 7 is optional for local raster formats beyond the browser decoder.

```sh
npm ci
npm run build
npm test
npm start
```

Open http://localhost:3000. `PORT`, `HOST`, and `MAGICK_BIN` are optional. The build generates `public/vendor/`; commit updated bundles alongside changes to their source so GitHub Pages can serve them without running a build. Runtime licenses are in `public/vendor/licenses/`. Third-party sources include [heic-to and libheif](https://github.com/hoppergee/heic-to/tree/v1.6.7), [PDF.js](https://github.com/mozilla/pdf.js), [Tesseract.js](https://github.com/naptha/tesseract.js), [libarchive.js](https://github.com/nika-begiashvili/libarchivejs), and [qpdf-wasm](https://github.com/jspawn/qpdf-wasm).
