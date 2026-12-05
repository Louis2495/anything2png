import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findConversion, groupedExecution, groupedOptions, routeFiles, toolkitCards } from '../public/catalog.js';

test('search distinguishes PDF-to-Word from Word-to-PDF', () => {
  assert.deepEqual(findConversion('PDF to Word'), { id: 'pdf-doc', format: 'docx' });
  assert.deepEqual(findConversion('Word to PDF'), { id: 'doc', format: 'pdf' });
});

test('search resolves image and archive format aliases', () => {
  assert.deepEqual(findConversion('HEIF to JPEG'), { id: 'image', format: 'jpg' });
  assert.deepEqual(findConversion('ZIP → TAR'), { id: 'archive-convert', format: 'tar' });
});

test('the shared document converter chooses formats from the selected file', () => {
  const card = toolkitCards.find(tool => tool.id === 'convert-documents');
  const sheet = { name: 'sales.xlsx' };
  const word = { name: 'letter.docx' };
  assert.ok(groupedOptions(card, [sheet])[0].values.includes('CSV'));
  assert.ok(!groupedOptions(card, [word])[0].values.includes('CSV'));
  assert.equal(groupedExecution(card, [sheet], { format: 'PDF' }), 'table');
  assert.equal(groupedExecution(card, [word], { format: 'PDF' }), 'doc');
});

test('the image converter routes PDF and presentation outputs', () => {
  const card = toolkitCards.find(tool => tool.id === 'convert-images');
  assert.equal(groupedExecution(card, [], { format: 'PDF' }), 'image-pdf');
  assert.equal(groupedExecution(card, [], { format: 'PPTX' }), 'image-slides');
  assert.equal(groupedExecution(card, [], { format: 'PNG' }), 'image');
});

test('the shared file picker routes common files and never drops mixed uploads', () => {
  const pdf = { name: 'report.pdf' };
  const png = { name: 'photo.png' };
  assert.deepEqual(routeFiles([pdf]), { id: 'pdf-editor' });
  assert.deepEqual(routeFiles([pdf, pdf]), { id: 'pdf-editor', action: 'merge' });
  assert.deepEqual(routeFiles([png, png]), { id: 'convert-images' });
  assert.deepEqual(routeFiles([{ name: 'budget.XLSX' }]), { id: 'convert-documents' });
  assert.deepEqual(routeFiles([{ name: 'recording', type: 'audio/wav' }]), { id: 'convert-media' });
  assert.deepEqual(routeFiles([pdf, png]), { id: 'archives' });
  assert.deepEqual(routeFiles([{ name: 'file.unknown' }]), { id: 'detect' });
});
