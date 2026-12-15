# Dashboards

Use for dashboards, admin screens, tables and charts. `SKILL.md` section 9 has the base rules; this file adds the rest. The project's components and chart library win.

## Start from the decision
- Write down who opens it, how often, and what they do next. The top left answers that first: what needs me today?
- Problems and tasks before totals, list and main chart both in the first desktop screen. A list of what to act on beats a wall of figures.
- One screen, one question. Other questions get their own tab or page. No greeting, no hero.
- Show the period, the time of the last update and the filter that is on. Filters sit above what they change, keep their state in the URL and are cleared in one click.

## Figures
- 3-5 stat cards at most, only those somebody acts on, the count of today's work first and in the accent; on a phone two per row or one compact strip, not a long stack. Same height, titles on one line, figures on one baseline.
- A change needs its reference, its direction and whether that is good: fewer complaints is good news, so colour by meaning, not by the arrow.
- The label of a stat card is short enough for a phone or wraps; it is never cut with dots.
- A figure without context gets a goal, a limit or last period beside it.
- Short big numbers (12.4k), with the exact one in the table or detail too, not only in the tooltip. Units always. The user's own number and date format.
- No data is "No data yet", never 0. An estimate is marked.

## Charts
- The title names the measure with its unit and period, or a finding the data proves by itself. Without dates, number the points; do not guess weekdays. Label lines directly; a legend only from four series up.
- Each axis label is centred on its own grid line, and 0 sits on the base line: check this after any `transform` or absolute position.
- One sentence under the chart says what it shows, worked out from the data.
- Bars start at 0. One y axis, never two. 3-5 thin solid horizontal grid lines, no frame, no 3D, no shadows.
- Time runs left to right with no hidden gaps. On a phone label every second or third point; a label never wraps, breaks or turns.
- More than five parts: bars sorted by size. Never a pie to compare values, never a row of gauges, never a chart with one bar.
- A series keeps its colour on every screen. It must survive colour blindness: direct labels, dashes or markers as well, and never red against green alone.
- The tooltip gives date, value and unit, and works by keyboard and touch. Important charts also offer the table.
- Highlight the one point that matters with a short note on the chart.

## Tables
- Text left, numbers right, headers aligned with their column. Only horizontal lines. Header and first column stay while scrolling.
- The columns people compare come first; the rest in a detail panel or a column picker.
- Sort, filter and search keep their state when people come back. The sorted column shows it.
- Row actions: one or two visible, more in a menu. The same action in every row is a calm outline button, not six filled ones. On a phone it stays beside the row's text with a short label ("Assign"), not full width under it. When there is a detail, the name in the row is a real link to it and the rest of the row may open it too.
- Several rows selected: a bar with the count and the actions. Same action for many rows at once.
- Long text is cut with an ellipsis and shown in full in the detail. Ids can be copied.
- From about 1,000 rows use pages or a virtual list, and say how many there are.
- Status: a word plus a muted colour. Most rows are normal, so normal has no colour.

## Working screens
- Dense but ordered: rows 28-40px, 12-14px text, one padding everywhere. Let the user choose a roomier view.
- Sidebar when there are more than about seven places; under that, tabs or a top bar.
- Detail opens beside the list, so the list keeps its place.
- Data arrives in parts: each block has its own skeleton, error and retry. One failed block does not take down the page.
- Live data updates in place, without flashing or moving what the person is reading.
- Destructive or bulk actions say how many things they touch.
- No entrance animation; charts do not draw themselves at every visit.

## Check
With no data, one row, 10,000 rows, a very long name, a negative value, one failed block; at 1280 wide and on a phone.
