// Royalty-free sound library: every effect is synthesized by FFmpeg (no samples, no licensing, no cost).
const { execFileSync } = require('child_process'); const fs = require('fs'); const path = require('path');
const N = '(random(0)*2-1)';
const DEF = { // type -> [duration, aevalsrc expression, optional -af]
  whoosh: [0.75, `0.7*${N}*sin(PI*t/0.75)^2`, 'highpass=f=350,lowpass=f=7000,aecho=0.6:0.5:40:0.3'],
  impact: [0.9, `0.95*sin(2*PI*(42+110*exp(-t*20))*t)*exp(-t*5)+0.5*${N}*exp(-t*45)`, ''],
  bass: [1.1, `0.95*sin(2*PI*48*t)*exp(-t*3)*(1-exp(-t*200))`, ''],
  riser: [1.4, `0.45*sin(2*PI*(180*t+260*t*t)*t/1)*(t/1.4)+0.3*${N}*(t/1.4)^2`, 'lowpass=f=9000'],
  click: [0.06, `0.7*sin(2*PI*2600*t)*exp(-t*140)+0.3*${N}*exp(-t*220)`, ''],
  pop: [0.16, `0.85*sin(2*PI*(240+900*exp(-t*45))*t)*exp(-t*22)`, ''],
  beep: [0.28, `0.5*sin(2*PI*1760*t)*lt(mod(t,0.14),0.07)*exp(-t*3)`, ''],
  transition: [0.55, `0.45*sin(2*PI*(380*t+2300*t*t))*exp(-3.2*t)+0.2*${N}*exp(-6*t)`, 'aecho=0.6:0.4:30:0.25'],
  cinematic: [2.2, `0.85*sin(2*PI*(36+70*exp(-t*9))*t)*exp(-t*2)+0.28*${N}*exp(-t*8)+0.18*sin(2*PI*880*t)*exp(-t*3.2)+0.12*sin(2*PI*1320*t)*exp(-t*4)`, 'aecho=0.7:0.5:90|180:0.35|0.2'],
  drop: [1.7, `0.9*sin(2*PI*(30+170*exp(-t*1.6))*t)*(1-exp(-t*40))*exp(-t*1.1)`, ''],
  kick: [0.4, `0.95*sin(2*PI*(46+130*exp(-t*28))*t)*exp(-t*9)`, ''],
  hat: [0.07, `0.5*${N}*exp(-t*60)`, 'highpass=f=6500'],
  clap: [0.2, `0.8*${N}*(exp(-t*30)+0.6*exp(-(t-0.02)*30)*gt(t,0.02))`, 'highpass=f=900,lowpass=f=6500'],
  sand: [0.9, `0.5*${N}*sin(PI*t/0.9)^2`, 'highpass=f=1800,lowpass=f=9000,tremolo=f=22:d=.5'],
  sub: [0.45, `0.8*sin(2*PI*55*t)*exp(-t*3)*(1-exp(-t*150))`, ''],
};
function file(type, dir) {
  fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, type.replace(':', '_') + '.wav'); if (fs.existsSync(f)) return f;
  let d, ex, af = '';
  if (type.startsWith('pluck:')) { const hz = +type.split(':')[1]; d = 0.5; ex = `0.5*(sin(2*PI*${hz}*t)+0.4*sin(4*PI*${hz}*t)+0.2*sin(6*PI*${hz}*t))*exp(-t*7)*(1-exp(-t*300))`; }
  else if (type.startsWith('bell:')) { const hz = +type.split(':')[1]; d = 1.6; ex = `0.5*(sin(2*PI*${hz}*t)*exp(-t*2.4)+0.35*sin(2*PI*${hz}*2.76*t)*exp(-t*4.2)+0.18*sin(2*PI*${hz}*5.4*t)*exp(-t*7))*(1-exp(-t*400))`; af = 'aecho=0.6:0.4:120:0.28'; }
  else if (type.startsWith('bassn:')) { const hz = +type.split(':')[1]; d = 0.42; ex = `0.8*sin(2*PI*${hz}*t)*exp(-t*3.5)*(1-exp(-t*200))`; }
  else { const e = DEF[type]; if (!e) throw new Error('unknown sfx ' + type); [d, ex, af] = e; }
  const args = ['-v', 'error', '-y', '-f', 'lavfi', '-i', `aevalsrc='${ex}':d=${d}:s=44100`]; if (af) args.push('-af', af); args.push('-ar', '44100', '-ac', '1', f);
  execFileSync('ffmpeg', args); return f;
}
module.exports = { file, types: Object.keys(DEF) };
