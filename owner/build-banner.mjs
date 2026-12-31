import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const THEMES = {
  light: { paper: '#F1F9FC', grid: '#E0EEF3', ink: '#141C33', line: '#6F768A', mark: '#B0304A', on: '#FFFFFF', soft: '#E6EBF4' },
  dark: { paper: '#161D1F', grid: '#20282A', ink: '#EFECE3', line: '#8E8C86', mark: '#E8667E', on: '#14171B', soft: '#222B2D' },
};
const FONT = `font-family="'Atkinson Hyperlegible Next','Segoe UI',system-ui,-apple-system,sans-serif"`;
const LOOP = 20;
const SHIFT = 2.6;
const DURATION = LOOP + SHIFT;
const percent = (seconds) => `${((seconds / DURATION) * 100).toFixed(2)}%`;
const at = (seconds) => percent(seconds + (seconds >= 1.2 ? SHIFT : 0));

export function bannerSvg(theme) {
  const c = THEMES[theme];
  const width = 1280;
  const height = 620;
  const stageX = 560;
  const stageWidth = width - stageX - 48;
  const centerX = stageX + stageWidth / 2;
  const css = [];
  const layers = [];
  const ghost = [];
  let count = 0;
  const nextName = () => `a${count++}`;

  const show = (body, from, to = LOOP - 0.7) => {
    if (from < 8) ghost.push(body);
    const name = nextName();
    const leavesEarly = to < LOOP - 1;
    css.push(`@keyframes ${name}{0%,${at(from)}{opacity:0}${at(from + 0.3)},${at(to)}{opacity:1}${leavesEarly ? `${at(to + 0.2)},` : ''}100%{opacity:0}}.${name}{animation:${name} ${DURATION}s linear infinite}${leavesEarly ? `@media (prefers-reduced-motion:reduce){.${name}{opacity:0}}` : ''}`);
    layers.push(`<g class="${name}" >${body}</g>`);
  };
  const wire = (d, from) => {
    ghost.push(`<path d="${d}" fill="none" stroke="${c.line}" stroke-width="2.5"/>`);
    const name = nextName();
    css.push(`@keyframes ${name}{0%,${at(from)}{stroke-dashoffset:1;opacity:0}${at(from + 0.02)}{opacity:1}${at(from + 0.6)},${at(LOOP - 0.7)}{stroke-dashoffset:0;opacity:1}100%{stroke-dashoffset:0;opacity:0}}.${name}{animation:${name} ${DURATION}s ease-in-out infinite}`);
    layers.push(`<path class="${name}" pathLength="1" stroke-dasharray="1" d="${d}" fill="none" stroke="${c.line}" stroke-width="2.5"/>`);
  };
  const say = (text, from, to) => {
    const name = nextName();
    css.push(`@keyframes ${name}{0%,${at(from)}{opacity:0}${at(from + 0.25)},${at(to - 0.25)}{opacity:1}${at(to)},100%{opacity:0}}.${name}{animation:${name} ${DURATION}s linear infinite}`);
    layers.push(`<text class="${name} say${to >= LOOP - 0.5 ? ' last' : ''}" x="${centerX}" y="${height - 30}" text-anchor="middle" font-size="25" font-weight="700" fill="${c.ink}">${text}</text>`);
  };
  const label = (x, y, text, size = 20) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="700" fill="${c.ink}">${text}</text>`;
  const agent = (x, y, r, first, second) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c.paper}" stroke="${c.ink}" stroke-width="2.5"/>${second ? label(x, y - 3, first, 19) + label(x, y + 20, second, 19) : label(x, y + 7, first, r > 50 ? 23 : 19)}`;

  const leadY = 112;
  const plannerX = stageX + 86;
  const opinionX = stageX + stageWidth - 86;
  show(agent(centerX, leadY, 58, 'Lead'), 0.2);
  wire(`M${centerX - 58} ${leadY}L${plannerX + 50} ${leadY}`, 1.4);
  show(agent(plannerX, leadY, 50, 'Planner'), 1.8);
  wire(`M${centerX + 58} ${leadY}L${opinionX - 50} ${leadY}`, 3.4);
  show(agent(opinionX, leadY, 50, 'Second', 'opinion'), 3.8);

  const subY = leadY + 118;
  const workerY = subY + 92;
  const subXs = [stageX + stageWidth * 0.25, stageX + stageWidth * 0.75];
  const workerWidth = (stageWidth - 60) / 6;
  const spots = [];
  const faults = { 2: { fix: 15, ok: 17.6 }, 4: { fix: 15.2, ok: 18.2 } };
  const barEnds = [10.6, 11, 10.2, 10.9, 10.4, 10.8];
  const workerNames = [['Profile', 'Billing', 'Alerts'], ['Tokens', 'Toggle', 'Tests']];
  const subNames = ['Settings screens', 'Theme'];
  subXs.forEach((subX, i) => {
    wire(`M${centerX} ${leadY + 58}V${subY - 28}H${subX}V${subY}`, 5.4);
    show(`<rect x="${subX - 104}" y="${subY}" width="208" height="50" rx="8" fill="${c.paper}" stroke="${c.ink}" stroke-width="2.5"/>${label(subX, subY + 32, subNames[i])}`, 5.9);
    workerNames[i].forEach((workerName, j) => {
      const midX = subX + (j - 1) * (workerWidth + 9);
      const x = midX - workerWidth / 2;
      const id = i * 3 + j;
      const bar = `x="${x + 14}" y="${workerY + 88}" width="${workerWidth - 28}" height="8" rx="4"`;
      wire(`M${subX} ${subY + 50}V${workerY - 22}H${midX}V${workerY}`, 6.9);
      show(`<rect x="${x}" y="${workerY}" width="${workerWidth}" height="112" rx="8" fill="${c.paper}" stroke="${c.ink}" stroke-width="2.5"/>${label(midX, workerY + 33, workerName, 19)}<rect ${bar} fill="${c.soft}"/>`, 7.3 + j * 0.12);
      const name = nextName();
      const start = 8.2 + (id % 3) * 0.15;
      const end = barEnds[id];
      const fault = faults[id];
      css.push(fault
        ? `@keyframes ${name}{0%,${at(start)}{transform:scaleX(0)}${at(end)},${at(fault.fix)}{transform:scaleX(1)}${at(fault.fix + 0.05)}{transform:scaleX(0)}${at(fault.fix + 1.5)},100%{transform:scaleX(1)}}`
        : `@keyframes ${name}{0%,${at(start)}{transform:scaleX(0)}${at(end)},100%{transform:scaleX(1)}}`);
      css.push(`.${name}{transform-origin:${x + 14}px 0;animation:${name} ${DURATION}s linear infinite}`);
      show(`<rect class="${name}" ${bar} fill="${c.mark}"/>`, 8);
      spots.push([midX, workerY + 58]);
      const seen = 12.1 + id * 0.4;
      if (fault) show(`<path d="M${midX - 11} ${workerY + 47}l22 22m0-22l-22 22" fill="none" stroke="${c.mark}" stroke-width="5" stroke-linecap="round"/>`, seen, fault.fix);
      show(`<path d="M${midX - 13} ${workerY + 58}l9 10 17-20" fill="none" stroke="${c.ink}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`, fault ? fault.ok : seen);
    });
  });

  const reviewY = workerY + 112 + 46;
  show(`<rect x="${centerX - 118}" y="${reviewY - 24}" width="236" height="48" rx="24" fill="${c.paper}" stroke="${c.mark}" stroke-width="2.5"/>${label(centerX, reviewY + 7, 'Fresh reviewers')}`, 11);

  const lens = nextName();
  const move = (x, y) => `transform:translate(${x.toFixed(1)}px,${y}px)`;
  const home = [centerX, reviewY];
  const path = [
    [11.6, home],
    ...spots.map((spot, i) => [12.1 + i * 0.4, spot]),
    [14.7, home],
    [17, home],
    [17.5, spots[2]],
    [17.8, spots[2]],
    [18.1, spots[4]],
    [18.4, spots[4]],
  ];
  const steps = path.map(([t, point]) => `${at(t)}{${move(...point)};opacity:${t === 11.6 || t === 14.7 || t === 17 ? 0 : 1}}`).join('');
  css.push(`@keyframes ${lens}{0%{${move(...home)};opacity:0}${steps}${at(18.7)},100%{${move(...spots[4])};opacity:0}}.${lens}{animation:${lens} ${DURATION}s ease-in-out infinite}@media (prefers-reduced-motion:reduce){.${lens}{opacity:0}}`);
  layers.push(`<g class="${lens}"><circle r="25" fill="none" stroke="${c.mark}" stroke-width="5"/><path d="M18 18l17 17" stroke="${c.mark}" stroke-width="7" stroke-linecap="round"/></g>`);

  css.push(`@keyframes clar{0%,${percent(0.9)}{opacity:0}${percent(1.2)},${percent(4)}{opacity:1}${percent(4.3)},100%{opacity:0}}.clar{animation:clar ${DURATION}s linear infinite}@keyframes clars{0%,${percent(0.9)}{opacity:0}${percent(1.2)},${percent(3.5)}{opacity:1}${percent(3.75)},100%{opacity:0}}.clars{animation:clars ${DURATION}s linear infinite}@keyframes clart{0%,${percent(2.8)}{opacity:0}${percent(3)},100%{opacity:1}}.clart{animation:clart ${DURATION}s linear infinite}@media (prefers-reduced-motion:reduce){.clar,.clars{opacity:0}}`);
  layers.push(`<g class="clar"><path d="M${centerX} ${leadY + 58}V${subY - 6}" stroke="${c.line}" stroke-width="2.5" stroke-dasharray="6 6"/><circle cx="${centerX}" cy="${subY + 38}" r="44" fill="${c.paper}" stroke="${c.ink}" stroke-width="2.5"/>${label(centerX, subY + 45, 'Clarify', 19)}<g class="clart"><circle cx="${centerX + 33}" cy="${subY + 8}" r="14" fill="${c.paper}" stroke="${c.mark}" stroke-width="2.5"/><path d="M${centerX + 26} ${subY + 8}l5 6 9-11" fill="none" stroke="${c.mark}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></g></g><text class="clars" x="${centerX}" y="${height - 30}" text-anchor="middle" font-size="25" font-weight="700" fill="${c.ink}">Clarify asks open questions first</text>`);

  say('A planner writes the plan', 1.2, 3.4);
  say('A second opinion checks it', 3.4, 5.4);
  say('The lead splits the work', 5.4, 8);
  say('Workers run at the same time', 8, 11);
  say('Fresh reviewers read every change', 11, 14.7);
  say('Problems go back and get fixed', 14.7, 17);
  say('Fixes are read again', 17, 18.6);
  say('Done, with every result checked', 18.6, LOOP - 0.3);

  const headline = `<text x="64" y="218" font-size="76" font-weight="700" letter-spacing="-1.5" fill="${c.ink}"><tspan x="64">Better habits</tspan><tspan x="64" dy="82">for Claude</tspan><tspan x="64" dy="82">Code.</tspan></text>
<rect x="64" y="428" width="312" height="72" rx="9" fill="${c.mark}"/><text x="220" y="473" text-anchor="middle" font-size="27" font-weight="700" fill="${c.on}">Open the guide page</text>
<text x="64" y="76" font-size="24" font-weight="700" fill="${c.ink}">claude-manners</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" ${FONT} role="img" aria-label="How orchestration works: clarify asks open questions first, a planner writes the plan, a second opinion checks it, workers run at the same time, fresh reviewers read every change, problems are fixed and read again.">
<style>${css.join('')}@media (prefers-reduced-motion:reduce){*{animation:none!important}.say{opacity:0}.last{opacity:1}}</style>
<defs><pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="${c.grid}" stroke-width="1.5"/></pattern></defs>
<rect x="1.5" y="1.5" width="${width - 3}" height="${height - 3}" rx="14" fill="${c.paper}"/><rect x="1.5" y="1.5" width="${width - 3}" height="${height - 3}" rx="14" fill="url(#g)" stroke="${c.line}" stroke-width="1.5"/>
${headline}<g opacity=".22">${ghost.join('')}</g>${layers.join('\n')}</svg>`;
}

function main() {
  const docs = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');
  for (const theme of Object.keys(THEMES)) {
    const file = `banner-${theme}.svg`;
    fs.writeFileSync(path.join(docs, file), bannerSvg(theme));
    console.log(`docs/${file}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
