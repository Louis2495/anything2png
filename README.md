# Anything2PNG

Anything2PNG is a browser-based image converter and cutout editor. PNG is the default export and preserves transparency. WebP preserves transparency too, and JPEG uses a white background.

## Run locally

Install Node.js 20 or newer and ImageMagick 7 (`magick` on your PATH) for extended image decoding. The project has no npm dependencies.

```sh
npm start
```

Open http://localhost:3000. The server also accepts `PORT`, `HOST`, and `MAGICK_BIN` environment overrides. Run `npm test` to check edge snapping.

## Edit an image

1. Open an image or drop it onto the canvas. Use the sample image to try the tools immediately.
2. Draw around a region and release to close the outline. Start with **Keep region** to create a transparent background, or **Remove region** to cut a hole in the original image. Subsequent keep regions add back pixels and remove regions subtract them, in drawing order.
3. **Edge snapping** pulls a stroke toward nearby, high-contrast boundaries. Turn it off for precise freehand edits or areas where it follows the wrong boundary.
4. Use **Preview** to see the actual transparency, then choose a download format. Exports use the input image dimensions.

Browser-supported images are decoded locally. For files the browser cannot open, the server attempts to decode supported raster formats such as TIFF, HEIC, and PSD. Extended support depends on the installed ImageMagick build. Some proprietary and raw formats are unsupported. Animated and multi-page inputs export a single still image. Files are limited to 25 MB and 40 megapixels, with a maximum of 8,192 pixels per side.
