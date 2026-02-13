/**
 * Lightweight canvas-based bar chart renderer — no external dependencies.
 */
const ChartRenderer = (() => {
  const DEFAULT_COLORS = ['#6366f1', '#22c55e', '#f97316', '#ef4444', '#eab308', '#3b82f6', '#ec4899', '#14b8a6'];

  /**
   * Draw a bar chart on a canvas element.
   * @param {HTMLCanvasElement} canvas
   * @param {Object} data - { labels: string[], datasets: [{ label, data: number[], color }] }
   * @param {Object} options - { yAxisLabel, formatValue, maxBarWidth }
   */
  function drawBarChart(canvas, data, options = {}) {
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();

    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    canvas.style.width = rect.width + 'px';
    canvas.style.height = rect.height + 'px';
    ctx.scale(dpr, dpr);

    const width = rect.width;
    const height = rect.height;

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#94a3b8' : '#64748b';
    const gridColor = isDark ? '#334155' : '#f1f5f9';

    const padding = { top: 20, right: 20, bottom: 40, left: 50 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    ctx.clearRect(0, 0, width, height);

    if (!data.labels || data.labels.length === 0) {
      ctx.fillStyle = textColor;
      ctx.font = '14px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No data available', width / 2, height / 2);
      return;
    }

    const allValues = data.datasets.flatMap((ds) => ds.data);
    const maxValue = Math.max(...allValues, 1);

    // Y-axis grid lines
    const gridLines = 5;
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.fillStyle = textColor;
    ctx.font = '11px -apple-system, sans-serif';
    ctx.textAlign = 'right';

    for (let i = 0; i <= gridLines; i++) {
      const y = padding.top + (chartHeight / gridLines) * i;
      const val = maxValue - (maxValue / gridLines) * i;

      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(width - padding.right, y);
      ctx.stroke();

      const label = options.formatValue ? options.formatValue(val) : Math.round(val).toString();
      ctx.fillText(label, padding.left - 6, y + 4);
    }

    // Bars
    const numLabels = data.labels.length;
    const numDatasets = data.datasets.length;
    const groupWidth = chartWidth / numLabels;
    const maxBarWidth = options.maxBarWidth || 40;
    const barWidth = Math.min((groupWidth * 0.7) / numDatasets, maxBarWidth);
    const groupStart = (groupWidth - barWidth * numDatasets) / 2;

    for (let d = 0; d < numDatasets; d++) {
      const ds = data.datasets[d];
      const color = ds.color || DEFAULT_COLORS[d % DEFAULT_COLORS.length];

      for (let i = 0; i < numLabels; i++) {
        const val = ds.data[i] || 0;
        const barHeight = (val / maxValue) * chartHeight;
        const x = padding.left + i * groupWidth + groupStart + d * barWidth;
        const y = padding.top + chartHeight - barHeight;

        ctx.fillStyle = color;
        // Rounded top corners
        const radius = Math.min(3, barWidth / 2);
        if (barHeight > 0) {
          ctx.beginPath();
          ctx.moveTo(x, y + radius);
          ctx.arcTo(x, y, x + radius, y, radius);
          ctx.arcTo(x + barWidth, y, x + barWidth, y + radius, radius);
          ctx.lineTo(x + barWidth, padding.top + chartHeight);
          ctx.lineTo(x, padding.top + chartHeight);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // X-axis labels
    ctx.fillStyle = textColor;
    ctx.font = '10px -apple-system, sans-serif';
    ctx.textAlign = 'center';

    const labelSkip = Math.ceil(numLabels / 15); // Show max ~15 labels
    for (let i = 0; i < numLabels; i++) {
      if (i % labelSkip !== 0 && i !== numLabels - 1) continue;
      const x = padding.left + i * groupWidth + groupWidth / 2;
      const y = height - padding.bottom + 16;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-Math.PI / 6);
      ctx.fillText(data.labels[i], 0, 0);
      ctx.restore();
    }
  }

  /**
   * Draw a horizontal bar chart (for platform breakdown).
   * @param {HTMLCanvasElement} canvas
   * @param {Object} data - { labels: string[], values: number[], colors: string[] }
   * @param {Object} options - { formatValue }
   */
  function drawHorizontalBarChart(canvas, data, options = {}) {
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();

    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    canvas.style.width = rect.width + 'px';
    canvas.style.height = rect.height + 'px';
    ctx.scale(dpr, dpr);

    const width = rect.width;
    const height = rect.height;

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#94a3b8' : '#64748b';

    ctx.clearRect(0, 0, width, height);

    if (!data.labels || data.labels.length === 0) {
      ctx.fillStyle = textColor;
      ctx.font = '14px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No data available', width / 2, height / 2);
      return;
    }

    const padding = { top: 10, right: 20, bottom: 10, left: 100 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;
    const maxValue = Math.max(...data.values, 1);
    const barHeight = Math.min(chartHeight / data.labels.length * 0.7, 28);
    const barSpacing = chartHeight / data.labels.length;

    for (let i = 0; i < data.labels.length; i++) {
      const y = padding.top + i * barSpacing + (barSpacing - barHeight) / 2;
      const barW = (data.values[i] / maxValue) * chartWidth;
      const color = data.colors?.[i] || DEFAULT_COLORS[i % DEFAULT_COLORS.length];

      // Label
      ctx.fillStyle = textColor;
      ctx.font = '12px -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(data.labels[i], padding.left - 10, y + barHeight / 2 + 4);

      // Bar
      ctx.fillStyle = color;
      const radius = Math.min(3, barHeight / 2);
      if (barW > 0) {
        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(padding.left + barW - radius, y);
        ctx.arcTo(padding.left + barW, y, padding.left + barW, y + radius, radius);
        ctx.arcTo(padding.left + barW, y + barHeight, padding.left + barW - radius, y + barHeight, radius);
        ctx.lineTo(padding.left, y + barHeight);
        ctx.closePath();
        ctx.fill();
      }

      // Value
      ctx.fillStyle = textColor;
      ctx.font = '11px -apple-system, sans-serif';
      ctx.textAlign = 'left';
      const valLabel = options.formatValue ? options.formatValue(data.values[i]) : Math.round(data.values[i]).toString();
      ctx.fillText(valLabel, padding.left + barW + 6, y + barHeight / 2 + 4);
    }
  }

  return { drawBarChart, drawHorizontalBarChart };
})();
