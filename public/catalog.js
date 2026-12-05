export const categories = {
  all: ['All', 'grid'],
  image: ['Images', 'image'],
  pdf: ['PDF', 'pdf'],
  media: ['Media', 'media'],
  docs: ['Documents', 'docs'],
  archive: ['Archives', 'archive'],
};

const option = (id, label, values) => ({ id, label, values });
const field = (id, label, placeholder = '', type = 'text') => ({ id, label, placeholder, type });
const text = (label = 'Text') => field('text', label, '', 'textarea');
const pages = label => field('pages', label, '1, 3–5');
const format = (values, label = 'Output format') => option('format', label, values.split(' '));
const tool = (id, label, category, accept, options = [], extra = {}) => ({ id, label, category, accept, options, ...extra });
const images = 'image/*,.heic,.heif,.tif,.tiff,.ico';
const pdf = '.pdf,application/pdf';
const area = field('box', 'Area (left, top, width, height %)', '10, 10, 80, 80');
const password = field('password', 'Password', '', 'password');

export const tools = [
  tool('image', 'Convert images', 'image', images, [format('PNG JPG WebP ICO BMP')], { multiple: true, keywords: 'heic heif svg tiff jpeg png webp bmp ico', icon: 'swap' }),
  tool('image-pdf', 'Images to PDF', 'image', images, [], { multiple: true, keywords: 'jpg png scan', icon: 'pdf' }),
  tool('pdf-image', 'PDF to images', 'pdf', pdf, [format('PNG JPG'), pages('Pages (blank = all)')], { keywords: 'jpeg jpg png', icon: 'image' }),
  tool('merge', 'Merge PDFs', 'pdf', pdf, [], { multiple: true, icon: 'merge' }),
  tool('split', 'Split PDF', 'pdf', pdf, [pages('Pages (blank = all)')], { icon: 'split' }),
  tool('organize', 'Organize PDF', 'pdf', pdf, [pages('New page order')], { hint: 'List the pages in the order you want, such as 3, 1, 2.', icon: 'organize' }),
  tool('rotate', 'Rotate PDF', 'pdf', pdf, [option('angle', 'Clockwise rotation', ['90', '180', '270']), pages('Pages (blank = all)')], { icon: 'rotate' }),
  tool('compress', 'Compress PDF', 'pdf', pdf, [option('quality', 'Quality', ['High', 'Medium', 'Small'])], { hint: 'Compression turns pages into images. Searchable text and forms are lost.', icon: 'compress' }),
  tool('crop', 'Crop PDF', 'pdf', pdf, [pages('Pages (blank = all)'), area], { selection: true, icon: 'crop' }),
  tool('redact', 'Redact PDF', 'pdf', pdf, [pages('Pages (blank = all)'), area], { selection: true, hint: 'Creates a new PDF from page images and permanently removes pixels under the selected area.', icon: 'crop' }),
  tool('compare', 'Compare PDFs', 'pdf', pdf, [], { multiple: true, hint: 'Pick two PDFs. Changed pages appear side by side with differences highlighted.', icon: 'split' }),
  tool('repair', 'Rebuild PDF', 'pdf', pdf, [], { keywords: 'repair', hint: 'Rebuilds readable pages as images. Forms and searchable text are lost.', icon: 'rotate' }),
  tool('flatten', 'Flatten PDF', 'pdf', pdf, [], { hint: 'Locks in the visible page appearance and removes interactive elements.', icon: 'organize' }),
  tool('number', 'Number PDF pages', 'pdf', pdf, [], { icon: 'edit' }),
  tool('watermark', 'Add PDF watermark', 'pdf', pdf, [text('Watermark')], { icon: 'edit' }),
  tool('unwatermark', 'Remove PDF watermark', 'pdf', pdf, [], { hint: 'Removes watermarks added here and PDF watermark annotations. Embedded artwork stays in place.', icon: 'edit' }),
  tool('sign', 'Sign PDF', 'pdf', pdf, [pages('Pages (blank = first)'), area, text('Signature text')], { selection: true, hint: 'Adds a visible signature. No digital certificate is used.', icon: 'edit' }),
  tool('edit', 'Add text to PDF', 'pdf', pdf, [pages('Pages (blank = first)'), area, text()], { selection: true, icon: 'edit' }),
  tool('form', 'Fill PDF forms', 'pdf', pdf, [], { hint: 'Choose a PDF with fillable fields.', icon: 'edit' }),
  tool('protect', 'Protect PDF', 'pdf', pdf, [password], { icon: 'lock' }),
  tool('unlock', 'Unlock PDF', 'pdf', pdf, [password], { hint: 'Enter the current password.', icon: 'lock' }),
  tool('scan', 'Scan to PDF', 'pdf', images, [], { multiple: true, camera: true, icon: 'image' }),
  tool('ocr', 'Searchable PDF', 'pdf', 'application/pdf,.pdf,' + images, [option('language', 'Text language', ['English', 'Spanish', 'French', 'German'])], { hint: 'Downloads a language model on first use.', keywords: 'ocr scan recognize', icon: 'search' }),
  tool('extract-text', 'Extract PDF text', 'pdf', pdf, [], { keywords: 'txt', icon: 'docs' }),
  tool('extract-images', 'Extract PDF images', 'pdf', pdf, [], { icon: 'image' }),
  tool('metadata', 'PDF metadata', 'pdf', pdf, [], { icon: 'docs' }),
  tool('present', 'Present PDF', 'pdf', pdf, [], { icon: 'play' }),
  tool('pdf-doc', 'PDF to document', 'pdf', pdf, [format('DOCX XLSX PPTX HTML EPUB TXT')], { keywords: 'word excel powerpoint', hint: 'Word and HTML use extracted text. Excel uses detected text columns. PowerPoint uses page images.', icon: 'docs' }),
  tool('video', 'Convert video', 'media', 'video/*,.mkv,.avi,.mov,.gif', [format('MP4 MOV WebM GIF MP3 WAV')], { keywords: 'avi mkv webm mov mp4 gif audio', hint: 'GIF exports use the first 30 seconds.', icon: 'media' }),
  tool('audio', 'Convert audio', 'media', 'audio/*,.aac,.flac,.m4a,.ogg', [format('MP3 WAV OGG FLAC AAC M4A')], { icon: 'audio' }),
  tool('speech', 'Read text aloud', 'media', '', [text()], { keywords: 'text to speech', icon: 'audio' }),
  tool('doc', 'Convert document', 'docs', '.docx,.txt,.md,.markdown,.html,.htm,.epub', [format('PDF DOCX HTML TXT')], { keywords: 'word markdown epub', hint: 'Word files must be DOCX. PDF exports use a simple reading layout.', icon: 'docs' }),
  tool('table', 'Convert spreadsheet', 'docs', '.xlsx,.csv,.json,.xml', [format('CSV XLSX JSON PDF')], { keywords: 'excel spreadsheet xml', hint: 'Excel files must be XLSX. Exports use the first sheet.', icon: 'organize' }),
  tool('slides', 'PowerPoint to images', 'docs', '.pptx', [format('PNG JPG PDF')], { hint: 'Uses the text and images in each slide. Complex layouts may differ.', icon: 'image' }),
  tool('image-slides', 'Images to PowerPoint', 'docs', images, [], { multiple: true, icon: 'docs' }),
  tool('archive-create', 'Create archive', 'archive', '*/*', [format('ZIP TAR')], { multiple: true, keywords: 'zip compression', icon: 'archive' }),
  tool('archive-convert', 'Convert archive', 'archive', '.zip,.tar,.rar,.7z,.tgz,.gz', [format('ZIP TAR')], { keywords: 'zip to tar tar to zip', icon: 'swap' }),
  tool('archive-extract', 'Extract archive', 'archive', '.zip,.tar,.rar,.7z,.tgz,.gz', [], { keywords: 'zip rar extractor', icon: 'split' }),
  tool('detect', 'Identify file type', 'archive', '*/*', [], { keywords: 'format detector', icon: 'search' }),
];

