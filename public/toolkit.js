import { conversionTarget, findConversion, groupedExecution, groupedOptions, groupedTools, pdfActions, pdfActionGroups, pdfEditor, routeFiles, toolkitCards } from './catalog.js?v=file-first';
import { icon } from './icons.js';

const byId = id => document.getElementById(id);
const dialog = byId('tool-dialog');
const input = byId('tool-files');
const drop = byId('tool-drop');
const status = byId('tool-status');
const result = byId('tool-result');
const download = byId('download-result');
const run = byId('run-tool');
const pdfAction = byId('pdf-action');
const imageHandoff = byId('edit-selected-image');
const pdfOutputActions = new Set(['rotate', 'organize', 'crop', 'merge', 'number', 'edit', 'sign', 'form', 'watermark',
  'unwatermark', 'redact', 'ocr', 'compress', 'flatten', 'repair', 'protect', 'unlock']);
let inPdfEditor = false;
let workingPdf;
let workingName;
let active;
let files = [];
let urls = [];
let revision = 0;
let busy = false;
let requestedTool;
let requestedFormat;
let archiveAction;

function objectUrl(blob) {
  const url = URL.createObjectURL(blob);
  urls.push(url);
  return url;
}

function clearResult() {
  result.replaceChildren();
  for (const url of urls) URL.revokeObjectURL(url);
  urls = [];
  download.hidden = true;
  if (workingPdf) showDownload(workingPdf);
}

function iconButton(name, label, handler) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button quiet icon-button';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.innerHTML = icon(name);
  button.addEventListener('click', handler);
  return button;
}

function renderGrid() {
  const search = byId('search').value.trim().toLowerCase();
  const query = search.split(/\s+/).filter(Boolean);
  const conversion = findConversion(search);
  const matchesText = tool => {
    const terms = [tool.label, tool.keywords, ...tool.options.flatMap(value => value.values || [])].join(' ').toLowerCase();
    return conversion ? tool.id === conversion.id : query.every(word => /^(to|from|and)$/.test(word) || terms.includes(word));
  };
  const matchingAction = query.length && [...pdfActions.values()].find(matchesText);
  const matchingMember = tool => query.length && groupedTools.get(tool.id)?.find(matchesText);
  const matches = toolkitCards.filter(tool => matchesText(tool) || (tool === pdfEditor && matchingAction) || matchingMember(tool));
  function card(tool) {
    const button = document.createElement('button');
    button.className = 'card tool-card';
    button.dataset.category = tool.category;
    button.innerHTML = '<span class="category-icon">' + icon(tool.icon) + '</span><span><strong></strong></span>';
    const label = button.querySelector('strong');
    label.textContent = tool.label;
    const subtitle = tool === pdfEditor && matchingAction && !matchesText(pdfEditor) ? matchingAction.label : tool.subtitle;
    if (subtitle) {
      const details = document.createElement('small');
      details.textContent = subtitle;
      details.setAttribute('aria-hidden', 'true');
      label.after(details);
    }
    button.addEventListener('click', () => {
      if (tool.id === 'image-editor') location.assign(new URL('../', import.meta.url));
      else if (tool === pdfEditor) open(matchingAction && !matchesText(pdfEditor) ? matchingAction : pdfEditor, conversion?.format, true);
      else {
        const member = conversion || !matchesText(tool) ? matchingMember(tool) : undefined;
        const format = conversion?.format || ({ 'image-pdf': 'pdf', scan: 'pdf', 'image-slides': 'pptx' })[member?.id];
        open(tool, format, false, member?.id);
      }
    });
    return button;
  }
  const extra = new Set(['image-editor', 'speech', 'detect']);
  const searching = Boolean(query.length);
  byId('more-tools').hidden = searching;
  byId('more-tool-grid').replaceChildren(...toolkitCards.filter(tool => extra.has(tool.id)).map(card));
  byId('tool-grid').replaceChildren(...matches.filter(tool => searching || !extra.has(tool.id)).map(card));
  if (!matches.length) byId('tool-grid').textContent = 'No matching tools.';
}

document.querySelectorAll('[data-icon]').forEach(element => { element.innerHTML = icon(element.dataset.icon); });
byId('search').addEventListener('input', renderGrid);
renderGrid();

