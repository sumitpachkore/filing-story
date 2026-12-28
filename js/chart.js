// Draws the revenue and profit charts.
export function drawCharts(container, points) {
  const table = document.createElement('pre');
  table.textContent = points.map((p) => `${p.name}: ${p.missing ? p.why : `${p.revenue} / ${p.profit}`}`).join('\n');
  container.replaceChildren(table);
}
