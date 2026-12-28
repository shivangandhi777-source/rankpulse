/*
 * Turns the captured frames into the demo video at 30fps.
 *
 *   node tests/demo.mjs        (records into /tmp/demo)
 *   node tests/make-demo.mjs   (writes /downloads/rankpulse-demo.mp4)
 *
 * The screencast only sends a frame when the page repaints, so each frame is
 * held for the time until the next one arrived. Re-encoding at 30fps gives the
 * player a constant rate to work with and keeps the page's own timing.
 */
import { writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const frames = JSON.parse(readFileSync('/tmp/demo/frames.json', 'utf8'));
if (!frames.length) throw new Error('no frames: run tests/demo.mjs first');

const lines = [];
for (let i = 0; i < frames.length; i += 1) {
  /* The last screen holds a moment longer than the recording did: the summary
     and the patch are what the video is for, and a half-second tail is not
     enough time to read them. */
  const next = i + 1 < frames.length ? frames[i + 1].ts : frames[i].ts + 2.6;
  const hold = Math.max(1 / 30, next - frames[i].ts);
  lines.push(`file '/tmp/demo/frames/${frames[i].file}'`);
  lines.push(`duration ${hold.toFixed(4)}`);
}
/* The concat demuxer needs the last file repeated without a duration. */
lines.push(`file '/tmp/demo/frames/${frames[frames.length - 1].file}'`);
writeFileSync('/tmp/demo/concat.txt', lines.join('\n') + '\n');

const args = [
  '-y', '-loglevel', 'error',
  '-loop', '1', '-t', '3', '-i', '/tmp/demo-title.png',
  '-f', 'concat', '-safe', '0', '-i', '/tmp/demo/concat.txt',
  '-filter_complex',
  '[0:v]scale=1280:800,setsar=1,fps=30[a];[1:v]scale=1280:800,setsar=1,fps=30[b];[a][b]concat=n=2:v=1:a=0[v]',
  '-map', '[v]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
  '/downloads/rankpulse-demo.mp4'
];
execFileSync('ffmpeg', args, { stdio: 'inherit' });
const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size',
  '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'default=noprint_wrappers=1',
  '/downloads/rankpulse-demo.mp4']).toString();
console.log(probe.trim());
