// The ball: scrolling lets it go, it rolls the ramps, pushes the flap that works
// the device on each one, and drops through the hoop at the bottom of the page.
(() => {
  const main = document.querySelector('main');
  const ball = document.getElementById('ball'), spin = document.getElementById('spin');
  const ramps = [...document.querySelectorAll('.ramp')];
  const cogs = [document.querySelector('.cog.big'), document.querySelector('.cog.small')];
  const hoop = document.querySelector('.hoop.front'), floor = document.querySelector('.floor');

  // reduced motion: the machine is shown finished, the ball rests under the hoop
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  let path = [], radius = 0, pos = 0, speed = 0, frame = 0, last = 0;

  const fire = el => {
    if (el.classList.contains('on')) return;
    el.classList.add('on');
    const count = el.querySelector('.count');
    if (!count) return;
    if (still.matches) { count.textContent = '0'; return; }
    [2, 1, 0].forEach((n, i) => setTimeout(() => { count.textContent = n; }, 600 * (i + 1)));
  };

  // where the ball's centre goes, in pixels from the top left of <main>
  function measure() {
    const box = main.getBoundingClientRect();
    radius = ball.getBoundingClientRect().width / 2;
    const at = [];
    ramps.forEach(el => {
      const r = el.querySelector('.rail').getBoundingClientRect();
      const left = r.left - box.left, top = r.top - box.top;
      const lift = radius + parseFloat(getComputedStyle(el.querySelector('.side')).strokeWidth) / 2;
      const high = top + r.height * .26 - lift, low = top + r.height * .88 - lift;
      const right = el.dataset.dir === 'r';
      const from = right ? left : left + r.width, to = right ? left + r.width : left;
      const lane = right ? (to + box.width) / 2 : to / 2;   // middle of the chute
      if (at.length) at.push({ x: at[at.length - 1].x, y: high });
      else at.push({ x: from + radius + 6, y: high + (low - high) * (radius + 6) / r.width });
      // the flap: the device works when the ball's front edge reaches it
      const f = el.querySelector('.flap').getBoundingClientRect();
      const hit = f.left + f.width / 2 - box.left + (right ? -radius : radius);
      at.push({ x: hit, y: high + (low - high) * (hit - from) / (to - from), roll: true, el });
      at.push({ x: to, y: low, roll: true });
      at.push({ x: lane, y: low + radius });
    });
    const h = hoop.getBoundingClientRect(), f = floor.getBoundingClientRect();
    const ground = f.top - box.top - radius;
    at[at.length - 1].x = h.left - box.left + h.width / 2;
    at.push({ x: at[at.length - 1].x, y: h.top - box.top + h.height * .47, el: hoop.parentElement });
    at.push({ x: at[at.length - 1].x, y: ground });
    let s = 0;
    path = at.map((p, i) => {
      if (i) s += Math.hypot(p.x - at[i - 1].x, p.y - at[i - 1].y);
      return { ...p, s };
    });
  }

  function pointAt(s) {
    let i = 1;
    while (i < path.length - 1 && path[i].s < s) i++;
    const a = path[i - 1], b = path[i], t = Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s || 1)));
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, roll: b.roll, a, b };
  }

  // a ramp that has come into view is free to roll; a fall follows the scroll
  function target() {
    if (scrollY < 8) return 0;
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 8) return path[path.length - 1].s;
    const line = innerHeight * .68 - main.getBoundingClientRect().top;
    let s = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      if (i > 1 && !(a.roll && b.roll) && a.y > line) break;   // once on a ramp, roll to its end
      if (b.roll || b.y <= line) s = b.s;
      else { s = a.s + (b.s - a.s) * (line - a.y) / (b.y - a.y); break; }
    }
    return s;
  }

  function place() {
    const p = pointAt(pos);
    ball.style.transform = `translate(${p.x - radius}px, ${p.y - radius}px)`;
    spin.style.transform = `rotate(${(p.x / radius) * 57.3}deg)`;
    cogs[0].style.rotate = `${pos * .06}deg`;
    cogs[1].style.rotate = `${pos * -.12 + 22.5}deg`;
    path.forEach(q => { if (q.el && q.s <= pos + 2) fire(q.el); });
    return p;
  }

  function step(now) {
    const dt = Math.min(.04, (now - last) / 1000); last = now;
    const goal = target(), gap = goal - pos;
    const here = pointAt(pos);
    // never leave the visitor watching an empty page: after a jump, rejoin near the top of the view
    const top = -main.getBoundingClientRect().top;
    if (here.y < top - 160 && gap > 0) {
      const next = path.find(q => q.y > top - 120) || path[path.length - 1];
      pos = Math.min(goal, next.s); speed = 300;
    } else if (gap < 0 && here.y > top + innerHeight + 160) {
      pos = goal; speed = 0;
    } else if (Math.abs(gap) > 1) {
      const max = here.roll ? 1150 : 1700, push = here.roll ? 1300 : 3200;
      speed = Math.min(max, Math.max(speed, 60) + push * dt, Math.abs(gap) * 9 + 30);
      pos += Math.sign(gap) * Math.min(Math.abs(gap), speed * dt);
    } else { pos = goal; speed = 0; }
    place();
    frame = Math.abs(target() - pos) > .5 ? requestAnimationFrame(step) : 0;
  }
  const wake = () => {
    if (frame || still.matches) return;
    last = performance.now();
    frame = requestAnimationFrame(step);
  };

  function reset() {
    const share = path.length ? pos / path[path.length - 1].s : 0;
    measure();
    pos = still.matches ? path[path.length - 1].s : share * path[path.length - 1].s;
    place();
    if (still.matches) document.querySelectorAll('.ramp, .finale').forEach(fire);
    wake();
  }
  reset();
  ball.style.visibility = 'visible';
  new ResizeObserver(reset).observe(main);
  still.addEventListener('change', reset);
  addEventListener('scroll', wake, { passive: true });
})();