for (const [label, ids] of pdfActionGroups) {
  const group = document.createElement('optgroup');
  group.label = label;
  for (const id of ids) group.append(new Option(pdfActions.get(id).label, id));
  pdfAction.append(group);
}

const quickActions = [
  ['merge', 'Merge', 'merge'], ['rotate', 'Rotate', 'rotate'],
  ['organize', 'Reorder', 'organize'], ['redact', 'Redact', 'crop'],
];
for (const [id, label, symbol] of quickActions) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button nav-link';
  button.dataset.pdfAction = id;
  button.innerHTML = icon(symbol) + label;
  button.addEventListener('click', () => changePdfAction(id));
  byId('pdf-quick-actions').append(button);
}

function openFiles(selected) {
  const route = routeFiles(selected);
  if (!route) return;
  const grouped = route.id === pdfEditor.id;
  const tool = grouped && route.action ? pdfActions.get(route.action) : toolkitCards.find(item => item.id === route.id);
  open(tool, undefined, grouped);
  choose(selected);
  if (route.id === 'archives' && selected.length > 1) status.textContent = 'Package these files together as ZIP or TAR.';
}

const quickFiles = byId('quick-files');
const quickDrop = byId('quick-drop');
quickFiles.addEventListener('change', () => {
  openFiles([...quickFiles.files]);
  quickFiles.value = '';
});
quickDrop.addEventListener('dragover', event => { event.preventDefault(); quickDrop.classList.add('dragging'); });
quickDrop.addEventListener('dragleave', () => quickDrop.classList.remove('dragging'));
quickDrop.addEventListener('drop', event => {
  event.preventDefault();
  quickDrop.classList.remove('dragging');
  openFiles([...event.dataTransfer.files]);
});

function open(tool, format, grouped = false, member) {
  revision++;
  inPdfEditor = grouped;
  requestedTool = member;
  requestedFormat = format;
  archiveAction = ({ 'archive-create': 'Create', 'archive-extract': 'Extract', 'archive-convert': 'Convert' })[member];
  workingPdf = workingName = undefined;
  files = [];
  busy = false;
  run.disabled = pdfAction.disabled = false;
  clearResult();
  for (const button of byId('pdf-quick-actions').children) button.disabled = false;
  byId('pdf-choices').hidden = !grouped;
  byId('pdf-more-actions').open = grouped && tool !== pdfEditor && !quickActions.some(([id]) => id === tool.id);
  configure(tool, format);
  dialog.showModal();
}

function configure(tool, format) {
  active = tool;
  const heading = inPdfEditor ? pdfEditor : tool;
  dialog.dataset.category = heading.category;
  byId('tool-icon').innerHTML = icon(heading.icon);
  byId('tool-title').textContent = heading.label;
  if (inPdfEditor) {
    pdfAction.value = tool === pdfEditor ? '' : tool.id;
    for (const button of byId('pdf-quick-actions').children) {
      button.setAttribute('aria-pressed', String(button.dataset.pdfAction === tool.id));
    }
  }
  run.disabled = tool === pdfEditor;
  const action = inPdfEditor ? (pdfOutputActions.has(tool.id) ? 'Apply' : 'Run')
    : tool.id.startsWith('convert-') ? 'Convert' : tool.id === 'detect' ? 'Identify' : tool.id === 'speech' ? 'Read aloud' : 'Run';
  run.lastChild.textContent = ' ' + action;
  const hint = byId('tool-hint');
  hint.textContent = tool.hint || '';
  hint.hidden = !tool.hint;
  input.value = '';
  input.multiple = Boolean(tool.multiple);
  input.accept = tool.accept === '*/*' ? '' : tool.accept;
  input.hidden = drop.hidden = !tool.accept;
  const camera = byId('camera-control');
  if (camera) camera.remove();
  if (tool.camera) {
    const label = document.createElement('label');
    label.id = 'camera-control';
    label.className = 'button nav-link';
    label.innerHTML = icon('image') + 'Scan with camera';
    const cameraInput = document.createElement('input');
    cameraInput.type = 'file';
    cameraInput.accept = 'image/*';
    cameraInput.setAttribute('capture', 'environment');
    cameraInput.className = 'visually-hidden';
    cameraInput.addEventListener('change', () => {
      if (cameraInput.files.length && !busy) {
        requestedFormat = 'pdf';
        choose([...cameraInput.files]);
        cameraInput.value = '';
      }
    });
    label.append(cameraInput);
    drop.after(label);
  }
  status.textContent = '';
  renderOptions(format);
  if (tool.selection) addSelection();
  if (tool.id === 'organize') addOrganizer();
  renderFiles();
  if (files.length) showPdfPreview();
}

