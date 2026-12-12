// The ball: real gravity, bounces and spin. It rolls down a ramp, pushes the flap
// that works the device there, and waits at the gate. When the next ramp scrolls
// into view the gate opens. The last gate is above the hoop.
(() => {
  const main = document.querySelector('main');
  const ball = document.getElementById('ball'), spin = document.getElementById('spin'), shade = document.getElementById('shade');
  const ramps = [...document.querySelectorAll('.ramp')];
  const finale = document.querySelector('.finale'), hoop = document.querySelector('.hoop.front'), floor = document.querySelector('.floor');
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  const STEP = 1 / 240;             // physics step, seconds
  const G = 2600;                   // px/s²
  const BOUNCE = .5, FLOOR_BOUNCE = .74, STOP_BOUNCE = .26;

  let legs = [], court = {}, r = 0;
  // mode: wait (before the first roll), air, roll, rest, hoop (falling to the floor), done
  let mode = 'wait', cur = 0, x = 0, y = 0, vx = 0, vy = 0, s = 0, u = 0, angle = 0, w = 0, squash = 0, netted = false;
  let frame = 0, last = 0, spare = 0;

  // ---------- geometry, in pixels from the top left of <main> ----------
  function measure() {
    const box = main.getBoundingClientRect();
    r = ball.offsetWidth / 2;
    legs = ramps.map(el => {
      const b = el.getBoundingClientRect(), right = el.dataset.dir === 'r';
      const half = parseFloat(getComputedStyle(el.querySelector('.side')).strokeWidth) / 2;
      const gate = el.querySelector('.gate'), lane = gate.offsetWidth;
      const left = b.left - box.left, top = b.top - box.top;
      const rise = b.height * .62, t = Math.atan2(rise, b.width);
      const d = right ? 1 : -1;
      el.style.setProperty('--a', `${d * t}rad`);
      const tx = d * Math.cos(t), ty = Math.sin(t);          // downhill
      const nx = d * Math.sin(t), ny = -Math.cos(t);         // out of the ramp
      const lift = r + half;
      const x0 = (right ? left : left + b.width) + nx * lift, y0 = top + b.height * .26 + ny * lift;
      const length = b.width / Math.cos(t);
      const f = el.querySelector('.flap').parentElement.getBoundingClientRect();
      const flap = f.left - box.left + f.width * (right ? 52 : 108) / 160;
      return { el, gate, d, tx, ty, nx, ny, x0, y0, lift, length,
        stop: length + lane - r - 8,                         // where the gate holds the ball
        flap: (flap - x0) / tx - r, pull: length * .5 };
    });
    const h = hoop.getBoundingClientRect();
    court = { rim: h.top - box.top + h.height * .47, net: h.top - box.top + h.height * .84, floor: floor.getBoundingClientRect().top - box.top - r };
  }
  const on = (leg, q) => [leg.x0 + leg.tx * q, leg.y0 + leg.ty * q];
  const view = () => { const top = -main.getBoundingClientRect().top; return { top, bottom: top + innerHeight }; };

  // ---------- devices ----------
  function fire(el) {
    if (el.classList.contains('on')) return;
    el.classList.add('on');
    const count = el.querySelector('.count');
    if (!count) return;
    if (still.matches) { count.textContent = '0'; return; }
    clearInterval(el.timer);
    let n = 3;
    el.timer = setInterval(() => { count.textContent = --n; if (!n) clearInterval(el.timer); }, 600);
  }
  function rearm(el) {
    el.classList.remove('on');
    clearInterval(el.timer);
    const count = el.querySelector('.count');
    if (count) count.textContent = '3';
  }

  // ---------- which ramp should the ball be on, for this scroll position ----------
  function wanted() {
    const v = view(), line = v.top + innerHeight * .82;
    if (court.net + 40 < v.bottom) return legs.length;
    let i = 0;
    while (i + 1 < legs.length && legs[i + 1].y0 < line) i++;
    return i;
  }

  function rest(i) {
    cur = i; mode = 'rest'; s = legs[i].stop; u = vx = vy = w = 0;
    [x, y] = on(legs[i], s);
  }

  function letGo(next) {
    const from = legs[next - 1], v = view();
    if (next - 1 === cur) {
      from.gate.classList.add('open');
      setTimeout(() => from.gate.classList.remove('open'), 900);
    }
    [x] = on(from, from.stop);
    const start = on(from, from.stop)[1];
    // out of sight above: come in from just over the top edge, already falling
    if (start < v.top - 3 * r || next - 1 !== cur) {
      const enter = Math.max(start, v.top - 3 * r);
      vy = Math.min(1500, Math.sqrt(2 * G * (enter - start)));
      y = enter;
    } else { y = start; vy = 0; }
    legs.slice(0, next).forEach(leg => fire(leg.el));      // ramps skipped by a fast scroll count as worked
    vx = 0; cur = next; netted = false;
    mode = next === legs.length ? 'hoop' : 'air';
  }

  function steer() {
    if (mode === 'wait') return;
    const want = wanted(), v = view();
    if (want > cur) {
      const gone = y < v.top - 2 * r;
      if (mode === 'rest') letGo(gone ? want : cur + 1);
      else if (gone) letGo(want);
    } else if (want < cur && y > v.bottom + 2 * r) {
      rest(want);
      legs.forEach((leg, i) => i > want && rearm(leg.el));
      finale.classList.remove('on');
      ball.animate([{ opacity: 0 }, { opacity: 1 }], 250);
    }
  }

  // ---------- one physics step ----------
  function tick(dt) {
    squash *= Math.exp(-dt * 16);
    if (mode === 'air') {
      const leg = legs[cur];
      vy += G * dt; x += vx * dt; y += vy * dt;
      const q = (x - leg.x0) * leg.tx + (y - leg.y0) * leg.ty;
      if (q > leg.flap) fire(leg.el);
      if (q > leg.stop && vx * leg.d > 0) vx *= -STOP_BOUNCE;
      const deep = (x - leg.x0) * leg.nx + (y - leg.y0) * leg.ny, vn = vx * leg.nx + vy * leg.ny;
      if (deep < 0 && vn < 0) {
        x -= leg.nx * deep; y -= leg.ny * deep;
        const along = vx * leg.tx + vy * leg.ty;
        if (vn > -110) { mode = 'roll'; s = q; u = along; return; }
        const out = -vn * BOUNCE;
        // the surface grips: some speed goes into spin
        const grip = (w * r * leg.d - along) * .3;
        const t = along + grip;
        vx = leg.tx * t + leg.nx * out; vy = leg.ty * t + leg.ny * out;
        w += (leg.d * t / r - w) * .75;
        squash = Math.min(.14, -vn / 11000);
      }
    } else if (mode === 'roll') {
      const leg = legs[cur];
      u += (leg.pull - u * .12) * dt; s += u * dt;
      if (s > leg.flap) fire(leg.el);
      if (s >= leg.stop) {
        s = leg.stop;
        if (u < 45) { mode = 'rest'; u = 0; } else u *= -STOP_BOUNCE;
      }
      w = leg.d * u / r;
      [x, y] = on(leg, s);
    } else if (mode === 'hoop') {
      vy += G * dt;
      if (y > court.rim && y < court.net) {
        if (!netted) { netted = true; fire(finale); w = 3; }
        vy += (330 - vy) * Math.min(1, dt * 22);           // the net slows it
        vx = 42;
      }
      x += vx * dt; y += vy * dt;
      if (y >= court.floor) {
        y = court.floor;
        if (vy < 90) { vy = 0; vx *= Math.exp(-dt * 1.1); w = vx / r; if (vx < 4) mode = 'done'; }
        else { squash = Math.min(.14, vy / 11000); vy *= -FLOOR_BOUNCE; w += (vx / r - w) * .75; }
      }
    }
    angle += w * dt;
  }

  function draw() {
    const leg = legs[Math.min(cur, legs.length - 1)], court_ = cur >= legs.length;
    const lean = court_ ? 0 : Math.atan2(leg.ty, leg.tx * leg.d) * leg.d;
    const sit = r * squash;
    ball.style.transform = `translate3d(${x - r}px,${y - r + sit}px,0) rotate(${lean}rad) scale(${1 + squash * .6},${1 - squash}) rotate(${-lean}rad)`;
    spin.style.transform = `rotate(${angle}rad)`;
    const ground = court_ ? court.floor : leg.y0 + (x - leg.x0) * leg.ty / leg.tx;
    const gap = Math.max(0, ground - y), near = Math.max(0, 1 - gap / 260);
    shade.style.transform = `translate3d(${x - r}px,${ground + r - shade.offsetHeight / 2}px,0) rotate(${lean}rad) scale(${.75 + .5 * (1 - near)})`;
    shade.style.opacity = near * .38;
  }

  function loop(now) {
    spare += Math.min(.05, (now - last) / 1000); last = now;
    steer();
    while (spare >= STEP) { tick(STEP); spare -= STEP; }
    draw();
    const quiet = mode === 'done' || mode === 'wait' || (mode === 'rest' && wanted() <= cur);
    frame = quiet ? 0 : requestAnimationFrame(loop);
  }
  function wake() {
    if (frame || still.matches) return;
    last = performance.now(); spare = 0;
    frame = requestAnimationFrame(loop);
  }

  function layout() {
    const before = legs[cur], dx = before ? x - before.x0 : 0, dy = before ? y - before.y0 : 0;
    const old = court.floor;
    measure();
    if (still.matches) {
      ramps.forEach(fire); fire(finale);
      cur = legs.length; mode = 'done'; squash = 0;
      x = on(legs[cur - 1], legs[cur - 1].stop)[0]; y = court.floor;
    } else if (mode === 'wait') [x, y] = on(legs[0], r * .4);
    else if (mode === 'rest') rest(cur);
    else if (mode === 'roll') { s = Math.min(s, legs[cur].stop); [x, y] = on(legs[cur], s); }
    else if (mode === 'air') { x = legs[cur].x0 + dx; y = legs[cur].y0 + dy; }
    else y += court.floor - old;
    draw();
    wake();
  }

  layout();
  ball.style.visibility = shade.style.visibility = 'visible';
  new ResizeObserver(layout).observe(main);
  still.addEventListener('change', layout);
  addEventListener('scroll', wake, { passive: true });
  // a moment to read the greeting, then the first roll
  setTimeout(() => { if (mode === 'wait') { mode = 'roll'; s = r * .4; wake(); } }, 900);
})();
