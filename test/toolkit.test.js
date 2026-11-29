import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findConversion } from '../public/catalog.js';

test('search distinguishes PDF-to-Word from Word-to-PDF', () => {
  assert.deepEqual(findConversion('PDF to Word'), { id: 'pdf-doc', format: 'docx' });
  assert.deepEqual(findConversion('Word to PDF'), { id: 'doc', format: 'pdf' });
});

test('search resolves image and archive format aliases', () => {
  assert.deepEqual(findConversion('HEIF to JPEG'), { id: 'image', format: 'jpg' });
  assert.deepEqual(findConversion('ZIP → TAR'), { id: 'archive-convert', format: 'tar' });
});