pdfAction.addEventListener('change', () => changePdfAction(pdfAction.value));

function changePdfAction(id) {
  if (busy || active.id === id) return;
  revision++;
  const tool = pdfActions.get(id);
  if (!tool.multiple) files = files.slice(0, 1);
  clearResult();
  configure(tool);
}

function showPdfPreview() {
  byId('tool-options').querySelector('[data-auto-preview]')?.click();
}

function renderOptions(format = requestedFormat) {
  const grouped = groupedTools.has(active.id);
  const options = grouped ? groupedOptions(active, files, requestedTool, archiveAction) : active.options;
  const host = byId('tool-options');
  host.replaceChildren();
  host.hidden = Boolean(active.accept && !files.length && !requestedFormat);
  const basic = options.filter(option => option.id !== 'box' && (option.id !== 'pages' || ['organize', 'split'].includes(active.id)));
  host.append(...basic.map(makeOption));
  const advanced = options.filter(option => !basic.includes(option));
  if (advanced.length) {
    const details = document.createElement('details');
    details.id = 'pdf-advanced';
    const summary = document.createElement('summary');
    summary.textContent = 'Page and area settings';
    if (!active.selection) summary.textContent = 'Page range';
    details.append(summary, ...advanced.map(makeOption));
    host.append(details);
  }
  const output = byId('option-format');
  const match = output && [...output.options].find(option => option.value.toLowerCase() === format);
  if (match) output.value = match.value;
  if (grouped) {
    const target = conversionTarget(active, files[0], requestedTool);
    const hint = byId('tool-hint');
    const note = active.id === 'convert-media' && output?.value !== 'GIF' ? '' : target?.hint;
    hint.textContent = note || '';
    hint.hidden = !note;
    run.disabled = !files.length || (active.id === 'convert-documents' && !target);
    if (active.id === 'archives') run.lastChild.textContent = ' ' + byId('option-archive-action').value;
    if (files.length && run.disabled) status.textContent = 'Choose a supported document, spreadsheet, or PowerPoint file.';
  }
}

byId('tool-options').addEventListener('change', event => {
  if (!groupedTools.has(active.id) || busy) return;
  if (event.target.id === 'option-archive-action') {
    archiveAction = event.target.value;
    renderOptions();
  } else if (event.target.id === 'option-format') {
    requestedFormat = event.target.value.toLowerCase();
    if (active.id === 'convert-media') {
      const hint = byId('tool-hint');
      hint.textContent = event.target.value === 'GIF' ? 'GIF exports use the first 30 seconds.' : '';
      hint.hidden = !hint.textContent;
    }
  } else return;
  clearResult();
  status.textContent = '';
});

function makeOption(option) {
  const label = document.createElement('label');
  label.className = 'option';
  label.textContent = option.label;
  const control = document.createElement(option.values ? 'select' : option.type === 'textarea' ? 'textarea' : 'input');
  control.id = 'option-' + option.id;
  if (option.values) {
    for (const value of option.values) control.add(new Option(value, value));
  } else {
    if (option.type !== 'textarea') control.type = option.type;
    control.placeholder = option.placeholder || '';
  }
  if (option.value != null) control.value = option.value;
  label.append(control);
  return label;
}

