import Chart from 'chart.js/auto';
import { showCompleteness } from './completeness.js';

function readings(sheet, metric) {
  const points = sheet[metric] ?? [];
  return points
    .filter(point => point.date)
    .map(({ date, value }) => ({
      date,
      value: Number.isFinite(value) ? value : null,
    }));
}

function draw(id, type, unit, datasets) {
  const palette = {
    steps: { border: '#7357d9', background: 'rgba(115, 87, 217, 0.78)' },
    minutes: { border: '#e68a55', background: 'rgba(230, 138, 85, 0.14)' },
    total: { border: '#7357d9', background: 'rgba(115, 87, 217, 0.76)' },
    mean: { border: '#4a9a8a', background: 'rgba(74, 154, 138, 0.10)' },
    median: { border: '#d66f85', background: 'rgba(214, 111, 133, 0.10)' },
  };
  const colors = palette[id];
  if (colors) {
    datasets = datasets.map(dataset => ({
      ...dataset,
      borderColor: colors.border,
      backgroundColor: colors.background,
      fill: id === 'minutes' || id === 'mean' || id === 'median',
    }));
  }
  if (id === 'coverage-overall') {
    datasets = datasets.map(dataset => ({
      ...dataset,
      backgroundColor: ['rgba(115, 87, 217, 0.78)', 'rgba(230, 138, 85, 0.78)'],
      borderColor: ['#7357d9', '#e68a55'],
      borderWidth: 0,
      borderRadius: 7,
    }));
  }
  if (id === 'coverage-daily') {
    datasets = datasets.map((dataset, index) => ({
      ...dataset,
      borderColor: index === 0 ? '#7357d9' : '#e68a55',
      backgroundColor: index === 0 ? 'rgba(115, 87, 217, 0.10)' : 'rgba(230, 138, 85, 0.10)',
    }));
  }

  new Chart(document.getElementById(id), {
    type,
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      parsing: { xAxisKey: 'date', yAxisKey: 'value' },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            usePointStyle: true,
            pointStyle: 'circle',
            boxWidth: 7,
            boxHeight: 7,
            padding: 14,
            color: '#77738a',
            font: { size: 11, weight: 600 },
          },
        },
        tooltip: {
          backgroundColor: '#29273d',
          titleColor: '#ffffff',
          bodyColor: '#e9e7f1',
          padding: 12,
          cornerRadius: 8,
          titleFont: { weight: 700 },
          boxPadding: 5,
          displayColors: true,
        },
      },
      elements: {
        line: { borderWidth: 2.25, tension: 0.32, pointRadius: 0, pointHoverRadius: 4 },
        bar: { borderRadius: 5, borderSkipped: false },
        point: { radius: 0, hoverRadius: 4 },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: { color: '#9a97a8', font: { size: 10 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 7 },
        },
        y: {
          beginAtZero: true,
          title: { display: false, text: unit },
          grid: { color: 'rgba(76, 70, 112, 0.07)', drawTicks: false },
          border: { display: false },
          ticks: {
            color: '#9a97a8',
            font: { size: 10 },
            padding: 8,
            callback: value => value >= 1000 ? `${value / 1000}k` : value,
          },
        },
      },
    },
  });
}
function participantDatasets(sheets, metric) {
  const dates = new Set();
  const participants = sheets.map(sheet => {
    const byDate = new Map();
    for (const { date, value } of readings(sheet, metric)) {
      dates.add(date);
      byDate.set(date, value);
    }
    return { name: sheet.name, byDate };
  });

  const calendar = [...dates].sort();
  return participants.map(({ name, byDate }, index) => ({
    label: name,
    data: calendar.map(date => ({ date, value: byDate.get(date) ?? null })),
    borderColor: `hsl(${index * 137.508 % 360}, 65%, 40%)`,
    backgroundColor: `hsl(${index * 137.508 % 360}, 65%, 40%)`,
    spanGaps: false,
  }));
}

async function drawCharts() {
  const response = await fetch('/api/data');
  const sheets = await response.json();
  if (!response.ok) throw new Error(sheets.error);

  showCompleteness(sheets, draw);
  if (sheets.length === 0) return;

  const first = sheets[0];

  const steps = readings(first, 'steps_count');
  draw('steps', 'bar', 'Steps', [
    { label: first.name, data: steps },
  ]);

  const minutes = readings(first, 'screen_total_min');
  draw('minutes', 'line', 'Minutes', [
    { label: first.name, data: minutes },
  ]);

  draw('all-steps', 'line', 'Steps', participantDatasets(sheets, 'steps_count'));
  draw('all-minutes', 'line', 'Minutes', participantDatasets(sheets, 'screen_total_min'));

  const stepsByDate = new Map();
  for (const sheet of sheets) {
    for (const { date, value } of readings(sheet, 'steps_count')) {
      if (!stepsByDate.has(date)) stepsByDate.set(date, []);
      if (value !== null) stepsByDate.get(date).push(value);
    }
  }

  const dates = [...stepsByDate.keys()].sort();
  const totals = [];
  const means = [];
  for (const date of dates) {
    const values = stepsByDate.get(date);
    const sum = values.reduce((total, value) => total + value, 0);
    totals.push({ date, value: values.length ? sum : null });
    means.push({ date, value: values.length ? sum / values.length : null });
  }

  draw('total', 'bar', 'Steps', [{ label: 'Class total', data: totals }]);
  draw('mean', 'line', 'Steps', [{ label: 'Mean per participant', data: means }]);

  const medians = dates.map(date => {
    const values = [...stepsByDate.get(date)].sort((a, b) => a - b);
    if (values.length === 0) return { date, value: null };

    const middle = Math.floor(values.length / 2);
    let median = values[middle];
    if (values.length % 2 === 0) median = (values[middle - 1] + values[middle]) / 2;
    return { date, value: median };
  });
  draw('median', 'line', 'Steps', [{ label: 'Median per participant', data: medians }]);
}

drawCharts().catch(error => {
  document.querySelector('#error').textContent = error.message;
  document.querySelector('#coverage-summary').textContent = 'Could not load workbook records. See the error below.';
});