const formatAliases = {
  jpeg: 'jpg', word: 'docx', excel: 'xlsx', powerpoint: 'pptx', markdown: 'md',
  image: 'image', images: 'image', tif: 'tiff', heif: 'heic', htm: 'html',
};
const directional = [
  ['image-pdf', 'image png jpg webp svg heic tiff bmp ico gif', 'pdf'],
  ['pdf-image', 'pdf', 'image png jpg'],
  ['image', 'image png jpg webp svg heic tiff bmp ico gif avif', 'png jpg webp ico bmp'],
  ['pdf-doc', 'pdf', 'docx xlsx pptx html epub txt'],
  ['doc', 'docx txt md html epub', 'pdf docx html txt'],
  ['table', 'xlsx csv json xml', 'csv xlsx json pdf'],
  ['slides', 'pptx', 'image png jpg pdf'],
  ['image-slides', 'image png jpg webp svg heic tiff bmp ico gif', 'pptx'],
  ['video', 'mp4 mov avi mkv webm gif video', 'mp4 mov webm gif mp3 wav'],
  ['audio', 'mp3 wav ogg flac aac m4a audio', 'mp3 wav ogg flac aac m4a'],
  ['archive-convert', 'zip tar rar 7z tgz gz', 'zip tar'],
];
export function findConversion(query) {
  const match = /^\.?([a-z0-9]+)\s+(?:to|→)\s+\.?([a-z0-9]+)$/i.exec(query);
  if (!match) return undefined;
  const [from, to] = match.slice(1).map(value => formatAliases[value.toLowerCase()] || value.toLowerCase());
  const row = directional.find(([, accepted, outputs]) => accepted.split(' ').includes(from) && outputs.split(' ').includes(to));
  return row && { id: row[0], format: to };
}

