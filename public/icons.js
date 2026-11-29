const paths = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="1.5"/><path d="m4 17 5-5 4 4 3-3 4 4"/>',
  pdf: '<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10zm0 0v7h7M8 15h8m-8 3h5"/>',
  docs: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
  media: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  audio: '<path d="M3 12h2m3-5v10m4-13v16m4-13v10m3-5h2"/>',
  archive: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16m-8 0v6m-2 0h4"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5"/>',
  download: '<path d="M12 4v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  swap: '<path d="M4 8h15l-4-4m5 12H5l4 4"/>',
  merge: '<path d="M3 6h4l5 6h9m-6-5 6 5-6 5M3 18h4l5-6"/>',
  split: '<path d="M3 12h7l5-6h6m-6 12h6l-5-6m1-10 4 4-4 4m0 4 4 4-4 4"/>',
  organize: '<path d="M4 6h16M4 12h16M4 18h16m-11-12v12"/>',
  rotate: '<path d="M4 10a8 8 0 1 1 2 8M4 4v6h6"/>',
  compress: '<path d="m4 4 6 6m0-6v6H4m16 10-6-6m0 6v-6h6"/>',
  crop: '<path d="M6 3v15h15M3 6h15v15"/>',
  edit: '<path d="m5 15 11-11 4 4-11 11-5 1zm9-9 4 4"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
};

export function icon(name) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true">' + paths[name] + '</svg>';
}
