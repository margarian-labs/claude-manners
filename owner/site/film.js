const film = document.getElementById('film');
const live = film && film.querySelector('.film__live');
const stage = live && live.querySelector('.film__stage');

window.__film = null;

if (film && live && stage && window.gsap && window.MotionPathPlugin) {
  gsap.registerPlugin(MotionPathPlugin);

  const one = (s) => stage.querySelector(s);
  const all = (s) => Array.from(stage.querySelectorAll(s));
  const els = {
    msg: one('.fs__msg'),
    text: one('.fs__msgtext'),
    reply: one('.fs__reply'),
    yes1: one('[data-k="yes1"]'),
    ask: one('[data-k="ask"]'),
    yes2: one('[data-k="yes2"]'),
    lead: one('.fs__lead'),
    lanes: all('.fs__lane'),
    cards: all('.fs__card'),
    tag: one('.fs__tag'),
    checks: all('.fs__check path'),
    report: one('.fs__report'),
    or: one('.fs__or'),
  };
  const pauseBtn = film.querySelector('[data-film-pause]');
  const replayBtn = film.querySelector('[data-film-replay]');
  const plainText = els.text ? els.text.textContent : '';
  const complete = Object.values(els).every((v) => (Array.isArray(v) ? v.length === 3 : v)) && pauseBtn && replayBtn;

  const WORK = [2.5, 3.2, 1.8];
  const BULGE_DESK = [{ f: [0.5], b: [0.17] }, { f: [0.35, 0.68], b: [0.12, -0.12] }, { f: [0.5], b: [-0.17] }];
  const BULGE_PHONE = [{ f: [0.5], b: [-0.3] }, { f: [0.35, 0.68], b: [0.15, -0.15] }, { f: [0.5], b: [0.18] }];

  const centre = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

  // Points are translate offsets from the card's CSS position. Intermediate points sit off the straight line by b * length along its normal, so a negated b mirrors the curve.
  const curve = (from, to, shape, mirror) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const mid = shape.f.map((f, i) => {
      const b = (mirror ? -1 : 1) * shape.b[i] * len;
      return { x: from.x + dx * f + nx * b, y: from.y + dy * f + ny * b };
    });
    return [from, ...mid, to];
  };

  const start = (phone) => {
    let tl = null;
    let dead = false;
    let userPaused = false;
    let onScreen = typeof IntersectionObserver === 'undefined';
    let stageWidth = 0;
    let io = null;
    let resizeTimer = 0;
    let nativePause = null;

    const setButton = () => {
      const paused = userPaused;
      pauseBtn.textContent = paused ? 'Play' : 'Pause';
      pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
    };

    const sync = () => {
      if (!tl) return;
      if (userPaused || !onScreen) nativePause.call(tl);
      else tl.play();
    };

    const teardown = () => {
      if (tl) { tl.kill(); tl = null; }
      els.text.textContent = plainText;
      gsap.set(stage.querySelectorAll('*'), { clearProps: 'all' });
    };

    const build = (at, wasUserPaused) => {
      teardown();
      const chars = Array.from(plainText).map((c) => {
        const s = document.createElement('span');
        s.textContent = c;
        return s;
      });
      els.text.textContent = '';
      chars.forEach((s) => els.text.appendChild(s));

      const sr = stage.getBoundingClientRect();
      stageWidth = sr.width;
      const rel = (n) => {
        const r = n.getBoundingClientRect();
        return centre({ left: r.left - sr.left, top: r.top - sr.top, width: r.width, height: r.height });
      };
      const leadC = rel(els.lead);
      const msgC = rel(els.msg);
      const shapes = phone ? BULGE_PHONE : BULGE_DESK;
      const trip = els.cards.map((card, i) => {
        const home = rel(card);
        const slot = rel(els.lanes[i].querySelector('.fs__slot'));
        const from = { x: leadC.x - home.x, y: leadC.y - home.y };
        const to = { x: slot.x - home.x, y: slot.y - home.y };
        return { from, to, out: curve(from, to, shapes[i], false), back: curve(to, from, shapes[i], true) };
      });
      const lines = els.lanes.map((l) => Array.from(l.querySelectorAll('.fs__diff line')));
      const progs = els.lanes.map((l) => l.querySelector('.fs__prog'));
      const travel = els.lanes.map((l) => l.querySelector('.fs__track').clientWidth - progs[0].offsetWidth);
      const [profile, billing, notifications] = els.cards;
      const [checkP, checkB, checkN] = els.checks;
      const fadeAll = [els.msg, els.reply, els.yes1, els.ask, els.yes2, els.report, els.or, ...lines.flat(), ...els.checks, ...progs];

      const t = gsap.timeline({ repeat: -1, paused: true });
      t.set(els.msg, { opacity: 0, x: 0, y: 24, scale: 1 }, 0)
        .set(chars, { opacity: 0 }, 0)
        .set(els.reply, { opacity: 0, y: 16 }, 0)
        .set(els.yes1, { opacity: 0, scale: 0.6 }, 0)
        .set(els.ask, { opacity: 0, x: -24 }, 0)
        .set(els.yes2, { opacity: 0, scale: 0.6 }, 0)
        .set(els.lead, { scale: 1 }, 0)
        .set(els.cards, { opacity: 0, scale: 0.5, rotation: 0 }, 0)
        .set(els.tag, { opacity: 0, scale: 0.6 }, 0)
        .set(lines.flat(), { opacity: 1, strokeDashoffset: 1 }, 0)
        .set(progs, { opacity: 0, x: 0 }, 0)
        .set(els.checks, { opacity: 1, strokeDashoffset: 1 }, 0)
        .set(els.report, { opacity: 0, y: -20 }, 0)
        .set(els.or, { opacity: 0, y: 6 }, 0);
      els.cards.forEach((card, i) => t.set(card, { x: trip[i].from.x, y: trip[i].from.y }, 0));

      t.to(els.msg, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, 0)
        .to(chars, { opacity: 1, duration: 0.05, stagger: { each: 1.05 / Math.max(chars.length - 1, 1) } }, 0.3)
        .to(els.reply, { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out' }, 1.6)
        .to(els.yes1, { opacity: 1, scale: 1, duration: 0.4, ease: 'back.out(2)' }, 2.6)
        .to(els.ask, { opacity: 1, x: 0, duration: 0.7, ease: 'power2.out' }, 3.2)
        .to(els.yes2, { opacity: 1, scale: 1, duration: 0.7, ease: 'back.out(2)' }, 3.5)
        .to(els.msg, { x: leadC.x - msgC.x, y: leadC.y - msgC.y, scale: 0.5, duration: 0.6, ease: 'power2.inOut' }, 4.4)
        .to(els.msg, { opacity: 0, duration: 0.2 }, 4.8)
        .to(els.lead, { scale: 1.06, duration: 0.15, yoyo: true, repeat: 1, ease: 'power1.inOut' }, 4.75);

      els.cards.forEach((card, i) => {
        const ts = 5 + i * 0.15;
        t.to(card, { opacity: 1, duration: 0.15 }, ts)
          .to(card, { scale: 1, duration: 1.1, ease: 'power1.out' }, ts)
          .to(card, { motionPath: { path: trip[i].out, curviness: 1.25, autoRotate: false }, duration: 1.1, ease: 'power2.inOut' }, ts);
      });

      lines.forEach((ls, i) => {
        const d = WORK[i];
        t.to(progs[i], { opacity: 1, duration: 0.2 }, 6.2)
          .to(progs[i], { x: travel[i], duration: d, ease: 'none' }, 6.4)
          .to(progs[i], { opacity: 0, duration: 0.2 }, 6.4 + d)
          .to(ls, { strokeDashoffset: 0, duration: d * 0.4, ease: 'none', stagger: { each: d * 0.2 } }, 6.4);
      });

      const back = (card, i, at0, dur) => t.to(card, { motionPath: { path: trip[i].back, curviness: 1.25, autoRotate: false }, duration: dur, ease: 'power2.inOut' }, at0)
        .to(card, { scale: 0.7, duration: dur, ease: 'power1.in' }, at0);
      const land = (card, check, at0) => t.to(card, { scale: 0.4, opacity: 0, duration: 0.2, ease: 'power2.in' }, at0)
        .to(check, { strokeDashoffset: 0, duration: 0.35, ease: 'power1.out' }, at0);

      back(notifications, 2, 8.2, 0.8);
      land(notifications, checkN, 9);
      back(profile, 0, 8.9, 0.8);
      land(profile, checkP, 9.7);

      const bx = trip[1].from.x;
      back(billing, 1, 9.6, 0.6);
      t.to(billing, { x: bx - 6, duration: 0.075, ease: 'none' }, 10.2)
        .to(billing, { x: bx + 6, duration: 0.075, ease: 'none' }, 10.275)
        .to(billing, { x: bx - 4, duration: 0.075, ease: 'none' }, 10.35)
        .to(billing, { x: bx, duration: 0.075, ease: 'none' }, 10.425)
        .to(els.tag, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' }, 10.3)
        .to(billing, { motionPath: { path: trip[1].out, curviness: 1.25, autoRotate: false }, duration: 0.6, ease: 'power2.inOut' }, 10.55)
        .to(billing, { scale: 1, duration: 0.6, ease: 'power1.out' }, 10.55)
        .to(lines[1], { opacity: 0, duration: 0.3 }, 10.4)
        .set(lines[1], { opacity: 1, strokeDashoffset: 1 }, 10.7)
        .set(progs[1], { x: 0 }, 10.7)
        .to(progs[1], { opacity: 1, duration: 0.1 }, 10.75)
        .to(progs[1], { x: travel[1], duration: 0.8, ease: 'none' }, 10.8)
        .to(progs[1], { opacity: 0, duration: 0.1 }, 11.6)
        .to(lines[1], { strokeDashoffset: 0, duration: 0.32, ease: 'none', stagger: { each: 0.16 } }, 10.8);
      back(billing, 1, 11.7, 0.8);
      land(billing, checkB, 12.5);
      t.to(els.tag, { opacity: 0, duration: 0.25 }, 12.5);

      t.to(els.report, { opacity: 1, y: 0, duration: 1, ease: 'power2.out' }, 13)
        .to(els.or, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, 14.2)
        .to(fadeAll, { opacity: 0, duration: 0.4, ease: 'none' }, 17.8);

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
    };

    const rebuild = () => {
      if (dead || !tl) return;
      const at = tl.time();
      build(at, userPaused);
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
        tl.play();
      } else {
        tl.pause();
      }
    };

    const onReplayClick = () => {
      if (!tl) return;
      userPaused = false;
      setButton();
      tl.restart();
    };

    pauseBtn.addEventListener('click', onPauseClick);
    replayBtn.addEventListener('click', onReplayClick);
    window.addEventListener('resize', onResize);

    document.fonts.ready.then(() => requestAnimationFrame(() => {
      if (dead) return;
      build(0, false);
      if (typeof IntersectionObserver !== 'undefined') {
        io = new IntersectionObserver((entries) => {
          onScreen = entries[entries.length - 1].isIntersecting;
          sync();
        }, { threshold: 0.3 });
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
      teardown();
      window.__film = null;
      userPaused = false;
      setButton();
      film.classList.remove('film--live');
      live.hidden = true;
    };
  };

  if (complete) {
    const mm = gsap.matchMedia();
    mm.add({ desk: '(min-width: 720px)', phone: '(max-width: 719px)', reduce: '(prefers-reduced-motion: reduce)' }, (ctx) => {
      const { phone, reduce } = ctx.conditions;
      if (reduce) {
        live.hidden = true;
        film.classList.remove('film--live');
        window.__film = null;
        return undefined;
      }
      live.hidden = false;
      film.classList.add('film--live');
      return start(phone);
    });
  }
}