export const pdfActionGroups = [
  ['Pages', ['rotate', 'organize', 'crop', 'merge', 'split', 'number']],
  ['Content', ['edit', 'sign', 'form', 'watermark', 'unwatermark', 'redact', 'ocr']],
  ['File', ['compress', 'flatten', 'repair', 'protect', 'unlock', 'compare', 'metadata', 'present']],
  ['Export', ['pdf-image', 'pdf-doc', 'extract-text', 'extract-images']],
];
const editingActions = new Set(pdfActionGroups.flatMap(([, ids]) => ids));
export const pdfEditor = {
  id: 'pdf-editor', label: 'Edit PDF', category: 'pdf', icon: 'edit', accept: pdf,
  keywords: 'pdf editor modify document pages', options: [],
};
export const imageEditor = {
  id: 'image-editor', label: 'Edit images', category: 'image', icon: 'image',
  keywords: 'photo paint draw markup crop resize rotate cutout expand canvas', options: [],
};
export const pdfActions = new Map(tools.filter(tool => editingActions.has(tool.id)).map(tool => [tool.id, tool]));
const groupedCards = [
  [tool('convert-images', 'Convert images', 'image', images, [], { multiple: true, camera: true, icon: 'swap', subtitle: 'PNG · JPG · PDF' }),
    ['image', 'image-pdf', 'image-slides', 'scan']],
  [tool('convert-documents', 'Convert document', 'docs', '', [], { icon: 'docs', keywords: 'spreadsheet office document', subtitle: 'Word · Excel · PowerPoint' }),
    ['doc', 'table', 'slides']],
  [tool('convert-media', 'Convert video & audio', 'media', '', [], { icon: 'media', subtitle: 'MP4 · MP3 · GIF' }),
    ['video', 'audio']],
  [tool('archives', 'Manage archives', 'archive', '*/*', [], { multiple: true, icon: 'archive', subtitle: 'Create · Extract · Convert' }),
    ['archive-create', 'archive-extract', 'archive-convert']],
];
const byId = new Map(tools.map(item => [item.id, item]));
export const groupedTools = new Map(groupedCards.map(([card, ids]) => [card.id, ids.map(id => byId.get(id))]));
const groupedIds = new Set(groupedCards.flatMap(([, ids]) => ids));
for (const [card] of groupedCards) {
  card.accept ||= [...new Set(groupedTools.get(card.id).flatMap(member => member.accept.split(',')))].join(',');
}
export const toolkitCards = [imageEditor, pdfEditor, ...groupedCards.map(([card]) => card),
  ...tools.filter(item => !editingActions.has(item.id) && !groupedIds.has(item.id))];