function addSelection() {
  const container = document.createElement('div');
  container.className = 'pdf-preview';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button quiet';
  button.innerHTML = icon('crop') + 'Draw area';
  button.dataset.autoPreview = '';
  const pageOption = makeOption({ id: 'draw-page', label: 'Preview page', type: 'number', value: '1' });
  const stage = document.createElement('div');
  stage.className = 'selection-stage';
  button.addEventListener('click', async () => {
    if (!files[0]) { status.textContent = 'Choose a PDF first.'; return; }
    const [file] = files;
    const token = revision;
    button.disabled = true;
    try {
      const page = Number(byId('option-draw-page').value || 1);
      const { previewPage } = await import('./vendor/pdf.js');
      const canvas = await previewPage(file, page);
      if (token !== revision) return;
      const outline = document.createElement('div');
      outline.className = 'selection-outline';
      outline.hidden = true;
      stage.replaceChildren(canvas, outline);
      let start;
      function position(event) {
        const bounds = canvas.getBoundingClientRect();
        const percent = (value, size) => Math.min(100, Math.max(0, 100 * value / size));
        return [percent(event.clientX - bounds.left, bounds.width), percent(event.clientY - bounds.top, bounds.height)];
      }
      function drag(event) {
        if (!start) return;
        const end = position(event);
        const box = [Math.min(start[0], end[0]), Math.min(start[1], end[1]), Math.abs(end[0] - start[0]), Math.abs(end[1] - start[1])];
        ['left', 'top', 'width', 'height'].forEach((key, index) => { outline.style[key] = box[index] + '%'; });
        outline.hidden = false;
        return box;
      }
      canvas.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        start = position(event);
        canvas.setPointerCapture(event.pointerId);
      });
      canvas.addEventListener('pointermove', drag);
      canvas.addEventListener('pointerup', event => {
        const box = drag(event);
        start = undefined;
        if (!box || box[2] < .5 || box[3] < .5) { outline.hidden = true; return; }
        byId('option-box').value = box.map(value => value.toFixed(2)).join(', ');
        const pages = byId('option-pages');
        if (!byId('pdf-advanced').open || !pages.value) pages.value = String(page);
        status.textContent = 'Area selected.';
      });
      canvas.addEventListener('pointercancel', () => { start = undefined; outline.hidden = true; });
      status.textContent = 'Drag over the page.';
    } catch (error) {
      if (token === revision) status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
  const navigation = document.createElement('div');
  navigation.className = 'preview-navigation';
  navigation.append(pageOption, button);
  container.append(navigation, stage);
  byId('tool-options').append(container);
}

function addOrganizer() {
  const preview = document.createElement('div');
  preview.className = 'organizer-grid';
  const toggle = document.createElement('button');
  toggle.className = 'button quiet';
  toggle.type = 'button';
  toggle.innerHTML = icon('organize') + 'Show pages';
  toggle.dataset.autoPreview = '';
  const pagesInput = byId('option-pages');
  pagesInput.addEventListener('input', () => preview.replaceChildren());
  toggle.addEventListener('click', async () => {
    if (!files[0]) { status.textContent = 'Choose a PDF first.'; return; }
    const [file] = files;
    const token = revision;
    toggle.disabled = true;
    try {
      const { thumbnails } = await import('./vendor/pdf.js');
      const pages = await thumbnails(file, pagesInput.value);
      if (token !== revision) return;
      function draw() {
        pagesInput.value = pages.map(item => item.page).join(', ');
        preview.replaceChildren(...pages.map((item, index) => {
          const card = document.createElement('div');
          const label = document.createElement('strong');
          label.textContent = 'Page ' + item.page;
          const buttons = document.createElement('div');
          buttons.className = 'page-buttons';
          for (const [offset, symbol, action] of [[-1, 'up', 'Move earlier'], [1, 'down', 'Move later'], [0, 'close', 'Remove']]) {
            const button = iconButton(symbol, action + ' page ' + item.page, () => {
              if (offset) [pages[index], pages[index + offset]] = [pages[index + offset], pages[index]];
              else pages.splice(index, 1);
              draw();
              const next = preview.children[Math.min(index + offset, pages.length - 1)];
              const focus = next?.querySelector('button:not(:disabled)') || toggle;
              focus.focus();
            });
            button.disabled = offset ? !pages[index + offset] : pages.length === 1;
            buttons.append(button);
          }
          card.append(item.canvas, label, buttons);
          return card;
        }));
      }
      draw();
      status.textContent = '';
    } catch (error) {
      if (token === revision) status.textContent = error.message || 'Could not preview this PDF.';
    } finally {
      toggle.disabled = false;
    }
  });
  byId('tool-options').append(toggle, preview);
}

function choose(selected) {
  if (busy || !active.accept || !selected.length) return;
  revision++;
  if (!active.multiple || !files.length) workingPdf = workingName = undefined;
  files = active.multiple ? [...files, ...selected] : selected.slice(0, 1);
  if (inPdfEditor && !workingName) workingName = files[0].name;
  clearResult();
  dialog.querySelector('.selection-stage')?.replaceChildren();
  dialog.querySelector('.organizer-grid')?.replaceChildren();
  if (active.id === 'organize') byId('option-pages').value = '';
  if (byId('option-box')) byId('option-box').value = '';
  dialog.querySelectorAll('[id^=option-field-]').forEach(field => field.parentElement.remove());
  status.textContent = '';
  if (groupedTools.has(active.id)) renderOptions();
  else byId('tool-options').hidden = false;
  renderFiles();
  if (files.length) showPdfPreview();
}

function editFiles(index, offset) {
  if (busy) return;
  revision++;
  if (offset === 0) {
    const [removed] = files.splice(index, 1);
    if (removed === workingPdf?.file || !files.length) workingPdf = workingName = undefined;
  }
  else [files[index], files[index + offset]] = [files[index + offset], files[index]];
  clearResult();
  dialog.querySelector('.selection-stage')?.replaceChildren();
  dialog.querySelector('.organizer-grid')?.replaceChildren();
  if (active.id === 'organize') byId('option-pages').value = '';
  if (byId('option-box')) byId('option-box').value = '';
  dialog.querySelectorAll('[id^=option-field-]').forEach(field => field.parentElement.remove());
  if (groupedTools.has(active.id)) {
    status.textContent = '';
    renderOptions();
  }
  renderFiles();
}

function renderFiles() {
  drop.classList.toggle('has-files', Boolean(files.length));
  drop.querySelector('strong').textContent = files.length ? (active.multiple ? 'Add files' : 'Replace file') : 'Choose files';
  byId('pdf-choices').hidden = !inPdfEditor || !files.length;
  if (!groupedTools.has(active.id)) {
    run.disabled = busy || active === pdfEditor || (Boolean(active.accept) && !files.length);
  }
  imageHandoff.hidden = files.length !== 1 || active.id !== 'convert-images';

  byId('file-list').replaceChildren(...files.map((file, index) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = file.name;
    li.append(name);
    for (const [offset, symbol, label] of [[-1, 'up', 'Move up'], [1, 'down', 'Move down'], [0, 'close', 'Remove file']]) {
      if (offset && !files[index + offset]) continue;
      li.append(iconButton(symbol, label + ' ' + file.name, () => editFiles(index, offset)));
    }
    return li;
  }));
}

