function chart(id, data, layout) {
  const node = document.getElementById(id);
  const title = layout.title;
  const narrow = node.clientWidth < 430;
  const axes = {};
  for (const key of ['xaxis', 'yaxis', 'yaxis2']) {
    if (layout[key])
      axes[key] = {
        ...layout[key],
        gridcolor: '#48535c',
        zerolinecolor: '#687783',
        automargin: true,
        title: { text: layout[key].title, font: { size: 11 } },
      };
  }
  const traces = data.map((s, i) => {
    const color = ['#ffc14c', '#6ac4e7', '#f59a89'][i];
    return { ...s, marker: { ...s.marker, color }, line: { ...s.line, color } };
  });
  Plotly.react(
    node,
    traces,
    {
      ...layout,
      ...axes,
      showlegend: false,
      title: { text: title, font: { size: narrow ? 13 : 16 }, x: 0.05, xanchor: 'left' },
      height: 345,
      margin: { t: 55, b: 54, l: 48, r: layout.yaxis2 ? 46 : 20 },
      font: { family: 'Manrope Variable, sans-serif', size: 10, color: '#f8f9fa' },
      paper_bgcolor: '#20272d',
      plot_bgcolor: '#20272d',
      legend: { orientation: 'h', y: -0.28, font: { size: 10 } },
    },
    { responsive: true, displaylogo: false, displayModeBar: 'hover', toImageButtonOptions: { filename: id } },
  );
  let legend = node.nextElementSibling;
  if (!legend?.classList.contains('series')) {
    const wrapper = document.createElement('div');
    wrapper.style.minWidth = '0';
    node.before(wrapper);
    wrapper.append(node);
    legend = document.createElement('p');
    legend.className = 'series';
    wrapper.append(legend);
  }
  legend.replaceChildren();
  for (const trace of traces)
    if (trace.name) {
      const text = document.createElement('span');
      text.textContent = '● ' + trace.name;
      text.style.color = trace.line.color;
      legend.append(text);
    }
  node._print = { traces, title, axes };
}
const pick = (s) => document.querySelector(s);
function table(head, rows) {
  pick('.measure').innerHTML =
    '<h3>Измерения</h3><div class="scroll" tabindex="0"><table><thead><tr>' +
    head.map((h) => '<th>' + h + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows.map((row) => '<tr>' + row.map((v) => '<td>' + v + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div>';
}
function results() {
  const status = pick('#phase');
  if ('wells' in sim && Array.isArray(sim.wells)) {
    status.textContent = sim.time === sim.maxTime ? 'Расчёт завершён · Год ' + sim.time : 'Год ' + sim.time;
    table(
      ['№', 'Назначение', 'Расход, м³/сут', 'Обводнение, %'],
      sim.wells.map((w) => [
        w.id,
        w.type === 'production' ? 'Добыча' : 'Закачка',
        w.type === 'production' ? w.oilRate.toFixed(1) : w.rate,
        w.type === 'production' ? w.waterCut.toFixed(1) : '—',
      ]),
    );
  } else if ('wells' in sim) {
    status.textContent = 'Шаг ' + Math.round(sim.time * 10);
    table(
      ['№', 'Скважина', 'Добыча, т/сут', 'Приёмистость, м³/сут'],
      Object.values(sim.wells).map((x, i) => [
        i + 1,
        i < 2 ? 'Добывающая ' + (i + 1) : 'Нагнетательная ' + (i - 1),
        i < 2 ? x : '—',
        i < 2 ? '—' : x,
      ]),
    );
  } else {
    const end = sim.currentDepth >= sim.targetDepth;
    status.textContent = end ? 'Целевая глубина достигнута' : drillingInterval ? 'Бурение' : 'Остановлено';
    pick('#start').disabled = end || !!drillingInterval;
    pick('#pause').disabled = !drillingInterval || end;
    const d = sim.getDrillingData();
    table(
      ['Глубина, м', 'Скорость, м/ч', 'Нагрузка, т', 'Тип'],
      d.depths
        .map((x, i) => [x.toFixed(1), d.ropData[i].toFixed(2), d.wobData[i].toFixed(2), 'Профиль'])
        .concat([[sim.currentDepth.toFixed(1), sim.rop.toFixed(2), sim.wob, 'Текущая точка']]),
    );
  }
}
function protocol() {
  if (typeof pauseRun === 'function') pauseRun();
  const doc = pick('article');
  doc.innerHTML =
    '<small>Югра.нефть · ' +
    new Date().toLocaleString('ru') +
    '</small><h2 id="docTitle">' +
    pick('h1').textContent +
    ' · Протокол испытания</h2><p>' +
    pick('#phase').textContent +
    '</p><p>' +
    Array.from(
      document.querySelectorAll('.inputs label'),
      (l) => l.firstChild.textContent + ' ' + l.querySelector('input').value,
    ).join(' · ') +
    '</p>';
  for (const selector of ['.info-panel', '#warning', '.measure']) {
    const item = pick(selector);
    if (!item || item.style.display === 'none') continue;
    const copy = item.cloneNode(true);
    if (selector === '#warning') copy.className = 'caution';
    copy.removeAttribute('id');
    copy.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    doc.append(copy);
  }
  const graphs = document.createElement('div');
  graphs.className = 'plots';
  doc.insertBefore(graphs, doc.querySelector('.measure'));
  pick('dialog').showModal();
  pick('dialog').scrollTop = 0;
  pick('#print').disabled = true;
  Promise.all(
    Array.from(document.querySelectorAll('main .chart'), async (n) => {
      const { traces, title, axes } = n._print;
      const tmp = document.createElement('div');
      tmp.style.cssText = 'position:fixed;left:-4000px;top:0';
      document.body.append(tmp);
      const img = new Image();
      img.alt = title;
      graphs.append(img);
      try {
        await Plotly.newPlot(
          tmp,
          traces.map((s, i) => ({
            ...s,
            line: { ...s.line, color: ['#ad6300', '#1173aa', '#b23b39'][i] },
            marker: { ...s.marker, color: ['#ad6300', '#1173aa', '#b23b39'][i] },
          })),
          {
            ...axes,
            title,
            width: 560,
            height: 410,
            margin: { t: 60, l: 52, r: 50, b: 66 },
            legend: { orientation: 'h', y: -0.24 },
            font: { family: 'Manrope Variable, sans-serif', color: '#122430' },
            showlegend: traces.length > 1,
          },
          { staticPlot: true },
        );
        img.src = await Plotly.toImage(tmp, { format: 'png', scale: 2 });
        await img.decode();
      } finally {
        Plotly.purge(tmp);
        tmp.remove();
      }
    }),
  )
    .then(() => (pick('#print').disabled = false))
    .catch(() =>
      graphs.insertAdjacentHTML(
        'beforeend',
        '<p>Не удалось подготовить графики. Откройте протокол повторно.</p>',
      ),
    );
}