const extensionOf = file => file?.name.split('.').at(-1)?.toLowerCase();
const isArchive = file => /^(zip|tar|rar|7z|tgz|gz|bz2|xz)$/.test(extensionOf(file));

export function conversionTarget(card, file, requested) {
  if (card.id === 'convert-documents') {
    if (!file) return groupedTools.get(card.id).find(item => item.id === requested);
    if (/^(xlsx|csv|json|xml)$/.test(extensionOf(file))) return byId.get('table');
    if (extensionOf(file) === 'pptx') return byId.get('slides');
    if (/^(docx|txt|md|markdown|html|htm|epub)$/.test(extensionOf(file))) return byId.get('doc');
    return undefined;
  }
  if (card.id === 'convert-media') {
    if (!file) return byId.get(requested);
    const audio = file.type?.startsWith('audio/') || /^(mp3|wav|oga|flac|aac|m4a)$/.test(extensionOf(file))
      || (extensionOf(file) === 'ogg' && !file.type?.startsWith('video/'));
    return byId.get(audio ? 'audio' : 'video');
  }
}

export function groupedOptions(card, files, requested, archiveAction) {
  if (card.id === 'convert-images') return [format('PNG JPG WebP ICO BMP PDF PPTX')];
  if (card.id === 'archives') {
    const existingArchive = files.length === 1 && isArchive(files[0]);
    const options = [option('archive-action', 'Action', ['Create', 'Extract', 'Convert'])];
    const action = archiveAction || (existingArchive ? 'Extract' : 'Create');
    if (files.length > 1) options[0].values = ['Create'];
    options[0].value = options[0].values.includes(action) ? action : 'Create';
    if (options[0].value !== 'Extract') options.push(format('ZIP TAR'));
    return options;
  }
  const target = conversionTarget(card, files[0], requested);
  return target?.options || [];
}

export function groupedExecution(card, files, options, requested) {
  if (card.id === 'convert-images') return { PDF: 'image-pdf', PPTX: 'image-slides' }[options.format] || 'image';
  if (card.id === 'archives') return 'archive-' + options['archive-action'].toLowerCase();
  return conversionTarget(card, files[0], requested)?.id;
}

export function routeFiles(files) {
  const kinds = files.map(file => {
    const extension = extensionOf(file);
    if (extension === 'pdf' || file.type === 'application/pdf') return 'pdf-editor';
    if (isArchive(file)) return 'archives';
    if (/^(gif|png|jpe?g|webp|bmp|ico|svg|tiff?|heic|heif|avif)$/.test(extension) || file.type?.startsWith('image/')) return 'convert-images';
    if (conversionTarget({ id: 'convert-documents' }, file)) return 'convert-documents';
    if (/^(mp4|mov|avi|mkv|webm|mp3|wav|ogg|oga|flac|aac|m4a)$/.test(extension) || /^(audio|video)\//.test(file.type || '')) return 'convert-media';
    return 'detect';
  });
  const kind = kinds[0];
  if (!kind) return;
  if (files.length === 1) return { id: kind };
  if (kind === 'pdf-editor' && kinds.every(item => item === kind)) return { id: kind, action: 'merge' };
  if (kind === 'convert-images' && kinds.every(item => item === kind)) return { id: kind };
  return { id: 'archives' };
}
