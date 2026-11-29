import { basename, bytes, output } from './common.js';
import { FFmpeg } from './ffmpeg/index.js';

const codecs = {
  MP4: ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart'],
  MOV: ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac'],
  WebM: ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-b:v', '0', '-crf', '35', '-c:a', 'libopus'],
  GIF: ['-an', '-vf', 'fps=12,scale=640:-1:force_original_aspect_ratio=decrease:flags=lanczos', '-loop', '0'],
  MP3: ['-vn', '-c:a', 'libmp3lame', '-q:a', '2'],
  WAV: ['-vn', '-c:a', 'pcm_s16le'],
  OGG: ['-vn', '-c:a', 'libvorbis', '-q:a', '5'],
  FLAC: ['-vn', '-c:a', 'flac'],
  AAC: ['-vn', '-c:a', 'aac', '-b:a', '192k'],
  M4A: ['-vn', '-c:a', 'aac', '-b:a', '192k'],
};
const mime = {
  MP4: 'video/mp4', MOV: 'video/quicktime', WebM: 'video/webm', GIF: 'image/gif',
  MP3: 'audio/mpeg', WAV: 'audio/wav', OGG: 'audio/ogg', FLAC: 'audio/flac', AAC: 'audio/aac', M4A: 'audio/mp4',
};
const video = ['MP4', 'MOV', 'WebM', 'GIF'];

export async function convertMedia(file, format, progress) {
  if (format === 'GIF' && file.size > 40 * 1024 * 1024) throw new Error('Use a video under 40 MB for GIF.');
  const ffmpeg = new FFmpeg();
  const extension = format.toLowerCase();
  const source = 'input';
  const destination = 'output.' + extension;
  const core = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.js';
  progress('Loading media engine…');
  const timer = setTimeout(() => ffmpeg.terminate(), 180_000);
  try {
    await ffmpeg.load({ coreURL: core });
    await ffmpeg.writeFile(source, await bytes(file));
    ffmpeg.on('progress', ({ progress: percent }) => {
      progress('Converting… ' + Math.max(0, Math.min(99, Math.round(percent * 100))) + '%');
    });
    const args = ['-nostdin', '-protocol_whitelist', 'file,pipe', '-i', source];
    if (['MP4', 'MOV', 'WebM'].includes(format)) args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
    args.push('-map', video.includes(format) ? '0:v:0' : '0:a:0');
    if (video.includes(format) && format !== 'GIF') args.push('-map', '0:a:0?');
    if (format === 'GIF') args.push('-t', '30');
    const code = await ffmpeg.exec([...args, ...codecs[format], destination], 140_000);
    if (code) throw new Error('Could not convert this file. Check that it contains the required audio or video track.');
    return output(await ffmpeg.readFile(destination), basename(file.name) + '.' + extension, mime[format]);
  } finally {
    clearTimeout(timer);
    ffmpeg.terminate();
  }
}
