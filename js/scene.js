// The picture. A small shader lets the photo breathe, sends a ripple through the fur when the chest is hit,
// and paints the count onto the skin. Without WebGL the plain photo and the HTML number do the job.

const hero = document.getElementById('hero');
const figure = document.getElementById('gorilla');
const photo = figure.querySelector('img');
const canvas = figure.querySelector('canvas');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

const CHEST = { x: 0.535, y: 0.76, w: 0.46, h: 0.25 }; // where the count goes, as fractions of the photo
const MAX_HITS = 6;

const VERTEX = `attribute vec2 p; varying vec2 uv;
void main() { uv = vec2(p.x, 1. - p.y); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

const FRAGMENT = `precision highp float;
varying vec2 uv;
uniform sampler2D photo, paint;
uniform vec4 chest;             // centre and size
uniform vec4 hits[${MAX_HITS}]; // where, seconds ago, how hard
uniform float breath, aspect;
uniform vec3 ink;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}

void main() {
  vec2 at = uv;

  // Breathing swells the chest and lifts the shoulders a touch.
  vec2 c = uv - vec2(.55, .92);
  at -= c * breath * .016 * exp(-dot(c, c) * 5.);

  // Each hit dents the skin, then a ring runs outwards through the fur and leaves it quivering.
  for (int i = 0; i < ${MAX_HITS}; i++) {
    vec4 hit = hits[i];
    if (hit.w <= 0.) continue;
    vec2 d = (uv - hit.xy) * vec2(aspect, 1.);
    float r = length(d) + 1e-4;
    vec2 away = d / r / vec2(aspect, 1.);
    float ring = (r - hit.z * 1.35) / .075;
    at += away * hit.w * (
      .055 * exp(-hit.z * 11.) * exp(-r * r * 34.) * smoothstep(0., .06, r)
      - .020 * exp(-hit.z * 3.2) * exp(-ring * ring)
      + .0045 * sin(r * 42. - hit.z * 30.) * exp(-hit.z * 4.2) * exp(-r * 2.6));
  }

  vec4 skin = texture2D(photo, clamp(at, 0.001, .999));
  vec2 q = (at - chest.xy) / chest.zw + .5;
  if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) {
    float body = texture2D(paint, q).a;
    vec2 grain = vec2(q.x * .94 + q.y * .17, q.y * .94 - q.x * .17); // strokes run slightly uphill
    float bristle = noise(grain * vec2(7., 74.)) * .6 + noise(grain * vec2(17., 190.)) * .4;
    float cover = smoothstep(.34, .62, body + (noise(q * 150.) - .5) * .30) * (1. - .55 * smoothstep(.62, .95, bristle));
    float light = dot(skin.rgb, vec3(.3, .59, .11));
    skin.rgb = mix(skin.rgb, ink * (.70 + 1.55 * light) * skin.a, cover);
  }
  gl_FragColor = skin;
}`;

// ---- The painted number ----------------------------------------------------------------------

const sheet = Object.assign(document.createElement('canvas'), { width: 1024, height: 530 });
const brush = sheet.getContext('2d');
let shown = '';
let previous = '';
let rolledAt = -1;

function paintNumber(now) {
  const t = calm.matches ? 1 : Math.min(1, (now - rolledAt) / 620);
  const ease = 1 - (1 - t) ** 3 * (1 - 2.2 * t); // overshoots a little, like a counter wheel
  brush.clearRect(0, 0, sheet.width, sheet.height);
  brush.font = '100px "Gasoek One"';
  const wide = Math.max(brush.measureText(shown).width, 146);
  const size = Math.min(100 * (sheet.width * 0.8) / wide, 560);
  brush.font = `${size}px "Gasoek One"`;
  brush.textBaseline = 'alphabetic';
  const cap = size * 0.77;
  const base = (sheet.height + cap) / 2;
  let x = (sheet.width - brush.measureText(shown).width) / 2;
  for (let i = 0; i < shown.length; i++) {
    const width = brush.measureText(shown[i]).width;
    const was = previous[previous.length - shown.length + i] ?? '';
    if (was === shown[i] || t === 1) {
      brush.fillText(shown[i], x, base);
    } else {
      const step = cap * 1.25;
      brush.save();
      brush.beginPath();
      brush.rect(x - 4, base - cap * 1.08, width + 8, cap * 1.16);
      brush.clip();
      brush.fillText(was, x, base - step * ease);
      brush.fillText(shown[i], x, base + step * (1 - ease));
      brush.restore();
    }
    x += width;
  }
  return t < 1;
}

// ---- Drawing ---------------------------------------------------------------------------------

let gl;
let at; // uniform locations
let numberDirty = true;
const hits = [];

function start() {
  gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) return false;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  for (const unit of [0, 1]) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);

  at = Object.fromEntries(['photo', 'paint', 'chest', 'hits', 'breath', 'aspect', 'ink']
    .map((name) => [name, gl.getUniformLocation(program, name)]));
  gl.uniform1i(at.photo, 0);
  gl.uniform1i(at.paint, 1);
  gl.uniform4f(at.chest, CHEST.x, CHEST.y, CHEST.w, CHEST.h);
  gl.uniform1f(at.aspect, photo.naturalWidth / photo.naturalHeight);
  gl.uniform3f(at.ink, 0.98, 0.27, 0.15);
  return true;
}

let visible = true;
let frame = 0;
let drawn = 0;

function draw(now) {
  frame = 0;
  const busy = hits.length > 0 || numberDirty;
  if (busy || now - drawn > 32) { // half speed while it only breathes
    drawn = now;
    while (hits.length && now - hits[0].time > 1800) hits.shift();
    if (numberDirty) {
      numberDirty = paintNumber(now);
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    }
    const data = new Float32Array(MAX_HITS * 4);
    hits.forEach((hit, i) => data.set([hit.x, hit.y, Math.max(0, now - hit.time) / 1000, now < hit.time ? 0 : hit.strength], i * 4));
    gl.uniform4fv(at.hits, data);
    gl.uniform1f(at.breath, calm.matches ? 0 : Math.sin(now / 1150) * 0.5 + 0.5);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    figure.classList.add('live');
  }
  if (!calm.matches || numberDirty) wake();
}

function wake() {
  if (!frame && gl && visible && !document.hidden) frame = requestAnimationFrame(draw);
}

export async function raiseCurtain() {
  try {
    await Promise.all([photo.decode(), document.fonts.load('100px "Gasoek One"', '0123456789,')]);
    if (!start()) return;
  } catch {
    return; // the page is complete without it
  }
  new ResizeObserver(() => {
    const scale = Math.min(devicePixelRatio, 2);
    canvas.width = Math.min(photo.naturalWidth, Math.round(figure.clientWidth * scale));
    canvas.height = Math.round(canvas.width * photo.naturalHeight / photo.naturalWidth);
    drawn = 0;
    wake();
  }).observe(figure);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }).observe(figure);
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('webglcontextlost', () => { gl = null; figure.classList.remove('live'); });
}

/** Shows the count, rolling the digits that changed. */
export function setCount(count) {
  const text = count.toLocaleString('en-US');
  if (text === shown) return;
  previous = shown || text;
  shown = text;
  rolledAt = performance.now();
  numberDirty = true;
  const digits = text.replace(/\D/g, '').length;
  figure.style.setProperty('--ems', Math.max(1.46, digits * 0.72 + (text.length - digits) * 0.29).toFixed(2));
  wake();
}

// ---- Being hit -------------------------------------------------------------------------------

/** Hits the photo at x, y (0..1). strength 1 is a real beat, practice thumps are softer. */
export function thump({ x = CHEST.x, y = CHEST.y - 0.06, strength = 0.55, delay = 0 } = {}) {
  if (calm.matches) return;
  if (hits.length === MAX_HITS) hits.shift();
  hits.push({ x, y, strength, time: performance.now() + delay });
  wake();

  const box = figure.getBoundingClientRect();
  const from = { x: box.left + box.width * x, y: box.top + box.height * y };
  for (const leaf of hero.querySelectorAll('.leaf')) {
    const own = leaf.getBoundingClientRect();
    const dx = own.left + own.width / 2 - from.x;
    const distance = Math.hypot(dx, own.top + own.height / 2 - from.y);
    const swing = Math.sign(dx || 1) * strength * 9 * Math.exp(-distance / 900);
    leaf.animate(
      [0, 1, -0.62, 0.38, -0.2, 0.08, 0].map((k) => ({ transform: `rotate(${(swing * k).toFixed(2)}deg)` })),
      { duration: 950, delay: delay + distance / 1.5, easing: 'ease-out', composite: 'add' },
    );
  }
  hero.querySelector('.sun').animate(
    [{ scale: 1 }, { scale: 1 + 0.045 * strength, offset: 0.2 }, { scale: 1 }],
    { duration: 520, delay, easing: 'ease-out' },
  );
  if (strength > 0.8) {
    figure.animate(
      ['0 0', '0 9px', '-5px -4px', '4px 3px', '-2px -1px', '0 0'].map((translate) => ({ translate })),
      { duration: 380, delay, easing: 'ease-out' },
    );
  }
}

/** A real, confirmed beat: a flurry with both fists. Resolves as the last one lands and the count rolls over. */
export async function flurry(count) {
  const fists = [-1, 1, -1, 1, 0];
  fists.forEach((side, i) => {
    const last = i === fists.length - 1;
    thump({ x: CHEST.x + side * 0.1, y: CHEST.y - 0.05, strength: last ? 1 : 0.42 + i * 0.08, delay: i * 125 });
  });
  if (!calm.matches) await new Promise((resolve) => setTimeout(resolve, 510));
  setCount(count);
  scatter();
}

/** Leaves and petals knocked loose. */
function scatter() {
  if (calm.matches) return;
  for (let i = 0; i < 22; i++) {
    const piece = document.createElement('i');
    piece.className = i % 4 ? 'loose' : 'loose petal';
    hero.append(piece);
    const box = figure.getBoundingClientRect();
    const x = box.left + box.width * (0.2 + Math.random() * 0.7);
    const y = box.top - hero.getBoundingClientRect().top + box.height * (0.3 + Math.random() * 0.4);
    const drift = (Math.random() - 0.5) * 420;
    const spin = (Math.random() - 0.5) * 900;
    piece.animate([
      { translate: `${x}px ${y}px`, rotate: '0deg', opacity: 1, easing: 'cubic-bezier(.1,.7,.4,1)' },
      { translate: `${x + drift * 0.7}px ${y - 90 - Math.random() * 200}px`, rotate: `${spin * 0.4}deg`, opacity: 1, offset: 0.25, easing: 'cubic-bezier(.4,0,.8,.7)' },
      { translate: `${x + drift}px ${hero.clientHeight + 40}px`, rotate: `${spin}deg`, opacity: 1 },
    ], { duration: 1900 + Math.random() * 1300 }).finished.then(() => piece.remove(), () => piece.remove());
  }
}
