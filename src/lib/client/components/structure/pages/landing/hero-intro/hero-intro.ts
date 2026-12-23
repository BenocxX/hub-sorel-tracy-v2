// L'intro de la page d'accueil : des curseurs d'IA dessinent la section d'accueil.
// Rien n'est généré, tout est scénarisé dans play(). Les éléments animés portent un attribut data-intro.
// Elle joue une fois par appareil (localStorage), puis seulement avec le bouton.
import './hero-intro.css';

export const STORAGE_KEY = 'hub-intro-vue';
const PACE = 1.1; // 1 = environ 11 secondes, 1.1 = environ 12

type Box = { x: number; y: number; w: number; h: number };
type Title = ReturnType<typeof prepareTitle>;

const STOP = Symbol('stop');
const undo: (() => void)[] = []; // ce que l'intro a changé dans la page, à défaire à la fin
let root: HTMLElement, hero: HTMLElement, slab: HTMLElement, btn: HTMLElement;
let onChange: ((playing: boolean) => void) | undefined;
let run = 0;
let t0 = 0;
let layer: HTMLElement | null = null;
let svg: SVGSVGElement;
let mouse: [number, number] | null = null;

const find = (n: string) => document.querySelector<HTMLElement>(`[data-intro="${n}"]`);
const $ = (n: string) => {
  const el = find(n);
  if (!el) throw new Error(`Intro : élément introuvable (${n})`);
  return el;
};

const vw = () => root.clientWidth,
  vh = () => innerHeight;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const box = (el: Element): Box => {
  const b = el.getBoundingClientRect();
  return { x: b.left, y: b.top, w: b.width, h: b.height };
};
const shown = (el: Element | null): el is HTMLElement => !!el && el.getClientRects().length > 0;
const textBox = (el: Element): Box => {
  const r = document.createRange();
  r.selectNodeContents(el);
  const b = r.getBoundingClientRect();
  return { x: b.left, y: b.top, w: b.width, h: b.height };
};

function tween(id: number, ms: number, fn?: (t: number) => void) {
  ms *= PACE;
  return new Promise<void>((ok, no) => {
    const start = performance.now();
    const tick = (now: number) => {
      if (id !== run) return no(STOP);
      const t = ms <= 0 ? 1 : clamp((now - start) / ms, 0, 1);
      try {
        fn?.(t);
      } catch (e) {
        return no(e);
      }
      if (t < 1) requestAnimationFrame(tick);
      else ok();
    };
    requestAnimationFrame(tick);
  });
}

// Remplace le contenu le temps de l'intro. Les vrais noeuds, ceux que Svelte connaît, reviennent à la fin.
function swap(el: HTMLElement, nodes: Node[]) {
  const kids = [...el.childNodes];
  undo.push(() => el.replaceChildren(...kids));
  el.replaceChildren(...nodes);
}

// Découpe le texte en jetons, en gardant les balises (<em>...) en place
function tokens(el: HTMLElement) {
  swap(
    el,
    [...el.childNodes].map((n) => n.cloneNode(true))
  );
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
    nodes: Text[] = [],
    out: HTMLElement[] = [];
  while (walk.nextNode()) nodes.push(walk.currentNode as Text);
  for (const n of nodes) {
    const f = document.createDocumentFragment();
    for (const part of n.data.split(/(\s+)/)) {
      if (!part.trim()) {
        f.append(part);
        continue;
      }
      const s = document.createElement('span');
      s.className = 'intro-tok';
      s.textContent = part;
      f.append(s);
      out.push(s);
    }
    n.replaceWith(f);
  }
  return out;
}

