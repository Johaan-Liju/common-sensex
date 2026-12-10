// Post-production on the recorded webm: speed up scene 3's silent wait, swap the firewall clip, remix. No re-recording.
import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const F = 'C:/ProgramData/chocolatey/bin/ffmpeg.exe', P = 'C:/ProgramData/chocolatey/bin/ffprobe.exe';
const tl = JSON.parse(fs.readFileSync(path.join(here, 'raw/timeline.json'), 'utf8'));
const dur = (id) => parseFloat(execFileSync(P, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(here, 'audio', id + '.wav')]).toString());
const st = Object.fromEntries(tl.clips.map(([id, ms]) => [id, ms / 1000]));
const S3 = st['03-progress'], S4 = st['04-summary'], S5 = st['05b-firewall-other'], S6 = st['06-evidence'];
const T = S3 + dur('03-progress') + 0.7, END = tl.lastEnd + 1.5;
const saved = (S4 - T) * 0.75;
const fwDur = dur('05c-firewall-watch');
const extra = Math.max(0, fwDur + 0.3 - (S6 - S5)) && (fwDur - (S6 - S5) + 0.5); // freeze = shortfall + 0.5
const shift = (x) => (x >= S4 ? x - saved : x) + (x >= S6 ? Math.max(extra, 0) : 0);
// (tl.clips are ms) -> recompute properly
const clips2 = tl.clips.map(([id, ms]) => [id === '05b-firewall-other' ? '05c-firewall-watch' : id, shift(ms / 1000)]);
const newEnd = shift(END);
fs.writeFileSync(path.join(here, 'raw/label.txt'), 'Sped up 4×', 'utf8');
const lbl = "drawtext=fontfile=raw/segoeui.ttf:textfile='raw/label.txt':fontsize=22:fontcolor=0x1b1a17:box=1:boxcolor=0xf8f4e8@0.95:boxborderw=8:x=w-text_w-24:y=162";
const v = `[0:v]split=4[a][b][c][d];` +
  `[a]trim=0:${T},setpts=PTS-STARTPTS[v1];` +
  `[b]trim=${T}:${S4},setpts=(PTS-STARTPTS)/4,${lbl}[v2];` +
  `[c]trim=${S4}:${S6},setpts=PTS-STARTPTS${extra ? `,tpad=stop_mode=clone:stop_duration=${extra}` : ''}[v3];` +
  `[d]trim=${S6}:${END},setpts=PTS-STARTPTS[v4];[v1][v2][v3][v4]concat=n=4:v=1:a=0[v]`;
const args = ['-y', '-i', tl.webm];
clips2.forEach(([id]) => args.push('-i', path.join(here, 'audio', id + '.wav')));
const a = clips2.map(([, s], i) => `[${i + 1}:a]aresample=44100,adelay=${Math.round(s * 1000)}:all=1[a${i}]`).join(';') + ';' + clips2.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${clips2.length}:normalize=0:duration=longest[a]`;
args.push('-filter_complex', v + ';' + a, '-map', '[v]', '-map', '[a]', '-t', String(newEnd), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '25', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', path.join(here, 'common-sensex-demo.mp4'));
execFileSync(F, args, { stdio: ['ignore', 'ignore', 'inherit'], cwd: here });
const names = Object.fromEntries(tl.timeline.map((t) => [t.clip, t.scene]));
const table = tl.timeline.map((t) => ({ scene: t.scene, start: +shift(t.start_s).toFixed(1) }));
console.log(JSON.stringify({ T, saved, extra, newEnd, table, mid: (T + (S4 - T) / 8 - 0) , checks: { label: shift(T) + (S4 - T) / 8, fw: shift(S5) + 2, summary: shift(S4) + 2 } }, null, 1));