input.addEventListener('change', () => { choose([...input.files]); input.value = ''; });
drop.addEventListener('dragover', event => { event.preventDefault(); drop.classList.add('dragging'); });
drop.addEventListener('dragleave', () => drop.classList.remove('dragging'));
drop.addEventListener('drop', event => {
  event.preventDefault();
  drop.classList.remove('dragging');
  choose([...event.dataTransfer.files]);
});
byId('close-tool').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => { revision++; workingPdf = workingName = undefined; clearResult(); speechSynthesis.cancel(); });
imageHandoff.addEventListener('click', async () => {
  if (busy || files.length !== 1) return;
  const token = revision;
  const [file] = files;
  try {
    const { sendToImageEditor } = await import('./image-handoff.js');
    const url = await sendToImageEditor(file);
    if (token === revision) location.assign(url);
  } catch {
    if (token === revision) status.textContent = 'Open the image editor and choose your image there.';
  }
});

const pdfToolIds = new Set(['merge', 'split', 'organize', 'rotate', 'compress', 'crop', 'redact', 'compare', 'repair', 'flatten', 'number', 'watermark', 'unwatermark', 'sign', 'edit', 'form', 'extract-text', 'extract-images', 'metadata', 'pdf-image', 'image-pdf', 'scan', 'ocr']);

