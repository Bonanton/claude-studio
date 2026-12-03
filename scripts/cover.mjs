#!/usr/bin/env node
// Make a Reel cover for a project and put it on the video's first frame.
//   node scripts/cover.mjs <project>
// Reads projects/<project>/cover.json: {"kicker", "lines": [...], "highlight", "keyword", "avatar", "mode", ...}
// (props of library/themes/minimal/scenes/cover.js). Writes:
//   out/cover.png      1080x1920, upload as the Instagram/Facebook custom cover (instagramThumbnail / thumbnail)
//   out/cut-cover.mp4  out/cut.mp4 with the cover as frame 0 (1/fps s, unnoticed in playback), so platforms that only
//                      pick a frame (TikTok, YouTube, LinkedIn via Buffer: thumbnailOffset 0) show the cover too.
// The text must stay inside the 3:4 profile-grid crop (y 240-1680): the piece lays it out there.
import {execFileSync, spawnSync} from 'node:child_process';
import {readFileSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {root, browserBinary} from '../pipeline/tools.mjs';

const project = process.argv[2];
if (!project) { console.error('Usage: node scripts/cover.mjs <project>'); process.exit(2); }
const dir = join(root, 'projects', project), out = join(dir, 'out');
const props = JSON.parse(readFileSync(join(dir, 'cover.json'), 'utf8'));
const link = spawnSync(process.execPath, [join(root, 'pipeline/link.mjs')], {encoding: 'utf8'});
const base = (link.stdout.match(/https?:\/\/[^\s/]+/) ?? ['http://localhost:4600'])[0];
const page = `${base}/library/_shared/stage.html?theme=minimal&piece=scenes/cover&t=0.5&props=${encodeURIComponent(JSON.stringify(props))}`;
const png = join(out, 'cover.png');
execFileSync(browserBinary(), ['--headless', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1080,1920',
  '--virtual-time-budget=6000', `--screenshot=${png}`, page], {stdio: 'ignore'});
console.log(`cover: ${png}`);

const cut = join(out, 'cut.mp4');
if (!existsSync(cut)) { console.log('no out/cut.mp4 yet: cover image only'); process.exit(0); }
const fps = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', cut], {encoding: 'utf8'}).trim();
const sr = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate', '-of', 'csv=p=0', cut], {encoding: 'utf8'}).trim() || '48000';
// frame 0 = the cover, then the whole cut; the audio is delayed by one frame so it stays in sync
const [num, den = '1'] = fps.split('/'), rate = Number(num) / Number(den), frame = 1 / rate;
execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-framerate', fps, '-t', frame.toFixed(4), '-i', png, '-i', cut,
  '-filter_complex', `[0:v]scale=1080:1920,setsar=1,fps=${fps},format=yuv420p,trim=end_frame=1[c];[1:v]setsar=1,format=yuv420p[v];[c][v]concat=n=2:v=1:a=0[vv];[1:a]adelay=delays=${(frame * 1000).toFixed(1)}:all=1[aa]`,
  '-map', '[vv]', '-map', '[aa]', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', sr, '-movflags', '+faststart', join(out, 'cut-cover.mp4')]);
console.log(`video with cover frame: ${join(out, 'cut-cover.mp4')}`);