class Agent {
  x = 0;
  y = 0;
  bend: number;
  el = document.createElement('div');
  tag: HTMLElement;
  constructor(
    public id: number,
    public name: string,
    public color: string,
    x: number,
    y: number
  ) {
    this.bend = name.length % 2 ? 1 : -1;
    this.el.className = 'intro-cur';
    this.el.style.setProperty('--c', color);
    this.el.style.setProperty('--d', -name.length * 0.37 + 's');
    this.el.innerHTML =
      '<svg viewBox="0 0 22 22"><path d="M2 2l6.4 17.5 2.7-7.4 7.4-2.7z" fill="currentColor" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg><span></span>';
    this.tag = this.el.lastElementChild as HTMLElement;
    this.tag.textContent = name;
    layer!.append(this.el);
    this.at(x, y);
  }
  at(x: number, y: number) {
    this.x = x;
    this.y = y;
    this.el.style.transform = `translate(${x}px,${y}px)`;
    this.el.classList.toggle('flip', x > vw() - 150 && x < vw());
  }
  seen(x: number, y: number) {
    this.at(x, clamp(y, 4, vh() - 50));
  } // reste visible même si l'élément dépasse l'écran
  wait(ms: number) {
    return tween(this.id, ms);
  }
  until(ms: number) {
    return tween(this.id, ms - (performance.now() - t0) / PACE);
  }
  go(x: number, y: number, ms?: number) {
    y = clamp(y, -120, vh() + 120);
    const { x: x0, y: y0 } = this,
      dx = x - x0,
      dy = y - y0;
    this.bend *= -1;
    const k = 0.16 * this.bend,
      cx = x0 + dx / 2 - dy * k,
      cy = y0 + dy / 2 + dx * k;
    return tween(this.id, ms ?? 240 + Math.hypot(dx, dy) * 0.45, (t) => {
      const e = ease(t),
        u = 1 - e;
      this.at(u * u * x0 + 2 * u * e * cx + e * e * x, u * u * y0 + 2 * u * e * cy + e * e * y);
    });
  }
  down(on: boolean) {
    this.el.classList.toggle('down', on);
  }
  async say(text: string, hold: number) {
    this.el.classList.add('say');
    await tween(
      this.id,
      text.length * 30,
      (t) => (this.tag.textContent = text.slice(0, Math.max(1, Math.ceil(t * text.length))))
    );
    await this.wait(hold);
    this.el.classList.remove('say');
    this.tag.textContent = this.name;
  }
  frame() {
    const s = document.createElement('div');
    s.className = 'intro-sel';
    s.style.setProperty('--c', this.color);
    s.innerHTML = '<i></i><i></i><i></i><i></i><em></em>';
    layer!.append(s);
    const label = s.lastElementChild as HTMLElement;
    return {
      set(x: number, y: number, w: number, h: number) {
        s.style.transform = `translate(${x}px,${y}px)`;
        s.style.width = w + 'px';
        s.style.height = h + 'px';
        label.textContent = `${Math.round(w)} × ${Math.round(h)}`;
      },
      end() {
        s.style.opacity = '0';
        setTimeout(() => s.remove(), 260);
      },
    };
  }
  // Tirer un cadre d'un coin à l'autre
  async drag(r: Box, ms: number, each?: (e: number) => void) {
    await this.go(r.x, r.y);
    this.down(true);
    const f = this.frame();
    await tween(this.id, ms, (t) => {
      const e = ease(t);
      f.set(r.x, r.y, r.w * e, r.h * e);
      this.seen(r.x + r.w * e, r.y + r.h * e);
      each?.(e);
    });
    this.down(false);
    return f;
  }
  async bring(el: HTMLElement | null, dx: number, dy: number, ms = 420) {
    if (!shown(el)) return;
    const r = box(el),
      f = this.frame(),
      gx = r.x + r.w * 0.7,
      gy = r.y + r.h * 0.6;
    f.set(-999, -999, 0, 0);
    await this.go(gx + dx, gy + dy);
    this.down(true);
    el.classList.add('on');
    undo.push(() => {
      el.style.translate = '';
    });
    await tween(this.id, ms, (t) => {
      const k = 1 - ease(t);
      el.style.translate = `${dx * k}px ${dy * k}px`;
      f.set(r.x - 4 + dx * k, r.y - 4 + dy * k, r.w + 8, r.h + 8);
      this.seen(gx + dx * k, gy + dy * k);
    });
    el.style.translate = '';
    this.down(false);
    f.end();
  }
  // Le texte arrive jeton par jeton, comme la réponse d'un modèle
  async stream(el: HTMLElement, ms: number) {
    const toks = tokens(el),
      spots = toks.map(box);
    await this.go(spots[0].x + 8, spots[0].y + spots[0].h * 0.7);
    el.classList.add('on');
    let n = 0;
    await tween(this.id, ms, (t) => {
      while (n < Math.ceil(t * toks.length)) toks[n++].classList.add('on');
      const s = spots[n - 1];
      if (!s) return;
      const tx = s.x + s.w + 4,
        ty = s.y + s.h * 0.7;
      this.seen(this.x + (tx - this.x) * 0.35, this.y + (ty - this.y) * 0.35);
    });
  }
}

