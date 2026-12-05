# Anything2PNG

[Open Anything2PNG](https://louis2495.github.io/anything2png/). The home page opens the image editor. Pick **All tools** to open the file toolkit. Drop files on **Open files** to go to the matching workflow, or browse and search for a specific task.

## Use it

- **Images** — Open Convert images to export PNG, JPEG, WebP, ICO, BMP, PDF, or PowerPoint. Use Scan with camera to start a PDF from photos. Supported imports include browser-supported images, HEIC, and TIFF. Use the image editor for live-snapped cutouts, brush strokes, shapes, text, and markup erasing. Extend any side with white, transparent, or custom-colored space. Crop, rotate, flip, resize, or adjust brightness, contrast, and saturation. Preview the result and export it at the edited dimensions. Use Adjust outline to drag a misplaced edge into position. With snapping enabled, the edited section refits to nearby edges when you release. Use Ctrl+Z to undo and Ctrl+Y to redo.
- **PDF** — Open a PDF and choose a quick action, or expand **All PDF actions** for the full list. Apply several edits to the same PDF, then download it. Merge, split, reorder, rotate, crop, redact, compare, compress, flatten, and rebuild PDFs. Add text, page numbers, watermarks, and visible signatures. Fill interactive forms, set or remove a known password, extract text or images, scan images, run OCR, or present a PDF.
- **Media** — Open Convert video & audio to get formats for the selected file, export GIFs, extract audio, and read text aloud with your browser's voices.
- **Documents** — Convert document handles DOCX, TXT, HTML, Markdown, EPUB, XLSX, CSV, JSON, XML, and PPTX. Choose a file to see compatible output formats. Export PDFs to DOCX, XLSX, PPTX, HTML, EPUB, and TXT.
- **Archives** — Manage archives groups ZIP and TAR creation, archive conversion, and extraction, including RAR. Use Identify file type to check what a file contains.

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
