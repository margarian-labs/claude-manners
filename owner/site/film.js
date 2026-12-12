const film = document.getElementById('film');
const live = film && film.querySelector('.film__live');
const stage = live && live.querySelector('.film__stage');

window.__film = null;

if (film && live && stage && window.gsap && window.MotionPathPlugin) {
  gsap.registerPlugin(MotionPathPlugin);

  const q = (s) => stage.querySelector(s);
  const qa = (s) => Array.from(stage.querySelectorAll(s));
  const key = (n) => q(`[data-k="${n}"]`);
  const cam = q('.fs__cam');
  const meter = q('.fs__meter');
  const el = {
    msg: key('msg'), typed: key('typed'), caret: key('caret'), reply: key('reply'),
    yes1: key('yes1'), ask: key('ask'), yes2: key('yes2'),
    you: q('.fs__you'), node: key('node'), ring: key('ring'), inbox: key('inbox'),
    caption: key('caption'), task: key('task'), report: key('report'), or: key('or'),
    mlead: key('mlead'), mwork: key('mwork'), flip: q('.fs__flip'),
    plan: key('plan'), planner: key('planner'), second: key('second'), inl: q('.fs__inl'),
    mag: key('mag'), pstamp: key('pstamp'), narr: key('narr'),
  };
  const terms = qa('.fs__term').map((term) => ({
    term,
    slot: term.querySelector('.fs__slot'),
    lines: Array.from(term.querySelectorAll('.fs__lt')),
    covers: Array.from(term.querySelectorAll('.fs__cover')),
    rail: term.querySelector('.fs__railfill'),
  }));
  const cards = qa('.fs__card');
  const marks = cards.map((c) => ({
    ul: c.querySelector('.fs__ul'),
    ok: c.querySelector('.fs__mk--ok path'),
    x: c.querySelector('.fs__mk--x path'),
    stamp: c.querySelector('.fs__stamp'),
  }));
  const wires = qa('.fs__wires path:not(.fs__aux)');
  const auxWires = qa('.fs__wires path.fs__aux');
  const planLines = qa('.fs__inbox .fs__pl').map((n) => n.querySelector('.fs__cover'));
  const narr = qa('.fs__n');
  const wireSvg = q('.fs__wires');
  const packets = qa('.fs__packet:not(.fs__packet--aux)');
  const auxPackets = qa('.fs__packet--aux');
  const pauseBtn = film.querySelector('[data-film-pause]');
  const replayBtn = film.querySelector('[data-film-replay]');
  const plain = el.typed ? Array.from(el.typed.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('') : '';
  const complete = cam && meter && wireSvg && pauseBtn && replayBtn && plain
    && Object.values(el).every(Boolean) && terms.length === 3 && cards.length === 3 && wires.length === 3 && packets.length === 3
    && terms.every((x) => x.slot && x.rail && x.lines.length === 4 && x.covers.length === 4)
    && marks.every((m) => m.ul && m.ok) && marks[1].x && marks[1].stamp
    && auxWires.length === 2 && auxPackets.length === 2 && planLines.length === 5 && planLines.every(Boolean) && narr.length === 10;

  const WORK = [3.0, 3.6, 2.4];
  const SECOND = 1.6;
  const EIO = 'power2.inOut';
  const FAN_DESK = [{ x: -6, y: -24, r: -4 }, { x: 0, y: 0, r: 0 }, { x: 6, y: 24, r: 4 }];
  const FAN_PHONE = [{ x: -34, y: -4, r: -4 }, { x: 0, y: 0, r: 0 }, { x: 34, y: 4, r: 4 }];
  const JITTER = [{ x: -4, r: -1.5 }, { x: 5, r: 1.2 }, { x: -2, r: -0.6 }];

  const where = (n) => {
    let x = 0;
    let y = 0;
    let p = n;
    while (p && p !== cam) { x += p.offsetLeft; y += p.offsetTop; p = p.offsetParent; }
    return { x: x + n.offsetWidth / 2, y: y + n.offsetHeight / 2, w: n.offsetWidth, h: n.offsetHeight };
  };
  const topLeft = (c, w, h) => ({ x: c.x - w / 2, y: c.y - h / 2 });
  const flight = (pts, w, h) => ({ path: pts.map((p) => topLeft(p, w, h)), type: 'cubic', autoRotate: false });
  const lerp = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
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

  const run = (phone) => {
    let tl = null;
    let dead = false;
    let userPaused = false;
    let onScreen = typeof IntersectionObserver === 'undefined';
    let stageWidth = 0;
    let io = null;
    let resizeTimer = 0;
    let nativePause = null;

    const setButton = () => {
      pauseBtn.textContent = userPaused ? 'Play' : 'Pause';
      pauseBtn.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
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

    const build = (at, wasUserPaused) => {
      teardown();
      const nLines = phone ? 2 : 4;
      const PITCH = phone ? 30 : 34;
      const flightScale = phone ? 0.42 : 0.92;
      const fan = phone ? FAN_PHONE : FAN_DESK;

      const chars = Array.from(plain).map((c) => {
        const s = document.createElement('span');
        s.textContent = c;
        return s;
      });
      el.typed.textContent = '';
      el.typed.append(...chars, el.caret);
      const caretAt = chars.map((s) => ({ x: s.offsetLeft + s.offsetWidth, y: s.offsetTop }));

      stageWidth = stage.getBoundingClientRect().width;
      const W = cam.clientWidth;
      const H = cam.clientHeight;
      wireSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const node = where(el.node);
      const msgBox = where(el.msg);
      const termBoxes = terms.map((x) => where(x.term));
      const ib = where(el.inbox);
      const REST = Math.min(phone ? 0.8 : 0.9, (ib.w - 12) / cards[0].offsetWidth);
      const slots = terms.map((x) => where(x.slot));
      const cw = cards[0].offsetWidth;
      const ch = cards[0].offsetHeight;
      const tw = el.task.offsetWidth;
      const th = el.task.offsetHeight;
      const rw = el.report.offsetWidth;
      const rh = el.report.offsetHeight;
      const R = { x: W / 2, y: H / 2 - 16 };
      const reportTL = topLeft(R, rw, rh);
      const orY = R.y + rh / 2 + 12;

      const rest = [0, 1, 2].map((i) => topLeft({ x: ib.x + JITTER[i].x * (phone ? 0.4 : 1), y: ib.y - ib.h / 2 + 34 + (ch * REST) / 2 + i * PITCH }, cw, ch));
      const trunkX = 30;
      const turnY = termBoxes[0].y - termBoxes[0].h / 2 - 8;
      const wirePts = slots.map((b) => {
        if (!phone) {
          const m = (b.x - node.x) / 2;
          return [{ x: node.x, y: node.y }, { x: node.x + m, y: node.y }, { x: b.x - m, y: b.y }, { x: b.x, y: b.y }];
        }
        return roundedBus([{ x: node.x, y: node.y }, { x: node.x, y: turnY }, { x: trunkX, y: turnY }, { x: trunkX, y: b.y }, { x: b.x, y: b.y }], 8);
      });
      wirePts.forEach((p, i) => wires[i].setAttribute('d', pathData(p)));
      const out = (i, from) => (phone ? [from, lerp(from, wirePts[i][0], 1 / 3), lerp(from, wirePts[i][0], 2 / 3), ...wirePts[i]] : [from, wirePts[i][1], wirePts[i][2], wirePts[i][3]]);
      const back = (i) => [...wirePts[i]].reverse();
      const restCentre = (i) => ({ x: rest[i].x + cw / 2, y: rest[i].y + ch / 2 });
      const returnPath = (i) => {
        const from = restCentre(i);
        const to = slots[i];
        if (phone) return roundedBus([from, { x: from.x, y: turnY }, { x: trunkX, y: turnY }, { x: trunkX, y: to.y }, { x: to.x, y: to.y }], 8);
        const m = (to.x - from.x) / 2;
        return [from, { x: from.x + m, y: from.y }, { x: to.x - m, y: to.y }, to];
      };

      const sm = where(el.planner);
      const smR = sm.w / 2;
      const subs = phone ? [{ x: node.x - 100, y: node.y - 49 }, { x: node.x - 100, y: node.y + 31 }]
        : [{ x: node.x - 64, y: node.y + node.h / 2 + 10 + smR }, { x: node.x + 64, y: node.y + node.h / 2 + 10 + smR }];
      const auxPts = subs.map((p) => (phone
        ? [{ x: node.x, y: node.y }, { x: node.x - 24, y: node.y }, { x: p.x + 24, y: p.y }, p]
        : [{ x: node.x, y: node.y }, { x: node.x, y: (node.y + p.y) / 2 }, { x: p.x, y: (node.y + p.y) / 2 }, p]));
      auxPts.forEach((p, i) => auxWires[i].setAttribute('d', pathData(p)));
      const pc = where(el.plan);
      const planOut = { x: subs[0].x - pc.x, y: subs[0].y - pc.y };
      const planIn = { x: node.x - pc.x, y: node.y - pc.y };
      const slide = phone ? 0 : 24;
      const magAt = [0, 1, 2].map((k) => {
        const pl = planLines[k].parentNode;
        return { x: pl.offsetLeft + Math.max(20, Math.min(pl.offsetWidth * 0.55, 80)) - 12, y: pl.offsetTop + pl.offsetHeight / 2 - 12 };
      });

      const camFull = { scale: 1 };
      const camPush = { scale: 1.02 };

      const t = gsap.timeline({ repeat: -1, paused: true, defaults: { ease: 'power2.out' } });
      const chrome = [cam, meter, el.narr];
      const allMarks = marks.flatMap((m) => [m.ok, m.x].filter(Boolean));
      const covers = terms.flatMap((x) => x.covers);
      const rails = terms.map((x) => x.rail);
      const lines = terms.flatMap((x) => x.lines);

      const draw = (path, start, dur, ease = 'power1.out') => t.set(path, { opacity: 1 }, start).to(path, { strokeDashoffset: 0, duration: dur, ease }, start);
      const say = (k, from, to) => {
        t.fromTo(narr[k], { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power1.out', immediateRender: false }, from);
        if (to !== undefined) t.to(narr[k], { opacity: 0, y: -6, duration: 0.3, ease: 'power1.in' }, to);
      };
      const press = (chip, start) => {
        const fill = chip.querySelector('.fs__fill');
        t.to(chip, { scale: 0.92, duration: 0.08, ease: 'power1.in' }, start)
          .to(fill, { opacity: 1, duration: 0.12, ease: 'none' }, start)
          .to(chip, { scale: 1, duration: 0.18, ease: 'back.out(2)' }, start + 0.08);
      };

      t.set(chrome, { opacity: 0 }, 0)
        .set(cam, { transformOrigin: '50% 50%', ...(phone ? camFull : camPush) }, 0)
        .set(el.msg, { opacity: 0, scale: 0.96 }, 0)
        .set(chars, { opacity: 0 }, 0)
        .set(el.caret, { opacity: 0, x: 0, y: 0 }, 0)
        .set(el.reply, { opacity: 0, y: 20 }, 0)
        .set([el.yes1, el.yes2], { opacity: 0, scale: 0.6 }, 0)
        .set(el.ask, { opacity: 0, x: -24 }, 0)
        .set(stage.querySelectorAll('.fs__fill'), { opacity: 0 }, 0)
        .set(el.node, { opacity: 0.45 }, 0)
        .set(el.plan, { opacity: 0, scale: 0.6, x: planOut.x, y: planOut.y }, 0)
        .set(planLines, { scaleX: 1, transformOrigin: '100% 50%' }, 0)
        .set(el.mag, { opacity: 0, ...magAt[0] }, 0)
        .set(el.pstamp, { opacity: 0, scale: 1, rotation: -6 }, 0)
        .set([el.planner, el.second], { opacity: 0, scale: 0.6 }, 0)
        .set(el.planner, topLeft(subs[0], sm.w, sm.h), 0)
        .set(el.second, topLeft(subs[1], sm.w, sm.h), 0)
        .set(narr, { opacity: 0, y: 6 }, 0)
        .set(auxWires, { opacity: 0, strokeDashoffset: 1 }, 0)
        .set(auxPackets, { opacity: 0, ...topLeft(node, 10, 10) }, 0)
        .set(el.inl, { opacity: 1 }, 0)
        .set(el.inbox, { opacity: 1 }, 0)
        .set(el.ring, { opacity: 0, scale: 1 }, 0)
        .set(terms.map((x) => x.term), { opacity: 0.45 }, 0)
        .set(el.caption, { opacity: 0 }, 0)
        .set(wires, { opacity: 0, strokeDashoffset: 1 }, 0)
        .set(packets, { opacity: 0, ...topLeft(node, 10, 10), scale: 1 }, 0)
        .set(el.task, { opacity: 0, scale: 1, rotation: 0, ...topLeft(msgBox, tw, th) }, 0)
        .set(cards, { opacity: 0, scale: 1, rotation: 0, ...topLeft(node, cw, ch) }, 0)
        .set(marks.map((m) => m.ul), { opacity: 1, scaleX: 0, transformOrigin: '0% 50%' }, 0)
        .set(allMarks, { opacity: 0, strokeDashoffset: 1 }, 0)
        .set(marks[1].stamp, { opacity: 0, scale: 1 }, 0)
        .set(covers, { scaleX: 1, transformOrigin: '100% 50%' }, 0)
        .set(lines, { opacity: 1 }, 0)
        .set(rails, { scaleX: 0, transformOrigin: '0% 50%' }, 0)
        .set(el.mwork, { scaleX: 0, transformOrigin: '0% 50%' }, 0)
        .set(el.mlead, { scaleX: 0.08, transformOrigin: '0% 50%' }, 0)
        .set(el.report, { opacity: 0, x: reportTL.x, y: reportTL.y }, 0)
        .set(el.flip, { scale: (cw * REST) / rw, rotationY: 0, transformOrigin: '50% 50%' }, 0)
        .set(el.or, { opacity: 0, x: reportTL.x, y: orY + 8 }, 0);

      t.to(chrome, { opacity: 1, duration: 0.3, ease: 'none' }, 0);
      say(0, 0.3, 2.2);
      say(1, 2.2, 3.65);
      say(2, 3.65, 4.9);
      const typeAt = 0.5;
      const step = 1.4 / chars.length;
      t.to(el.msg, { opacity: 1, scale: 1, duration: 0.4 }, 0.25)
        .set(el.caret, { opacity: 1 }, 0.45)
        .fromTo(el.caret, { opacity: 1 }, { opacity: 0, duration: 0.35, ease: 'none', repeat: 9, yoyo: true, immediateRender: false }, 0.45);
      chars.forEach((c, i) => {
        t.set(c, { opacity: 1 }, typeAt + i * step).set(el.caret, { x: caretAt[i].x, y: caretAt[i].y }, typeAt + i * step);
      });
      t.to(el.node, { opacity: 1, duration: 0.3 }, 2.0)
        .fromTo(el.ring, { opacity: 0.8, scale: 1 }, { opacity: 0, scale: 1.6, duration: 0.7, ease: 'power1.out', immediateRender: false }, 2.0)
        .to(el.reply, { opacity: 1, y: 0, duration: 0.5 }, 2.2)
        .to(el.yes1, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' }, 2.9);
      press(el.yes1, 3.35);
      t.to(el.ask, { opacity: 1, x: 0, duration: 0.45 }, 3.65)
        .to(el.yes2, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' }, 4.2);
      press(el.yes2, 4.6);
      t.set(el.caret, { opacity: 0 }, 4.7);
      if (!phone) t.to(cam, { ...camFull, duration: 1.0, ease: EIO }, 4.9);

      const P = 7.1;
      say(3, 4.9, 8.3);
      say(4, 8.3, 5.1 + P);
      const pop = (n, at0) => t.to(n, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' }, at0);
      const link = (i, wireAt, packetAt) => {
        draw(auxWires[i], wireAt, 0.4, 'power1.inOut');
        t.set(auxPackets[i], { opacity: 1 }, packetAt)
          .to(auxPackets[i], { motionPath: flight(auxPts[i], 10, 10), duration: 0.45, ease: 'power1.inOut' }, packetAt)
          .set(auxPackets[i], { opacity: 0 }, packetAt + 0.45);
      };
      const dim = [el.you, ...terms.map((x) => x.term)];
      t.fromTo(el.ring, { opacity: 0.8, scale: 1 }, { opacity: 0, scale: 1.6, duration: 0.7, ease: 'power1.out', immediateRender: false }, 4.95)
        .to(el.node, { scale: 1.06, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.inOut' }, 4.95)
        .to(el.mlead, { scaleX: 0.12, duration: 7, ease: 'none' }, 4.9)
        .to(dim, { opacity: 0.35, duration: 0.4 }, 4.9);
      pop(el.planner, 5.15);
      link(0, 5.35, 5.5);
      t.to(el.inl, { opacity: 0, duration: 0.2 }, 6.0)
        .to(el.plan, { opacity: 1, scale: 1, x: 0, y: 0, duration: 0.6, ease: EIO }, 6.1);
      [0, 1, 2, 4].forEach((k, n) => t.to(planLines[k], { scaleX: 0, duration: 0.28, ease: 'none' }, 6.8 + n * 0.3));
      t.to([el.planner, auxWires[0]], { opacity: 0.3, duration: 0.3 }, 8.1);
      pop(el.second, 8.3);
      link(1, 8.5, 8.65);
      t.to(el.plan, { x: slide, duration: 0.4, ease: EIO }, 9.2)
        .to(el.mag, { opacity: 1, duration: 0.15 }, 9.6)
        .to(el.mag, { ...magAt[1], duration: 0.3, ease: EIO }, 9.9)
        .to(el.mag, { ...magAt[2], duration: 0.3, ease: EIO }, 10.2)
        .to(planLines[3], { scaleX: 0, duration: 0.45, ease: 'none' }, 10.5)
        .to(el.mag, { opacity: 0, duration: 0.2 }, 11.0)
        .fromTo(el.pstamp, { opacity: 0, scale: 1.4, rotation: -6 }, { opacity: 1, scale: 1, rotation: -6, duration: 0.25, ease: 'power3.in', immediateRender: false }, 11.05)
        .to([el.second, auxWires[1]], { opacity: 0.3, duration: 0.3 }, 11.2)
        .to(el.plan, { x: planIn.x, y: planIn.y, scale: 0.3, opacity: 0, duration: 0.5, ease: EIO }, 11.55)
        .to(el.node, { scale: 1.06, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.inOut' }, 11.95)
        .to([el.planner, el.second, ...auxWires], { opacity: 0, duration: 0.4 }, 11.6)
        .to(dim.slice(0, 1), { opacity: 1, duration: 0.4 }, 11.65)
        .to(dim.slice(1), { opacity: 0.45, duration: 0.4 }, 11.65)
        .to(el.inl, { opacity: 1, duration: 0.25 }, 11.9);
      const liftY = topLeft(msgBox, tw, th).y - 10;
      const lifted = { x: topLeft(msgBox, tw, th).x, y: liftY };
      const landTask = topLeft(node, tw, th);
      const arc = { x: (lifted.x + landTask.x) / 2 + (phone ? 50 : 0), y: (lifted.y + landTask.y) / 2 + (phone ? 0 : -44) };
      t.to(el.msg, { opacity: 0.55, duration: 0.3 }, 5.0 + P)
        .to(el.task, { opacity: 1, scale: 1.04, y: liftY, duration: 0.3 }, 5.0 + P)
        .to(el.task, { motionPath: { path: [lifted, arc, landTask], curviness: 1.2, autoRotate: false }, scale: 0.85, duration: 0.8, ease: EIO }, 5.7 + P)
        .to(el.node, { scale: 1.08, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.inOut' }, 6.35 + P)
        .set(cards, { opacity: 1 }, 6.4 + P)
        .to(el.task, { opacity: 0, scale: 0.5, duration: 0.25 }, 6.5 + P);

      const fanned = cards.map((_, i) => topLeft({ x: node.x + fan[i].x, y: node.y + fan[i].y }, cw, ch));
      const arrive = [];
      cards.forEach((card, i) => {
        const dep = 7.05 + P + i * 0.12;
        t.to(card, { x: fanned[i].x, y: fanned[i].y, rotation: fan[i].r, duration: 0.4, ease: 'back.out(1.4)' }, 6.55 + P)
          .set(wires[i], { opacity: 1 }, 6.85 + P + i * 0.12)
          .to(wires[i], { strokeDashoffset: 0, duration: 0.5, ease: 'power1.inOut' }, 6.85 + P + i * 0.12)
          .set(packets[i], { opacity: 1 }, 6.95 + P + i * 0.12)
          .to(packets[i], { motionPath: flight(wirePts[i], 10, 10), duration: 0.55, ease: 'power1.inOut' }, 6.95 + P + i * 0.12)
          .set(packets[i], { opacity: 0 }, 7.5 + P + i * 0.12)
          .to(card, { motionPath: flight(out(i, { x: node.x + fan[i].x, y: node.y + fan[i].y }), cw, ch), duration: 0.75, ease: EIO }, dep)
          .to(card, { rotation: 0, scale: flightScale, duration: 0.3 }, dep)
          .to(card, { scale: 1, duration: 0.35, ease: 'back.out(1.6)' }, dep + 0.65);
        arrive[i] = dep + 0.75;
        t.to(terms[i].term, { opacity: 1, duration: 0.3 }, arrive[i]);
      });
      const w0 = 8.05 + P;
      terms.forEach((tm, i) => {
        const per = WORK[i] / nLines;
        tm.covers.slice(0, nLines).forEach((c, k) => t.to(c, { scaleX: 0, duration: per, ease: 'none' }, w0 + k * per));
        t.to(tm.rail, { scaleX: 1, duration: WORK[i], ease: 'none' }, w0);
      });
      t.to(el.caption, { opacity: 1, duration: 0.4 }, 8.0 + P)
        .to(el.mwork, { scaleX: 0.85, duration: 3.6, ease: 'none' }, w0);
      const done = WORK.map((d) => w0 + d);
      say(5, 5.1 + P, w0);
      say(6, w0, done[2]);
      const report = (i, d) => {
        t.set(packets[i], { opacity: 1 }, d)
          .to(packets[i], { motionPath: flight(back(i), 10, 10), duration: 0.45, ease: 'power1.inOut' }, d)
          .set(packets[i], { opacity: 0 }, d + 0.45)
          .to(cards[i], { motionPath: flight(back(i), cw, ch), scale: flightScale, rotation: 0, duration: 0.55, ease: EIO }, d + 0.3)
          .to(cards[i], { x: rest[i].x, y: rest[i].y, scale: REST, rotation: JITTER[i].r, duration: 0.3, ease: 'power2.out' }, d + 0.85);
        return d + 1.15;
      };
      const land = [];
      [2, 0, 1].forEach((i) => { land[i] = report(i, done[i]); });
      const sweep = (i, at0) => t.to(marks[i].ul, { scaleX: 1, duration: 0.35, ease: 'power1.inOut' }, at0);

      if (!phone) t.to(cam, { ...camPush, duration: 1.0, ease: EIO }, 11.4 + P);
      t.to(el.mlead, { scaleX: 0.16, duration: 7, ease: 'none' }, 11.5 + P);

      sweep(0, land[0] + 0.05);
      draw(marks[0].ok, land[0] + 0.4, 0.35);

      const b = land[1] + 0.05;
      say(7, done[2], b + 0.7);
      sweep(1, b);
      t.to(marks[1].ul, { opacity: 0, duration: 0.15 }, b + 0.35);
      draw(marks[1].x, b + 0.35, 0.3);
      const bx = rest[1].x;
      t.to(cards[1], { x: bx - 6, duration: 0.075, ease: 'none' }, b + 0.75)
        .to(cards[1], { x: bx + 6, duration: 0.075, ease: 'none' }, b + 0.825)
        .to(cards[1], { x: bx - 4, duration: 0.075, ease: 'none' }, b + 0.9)
        .to(cards[1], { x: bx, duration: 0.075, ease: 'none' }, b + 0.975)
        .fromTo(marks[1].stamp, { opacity: 0, scale: 1.4 }, { opacity: 1, scale: 1, duration: 0.25, ease: 'power3.in', immediateRender: false }, b + 1.0);

      const fly = b + 1.3;
      t.to(cards[1], { scale: flightScale, rotation: 0, duration: 0.3 }, fly)
        .to(cards[1], { motionPath: flight(returnPath(1), cw, ch), duration: 0.9, ease: EIO }, fly)
        .to(cards[1], { scale: 1, duration: 0.35, ease: 'back.out(1.6)' }, fly + 0.8);
      const back1 = fly + 0.9;
      say(9, b + 0.7, back1);

      sweep(2, fly);
      draw(marks[2].ok, fly + 0.35, 0.35);

      t.to(marks[1].x, { opacity: 0, duration: 0.2 }, back1)
        .set(marks[1].ul, { opacity: 0 }, back1)
        .to(terms[1].lines, { opacity: 0, duration: 0.2 }, back1 + 0.05)
        .set(terms[1].covers, { scaleX: 1 }, back1 + 0.25)
        .set(terms[1].lines, { opacity: 1 }, back1 + 0.25)
        .set(terms[1].rail, { scaleX: 0 }, back1 + 0.25)
        .to(terms[1].rail, { scaleX: 1, duration: SECOND, ease: 'none' }, back1 + 0.3)
        .to(el.mwork, { scaleX: 0.92, duration: SECOND, ease: 'none' }, back1 + 0.3);
      terms[1].covers.slice(0, nLines).forEach((c, k) => t.to(c, { scaleX: 0, duration: SECOND / nLines, ease: 'none' }, back1 + 0.3 + (k * SECOND) / nLines));

      const second = back1 + 0.3 + SECOND;
      const land1 = report(1, second);
      t.set(marks[1].ul, { opacity: 1, scaleX: 0 }, land1 - 0.01);
      sweep(1, land1 + 0.05);
      draw(marks[1].ok, land1 + 0.4, 0.35);
      t.to(marks[1].stamp, { opacity: 0, duration: 0.25 }, land1 + 0.4);
      const finale = land1 + 0.1;
      say(7, back1, finale);
      say(8, finale);
      if (!phone) t.to(cam, { ...camFull, duration: 0.9, ease: EIO }, finale);
      const fold = finale + (phone ? 0.2 : 0.9);
      cards.forEach((c, i) => {
        t.to(c, { x: R.x - cw / 2 + (i - 1) * 5, y: R.y - ch / 2 + (i - 1) * 5, rotation: 0, scale: REST, duration: 0.5, ease: EIO }, fold + i * 0.06);
      });
      t.to([wires, el.you, el.node, el.inbox, el.caption, terms.map((x) => x.term)].flat(), { opacity: 0.25, duration: 0.4 }, fold)
        .set(el.report, { opacity: 1 }, fold + 0.7)
        .to(cards, { opacity: 0, duration: 0.15 }, fold + 0.75)
        .to(el.flip, { scale: 1, rotationY: 180, duration: 0.9, ease: EIO }, fold + 0.75);
      const tag = fold + 1.6;
      t.to(el.or, { opacity: 1, y: orY, duration: 0.5 }, tag);
      const hold = tag + 0.6 + 3;
      t.to(chrome, { opacity: 0, duration: 0.4, ease: 'none' }, hold)
        .to([el.report, el.or], { opacity: 0, duration: 0.4, ease: 'none' }, hold);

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
      t.seek(at || 0.001, false);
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
      build(0, false);
      if (typeof IntersectionObserver !== 'undefined') {
        io = new IntersectionObserver((entries) => {
          onScreen = entries[entries.length - 1].isIntersecting;
          sync();
        }, { threshold: 0.25 });
        io.observe(stage);
      }
    }));

    return () => {
      dead = true;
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

  if (complete) {
    const mm = gsap.matchMedia();
    const start = (phone) => () => {
      live.hidden = false;
      film.classList.add('film--live');
      return run(phone);
    };
    mm.add('(prefers-reduced-motion: no-preference) and (min-width: 721px)', start(false));
    mm.add('(prefers-reduced-motion: no-preference) and (max-width: 720px)', start(true));
  }
}
