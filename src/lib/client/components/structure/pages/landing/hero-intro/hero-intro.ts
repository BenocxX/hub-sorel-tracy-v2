// L'intro de la page d'accueil : des curseurs d'IA dessinent la section d'accueil.
// Tout est scénarisé dans play() : chaque curseur apparaît, fait sa tâche, puis disparaît.
// Les éléments animés portent un attribut data-intro.
// Elle joue une fois par appareil (localStorage), puis seulement avec le bouton.
import './hero-intro.css';

export const STORAGE_KEY = 'hub-intro-vue';
// Lenteur de la construction et de la correction finale : plus grand = plus lent
const BUILD_PACE = 1.1;
const FINALE_PACE = 1;

type Box = { x: number; y: number; w: number; h: number };
type Side = 'left' | 'right' | 'top' | 'bottom';
type Title = ReturnType<typeof prepareTitle>;

const STOP = Symbol('stop');
const undo: (() => void)[] = []; // ce que l'intro a changé dans la page, à défaire à la fin
let root: HTMLElement, hero: HTMLElement, slab: HTMLElement, btn: HTMLElement;
// playing : la page est en mode intro. busy : un curseur est en train de bouger.
let onChange: ((playing: boolean, busy: boolean) => void) | undefined;
let run = 0;
let pace = BUILD_PACE;
// Les réglages retenus. La barre de test permet d'essayer les autres, en développement
export const options = {
  texts: 'boite' as 'boite' | 'diagonale' | 'mots', // Opus et Astra
  logos: 'un' as 'ensemble' | 'un', // Gemini
  note: false, // la bulle de Claude
  edges: true, // les curseurs entrent par le bord de l'écran, au lieu d'apparaître sur place
};
// Les curseurs défilent avec la page, sauf ceux qui travaillent dans la barre du haut, qui est fixe
let layer: HTMLElement | null = null;
let barLayer: HTMLElement | null = null;
let svg: SVGSVGElement;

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
// Position dans la page, pour que le défilement ne décale rien (dans l'écran pour la barre du haut, fixe)
const place = (el: Element, b: DOMRect): Box => ({
  x: b.left,
  y: b.top + (el.closest('header') ? 0 : scrollY),
  w: b.width,
  h: b.height,
});
const box = (el: Element) => place(el, el.getBoundingClientRect());
const shown = (el: Element | null): el is HTMLElement => !!el && el.getClientRects().length > 0;
const textBox = (el: Element): Box => {
  const r = document.createRange();
  r.selectNodeContents(el);
  return place(el, r.getBoundingClientRect());
};