// ---- Les gestes propres à cette page ----

// Le logo est un engrenage : on le roule jusqu'à sa place
async function rollLogo(a: Agent, el: HTMLElement) {
  const r = box(el),
    from = -(r.x + r.w + 30);
  await a.go(from - 10, r.y + r.h * 0.55, 380);
  el.classList.add('on');
  undo.push(() => {
    el.style.transform = '';
  });
  await tween(a.id, 800, (t) => {
    const k = 1 - (1 - Math.pow(1 - t, 3)),
      dx = from * k;
    el.style.transform = `translateX(${dx}px) rotate(${dx / (r.w / 2)}rad)`;
    a.at(r.x + dx - 14, r.y + r.h * 0.55);
  });
  el.style.transform = '';
}

// La diagonale : tracée à la plume sur toute la hauteur, puis le fond se déploie à partir d'elle
function slope() {
  const h = box(hero),
    tan = Math.tan(Math.PI / 6),
    R = box(slab).x + box(slab).w - h.x;
  return { h, tan, R, x: (y: number) => R - tan * y };
}
async function drawDiagonal(a: Agent, covers: HTMLElement[]) {
  const s = slope(),
    yTop = Math.max(0, (s.R - s.h.w) / s.tan),
    yLow = Math.min(vh() - s.h.y, s.R / s.tan);
  const p = (y: number) => [s.x(y) + s.h.x, y + s.h.y],
    [x0, y0] = p(yLow),
    [x1, y1] = p(yTop);
  await a.go(x0, y0, 650);
  a.down(true);
  svg.innerHTML =
    `<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0}" stroke="${a.color}" stroke-width="3" stroke-linecap="round"/>` +
    `<rect x="${x0 - 6}" y="${y0 - 14}" width="11" height="11" fill="#fff" stroke="${a.color}" stroke-width="2"/>`;
  const line = svg.firstElementChild as SVGLineElement;
  await tween(a.id, 950, (t) => {
    const e = ease(t),
      x = x0 + (x1 - x0) * e,
      y = y0 + (y1 - y0) * e;
    line.setAttribute('x2', `${x}`);
    line.setAttribute('y2', `${y}`);
    a.at(x, y);
  });
  a.down(false);
  const H = s.h.h,
    W = s.h.w,
    [left, right] = covers;
  const strip = (from: number, to: number) =>
    `polygon(${s.R + from}px 0,${s.R + to}px 0,${s.x(H) + to}px ${H}px,${s.x(H) + from}px ${H}px)`;
  left.style.clipPath = strip(-9999, 0);
  const band = document.createElement('div');
  band.style.cssText = `position:absolute;inset:0;z-index:-10;background:linear-gradient(120deg,#37acf9,#016ec1)`;
  right.after(band);
  undo.push(() => band.remove());
  const far = W - s.x(H) + 60;
  const wipe = tween(a.id, 900, (t) => {
    const d = far * ease(t),
      lag = far * ease(clamp((t - 0.22) / 0.78, 0, 1));
    right.style.clipPath = strip(d, 9999);
    band.style.clipPath = strip(lag, d);
    line.style.opacity = `${1 - t}`;
  });
  await Promise.all([wipe, a.go(x1 - 60, y1 + 150, 700)]);
  band.remove();
  svg.innerHTML = '';
}

