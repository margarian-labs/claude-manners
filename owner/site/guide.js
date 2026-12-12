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

function openHash() {
  const el = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (!el) return;
  const card = el.closest('[data-card]');
  if (card) { setCard(card, true); syncAll(); }
  el.scrollIntoView();
}
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#card-"], a[href^="#part-"]');
  const target = link && document.getElementById(link.getAttribute('href').slice(1));
  const card = target && target.closest('[data-card]');
  if (card) { setCard(card, true); syncAll(); }
});
addEventListener('hashchange', openHash);
openHash();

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