function tween(id: number, ms: number, fn?: (t: number) => void) {
  ms *= pace;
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

// Découpe le texte en mots ou en lettres, en gardant les balises (<em>...) en place
function tokens(el: HTMLElement, by: 'mot' | 'lettre' = 'mot') {
  swap(
    el,
    [...el.childNodes].map((n) => n.cloneNode(true))
  );
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
    nodes: Text[] = [],
    out: HTMLElement[] = [];
  while (walk.nextNode()) nodes.push(walk.currentNode as Text);
  for (const n of nodes) {
    if (!n.data.trim()) continue;
    const f = document.createElement('span'); // un seul élément, pour ne pas défaire les boutons en flex
    for (const part of by === 'mot' ? n.data.split(/(\s+)/) : n.data.replace(/\s+/g, ' ')) {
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

// Change le style d'un élément le temps de l'intro
function style(el: HTMLElement, css: Partial<CSSStyleDeclaration>) {
  const before = el.getAttribute('style');
  undo.push(() => {
    if (before === null) el.removeAttribute('style');
    else el.setAttribute('style', before);
  });
  Object.assign(el.style, css);
}

class Agent {
  entered = false; // déjà venu dans l'écran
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
    y: number,
    public layer: HTMLElement,
    public side?: Side // par où il entre ; sinon, par le bord le plus proche
  ) {
    this.bend = name.length % 2 ? 1 : -1;
    this.el.className = 'intro-cur';
    this.el.style.setProperty('--c', color);
    this.el.style.setProperty('--d', -name.length * 0.37 + 's');
    this.el.innerHTML =
      '<svg viewBox="0 0 22 22"><path d="M2 2l6.4 17.5 2.7-7.4 7.4-2.7z" fill="currentColor" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg><span></span>';
    this.tag = this.el.lastElementChild as HTMLElement;
    this.tag.textContent = name;
    this.layer.append(this.el);
    if (options.edges) {
      this.at(-400, -400);
    } else {
      this.at(x, y);
      this.el.animate({ opacity: [0, 1] }, 220);
    }
    this.entered = !options.edges;
  }
  async leave() {
    await this.wait(120);
    await tween(this.id, 240, (t) => (this.el.style.opacity = `${1 - t}`));
    this.el.remove();
  }
  at(x: number, y: number) {
    this.entered = true;
    this.x = x;
    this.y = y;
    this.el.style.transform = `translate(${x}px,${y}px)`;
  }
  // Le bas de ce que le visiteur voit
  bottom() {
    return vh() + (this.layer === barLayer ? 0 : scrollY);
  }
  seen(x: number, y: number) {
    this.at(x, clamp(y, 4, this.bottom() - 50));
  } // reste visible même si l'élément dépasse l'écran
  wait(ms: number) {
    return tween(this.id, ms);
  }
  // Entrer par un bord de l'écran, droit vers l'endroit où il va travailler
  enter(x: number, y: number, ms = 0) {
    const bottom = this.bottom(),
      top = bottom - vh(),
      away = { left: x, right: vw() - x, top: y - top, bottom: bottom - y };
    const nearest = (Object.keys(away) as Side[]).reduce((a, b) => (away[b] < away[a] ? b : a));
    // Le visiteur a défilé ailleurs : par la gauche, hors de sa vue
    const side = y < top || y > bottom ? 'left' : (this.side ?? nearest);
    const slant = 50 * this.bend;
    const [x0, y0] = {
      left: [-140, y + slant],
      right: [vw() + 30, y + slant],
      top: [x + slant, top - 70],
      bottom: [x + slant, bottom + 20],
    }[side];
    this.at(x0, y0);
    return tween(this.id, Math.max(ms, 380 + Math.hypot(x - x0, y - y0) * 0.6), (t) => {
      const e = 1 - Math.pow(1 - t, 3); // arrive vite, freine sur sa cible
      this.at(x0 + (x - x0) * e, y0 + (y - y0) * e);
    });
  }
  go(x: number, y: number, ms?: number) {
    y = clamp(y, -120, this.bottom() + 120);
    if (!this.entered) return this.enter(x, y, ms);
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
  frame() {
    const s = document.createElement('div');
    s.className = 'intro-sel';
    s.style.transform = 'translate(-999px,-999px)'; // hors de vue jusqu'au premier set()
    s.style.setProperty('--c', this.color);
    s.innerHTML = '<i></i><i></i><i></i><i></i><em></em>';
    this.layer.append(s);
    const label = s.lastElementChild as HTMLElement;
    return {
      set(x: number, y: number, w: number, h: number) {
        s.style.transform = `translate(${x}px,${y}px)`;
        s.style.width = w + 'px';
        s.style.height = h + 'px';
        label.textContent = `${Math.round(w)} × ${Math.round(h)}`;
      },
      el: s,
      label(text: string) {
        label.textContent = text;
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
  async click() {
    this.down(true);
    await this.wait(80);
    this.down(false);
  }
  // Étirer un bouton à partir d'un point, écrire dedans, puis le glisser à sa place
  async makeButton(el: HTMLElement | null, dx: number, dy: number) {
    if (!shown(el)) return;
    const r = box(el),
      letters = tokens(el, 'lettre'),
      icons = [...el.querySelectorAll<SVGElement>('svg')];
    for (const i of icons) i.style.opacity = '0';
    await this.go(r.x + dx, r.y + dy);
    style(el, { translate: `${dx}px ${dy}px`, clipPath: 'inset(0 100% 100% 0)' });
    el.classList.add('on');
    const f = await this.drag({ x: r.x + dx, y: r.y + dy, w: r.w, h: r.h }, 480, (e) => {
      const rest = 100 - e * 100;
      el.style.clipPath = `inset(0 ${rest}% ${rest}% 0 round 6px)`;
    });
    el.style.clipPath = '';
    let n = 0;
    await tween(this.id, letters.length * 32, (t) => {
      while (n < Math.ceil(t * letters.length)) letters[n++].classList.add('on');
    });
    for (const i of icons) {
      i.style.opacity = '';
      i.animate({ opacity: [0, 1], scale: [0.3, 1] }, 260);
    }
    const gx = r.x + r.w * 0.7,
      gy = r.y + r.h * 0.6;
    await this.go(gx + dx, gy + dy, 220);
    this.down(true);
    await tween(this.id, 460, (t) => {
      const k = 1 - ease(t);
      el.style.translate = `${dx * k}px ${dy * k}px`;
      f.set(r.x + dx * k, r.y + dy * k, r.w, r.h);
      this.seen(gx + dx * k, gy + dy * k);
    });
    el.style.translate = '';
    this.down(false);
    f.end();
  }
  // Un clic, et l'icône éclot dans un petit cercle
  async pop(el: HTMLElement | null, ms = 280) {
    if (!shown(el)) return;
    const r = box(el),
      x = r.x + r.w / 2,
      y = r.y + r.h / 2;
    await this.go(x, y + 4, ms);
    this.down(true);
    el.classList.add('on');
    el.animate(
      { opacity: [0, 1, 1], scale: [0.2, 1.25, 1], rotate: ['-30deg', '6deg', '0deg'] },
      { duration: 420 * pace, easing: 'ease-out' }
    );
    const ring = document.createElement('div');
    ring.className = 'intro-ring';
    ring.style.cssText = `--c:${this.color};left:${x - 22}px;top:${y - 22}px`;
    this.layer.append(ring);
    ring
      .animate(
        { opacity: [0.7, 0], scale: [0.3, 1.3] },
        { duration: 480 * pace, easing: 'ease-out' }
      )
      .finished.then(
        () => ring.remove(),
        () => ring.remove()
      );
    await this.wait(110);
    this.down(false);
  }
  // Tirer une zone de texte, puis taper dedans lettre par lettre
  async typeBox(el: HTMLElement, ms: number) {
    const r = box(el),
      letters = tokens(el, 'lettre');
    for (const l of letters) l.style.transition = 'none'; // tapées net, sans fondu
    el.style.setProperty('--c', this.color);
    undo.push(() => el.style.removeProperty('--c'));
    el.classList.add('on');
    const f = await this.drag({ x: r.x - 8, y: r.y - 6, w: r.w + 16, h: r.h + 12 }, 480);
    let n = 0;
    await tween(this.id, ms, (t) => {
      const to = Math.ceil(t * letters.length);
      if (to === n) return;
      letters[n - 1]?.classList.remove('typing');
      while (n < to) letters[n++].classList.add('on');
      letters[n - 1].classList.add('typing');
    });
    await this.wait(250);
    letters[n - 1]?.classList.remove('typing');
    f.end();
  }
  // Faire apparaître un texte : tapé dans une zone de texte, en diagonale (masque) ou mot à mot
  async write(el: HTMLElement, boxMs: number, diagonalMs: number, wordsMs: number) {
    if (options.texts === 'boite') return this.typeBox(el, boxMs);
    if (options.texts === 'mots') return this.writeWords(el, wordsMs);
    const r = box(el),
      soft = 22;
    const mask = (p: number) => {
      const g = `linear-gradient(to bottom right, #000 ${p}%, transparent ${p + soft}%)`;
      el.style.setProperty('-webkit-mask-image', g);
      el.style.setProperty('mask-image', g);
    };
    await this.go(r.x, r.y);
    style(el, {});
    mask(-soft);
    el.classList.add('on');
    await tween(this.id, diagonalMs, (t) => {
      const e = t * t * (3 - 2 * t);
      mask(-soft + e * (100 + soft));
      this.seen(r.x + r.w * e, r.y + r.h * e);
    });
  }
  async writeWords(el: HTMLElement, ms: number) {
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
      this.seen(this.x + (tx - this.x) * 0.2, this.y + (ty - this.y) * 0.2);
    });
  }
}

// ---- Les gestes propres à cette page ----

// Le logo est un engrenage : on le roule jusqu'à sa place
async function rollLogo(a: Agent, el: HTMLElement) {
  const r = box(el),
    from = -(r.x + r.w + 30);
  a.at(r.x + from - 14, r.y + r.h * 0.55); // caché derrière le logo, hors de l'écran : ils entrent ensemble
  el.style.transform = `translateX(${from}px)`; // déjà hors de l'écran quand il devient visible
  el.classList.add('on');
  undo.push(() => {
    el.style.transform = '';
  });
  await tween(a.id, 950, (t) => {
    const k = 1 - (1 - Math.pow(1 - t, 3)),
      dx = from * k;
    el.style.transform = `translateX(${dx}px) rotate(${dx / (r.w / 2)}rad)`;
    a.at(r.x + dx - 14, r.y + r.h * 0.55);
  });
  el.style.transform = '';
}

// Le menu : une zone de texte, le mot écrit dedans, puis le trait bleu tiré dessous
async function drawNav(a: Agent, nav: HTMLElement | null) {
  if (!shown(nav)) return;
  for (const link of nav.querySelectorAll('a')) {
    const line = link.nextElementSibling as HTMLElement | null,
      r = textBox(link),
      letters = tokens(link, 'lettre');
    if (line) style(line, { clipPath: 'inset(0 100% 0 0)' });
    nav.classList.add('on');
    const f = await a.drag({ x: r.x - 6, y: r.y - 4, w: r.w + 12, h: r.h + 8 }, 340);
    let n = 0;
    await tween(a.id, letters.length * 65, (t) => {
      while (n < Math.ceil(t * letters.length)) letters[n++].classList.add('on');
    });
    f.end();
    if (!line) continue;
    const l = box(line);
    await a.go(l.x, l.y + 1, 260);
    a.down(true);
    await tween(a.id, 420, (t) => {
      const e = ease(t);
      line.style.clipPath = `inset(0 ${100 - e * 100}% 0 0)`;
      a.at(l.x + l.w * e, l.y + 1);
    });
    a.down(false);
  }
}

// Les réseaux sociaux, édités tous ensemble : trois petits carrés, sélectionnés, agrandis,
// espacés comme avec un gap, puis changés en icônes un par un
async function placeSocials(a: Agent, all: (HTMLElement | null)[]) {
  const els = all.filter(shown);
  if (!els.length) return;
  const goal = els.map((el) => box(el.querySelector('svg') ?? el)),
    n = goal.length,
    end = goal[n - 1],
    mid = (goal[0].x + end.x + end.w) / 2,
    y = end.y + end.h / 2,
    lastStep = n > 1 ? goal[1].x - goal[0].x : 0;
  let size = 10,
    step = 15;
  const cx = (i: number) => mid + (i - (n - 1) / 2) * step;
  const add = (name: string) => {
    const el = document.createElement('div');
    el.className = name;
    a.layer.append(el);
    return el;
  };
  const put = (el: HTMLElement, x: number, w: number, h: number) =>
    Object.assign(el.style, {
      left: `${x - w / 2}px`,
      top: `${y - h / 2}px`,
      width: `${w}px`,
      height: `${h}px`,
    });

  const squares: HTMLElement[] = [];
  for (let i = 0; i < n; i++) {
    await a.go(cx(i), y, i ? 110 : 280);
    const s = add('intro-square');
    put(s, cx(i), size, size);
    s.animate({ scale: [0, 1.3, 1] }, 200);
    squares.push(s);
    await a.click();
  }

  const around = () => ({
    x: cx(0) - size / 2 - 6,
    y: y - size / 2 - 6,
    w: cx(n - 1) - cx(0) + size + 12,
    h: size + 12,
  });
  const group = await a.drag(around(), 320),
    frames = squares.map(() => a.frame()),
    gaps = squares.slice(1).map(() => add('intro-gap'));
  group.el.classList.add('intro-group');
  for (const f of frames) f.el.classList.add('intro-small');
  const draw = (label: string) => {
    const g = around();
    group.set(g.x, g.y, g.w, g.h);
    group.label(label);
    squares.forEach((s, i) => {
      put(s, cx(i), size, size);
      frames[i].set(cx(i) - size / 2, y - size / 2, size, size);
      frames[i].label('');
    });
    gaps.forEach((g, i) => put(g, (cx(i) + cx(i + 1)) / 2, Math.max(0, step - size), size));
  };
  const corner = () => a.at(cx(n - 1) + size / 2, y + size / 2);

  // Agrandir : on tire le coin d'un seul, les trois suivent
  draw(`${n} éléments`);
  await a.go(cx(n - 1) + size / 2, y + size / 2, 200);
  a.down(true);
  const [size0, step0] = [size, step];
  await tween(a.id, 480, (t) => {
    size = size0 + (end.w - size0) * ease(t);
    step = step0 + (end.w + 2 - step0) * ease(t);
    draw(`${Math.round(size)} × ${Math.round(size)}`);
    corner();
  });
  a.down(false);
  await a.wait(100);

  // Espacer
  a.down(true);
  const step1 = step;
  for (const g of gaps) g.classList.add('on');
  await tween(a.id, 560, (t) => {
    step = step1 + (lastStep - step1) * ease(t);
    draw(`Écart ${Math.round(step - size)}`);
    corner();
  });
  a.down(false);
  await a.wait(180);
  for (const f of [...frames, group]) f.end();
  for (const g of gaps) g.remove();

  for (let i = 0; i < n; i++) {
    await a.go(cx(i), y + 4, 180);
    squares[i].animate({ opacity: [1, 0], scale: [1, 0.4] }, { duration: 160, fill: 'forwards' });
    await a.pop(els[i], 0);
  }
}

// La diagonale : tracée d'un seul geste depuis le bas de l'écran, puis le fond se déploie à partir d'elle
function slope() {
  const h = box(hero),
    tan = Math.tan(Math.PI / 6),
    R = box(slab).x + box(slab).w - h.x;
  return { h, tan, R, x: (y: number) => R - tan * y };
}
async function drawDiagonal(a: Agent, covers: HTMLElement[]) {
  const s = slope(),
    yTop = Math.max(0, (s.R - s.h.w) / s.tan),
    yLow = Math.min(a.bottom() - s.h.y, s.R / s.tan);
  const p = (y: number) => [s.x(y) + s.h.x, y + s.h.y],
    start = options.edges ? yLow + (yLow < s.R / s.tan ? 90 : 260) : Math.min(yLow + 90, s.h.h),
    [x0, y0] = p(start), // sous l'écran, mais jamais plus bas que la section d'accueil
    [x1, y1] = p(yTop);
  a.at(x0, y0);
  a.down(true);
  svg.style.height = `${s.h.y + s.h.h}px`;
  svg.innerHTML = `<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0}" stroke="${a.color}" stroke-width="3" stroke-linecap="round"/>`;
  const line = svg.firstElementChild as SVGLineElement;
  await tween(a.id, 1250, (t) => {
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
  band.style.cssText = `position:absolute;inset:0;z-index:-10;background:linear-gradient(120deg,#e8edf3,#cbd5e1)`;
  // Découpés avant d'être affichés : sinon la barre couvre tout le fond pendant une image
  band.style.clipPath = strip(0, 0);
  right.style.clipPath = strip(0, 9999);
  right.after(band);
  undo.push(() => band.remove());
  const far = W - s.x(H) + 60;
  // Le curseur accompagne le front jusqu'à sortir de l'écran
  await tween(a.id, 1350, (t) => {
    const d = far * ease(t),
      lag = far * ease(clamp((t - 0.22) / 0.78, 0, 1));
    right.style.clipPath = strip(d, 9999);
    band.style.clipPath = strip(lag, d);
    line.style.opacity = `${1 - t}`;
    const y = yTop + (Math.max(yTop, vh() * 0.4) - yTop) * ease(Math.min(1, t * 1.4));
    a.at(s.x(y) + d + s.h.x, y + s.h.y);
  });
  band.remove();
  svg.innerHTML = '';
}

// La photo est posée telle quelle : on l'agrandit d'un coin à l'autre, puis on arrondit ses coins
async function placePhoto(a: Agent, img: HTMLElement) {
  if (!shown(img)) return;
  const r = box(img),
    radius = parseFloat(getComputedStyle(img).borderTopLeftRadius) || 0;
  style(img, { clipPath: 'inset(0 100% 100% 0)', borderRadius: '0' });
  img.classList.add('on');
  const f = await a.drag(r, 800, (e) => {
    const rest = 100 - e * 100;
    img.style.clipPath = `inset(0 ${rest}% ${rest}% 0)`;
  });
  img.style.clipPath = '';
  await a.wait(180);
  a.down(true);
  await tween(a.id, 600, (t) => {
    // Un peu trop rond, puis juste assez : sinon le geste ne se voit pas
    const now =
      t < 0.6 ? radius * 2.6 * ease(t / 0.6) : radius * (2.6 - 1.6 * ease((t - 0.6) / 0.4));
    img.style.borderRadius = `${now}px`;
    f.label(`Rayon ${Math.round(now)}`);
    a.seen(r.x + r.w - now * 0.8, r.y + r.h - now * 0.8);
  });
  a.down(false);
  f.end();
}

// Le titre est d'abord trop sage, puis corrigé : c'est le punch de l'intro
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
// Une bulle de texte posée sur la page : elle y reste jusqu'à ce que le curseur l'efface
async function writeNote(a: Agent, T: Title, start: string, rest: string) {
  const text = start + rest;
  const el = document.createElement('div');
  el.className = 'intro-note';
  el.style.setProperty('--c', a.color);
  el.textContent = text;
  layer!.append(el);
  const { width: w, height: h } = el.getBoundingClientRect(),
    t = textBox(T.h1),
    beside = t.x + t.w + 56 + w < vw() - 16;
  // À droite du titre s'il y a la place, sinon juste au-dessus
  const x = beside ? t.x + t.w + 56 : t.x,
    y = beside ? t.y + t.h / 2 - h / 2 : t.y - h - 14;
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  el.textContent = '';
  el.style.clipPath = 'inset(0 100% 100% 0)';
  const f = await a.drag({ x, y, w, h }, 420, (e) => {
    const rest = 100 - e * 100;
    el.style.clipPath = `inset(0 ${rest}% ${rest}% 0 round 14px)`;
  });
  el.style.clipPath = '';
  f.end();
  const type = (from: number, to: number) =>
    tween(a.id, (to - from) * 65, (k) => {
      el.textContent = text.slice(0, from + Math.ceil(k * (to - from)));
    });
  await type(0, start.length);
  await a.wait(600); // le temps que la question porte
  await type(start.length, text.length);
  return {
    x: x + w * 0.8,
    y: y + h * 0.7,
    erase: async () => {
      await tween(a.id, 320, (k) => {
        el.style.opacity = `${1 - k}`;
        el.style.scale = `${1 - 0.25 * ease(k)}`;
      });
      el.remove();
    },
  };
}
// Volontairement lent, et joué seul : tout le monde doit voir le mot changer
async function fixTitle(a: Agent, T: Title) {
  const r = box(T.c);
  T.h1.style.setProperty('--c', a.color);
  const note = options.note ? await writeNote(a, T, 'Sérieux ?', ' Non, fun !') : null;
  // Venu de la gauche, il sélectionne dans le sens de la lecture, sans attendre
  const forward = options.edges;
  if (note || !forward) await a.wait(450);
  await a.go(forward ? r.x : r.x + r.w + 4, r.y + r.h * 0.6, 550);
  a.down(true);
  const letters = [...T.OLD];
  T.c.textContent = '';
  const spans = letters.map((l) => {
    const s = document.createElement('span');
    s.textContent = l;
    T.c.append(s);
    return s;
  });
  await tween(a.id, 750, (t) => {
    const e = ease(t);
    a.at(r.x + r.w * (forward ? e : 1 - e), r.y + r.h * 0.6);
    spans.forEach((s, i) =>
      s.classList.toggle(
        'intro-pick',
        forward ? i < Math.ceil(letters.length * e) : i >= Math.floor(letters.length * (1 - e))
      )
    );
  });
  a.down(false);
  await a.wait(500);
  T.c.textContent = '';
  T.c.className = 'intro-caret';
  await a.wait(350);
  await tween(a.id, 850, (t) => {
    T.c.textContent = T.NEW.slice(0, Math.ceil(t * T.NEW.length));
    if (forward) return; // il reste au bout du mot pendant que le texte s'écrit
    const b = box(T.c);
    a.at(b.x + b.w + 14, b.y + b.h * 0.6);
  });
  T.c.className = '';
  await a.wait(450);
  if (!note) return;
  await a.go(note.x, note.y, 550);
  await a.click();
  await note.erase();
}

function finish() {
  run++;
  root.classList.remove('intro', 'intro-reveal');
  while (undo.length) undo.pop()!();
  document.querySelectorAll('[data-intro].on').forEach((e) => e.classList.remove('on'));
  layer?.remove();
  barLayer?.remove();
  layer = barLayer = null;
  onChange?.(false, false);
}
// Dès qu'on défile, le reste de la page se montre et l'intro continue en haut, sans nous retenir
const onScroll = () => {
  root.classList.toggle('intro-scrolled', scrollY > 40);
  if (scrollY > 0 && root.classList.contains('intro')) root.classList.add('intro-reveal');
};
function makeLayer(name: string) {
  const el = document.createElement('div');
  el.id = name;
  el.className = 'intro-layer';
  el.setAttribute('aria-hidden', 'true');
  document.body.append(el);
  return el;
}
const markSeen = () => {
  try {
    localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    /* stockage bloqué : l'intro rejouera */
  }
};

// ---- Le scénario ----
// `solo` : le nom d'un curseur à jouer seul sur une page vide (barre de test, en développement)
async function play(solo?: string) {
  finish();
  const id = ++run;
  pace = BUILD_PACE;
  layer = makeLayer('intro-layer');
  layer.style.height = `${hero.offsetHeight + vh()}px`;
  layer.innerHTML = '<svg></svg>';
  svg = layer.firstElementChild as SVGSVGElement;
  barLayer = makeLayer('intro-bar-layer');
  root.classList.add('intro');
  onScroll();
  onChange?.(true, true);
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
  const w = vw(),
    h = vh(),
    SMALL = 0.55;
  // Entrée en scène après `delay` ms, une seule tâche, puis sortie. Jamais plus de quatre curseurs à la fois.
  const cast = async (
    delay: number,
    name: string,
    color: string,
    [x, y]: [number, number],
    task: (a: Agent) => Promise<void>,
    on = layer!,
    side?: Side
  ) => {
    if (solo && solo !== name) return;
    if (delay && !solo) await tween(id, delay);
    const a = new Agent(id, name, color, x, y, on, side);
    await task(a);
    await a.leave();
  };
  try {
    const T = prepareTitle($('titre'));
    if (solo === 'Claude') {
      // Il corrige le titre : il lui en faut un
      T.a.textContent = T.A;
      T.b.textContent = T.B;
      T.c.textContent = T.OLD;
      T.h1.classList.add('on');
    }
    await Promise.all([
      // Le titre, d'abord trop petit
      cast(0, 'ChatGPT', '#0b7f63', [w * 0.36, h * 0.46], async (a) => {
        await typeTitle(a, T, SMALL);
        await growTitle(a, T, SMALL);
      }),
      // Le logo et le menu
      cast(
        300,
        'Fable',
        '#cf2a74',
        [-300, 40],
        async (a) => {
          await rollLogo(a, $('logo'));
          await drawNav(a, find('nav'));
        },
        barLayer
      ),
      // La grande diagonale
      cast(900, 'Sol', '#a45f00', [-300, h + 100], (a) => drawDiagonal(a, covers)),
      // La barre du haut, côté droit
      cast(
        1600,
        'Gemini',
        '#0e7490',
        [w * 0.62, h * 0.24],
        async (a) => {
          // Fabriqué à gauche de la diagonale, pour ne pas passer par-dessus le travail de Sol
          const el = find('savant');
          if (shown(el)) {
            const b = box(el),
              dy = w < 1280 ? 72 : 110,
              line = slope(),
              edge = line.h.x + line.x(b.y + dy + b.h - line.h.y);
            const x = w < 700 ? 24 : Math.min(b.x, edge - 70 - b.w);
            await a.makeButton(el, x - b.x, dy);
          }
          const socials = ['s1', 's2', 's3'],
            together = options.logos === 'ensemble';
          for (const n of ['menu', 'sep', ...(together ? [] : socials)]) await a.pop(find(n));
          if (together) await placeSocials(a, socials.map(find));
        },
        barLayer
      ),
      // La photo et sa légende
      cast(3350, 'Astra', '#1466d8', [w * 0.55, h * 0.3], async (a) => {
        await placePhoto(a, $('photo'));
        await a.write($('legende'), 1300, 1750, 2300);
      }),
      // Le paragraphe : il entre par la gauche de l'écran
      cast(3950, 'Opus', '#6d3fd1', [-110, box($('texte')).y + 30], (a) =>
        a.write($('texte'), 2400, 2600, 3600)
      ),
      // Les boutons
      cast(3400, 'Haiku', '#4d6b1f', [w * 0.3, h * 0.92], async (a) => {
        // Sous 1024 px, la photo est juste en dessous : on reste dans l'espace libre au-dessus d'elle
        const above = w < 1024;
        await a.makeButton(find('b1'), above ? 100 : 130, above ? 8 : 90);
        await a.makeButton(find('b2'), above ? -14 : 110, above ? 8 : 80);
      }),
    ]);
    // Quand tout est fini, Claude arrive seul et corrige le titre
    pace = FINALE_PACE;
    const last = box(T.c);
    await cast(
      350,
      'Claude',
      '#c2542f',
      [Math.min(last.x + last.w + 24, w - 165), last.y + last.h * 0.85],
      (a) => fixTitle(a, T),
      layer!,
      'left'
    );
    if (solo) {
      onChange?.(true, false); // le résultat reste à l'écran jusqu'au prochain clic
      return;
    }
    covers.forEach((c) => {
      c.style.opacity = '0';
    });
    await tween(id, 500);
    markSeen();
    finish();
  } catch (e) {
    if (e === STOP) return;
    markSeen();
    finish();
    console.error(e); // un bogue de l'intro ne doit jamais cacher la page
  }
}
const replay = (solo?: string) => {
  scrollTo({ top: 0, behavior: 'instant' });
  return play(solo);
};
const skip = () => {
  if (root.classList.contains('intro')) {
    markSeen();
    finish();
  }
};

/** Branche l'intro sur la page. Retourne le bouton d'action et le nettoyage à faire en quittant la page. */
export function mountIntro(
  button: HTMLElement,
  changed: (playing: boolean, busy: boolean) => void
) {
  root = document.documentElement;
  btn = button;
  onChange = changed;
  hero = btn.closest<HTMLElement>('[data-intro-hero]')!;
  slab = hero.querySelector<HTMLElement>('[data-intro-slab]')!;

  const events = new AbortController();
  const on = { signal: events.signal, passive: true };
  let width = innerWidth;
  addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') skip();
    },
    on
  );
  addEventListener('scroll', onScroll, on);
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
  onScroll();
  if (root.classList.contains('intro')) {
    onChange(true, true);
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
      else replay();
    },
    solo: (name: string) => void replay(name),
    destroy: () => {
      events.abort();
      finish();
      root.classList.remove('intro-scrolled');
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