// La photo se précise par carreaux, comme une image en train d'être générée
async function photo(a: Agent, img: HTMLImageElement) {
  if (!shown(img)) return;
  const r = box(img),
    c = document.createElement('canvas'),
    g = c.getContext('2d')!,
    dpr = Math.min(2, devicePixelRatio || 1);
  c.className = 'intro-gen';
  c.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
  c.width = Math.round(r.w * dpr);
  c.height = Math.round(r.h * dpr);
  layer!.prepend(c);
  const f = await a.drag(r, 650, (e) => {
    c.style.clipPath = `inset(0 ${100 - e * 100}% ${100 - e * 100}% 0 round 16px)`;
    g.fillStyle = '#e2e8f0';
    g.fillRect(0, 0, c.width, c.height);
  });
  f.end();
  c.style.clipPath = '';
  if (img.naturalWidth) {
    const iw = img.naturalWidth,
      ih = img.naturalHeight,
      k = Math.max(r.w / iw, r.h / ih),
      sw = r.w / k,
      sh = r.h / k;
    const levels = [6, 12, 24, 60, 0].map((n) => {
      const l = document.createElement('canvas');
      l.width = n || c.width;
      l.height = n ? (n * 5) / 6 : c.height;
      const q = l.getContext('2d')!;
      q.imageSmoothingQuality = 'high';
      q.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, 0, 0, l.width, l.height);
      return l;
    });
    const C = 12,
      R = 10,
      tiles: { x: number; y: number; late: number; was: number }[] = [];
    for (let y = 0; y < R; y++) {
      for (let x = 0; x < C; x++) {
        tiles.push({
          x,
          y,
          late:
            0.45 * (Math.hypot(x - 5.5, y - 5) / 7.5) +
            0.25 * Math.abs(Math.sin(x * 12.9 + y * 78.2)),
          was: -1,
        });
      }
    }
    g.imageSmoothingEnabled = false;
    const gen = tween(a.id, 2100, (t) => {
      for (const q of tiles) {
        const level = Math.min(4, Math.floor((t * 1.75 - q.late) * 5));
        if (level < 0 || level === q.was) continue;
        q.was = level;
        const l = levels[level],
          X = Math.round((q.x * c.width) / C),
          Y = Math.round((q.y * c.height) / R);
        const X2 = Math.round(((q.x + 1) * c.width) / C),
          Y2 = Math.round(((q.y + 1) * c.height) / R);
        g.drawImage(
          l,
          (X / c.width) * l.width,
          (Y / c.height) * l.height,
          ((X2 - X) / c.width) * l.width,
          ((Y2 - Y) / c.height) * l.height,
          X,
          Y,
          X2 - X,
          Y2 - Y
        );
      }
    });
    const cx = r.x + r.w / 2,
      cy = r.y + r.h / 2;
    const stir = tween(a.id, 1950, (t) => {
      const e = Math.min(1, t * 5),
        w = t * Math.PI * 4,
        tx = cx + Math.cos(w) * r.w * 0.32 * (1 - t * 0.4),
        ty = cy + Math.sin(w) * r.h * 0.3 * (1 - t * 0.4);
      a.seen(a.x + (tx - a.x) * 0.16 * e, a.y + (ty - a.y) * 0.16 * e);
    });
    await Promise.all([gen, stir]);
  }
  img.classList.add('on');
  c.remove();
}