async function execute(id, selected, options, progress) {
  if (id === 'image') return (await import('./vendor/images.js')).convertImages(selected, options.format);
  if (id === 'protect' || id === 'unlock') return (await import('./vendor/secure.js')).securePdf(id, selected[0], options.password);
  if (pdfToolIds.has(id)) return (await import('./vendor/pdf.js')).pdfTool(id, selected, options, progress);
  if (id === 'present') return { preview: selected[0], fullscreen: true };
  if (id === 'video' || id === 'audio') return (await import('./vendor/media.js')).convertMedia(selected[0], options.format, progress);
  if (id === 'speech') {
    if (!options.text.trim()) throw new Error('Enter text first.');
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(options.text));
    return { text: 'Reading aloud…' };
  }
  if (active.category === 'archive') return (await import('./vendor/archives.js')).archiveTool(id, selected, options);
  return (await import('./vendor/documents.js')).documentTool(id, selected, options);
}

function showDownload(output) {
  download.href = objectUrl(output.blob);
  download.download = output.name;
  download.hidden = false;
}

function showOutput(output) {
  if (output.fields) {
    for (const field of output.fields) byId('tool-options').append(makeOption(field));
    status.textContent = 'Edit the fields, then select Run again.';
    return;
  }
  if (output.text) {
    const pre = document.createElement('pre');
    pre.textContent = output.text;
    result.append(pre);
  }
  if (output.preview) {
    const iframe = document.createElement('iframe');
    iframe.title = 'PDF presentation';
    iframe.src = objectUrl(output.preview);
    iframe.allowFullscreen = true;
    result.append(iframe);
    if (output.fullscreen && iframe.requestFullscreen) {
      const full = iconButton('play', 'Full screen', () => iframe.requestFullscreen().catch(() => {}));
      result.prepend(full);
    }
  }
  if (output.blob) {
    showDownload(output);
    if (inPdfEditor && pdfOutputActions.has(active.id) && output.blob.type === 'application/pdf') {
      workingName ||= files[0].name;
      const name = workingName.replace(/\.[^.]+$/, '') + '.pdf';
      const file = new File([output.blob], name, { type: 'application/pdf' });
      workingPdf = { ...output, file };
      files = [file];
      renderFiles();
    }
  }
  if (output.entries) {
    const list = document.createElement('ul');
    for (const entry of output.entries) {
      const li = document.createElement('li');
      const link = document.createElement('a');
      link.textContent = entry.name;
      link.download = entry.name.split('/').at(-1);
      link.href = objectUrl(entry.blob);
      li.append(link);
      list.append(li);
    }
    result.append(list);
  }
  status.textContent = workingPdf?.blob === output.blob ? 'Applied. Choose another action or download.' : output.blob ? 'Ready to download.' : '';
}

byId('tool-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || active === pdfEditor) return;
  if (active.accept && !files.length) { status.textContent = 'Choose a file first.'; return; }
  if (files.length > 100 || files.reduce((total, file) => total + file.size, 0) > 150 * 1024 * 1024) {
    status.textContent = 'Use up to 100 files and 150 MB per run.';
    return;
  }
  clearResult();
  const selected = [...files];
  const token = revision;
  const options = Object.fromEntries([...byId('tool-options').querySelectorAll('[id^=option-]')]
    .map(control => [control.id.slice(7), control.value]));
  const id = groupedTools.has(active.id) ? groupedExecution(active, selected, options, requestedTool) : active.id;
  if (!id) return;
  busy = true;
  byId('tool-options').querySelectorAll('select').forEach(control => { control.disabled = true; });
  run.disabled = pdfAction.disabled = true;
  for (const button of byId('pdf-quick-actions').children) button.disabled = true;
  status.textContent = 'Working…';
  try {
    const output = await execute(id, selected, options, message => {
      if (token === revision) status.textContent = message;
    });
    if (token === revision) showOutput(output);
  } catch (error) {
    if (token === revision) status.textContent = error.message || (typeof error === 'string' ? error : 'Could not process this file.');
  } finally {
    if (token === revision) {
      busy = false;
      run.disabled = pdfAction.disabled = false;
      for (const button of byId('pdf-quick-actions').children) button.disabled = false;
      byId('tool-options').querySelectorAll('select').forEach(control => { control.disabled = false; });
    }
  }
});
