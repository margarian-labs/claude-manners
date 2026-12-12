const film = document.getElementById('film');
const live = film && film.querySelector('.film__live');
const stage = live && live.querySelector('.film__stage');

window.__film = null;

if (film && live && stage && window.gsap && window.MotionPathPlugin) {
  gsap.registerPlugin(MotionPathPlugin);

  const q = (s) => stage.querySelector(s);
  const qa = (s) => Array.from(stage.querySelectorAll(s));
  const key = (n) => q(`[data-k="${n}"]`);
  const cam = key('cam');
  const el = Object.fromEntries(['narr', 'chat', 'msg', 'typed', 'caret', 'reply', 'yes1', 'ask', 'yes2', 'slot', 'approve', 'or',
    'planner', 'lead', 'ring', 'second', 'parea', 'plan', 'mag', 'task', 'st1', 'st2', 'bubA', 'bubB', 'report', 'so1', 'so2']
    .map((n) => [n, key(n)]));
  const part = (w) => ({
    el: w,
    covers: Array.from(w.querySelectorAll('.fs__cover')),
    rail: w.querySelector('.fs__railfill'),
    ok: w.querySelector('.fs__bd--ok'),
    okPath: w.querySelector('.fs__bd--ok path'),
    x: w.querySelector('.fs__bd--x'),
    xPath: w.querySelector('.fs__bd--x path'),
    stamp: w.querySelector('.fs__stamp'),
  });
  const wk = qa('.fs__w').map(part);
  const sos = [el.so1, el.so2].map(part);
  const planLines = qa('.fs__planarea .fs__pl');
  const planCovers = planLines.map((l) => l.querySelector('.fs__cover'));
  const strike = q('.fs__strike');
  const tick = q('.fs__planarea .fs__ptick path');
  const wires = qa('.fs__wires path:not(.fs__dash)');
  const dash = q('.fs__dash');
  const packets = qa('.fs__packet');
  const narr = qa('.fs__n');
  const wireSvg = q('.fs__wires');
  const pauseBtn = film.querySelector('[data-film-pause]');
  const replayBtn = film.querySelector('[data-film-replay]');
  const plain = el.typed ? Array.from(el.typed.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('') : '';
  const complete = cam && wireSvg && dash && pauseBtn && replayBtn && plain && tick && strike
    && Object.values(el).every(Boolean)
    && wk.length === 6 && wk.every((w) => w.rail && w.ok && w.okPath && w.covers.length === 2)
    && wk[1].x && wk[1].xPath && wk[1].stamp
    && sos.length === 2 && sos.every((s) => s.ok && s.okPath)
    && planLines.length === 5 && planCovers.every(Boolean)
    && wires.length === 10 && packets.length === 9 && narr.length === 14;

  const B = [0, 2.5, 5, 7.5, 10.5, 14.5, 19, 21.5, 25, 28, 30.5, 34, 37.5, 41, 45.5];
  const HOLD = 3;
  const DIM = 0.35;
  const RUN = [6.4, 5.6, 4.6, 6.8, 5, 6.2];
  const EIO = 'power2.inOut';
  const at = (n) => B[n - 1];

  const P = (x, y) => ({ x, y });
  const lerp = (a, b, f) => P(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f);
  const straight = (a, b) => [a, lerp(a, b, 1 / 3), lerp(a, b, 2 / 3), b];
  const join = (a, pts, b) => {
    const last = pts[pts.length - 1];
    return [a, lerp(a, pts[0], 1 / 3), lerp(a, pts[0], 2 / 3), ...pts, lerp(last, b, 1 / 3), lerp(last, b, 2 / 3), b];
  };
  const roundedBus = (v, r) => {
    const pts = [v[0]];
    let cur = v[0];
    const line = (to) => { pts.push(lerp(cur, to, 1 / 3), lerp(cur, to, 2 / 3), to); cur = to; };
    for (let k = 1; k < v.length - 1; k++) {
      const a = v[k - 1];
      const c = v[k];
      const n = v[k + 1];
      const da = Math.hypot(c.x - a.x, c.y - a.y);
      const dn = Math.hypot(n.x - c.x, n.y - c.y);
      const rr = Math.min(r, da / 2, dn / 2);
      const e = lerp(c, a, rr / da);
      const x = lerp(c, n, rr / dn);
      line(e);
      pts.push(lerp(e, c, 0.55), lerp(x, c, 0.55), x);
      cur = x;
    }
    line(v[v.length - 1]);
    return pts;
  };
  const pathData = (p) => {
    const f = (n) => n.toFixed(1);
    let d = `M${f(p[0].x)} ${f(p[0].y)}`;
    for (let i = 1; i < p.length; i += 3) d += `C${f(p[i].x)} ${f(p[i].y)} ${f(p[i + 1].x)} ${f(p[i + 1].y)} ${f(p[i + 2].x)} ${f(p[i + 2].y)}`;
    return d;
  };
  const reverse = (p) => [...p].reverse();

  const run = () => {
    let tl = null;
    let dead = false;
    let userPaused = false;
    let onScreen = typeof IntersectionObserver === 'undefined';
    let stageWidth = 0;
    let io = null;
    let resizeTimer = 0;
    let nativePause = null;

    const setButton = () => {
      pauseBtn.setAttribute('aria-label', userPaused ? 'Play the film' : 'Pause the film');
      pauseBtn.toggleAttribute('data-paused', userPaused);
    };

    const sync = () => {
      if (!tl) return;
      if (userPaused || !onScreen || document.hidden) nativePause.call(tl);
      else tl.play();
    };

    const teardown = () => {
      if (tl) { tl.kill(); tl = null; }
      el.typed.textContent = plain;
      el.typed.appendChild(el.caret);
      gsap.set(stage.querySelectorAll('*'), { clearProps: 'all' });
    };

    const build = (from, wasUserPaused) => {
      teardown();

      const chars = Array.from(plain).map((c) => {
        const s = document.createElement('span');
        s.textContent = c;
        return s;
      });
      el.typed.textContent = '';
      el.typed.append(...chars, el.caret);
      const caretAt = chars.map((s) => ({ x: s.offsetLeft + s.offsetWidth, y: s.offsetTop }));

      stageWidth = stage.getBoundingClientRect().width;
      const cr = cam.getBoundingClientRect();
      const box = (n) => {
        const r = n.getBoundingClientRect();
        const l = r.left - cr.left;
        const t0 = r.top - cr.top;
        return { l, t: t0, r: l + r.width, b: t0 + r.height, x: l + r.width / 2, y: t0 + r.height / 2, w: r.width, h: r.height };
      };
      const homes = new Map();
      const H = (n) => { if (!homes.has(n)) homes.set(n, box(n)); return homes.get(n); };
      const off = (n, c) => ({ x: c.x - H(n).x, y: c.y - H(n).y });
      const flight = (n, pts) => ({ path: pts.map((p) => off(n, p)), type: 'cubic', autoRotate: false });

      const lead = box(el.lead);
      const plr = box(el.planner);
      const sec = box(el.second);
      const sb = sos.map((s) => box(s.el));
      const gb = sos.map((s) => box(s.el.parentNode));
      const wb = wk.map((w) => box(w.el));
      const stacked = sb[1].t > sb[0].b;
      const area = box(el.parea);
      const card = H(el.plan);
      const slot = box(el.slot);
      const msg = box(el.msg);
      [el.task, el.st1, el.st2, el.bubA, el.bubB, el.report, ...packets].forEach(H);

      const wp = [];
      wp[0] = straight(P(lead.l - 8, lead.y), P(plr.r + 2, plr.y));
      wp[1] = straight(P(lead.r + 8, lead.y), P(sec.l - 2, sec.y));
      const top = P(lead.x, lead.b + 8);
      if (!stacked) {
        [0, 1].forEach((i) => {
          const busY = sb[i].t - 24;
          wp[2 + i] = roundedBus([top, P(lead.x, busY), P(sb[i].x, busY), P(sb[i].x, sb[i].t)], 12);
        });
      } else {
        const busY = sb[0].t - 16;
        wp[2] = Math.abs(sb[0].x - lead.x) < 1
          ? straight(top, P(lead.x, sb[0].t))
          : roundedBus([top, P(lead.x, busY), P(sb[0].x, busY), P(sb[0].x, sb[0].t)], 12);
        wp[3] = roundedBus([top, P(lead.x, busY), P(6, busY), P(6, sb[1].y), P(sb[1].l, sb[1].y)], 12);
      }
      sos.forEach((_, i) => [0, 1, 2].forEach((j) => {
        const w = wb[i * 3 + j];
        const busY = w.t - 24;
        wp[4 + i * 3 + j] = roundedBus([P(sb[i].x, sb[i].b), P(sb[i].x, busY), P(w.x, busY), P(w.x, w.t)], 12);
      }));
      wireSvg.setAttribute('viewBox', `0 0 ${cr.width} ${cr.height}`);
      wires.forEach((w, i) => w.setAttribute('d', pathData(wp[i])));
      const dashA = stacked ? P(sb[0].x, gb[0].b) : P(sb[0].r, sb[0].y);
      const dashB = stacked ? P(sb[1].x, sb[1].t) : P(sb[1].l, sb[1].y);
      dash.setAttribute('d', `M${dashA.x.toFixed(1)} ${dashA.y.toFixed(1)}L${dashB.x.toFixed(1)} ${dashB.y.toFixed(1)}`);

      const endA = (n) => (stacked ? P(dashA.x, dashA.y + 4 + H(n).h / 2) : P(dashA.x + 6 + H(n).w / 2, dashA.y));
      const endB = (n) => (stacked ? P(dashB.x, dashB.y - 4 - H(n).h / 2) : P(dashB.x - 6 - H(n).w / 2, dashB.y));

      const clampX = (n) => Math.min(Math.max(n.x, area.l + card.w / 2), area.r - card.w / 2);
      const planAt = { planner: P(clampX(plr), card.y), lead: P(clampX(lead), card.y), second: P(clampX(sec), card.y) };
      const slotC = P(slot.x, slot.y);
      const streamAt = [P(planAt.lead.x - 56, card.y), P(planAt.lead.x + 56, card.y)];
      const bulge = (a, b, f = 1) => {
        const m = lerp(a, b, 0.5);
        return stacked ? P(m.x + 48 * f, m.y) : P(m.x, m.y - 44 * f);
      };
      const arc = (n, a, b, f) => ({ path: [off(n, a), off(n, bulge(a, b, f)), off(n, b)], curviness: 1.2, autoRotate: false });

      const magAt = [1, 2, 3].map((k) => {
        const pl = planLines[k];
        return { x: pl.offsetLeft + Math.max(20, Math.min(pl.offsetWidth * 0.55, 80)) - 12, y: pl.offsetTop + pl.offsetHeight / 2 - 12 };
      });
      const leadC = P(lead.x, lead.y);

      const t = gsap.timeline({ repeat: -1, paused: true, defaults: { ease: 'power2.out' } });
      const chrome = [cam, el.narr];
      const allMarks = [...wk, ...sos].flatMap((m) => [m.okPath, m.xPath].filter(Boolean));
      const allBadges = [...wk, ...sos].flatMap((m) => [m.ok, m.x].filter(Boolean));

      const say = (n) => {
        const k = n - 1;
        t.fromTo(narr[k], { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power1.out', immediateRender: false }, n === 1 ? 0.3 : at(n) + 0.05);
        if (n < 14) t.to(narr[k], { opacity: 0, y: -6, duration: 0.3, ease: 'power1.in' }, at(n + 1));
      };
      const press = (chip, start) => {
        const fill = chip.querySelector('.fs__fill');
        t.to(chip, { scale: 0.92, duration: 0.08, ease: 'power1.in' }, start)
          .to(fill, { opacity: 1, duration: 0.12, ease: 'none' }, start)
          .to(chip, { scale: 1, duration: 0.18, ease: 'back.out(2)' }, start + 0.08);
      };
      const pop = (n, start) => t.fromTo(n, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)', immediateRender: false }, start);
      const pulse = (n, start) => t.to(n, { scale: 1.08, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.inOut' }, start);
      const draw = (path, start, dur, ease = 'power1.inOut') => t.set(path, { opacity: 1 }, start).to(path, { strokeDashoffset: 0, duration: dur, ease }, start);
      const tickOn = (m, start) => {
        t.to(m.ok, { opacity: 1, scale: 1, duration: 0.15, ease: 'none' }, start)
          .to(m.okPath, { strokeDashoffset: 0, duration: 0.3, ease: 'power1.inOut' }, start);
      };
      const flash = (start) => t.fromTo(el.ring, { opacity: 0.8, scale: 1 }, { opacity: 0, scale: 1.6, duration: 0.7, ease: 'power1.out', immediateRender: false }, start);

      const items = [
        { n: [el.chat], from: 1, on: [1, 2, 3] },
        { n: [el.lead], from: 1, on: [4, 7, 9, 14] },
        { n: [el.planner, wires[0]], from: 4, on: [4, 5] },
        { n: [el.second, wires[1]], from: 6, on: [6] },
        { n: [el.plan], from: 5, last: 9, on: [5, 6, 7, 8, 9] },
        { n: [el.so1], from: 9, on: [9, 10, 12, 13, 14] },
        { n: [el.so2], from: 9, on: [9, 10, 12, 14] },
        { n: [wires[2], wires[3]], from: 9, on: [9, 14] },
        { n: [dash], from: 12, on: [12] },
        ...wk.map((w, i) => ({ n: [w.el], from: 10, on: i === 1 ? [10, 11, 13, 14] : [10, 11, 14] })),
        ...wk.map((_, i) => ({ n: [wires[4 + i]], from: 10, on: i === 1 ? [10, 13, 14] : [10, 14] })),
      ];

      t.set(chrome, { opacity: 0 }, 0)
        .set(el.msg, { opacity: 0, scale: 0.96 }, 0)
        .set(chars, { opacity: 0 }, 0)
        .set(el.caret, { opacity: 0, x: 0, y: 0 }, 0)
        .set(el.reply, { opacity: 0, y: 20 }, 0)
        .set([el.yes1, el.yes2], { opacity: 0, scale: 0.6 }, 0)
        .set(el.ask, { opacity: 0, x: -24 }, 0)
        .set(stage.querySelectorAll('.fs__fill'), { opacity: 0 }, 0)
        .set(el.approve, { opacity: 0, scale: 0.6 }, 0)
        .set(el.or, { opacity: 0, y: 8 }, 0)
        .set(narr, { opacity: 0, y: 6 }, 0)
        .set(el.ring, { opacity: 0, scale: 1 }, 0)
        .set(el.task, { opacity: 0, scale: 1, ...off(el.task, P(msg.x, msg.y)) }, 0)
        .set(el.plan, { opacity: 0, scale: 1, ...off(el.plan, planAt.planner) }, 0)
        .set(planCovers, { scaleX: 1, transformOrigin: '100% 50%' }, 0)
        .set(strike, { scaleX: 0 }, 0)
        .set(planLines[3], { opacity: 1 }, 0)
        .set(tick, { opacity: 0, strokeDashoffset: 1 }, 0)
        .set(el.mag, { opacity: 0, ...magAt[0] }, 0)
        .set(wires, { opacity: 0, strokeDashoffset: 1 }, 0)
        .set(dash, { opacity: 0 }, 0)
        .set(packets, { opacity: 0, scale: 1, ...off(packets[0], leadC) }, 0)
        .set(el.st1, { opacity: 0, scale: 1, ...off(el.st1, streamAt[0]) }, 0)
        .set(el.st2, { opacity: 0, scale: 1, ...off(el.st2, streamAt[1]) }, 0)
        .set(el.bubA, { opacity: 0, scale: 1, ...off(el.bubA, endA(el.bubA)) }, 0)
        .set(el.bubB, { opacity: 0, scale: 1, ...off(el.bubB, endB(el.bubB)) }, 0)
        .set(el.report, { opacity: 0, scale: 0.6, ...off(el.report, planAt.lead) }, 0)
        .set([el.planner, el.second, el.so1, el.so2, ...wk.map((w) => w.el)], { opacity: 0, scale: 1 }, 0)
        .set(wk.flatMap((w) => w.covers), { scaleX: 1, transformOrigin: '100% 50%' }, 0)
        .set(wk.map((w) => w.rail), { scaleX: 0, transformOrigin: '0% 50%' }, 0)
        .set(allBadges, { opacity: 0, scale: 0.6 }, 0)
        .set(allMarks, { strokeDashoffset: 1 }, 0)
        .set(wk[1].stamp, { opacity: 0 }, 0);
      items.forEach((it) => {
        if (it.from === 1) t.set(it.n, { opacity: it.on.includes(1) ? 1 : DIM }, 0);
        else t.set(it.n, { opacity: 0 }, 0);
      });
      t.to(chrome, { opacity: 1, duration: 0.3, ease: 'none' }, 0);
      for (let b = 2; b <= 14; b++) {
        const state = (it, n) => (it.on.includes(n) ? 1 : DIM);
        const moving = items.filter((it) => it.from < b && b <= (it.last || 14) && state(it, b - 1) !== state(it, b));
        const hit = moving.filter((it) => state(it, b) === 1).flatMap((it) => it.n);
        const dim = moving.filter((it) => state(it, b) !== 1).flatMap((it) => it.n);
        if (hit.length) t.to(hit, { opacity: 1, duration: 0.4 }, at(b));
        if (dim.length) t.to(dim, { opacity: DIM, duration: 0.4 }, at(b));
      }
      for (let n = 1; n <= 14; n++) say(n);

      const typeAt = 0.5;
      const step = 1.4 / chars.length;
      t.to(el.msg, { opacity: 1, scale: 1, duration: 0.4 }, 0.25)
        .set(el.caret, { opacity: 1 }, 0.45)
        .fromTo(el.caret, { opacity: 1 }, { opacity: 0, duration: 0.35, ease: 'none', repeat: 9, yoyo: true, immediateRender: false }, 0.45);
      chars.forEach((c, i) => {
        t.set(c, { opacity: 1 }, typeAt + i * step).set(el.caret, { x: caretAt[i].x, y: caretAt[i].y }, typeAt + i * step);
      });

      t.to(el.reply, { opacity: 1, y: 0, duration: 0.5 }, at(2))
        .to(el.yes1, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' }, at(2) + 1.1);
      press(el.yes1, at(2) + 1.6);

      t.to(el.ask, { opacity: 1, x: 0, duration: 0.45 }, at(3) + 0.1)
        .to(el.yes2, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' }, at(3) + 0.8)
        .set(el.caret, { opacity: 0 }, at(3) + 0.05);
      press(el.yes2, at(3) + 1.3);

      const b4 = at(4);
      t.to(el.task, { opacity: 1, scale: 1.04, y: off(el.task, P(msg.x, msg.y - 10)).y, duration: 0.3 }, b4)
        .to(el.task, { motionPath: arc(el.task, P(msg.x, msg.y - 10), leadC), duration: 0.8, ease: EIO }, b4 + 0.3)
        .to(el.task, { scale: 0.85, duration: 0.8, ease: EIO }, b4 + 0.3);
      flash(b4 + 1.05);
      pulse(el.lead, b4 + 1.05);
      pop(el.planner, b4 + 1.1);
      draw(wires[0], b4 + 1.2, 0.4);
      t.to(el.task, { motionPath: flight(el.task, straight(leadC, P(plr.x, plr.y))), duration: 0.9, ease: EIO }, b4 + 1.6)
        .to(el.task, { opacity: 0, scale: 0.4, duration: 0.25 }, b4 + 2.45);

      const b5 = at(5);
      t.fromTo(el.plan, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.4, ease: 'back.out(1.6)', immediateRender: false }, b5 + 0.1);
      [[0, 0.6, 0.3], [1, 0.95, 0.8], [2, 1.8, 0.6]].forEach(([k, s, d]) => t.to(planCovers[k], { scaleX: 0, duration: d, ease: 'none' }, b5 + s));
      t.to(el.plan, { motionPath: arc(el.plan, planAt.planner, planAt.lead, 0.5), duration: 0.8, ease: EIO }, b5 + 2.7);

      const b6 = at(6);
      pop(el.second, b6);
      draw(wires[1], b6 + 0.1, 0.4);
      t.to(el.plan, { motionPath: arc(el.plan, planAt.lead, planAt.second, 0.5), duration: 0.8, ease: EIO }, b6 + 0.5)
        .to(el.mag, { opacity: 1, duration: 0.15 }, b6 + 1.45)
        .to(el.mag, { ...magAt[0], duration: 0.3, ease: EIO }, b6 + 1.6)
        .to(el.mag, { ...magAt[1], duration: 0.3, ease: EIO }, b6 + 2.0)
        .to(el.mag, { ...magAt[2], duration: 0.3, ease: EIO }, b6 + 2.4)
        .to(planCovers[3], { scaleX: 0, duration: 0.5, ease: 'none' }, b6 + 2.7)
        .to(el.mag, { opacity: 0, duration: 0.2 }, b6 + 3.3)
        .to(el.plan, { motionPath: arc(el.plan, planAt.second, planAt.lead, 0.5), duration: 0.8, ease: EIO }, b6 + 3.5);

      const b7 = at(7);
      pulse(el.lead, b7);
      t.to(strike, { scaleX: 1, duration: 0.4, ease: 'power1.inOut' }, b7 + 0.3)
        .to(planLines[3], { opacity: 0.55, duration: 0.3 }, b7 + 0.7)
        .to(planCovers[4], { scaleX: 0, duration: 0.6, ease: 'none' }, b7 + 0.9)
        .set(tick, { opacity: 1 }, b7 + 1.7)
        .to(tick, { strokeDashoffset: 0, duration: 0.35, ease: 'power1.inOut' }, b7 + 1.7);

      const b8 = at(8);
      t.to(el.plan, { motionPath: arc(el.plan, planAt.lead, slotC, 0.5), duration: 0.9, ease: EIO }, b8)
        .to(el.approve, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' }, b8 + 1.0);
      press(el.approve, b8 + 1.5);
      t.to(el.approve, { opacity: 0, duration: 0.3 }, b8 + 2.1)
        .to(el.plan, { motionPath: arc(el.plan, slotC, planAt.lead, 0.5), duration: 0.9, ease: EIO }, b8 + 2.1);

      const b9 = at(9);
      const dest = [wp[2], wp[3]];
      [0, 1].forEach((i) => {
        draw(wires[2 + i], b9 + i * 0.1, 0.7);
        pop(sos[i].el, b9 + 0.35 + i * 0.12);
        const st = [el.st1, el.st2][i];
        const go = b9 + 1.0 + i * (stacked ? 0.6 : 0.25);
        const side = stacked && i === 1;
        const route = side
          ? { path: [streamAt[i], P(8 + H(st).w * 0.35, (streamAt[i].y + sb[i].y) / 2), P(sb[i].x, sb[i].y)].map((p) => off(st, p)), curviness: 1.2, autoRotate: false }
          : flight(st, join(streamAt[i], dest[i], P(sb[i].x, sb[i].y)));
        t.set(st, { opacity: 1 }, b9 + 0.95)
          .to(st, { motionPath: route, duration: 0.9, ease: EIO }, go)
          .to(st, { scale: side ? 0.7 : 1, duration: 0.5 }, go)
          .to(st, { opacity: 0, scale: 0.5, duration: 0.25 }, go + 0.75)
          .to(sos[i].el, { scale: 1.06, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.inOut' }, go + 0.85);
      });
      t.to(el.plan, { opacity: 0, duration: 0.2 }, b9 + 0.9);
      flash(b9 + 0.05);

      const b10 = at(10);
      wk.forEach((w, i) => {
        draw(wires[4 + i], b10 + 0.05 + i * 0.08, 0.5);
        pop(w.el, b10 + 0.45 + i * 0.12);
      });

      const b11 = at(11) + 0.3;
      wk.forEach((w, i) => {
        const d = RUN[i];
        t.to(w.covers[0], { scaleX: 0, duration: d * 0.38, ease: 'none' }, b11 + 0.05)
          .to(w.covers[1], { scaleX: 0, duration: d * 0.42, ease: 'none' }, b11 + d * 0.5)
          .to(w.rail, { scaleX: 1, duration: d, ease: 'none' }, b11);
      });

      const b12 = at(12);
      const bubFly = (bub, a, b, start, dur) => t.set(bub, { opacity: 1 }, start)
        .fromTo(bub, { scale: 0.8 }, { scale: 1, duration: 0.25, ease: 'back.out(2)', immediateRender: false }, start)
        .to(bub, { motionPath: flight(bub, straight(a, b)), duration: dur, ease: 'power1.inOut' }, start + 0.3)
        .to(bub, { opacity: 0, duration: 0.2 }, start + 0.3 + dur + 0.3);
      t.to(dash, { opacity: 1, duration: 0.3, ease: 'none' }, b12 + 0.1);
      pulse(el.so1, b12 + 0.3);
      bubFly(el.bubA, endA(el.bubA), endB(el.bubA), b12 + 0.4, 0.9);
      pulse(el.so2, b12 + 1.85);
      bubFly(el.bubB, endB(el.bubB), endA(el.bubB), b12 + 2.1, 0.8);
      pulse(el.so1, b12 + 3.2);

      const b13 = at(13);
      const bill = wk[1];
      pulse(el.so1, b13 + 0.1);
      t.set(packets[8], { opacity: 1 }, b13 + 0.2)
        .to(packets[8], { motionPath: flight(packets[8], wp[5]), duration: 0.55, ease: 'power1.inOut' }, b13 + 0.2)
        .set(packets[8], { opacity: 0 }, b13 + 0.75)
        .to(bill.x, { opacity: 1, scale: 1, duration: 0.15, ease: 'none' }, b13 + 0.75)
        .to(bill.xPath, { strokeDashoffset: 0, duration: 0.25, ease: 'power1.inOut' }, b13 + 0.75)
        .fromTo(bill.stamp, { opacity: 0, scale: 1.4, rotation: -6 }, { opacity: 1, scale: 1, rotation: -6, duration: 0.25, ease: 'power3.in', immediateRender: false }, b13 + 1.0)
        .to(bill.el.querySelectorAll('.fs__lt'), { opacity: 0, duration: 0.2 }, b13 + 1.4)
        .set(bill.covers, { scaleX: 1 }, b13 + 1.6)
        .set(bill.el.querySelectorAll('.fs__lt'), { opacity: 1 }, b13 + 1.6)
        .set(bill.rail, { scaleX: 0 }, b13 + 1.6)
        .to(bill.covers[0], { scaleX: 0, duration: 0.35, ease: 'none' }, b13 + 1.65)
        .to(bill.covers[1], { scaleX: 0, duration: 0.35, ease: 'none' }, b13 + 2.0)
        .to(bill.rail, { scaleX: 1, duration: 0.75, ease: 'none' }, b13 + 1.65)
        .to([bill.x, bill.stamp], { opacity: 0, duration: 0.25 }, b13 + 2.45);
      tickOn(bill, b13 + 2.55);

      const b14 = at(14);
      wk.forEach((w, i) => {
        const go = b14 + 0.15 + i * 0.12;
        if (i !== 1) tickOn(w, go - 0.05);
        t.set(packets[i], { opacity: 1 }, go)
          .to(packets[i], { motionPath: flight(packets[i], reverse(wp[4 + i])), duration: 0.55, ease: 'power1.inOut' }, go)
          .set(packets[i], { opacity: 0 }, go + 0.55);
      });
      [0, 1].forEach((i) => {
        const arrive = b14 + 0.15 + (i * 3 + 2) * 0.12 + 0.55;
        tickOn(sos[i], arrive);
        const go = arrive + 0.15;
        t.set(packets[6 + i], { opacity: 1 }, go)
          .to(packets[6 + i], { motionPath: flight(packets[6 + i], reverse(wp[2 + i])), duration: 0.6, ease: 'power1.inOut' }, go)
          .set(packets[6 + i], { opacity: 0 }, go + 0.6);
      });
      const reportAt = b14 + 2.15;
      pulse(el.lead, reportAt - 0.05);
      t.to(el.report, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(1.6)' }, reportAt)
        .to(el.report, { motionPath: arc(el.report, planAt.lead, slotC, 0.5), duration: 1.0, ease: EIO }, reportAt + 0.4)
        .to(el.or, { opacity: 1, y: 0, duration: 0.4 }, reportAt + 1.5);

      const end = at(14) + (B[14] - B[13]) + HOLD;
      t.to(chrome, { opacity: 0, duration: 0.5, ease: 'none' }, end)
        .to([el.report, el.or], { opacity: 0, duration: 0.5, ease: 'none' }, end);

      tl = t;
      window.__film = t;
      nativePause = t.pause;
      t.pause = function (...a) {
        userPaused = true;
        setButton();
        return nativePause.apply(t, a);
      };
      userPaused = !!wasUserPaused;
      setButton();
      t.seek(from || 0.001, false);
      sync();
      film.classList.add('film--ready');
    };

    const rebuild = () => {
      if (dead || !tl) return;
      build(tl.time(), userPaused);
    };

    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!dead && tl && Math.abs(stage.getBoundingClientRect().width - stageWidth) > 0.5) rebuild();
      }, 200);
    };

    const onPauseClick = () => {
      if (!tl) return;
      if (userPaused) {
        userPaused = false;
        setButton();
        sync();
      } else {
        tl.pause();
      }
    };

    const onReplayClick = () => {
      if (!tl) return;
      userPaused = false;
      setButton();
      tl.restart();
      sync();
    };

    const onVisibility = () => sync();

    pauseBtn.addEventListener('click', onPauseClick);
    replayBtn.addEventListener('click', onReplayClick);
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);

    document.fonts.ready.then(() => requestAnimationFrame(() => {
      if (dead) return;
      build(carry.time, carry.paused);
      if (typeof IntersectionObserver !== 'undefined') {
        io = new IntersectionObserver((entries) => {
          onScreen = entries[entries.length - 1].isIntersecting;
          sync();
        }, { threshold: 0.1 });
        io.observe(stage);
      }
    }));

    return () => {
      dead = true;
      carry.time = tl ? tl.time() : 0;
      carry.paused = userPaused;
      clearTimeout(resizeTimer);
      if (io) io.disconnect();
      pauseBtn.removeEventListener('click', onPauseClick);
      replayBtn.removeEventListener('click', onReplayClick);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      teardown();
      window.__film = null;
      userPaused = false;
      setButton();
      film.classList.remove('film--live', 'film--ready');
      live.hidden = true;
    };
  };

  const carry = { time: 0, paused: false };
  if (complete) {
    const mm = gsap.matchMedia();
    const start = () => {
      live.hidden = false;
      film.classList.add('film--live');
      return run();
    };
    mm.add('(prefers-reduced-motion: no-preference) and (min-width: 721px)', start);
    mm.add('(prefers-reduced-motion: no-preference) and (max-width: 720px)', start);
  }
}