// Le titre est d'abord sage, puis corrigé : c'est le punch de l'intro
function prepareTitle(h1: HTMLElement) {
  const label = h1.textContent!.trim();
  const width = box(h1).w;
  const [a, b, c] = [0, 1, 2].map(() => document.createElement('span'));
  swap(h1, [a, document.createElement('br'), b, c]);
  h1.setAttribute('aria-label', label);
  h1.style.width = `${width}px`; // la grille se règle sur la largeur du titre : on la fige
  undo.push(() => {
    h1.removeAttribute('style');
    h1.removeAttribute('aria-label');
  });
  return {
    h1,
    a,
    b,
    c,
    r: box(h1),
    A: 'Être compétent,',
    B: "c'est ",
    OLD: 'sérieux.',
    NEW: "l'fun!",
  };
}
async function typeTitle(a: Agent, T: Title, scale: number) {
  const { h1 } = T;
  T.a.textContent = T.A;
  T.b.textContent = T.B;
  T.c.textContent = T.OLD;
  h1.style.minHeight = box(h1).h + 'px';
  T.r = textBox(h1);
  h1.style.transformOrigin = '0 0';
  h1.style.transform = `scale(${scale})`;
  T.a.textContent = '\u200b';
  T.b.textContent = T.c.textContent = '';
  const f = await a.drag(
    { x: T.r.x - 8, y: T.r.y - 6, w: T.r.w * scale + 16, h: T.r.h * scale + 12 },
    380
  );
  h1.classList.add('on');
  h1.style.setProperty('--c', a.color);
  const all = T.A + T.B + T.OLD,
    x = T.r.x + T.r.w * scale + 22,
    y = T.r.y + T.r.h * scale;
  await Promise.all([
    a.go(x, y, 400),
    tween(a.id, 1150, (t) => {
      const n = Math.ceil(t * all.length),
        i = T.A.length,
        j = i + T.B.length;
      T.a.textContent = all.slice(0, Math.min(n, i)) || '\u200b';
      T.b.textContent = all.slice(i, Math.max(i, Math.min(n, j)));
      T.c.textContent = all.slice(j, Math.max(j, n));
      T.a.className = n <= i ? 'intro-caret' : '';
      T.c.className = n > i ? 'intro-caret' : '';
    }),
  ]);
  T.c.className = '';
  f.end();
}
async function growTitle(a: Agent, T: Title, from: number) {
  const { r, h1 } = T,
    f = a.frame(),
    set = (s: number) => f.set(r.x - 8, r.y - 6, r.w * s + 16, r.h * s + 12);
  f.set(-999, -999, 0, 0);
  await a.go(r.x + r.w * from + 8, r.y + r.h * from + 6);
  set(from);
  await a.wait(80);
  a.down(true);
  await tween(a.id, 650, (t) => {
    const e = ease(t),
      s = (from + (1 - from) * e) * (1 + 0.07 * Math.sin(Math.PI * e) * e);
    h1.style.transform = `scale(${s})`;
    set(s);
    a.at(r.x + r.w * s + 8, r.y + r.h * s + 6);
  });
  h1.style.transform = '';
  a.down(false);
  f.end();
}
async function fixTitle(a: Agent, T: Title) {
  const r = box(T.c);
  T.h1.style.setProperty('--c', a.color);
  await a.go(r.x + r.w + 4, r.y + r.h * 0.6, 420);
  a.down(true);
  const letters = [...T.OLD];
  T.c.textContent = '';
  const spans = letters.map((l) => {
    const s = document.createElement('span');
    s.textContent = l;
    T.c.append(s);
    return s;
  });
  await tween(a.id, 320, (t) => {
    const e = ease(t);
    a.at(r.x + r.w * (1 - e), r.y + r.h * 0.6);
    spans.forEach((s, i) =>
      s.classList.toggle('intro-pick', i >= Math.floor(letters.length * (1 - e)))
    );
  });
  a.down(false);
  await a.wait(200);
  T.c.textContent = '';
  T.c.className = 'intro-caret';
  await a.wait(130);
  await tween(a.id, 480, (t) => {
    T.c.textContent = T.NEW.slice(0, Math.ceil(t * T.NEW.length));
    const b = box(T.c);
    a.at(b.x + b.w + 14, b.y + b.h * 0.6);
  });
  T.c.className = '';
}

function finish() {
  run++;
  root.classList.remove('intro');
  while (undo.length) undo.pop()!();
  document.querySelectorAll('[data-intro].on').forEach((e) => e.classList.remove('on'));
  layer?.remove();
  layer = null;
  onChange?.(false);
}
const markSeen = () => {
  try {
    localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    /* stockage bloqué : l'intro rejouera */
  }
};

