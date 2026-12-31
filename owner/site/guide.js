const cards = [...document.querySelectorAll('[data-card]')];
const toggleAll = document.querySelector('[data-toggle-all]');
const isOpen = (card) => card.querySelector('.card__btn').getAttribute('aria-expanded') === 'true';
const syncAll = () => { if (toggleAll) toggleAll.textContent = cards.every(isOpen) ? 'Close all' : 'Open all'; };
function setCard(card, open) {
  card.querySelector('.card__btn').setAttribute('aria-expanded', String(open));
  card.querySelector('.card__panel').hidden = !open;
}
cards.forEach((card) => {
  setCard(card, false);
  card.querySelector('.card__btn').addEventListener('click', () => { setCard(card, !isOpen(card)); syncAll(); });
});
if (toggleAll) {
  toggleAll.hidden = false;
  toggleAll.addEventListener('click', () => { const open = !cards.every(isOpen); cards.forEach((c) => setCard(c, open)); syncAll(); });
}
syncAll();

function openHash(behavior) {
  const el = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (!el) return;
  const card = el.closest('[data-card]');
  if (card) { setCard(card, true); syncAll(); }
  el.scrollIntoView({ behavior });
}
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#card-"], a[href^="#part-"]');
  const target = link && document.getElementById(link.getAttribute('href').slice(1));
  const card = target && target.closest('[data-card]');
  if (card) { setCard(card, true); syncAll(); }
});
addEventListener('hashchange', () => openHash('auto'));

const links = [...document.querySelectorAll('.side a')];
const sections = links.map((a) => document.getElementById(a.getAttribute('href').slice(1))).filter(Boolean);
if ('IntersectionObserver' in window && sections.length) {
  const io = new IntersectionObserver((entries) => {
    entries.filter((e) => e.isIntersecting).forEach((e) => {
      links.forEach((a) => {
        if (a.getAttribute('href') === '#' + e.target.id) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    });
  }, { rootMargin: '-35% 0px -64% 0px' });
  sections.forEach((s) => io.observe(s));
}

const jump = document.querySelector('.jump');
if (jump) jump.addEventListener('click', (e) => { if (e.target.closest('a')) jump.open = false; });

document.querySelectorAll('[data-copy]').forEach((btn) => {
  if (!navigator.clipboard) return;
  btn.hidden = false;
  let timer = 0;
  const label = btn.getAttribute('aria-label');
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(btn.parentElement.querySelector('code').textContent);
      btn.textContent = 'Copied';
      btn.setAttribute('aria-label', 'Copied');
    } catch {
      btn.textContent = 'Press Ctrl+C';
      const range = document.createRange();
      range.selectNodeContents(btn.parentElement.querySelector('code'));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
    clearTimeout(timer);
    timer = setTimeout(() => { btn.textContent = 'Copy'; btn.setAttribute('aria-label', label); }, 1600);
  });
});

const findIn = document.getElementById('find-in');
if (findIn) {
  const list = document.getElementById('find-list');
  const note = document.getElementById('find-n');
  const common = [...list.children];
  const textOf = (li, tag) => li.querySelector(tag).textContent;
  const index = [
    ...common.map((li) => ({ t: textOf(li, 'b'), d: textOf(li, 'span'), k: textOf(li, 'i'), u: li.firstElementChild.getAttribute('href') })),
    ...JSON.parse(document.getElementById('find-data').textContent),
  ];
  const commonNote = note.textContent;
  const shown = 12;
  const short = (s) => (s.length > 150 ? `${s.slice(0, 147).trimEnd()}...` : s);
  const row = (entry) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = entry.u;
    [['b', entry.t], ['span', short(entry.d)], ['i', entry.k]].forEach(([tag, text]) => {
      const node = document.createElement(tag);
      node.textContent = text;
      a.append(node);
    });
    li.append(a);
    return li;
  };
  const search = () => {
    const words = findIn.value.toLowerCase().replace(/[\u2018\u2019]/g, "'").split(/\s+/).filter(Boolean);
    if (!words.length) {
      note.textContent = commonNote;
      list.replaceChildren(...common);
      return;
    }
    const inTitle = (entry) => {
      const title = entry.t.toLowerCase();
      return title === words.join(' ') ? Infinity : words.filter((w) => title.includes(w)).length;
    };
    const hits = index
      .filter((entry) => { const all = `${entry.t} ${entry.d} ${entry.k} ${entry.x ?? ''}`.toLowerCase(); return words.every((w) => all.includes(w)); })
      .map((entry) => ({ entry, rank: inTitle(entry) }))
      .sort((a, b) => (a.rank === b.rank ? 0 : b.rank - a.rank))
      .map(({ entry }) => entry);
    if (!hits.length) note.textContent = 'Nothing found. Try a shorter word, such as plan, token or memory.';
    else if (hits.length > shown) note.textContent = `First ${shown} of ${hits.length} matches`;
    else note.textContent = hits.length === 1 ? '1 match' : `${hits.length} matches`;
    list.replaceChildren(...hits.slice(0, shown).map(row));
  };
  findIn.hidden = false;
  findIn.addEventListener('input', search);
  if (findIn.value) search();
}

document.querySelectorAll('[data-tabs]').forEach((set) => {
  const panels = [...set.querySelectorAll('[data-tab]')];
  const list = document.createElement('div');
  list.className = 'tabs__list';
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', set.getAttribute('data-tabs'));
  const tabs = panels.map((panel) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'tabs__tab';
    tab.setAttribute('role', 'tab');
    tab.id = `${panel.id}-tab`;
    tab.setAttribute('aria-controls', panel.id);
    tab.textContent = panel.getAttribute('data-tab');
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.querySelector('.tabs__h').hidden = true;
    list.append(tab);
    return tab;
  });
  const select = (i, focus) => {
    tabs.forEach((tab, j) => {
      tab.setAttribute('aria-selected', String(i === j));
      tab.tabIndex = i === j ? 0 : -1;
      panels[j].hidden = i !== j;
    });
    if (focus) tabs[i].focus();
  };
  tabs.forEach((tab, i) => tab.addEventListener('click', () => select(i, false)));
  list.addEventListener('keydown', (e) => {
    const i = tabs.indexOf(document.activeElement);
    const to = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    select(to, true);
  });
  set.insertBefore(list, set.firstChild);
  const platform = (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase();
  const want = platform.includes('win') ? 'Windows' : platform.includes('mac') ? 'macOS (beta)' : 'Linux';
  select(Math.max(0, panels.findIndex((p) => p.getAttribute('data-tab') === want)), false);
});

let moved = false;
['wheel', 'touchmove', 'keydown', 'pointerdown'].forEach((type) => addEventListener(type, () => { moved = true; }, { once: true, passive: true }));
openHash('instant');
document.fonts.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(() => { if (!moved) openHash('instant'); })));
