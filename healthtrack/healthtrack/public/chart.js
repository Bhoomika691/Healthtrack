(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) {
      el.setAttribute(key, String(value));
    }
    return el;
  }

  function getSeverityColor(severity) {
    if (severity <= 3) return '#059669';
    if (severity <= 6) return '#d97706';
    if (severity <= 8) return '#ea580c';
    return '#dc2626';
  }

  function formatSeverityLabel(value) {
    return Number(value).toFixed(1);
  }

  /**
   * Renders an interactive responsive SVG line chart of average daily symptom severity
   * over the last 30 days.
   */
  function renderTrendChart(container, tooltipEl, dailyTrend, overallAvg) {
    container.innerHTML = '';

    const dataPoints = Array.isArray(dailyTrend) ? dailyTrend : [];
    const loggedPoints = dataPoints
      .map((point, index) => ({ ...point, index }))
      .filter((point) => point.averageSeverity !== null && point.averageSeverity !== undefined);

    if (loggedPoints.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'chart-empty';
      const title = document.createElement('strong');
      title.textContent = 'No symptom logs in the last 30 days';
      const body = document.createElement('span');
      body.textContent = 'Submit a symptom entry to visualize average daily severity trends.';
      empty.append(title, body);
      container.appendChild(empty);
      return;
    }

    const rect = container.getBoundingClientRect();
    const width = Math.max(360, Math.round(rect.width || 680));
    const height = 255;
    const pad = { top: 20, right: 22, bottom: 34, left: 38 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const totalSlots = Math.max(1, dataPoints.length - 1);
    const xForIndex = (i) => pad.left + (i / totalSlots) * plotW;
    const yForSeverity = (sev) => pad.top + plotH - ((sev - 0) / 10) * plotH;

    const svg = createSvgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      class: 'chart-svg',
      role: 'img',
      'aria-label': 'Line chart showing average symptom severity over the last 30 days'
    });

    // Definitions (area gradient + clip path)
    const defs = createSvgEl('defs');
    const grad = createSvgEl('linearGradient', {
      id: 'ht-area-grad',
      x1: '0',
      y1: '0',
      x2: '0',
      y2: '1'
    });
    grad.appendChild(createSvgEl('stop', { offset: '0%', 'stop-color': '#0f766e', 'stop-opacity': '0.24' }));
    grad.appendChild(createSvgEl('stop', { offset: '100%', 'stop-color': '#0f766e', 'stop-opacity': '0.02' }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    // Subtle horizontal gridlines & Y-axis labels (0, 2, 4, 6, 8, 10)
    const yTicks = [0, 2, 4, 6, 8, 10];
    for (const tick of yTicks) {
      const y = yForSeverity(tick);
      svg.appendChild(createSvgEl('line', {
        x1: pad.left,
        y1: y,
        x2: width - pad.right,
        y2: y,
        stroke: tick === 0 ? '#cbd5e1' : '#e6edf0',
        'stroke-width': tick === 0 ? '1.2' : '1'
      }));

      const label = createSvgEl('text', {
        x: pad.left - 10,
        y: y + 4,
        'text-anchor': 'end',
        fill: '#6c8089',
        'font-size': '11',
        'font-weight': '600'
      });
      label.textContent = String(tick);
      svg.appendChild(label);
    }

    // X-axis date ticks (evenly spaced ~6 labels)
    const tickIndices = new Set([0, 5, 10, 15, 20, 25, dataPoints.length - 1]);
    for (const idx of tickIndices) {
      if (idx < 0 || idx >= dataPoints.length) continue;
      const point = dataPoints[idx];
      const x = xForIndex(idx);
      const tickLabel = createSvgEl('text', {
        x,
        y: height - 10,
        'text-anchor': idx === 0 ? 'start' : idx === dataPoints.length - 1 ? 'end' : 'middle',
        fill: '#6c8089',
        'font-size': '11',
        'font-weight': '500'
      });
      tickLabel.textContent = point.label;
      svg.appendChild(tickLabel);
    }

    // Overall 30-day average dashed reference line
    if (overallAvg !== null && overallAvg !== undefined) {
      const avgY = yForSeverity(overallAvg);
      svg.appendChild(createSvgEl('line', {
        x1: pad.left,
        y1: avgY,
        x2: width - pad.right,
        y2: avgY,
        stroke: '#64748b',
        'stroke-width': '1.4',
        'stroke-dasharray': '5 4'
      }));

      const avgBadgeText = createSvgEl('text', {
        x: width - pad.right - 2,
        y: Math.max(pad.top + 10, avgY - 6),
        'text-anchor': 'end',
        fill: '#475569',
        'font-size': '10.5',
        'font-weight': '700'
      });
      avgBadgeText.textContent = `30d mean: ${formatSeverityLabel(overallAvg)}`;
      svg.appendChild(avgBadgeText);
    }

    // Area fill under the line between first and last logged point
    const coords = loggedPoints.map((pt) => ({
      ...pt,
      x: xForIndex(pt.index),
      y: yForSeverity(pt.averageSeverity)
    }));

    if (coords.length >= 2) {
      const linePath = coords
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
        .join(' ');
      const baselineY = yForSeverity(0).toFixed(1);
      const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY} L ${coords[0].x.toFixed(1)} ${baselineY} Z`;

      svg.appendChild(createSvgEl('path', {
        d: areaPath,
        fill: 'url(#ht-area-grad)'
      }));

      svg.appendChild(createSvgEl('path', {
        d: linePath,
        fill: 'none',
        stroke: '#0f766e',
        'stroke-width': '2.5',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }));
    }

    // Hover guide crosshair (hidden until hovered)
    const guideLine = createSvgEl('line', {
      x1: 0,
      y1: pad.top,
      x2: 0,
      y2: pad.top + plotH,
      stroke: '#0f766e',
      'stroke-width': '1',
      'stroke-dasharray': '3 3',
      opacity: '0'
    });
    svg.appendChild(guideLine);

    function showTooltip(pt, clientX, clientY) {
      guideLine.setAttribute('x1', pt.x.toFixed(1));
      guideLine.setAttribute('x2', pt.x.toFixed(1));
      guideLine.setAttribute('opacity', '0.55');

      tooltipEl.innerHTML = '';
      const dateDiv = document.createElement('div');
      dateDiv.className = 'tt-date';
      dateDiv.textContent = `${pt.label} (${pt.date})`;

      const avgDiv = document.createElement('div');
      avgDiv.textContent = `Avg severity: ${formatSeverityLabel(pt.averageSeverity)} / 10`;

      const metaDiv = document.createElement('div');
      metaDiv.textContent = pt.count > 1
        ? `${pt.count} logs (range ${pt.minSeverity}–${pt.maxSeverity})`
        : '1 symptom log';

      tooltipEl.append(dateDiv, avgDiv, metaDiv);

      if (pt.symptoms && pt.symptoms.length > 0) {
        const symDiv = document.createElement('div');
        symDiv.className = 'tt-symptoms';
        const preview = pt.symptoms.slice(0, 2).join(', ');
        symDiv.textContent = pt.symptoms.length > 2 ? `${preview} +${pt.symptoms.length - 2} more` : preview;
        tooltipEl.appendChild(symDiv);
      }

      tooltipEl.classList.remove('hidden');

      const ttRect = tooltipEl.getBoundingClientRect();
      let left = clientX + 14;
      let top = clientY - ttRect.height - 12;
      if (left + ttRect.width > window.innerWidth - 12) {
        left = clientX - ttRect.width - 14;
      }
      if (top < 12) {
        top = clientY + 14;
      }
      tooltipEl.style.left = `${left}px`;
      tooltipEl.style.top = `${top}px`;
    }

    function hideTooltip() {
      guideLine.setAttribute('opacity', '0');
      tooltipEl.classList.add('hidden');
    }

    // Plot interactive points
    for (const pt of coords) {
      const pointColor = getSeverityColor(pt.averageSeverity);
      const circle = createSvgEl('circle', {
        cx: pt.x.toFixed(1),
        cy: pt.y.toFixed(1),
        r: pt.count > 1 ? '5.5' : '4.5',
        fill: '#ffffff',
        stroke: pointColor,
        'stroke-width': '2.5',
        tabindex: '0',
        role: 'graphics-symbol',
        'aria-label': `${pt.label}: average severity ${formatSeverityLabel(pt.averageSeverity)} out of 10 from ${pt.count} log${pt.count === 1 ? '' : 's'}`
      });

      const hitArea = createSvgEl('circle', {
        cx: pt.x.toFixed(1),
        cy: pt.y.toFixed(1),
        r: '13',
        fill: 'transparent',
        cursor: 'pointer'
      });

      const onEnter = (evt) => {
        circle.setAttribute('r', '7');
        circle.setAttribute('fill', pointColor);
        const cx = evt.clientX !== undefined ? evt.clientX : circle.getBoundingClientRect().left;
        const cy = evt.clientY !== undefined ? evt.clientY : circle.getBoundingClientRect().top;
        showTooltip(pt, cx, cy);
      };

      const onMove = (evt) => {
        showTooltip(pt, evt.clientX, evt.clientY);
      };

      const onLeave = () => {
        circle.setAttribute('r', pt.count > 1 ? '5.5' : '4.5');
        circle.setAttribute('fill', '#ffffff');
        hideTooltip();
      };

      hitArea.addEventListener('mouseenter', onEnter);
      hitArea.addEventListener('mousemove', onMove);
      hitArea.addEventListener('mouseleave', onLeave);
      circle.addEventListener('focus', onEnter);
      circle.addEventListener('blur', onLeave);

      svg.appendChild(circle);
      svg.appendChild(hitArea);
    }

    container.appendChild(svg);
  }

  window.HealthTrackChart = {
    renderTrendChart
  };
})();