// ---- Le scénario, en millisecondes depuis le début (environ 10 secondes) ----
async function play() {
  finish();
  const id = ++run;
  scrollTo(0, 0);
  layer = document.createElement('div');
  layer.id = 'intro-layer';
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = '<svg></svg>';
  svg = layer.firstElementChild as SVGSVGElement;
  document.body.append(layer);
  root.classList.add('intro');
  onChange?.(true);
  const covers = [0, 1].map(() => {
    const d = document.createElement('div');
    d.className = 'intro-cover';
    return d;
  });
  slab.after(...covers);
  undo.push(() =>
    covers.forEach((c) => {
      c.remove();
    })
  );
  // Le bouton passe par-dessus tout pendant l'intro, puis retourne dans la page
  const home = btn.parentElement!,
    focused = document.activeElement === btn;
  document.body.append(btn);
  if (focused) btn.focus({ preventScroll: true });
  undo.push(() => {
    const f = document.activeElement === btn;
    home.append(btn);
    if (f) btn.focus({ preventScroll: true });
  });
  const w = vw(),
    h = vh(),
    SMALL = 0.55,
    phone = w < 700;
  const gpt = new Agent(id, 'ChatGPT', '#0b7f63', -160, h * 0.62),
    claude = new Agent(id, 'Claude', '#c2542f', w * 0.3, h + 60);
  const opus = new Agent(id, 'Opus', '#6d3fd1', w + 40, h * 0.75),
    fable = new Agent(id, 'Fable', '#cf2a74', -120, h * 0.2);
  const astra = new Agent(id, 'Astra', '#1466d8', w + 40, h * 0.3),
    sol = new Agent(id, 'Sol', '#a45f00', w * 0.6, -70);
  const team = [gpt, claude, opus, fable, astra, sol];
  t0 = performance.now();
  try {
    const T = prepareTitle($('titre'));
    await Promise.all([
      (async () => {
        // ChatGPT : le titre, puis les boutons
        await gpt.until(250);
        await gpt.go(w * 0.36, h * 0.46, 750);
        await gpt.say('Page blanche. On y va ?', 350);
        await typeTitle(gpt, T, SMALL);
        await gpt.until(4500);
        await gpt.bring(find('b1'), 130, 90);
        await gpt.bring(find('b2'), 110, 80);
        await gpt.go(w * 0.3, h * 0.86);
      })(),
      (async () => {
        // Claude : la grande diagonale
        await claude.until(1500);
        await drawDiagonal(claude, covers);
        await claude.until(4300);
        await claude.go(w * (phone ? 0.55 : 0.47), h * (phone ? 0.1 : 0.24), 700);
      })(),
      (async () => {
        // Fable : la barre du haut
        await fable.until(1350);
        await rollLogo(fable, $('logo'));
        await fable.bring(find('nav'), 90, 110, 380);
        await fable.bring(find('savant'), -120, 130, 420);
        await fable.bring(find('menu'), -60, 110, 340);
        for (const n of ['sep', 's1', 's2', 's3']) {
          const el = find(n);
          if (!shown(el)) continue;
          const r = box(el);
          await fable.go(r.x + r.w / 2, r.y + r.h / 2 + 4, 170);
          fable.down(true);
          el.classList.add('on');
          await fable.wait(60);
          fable.down(false);
        }
        await fable.go(w * 0.8, h * (phone ? 0.7 : 0.2), 500);
      })(),
      (async () => {
        // Astra : la photo et sa légende
        await astra.until(2300);
        await photo(astra, $('photo') as HTMLImageElement);
        await astra.stream($('legende'), 350);
      })(),
      (async () => {
        // Sol : plus gros !
        await sol.until(2500);
        await sol.go(w * 0.44, h * 0.42, 800);
        await sol.until(3800);
        await sol.say('Plus gros !', 250);
        await growTitle(sol, T, SMALL);
        await sol.go(w * (phone ? 0.12 : 0.42), h * 0.12, 500);
      })(),
      (async () => {
        // Opus : le paragraphe, jeton par jeton
        await opus.until(3200);
        await opus.go(w * 0.5, h * 0.7, 700);
        await opus.until(4100);
        await opus.stream($('texte'), 1850);
      })(),
    ]);
    await claude.say('Sérieux ? Non.', 200);
    await fixTitle(claude, T);
    covers.forEach((c) => {
      c.style.opacity = '0';
    });
    await claude.wait(250);
    // Un tour de piste, puis tout le monde sort
    const cx = w / 2,
      cy = h / 2,
      rx = Math.min(w * 0.36, 460),
      ry = h * 0.3,
      spot = (i: number, a: number): [number, number] => [
        cx + Math.cos((i * Math.PI) / 3 + a) * rx,
        cy + Math.sin((i * Math.PI) / 3 + a) * ry,
      ];
    await Promise.all(
      team.map(async (p, i) => {
        await p.go(...spot(i, 0), 420);
        await tween(id, 750, (t) => p.at(...spot(i, t * t * (3 - 2 * t) * Math.PI * 1.2)));
        const [x, y] = spot(i, Math.PI * 1.2);
        await p.go(cx + (x - cx) * 3.2, cy + (y - cy) * 3.4, 480);
      })
    );
    markSeen();
    finish();
    yourTurn();
  } catch (e) {
    if (e === STOP) return;
    markSeen();
    finish();
    console.error(e); // un bogue de l'intro ne doit jamais cacher la page
  }
}
const skip = () => {
  if (root.classList.contains('intro')) {
    markSeen();
    finish();
  }
};

// À la fin, la souris du visiteur reçoit elle aussi son étiquette
function yourTurn() {
  if (!matchMedia('(pointer:fine)').matches) return;
  const id = run;
  layer = document.createElement('div');
  layer.id = 'intro-layer';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  const me = new Agent(id, 'Toi, à ton tour', '#016ec1', -400, -400),
    mine = layer;
  let since = 0;
  (me.el.firstElementChild as SVGElement).style.visibility = 'hidden';
  (function loop() {
    if (id !== run) return;
    if (mouse) {
      me.at(...mouse);
      since ||= performance.now();
    }
    if (since && performance.now() - since > 5000) return mine.remove();
    requestAnimationFrame(loop);
  })();
}

/** Branche l'intro sur la page. Retourne le bouton d'action et le nettoyage à faire en quittant la page. */
export function mountIntro(button: HTMLElement, changed: (playing: boolean) => void) {
  root = document.documentElement;
  btn = button;
  onChange = changed;
  hero = btn.closest<HTMLElement>('[data-intro-hero]')!;
  slab = hero.querySelector<HTMLElement>('[data-intro-slab]')!;

  const events = new AbortController();
  const on = { signal: events.signal, passive: true };
  let width = innerWidth;
  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse') mouse = [e.clientX, e.clientY];
    },
    on
  );
  addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') skip();
    },
    on
  );
  addEventListener('wheel', skip, on);
  addEventListener('touchmove', skip, on);
  addEventListener(
    'resize',
    () => {
      if (innerWidth !== width) {
        width = innerWidth;
        skip();
      }
    },
    on
  );

  // Le script du <head> a décidé avant le premier affichage. Sans lui (navigation interne), on décide ici.
  if (!window.hubIntro && shouldPlay()) root.classList.add('intro');
  window.hubIntro = 'mounted';
  if (root.classList.contains('intro')) {
    const img = find('photo') as HTMLImageElement | null;
    Promise.race([
      Promise.allSettled([img?.decode(), document.fonts.ready]),
      new Promise((r) => setTimeout(r, 1500)),
    ]).then(() => {
      if (!events.signal.aborted && root.classList.contains('intro')) play();
    });
  }

  return {
    toggle: () => {
      if (root.classList.contains('intro')) skip();
      else play();
    },
    destroy: () => {
      events.abort();
      finish();
    },
  };
}

function shouldPlay() {
  try {
    return (
      !location.hash &&
      !localStorage.getItem(STORAGE_KEY) &&
      !matchMedia('(prefers-reduced-motion:reduce)').matches
    );
  } catch {
    return false;
  }
}
