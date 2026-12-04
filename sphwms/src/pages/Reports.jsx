import React, { useState, useEffect } from 'react';
import { reportApi } from '../api/endpoints';


// ---------- helpers ----------
const fmt = (n) => Number(n || 0).toLocaleString('en-IN');               // 6,40,000
const lakh = (n) => `${(Number(n || 0) / 100000).toFixed(1)}L`;          // 6.4L

const CAT_COLORS = ['#5b9fe0', '#3db4d6', '#f0b27a', '#bbdaf5', '#8e7cc3'];
// pyramid colours, top layer -> bottom layer
const LAYER_COLORS = ['#f0b27a', '#3db4d6', '#1f5fa8', '#5b9fe0', '#bbdaf5'];

// round every percent, then fix the error on the largest slice so the sum is 100
function toPercents(list) {
  const total = list.reduce((s, c) => s + c.amount, 0);
  if (total <= 0) return list.map((c) => ({ ...c, value: 0 }));
  const out = list.map((c) => ({ ...c, value: Math.round((c.amount / total) * 100) }));
  const diff = 100 - out.reduce((s, c) => s + c.value, 0);
  if (diff !== 0) {
    let big = 0;
    out.forEach((c, i) => { if (c.amount > out[big].amount) big = i; });
    out[big].value += diff;
  }
  return out;
}

const titleCase = (s = '') => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

// ---------- pyramid (SVG) ----------
const P_W = 300;
const P_H = 300;
const GAP = 4;

function Pyramid({ layers }) {
  // layers: top -> bottom
  const n = layers.length;
  const rowH = P_H / n;
  const half = (y) => (y / P_H) * (P_W / 2);

  return (
    <div className="pyr">
      <svg width={P_W} height={P_H} viewBox={`0 0 ${P_W} ${P_H}`} role="img" aria-label="Top products pyramid">
        {layers.map((l, i) => {
          const y0 = i * rowH + (i > 0 ? GAP / 2 : 0);
          const y1 = (i + 1) * rowH - (i < n - 1 ? GAP / 2 : 0);
          const cx = P_W / 2;
          const pts = [
            [cx - half(y0), y0],
            [cx + half(y0), y0],
            [cx + half(y1), y1],
            [cx - half(y1), y1],
          ].map((p) => p.join(',')).join(' ');
          return <polygon key={l.name} points={pts} fill={LAYER_COLORS[(LAYER_COLORS.length - n + i) % LAYER_COLORS.length]} />;
        })}
      </svg>

      <div className="pyr-labels" style={{ height: P_H }}>
        {layers.map((l) => (
          <div className="pyr-row" key={l.name} style={{ height: rowH }}>
            <span className="pyr-line" />
            <div>
              <div className="pyr-name">{l.name}</div>
              <div className="pyr-val">Tk {fmt(l.value)}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- page ----------
export default function Reports() {
  const [kpis, setKpis] = useState({ revenue: 0, expense: 0, netProfit: 0, donated: 0 });
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    reportApi.getSummary()
      .then((d) => {
        if (!d) return;
        setKpis({
          revenue: d.revenue ?? d.totalRevenue ?? 0,
          expense: d.expense ?? d.totalExpense ?? 0,
          netProfit: d.netProfit ?? 0,
          donated: d.donatedValue ?? 0,
        });
      })
      .catch(() => setError('Unable to load report data.'));

    reportApi.getRevenueByCategory()
      .then((d) => {
        const rows = Array.isArray(d) ? d : (d?.items || []);
        setCategories(toPercents(rows.map((c) => ({
          name: titleCase(c.category),
          amount: Number(c.revenue),
        }))));
      })
      .catch(() => setError('Unable to load report data.'));

    reportApi.getTopProducts()
      .then((d) => {
        // backend sends rank 1 first; pyramid shows rank 1 at the bottom, so reverse
        const rows = (d || []).map((p) => ({ name: p.productName, value: Number(p.revenue) }));
        setProducts(rows.reverse());
      })
      .catch(() => setError('Unable to load report data.'));
  }, []);

  const totalRevenue = categories.reduce((s, c) => s + c.amount, 0);
  const noData = !error && totalRevenue === 0 && products.length === 0;

  // donut gradient
  let acc = 0;
  const stops = categories.map((c, i) => {
    const s = `${CAT_COLORS[i % CAT_COLORS.length]} ${acc}% ${acc + c.value}%`;
    acc += c.value;
    return s;
  }).join(', ');

  const onExport = async () => {
    setExporting(true);
    try {
      const res = await reportApi.exportXlsx();            // must return a blob
      const blob = new Blob([res.data ?? res], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const d = new Date();
      a.href = url;
      a.download = `report-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      setToast('Report exported successfully');
    } catch {
      setToast('Export failed - please try again.');
    } finally {
      setExporting(false);
      setTimeout(() => setToast(''), 3000);
    }
  };

  const cards = [
    { label: 'Total Revenue', value: kpis.revenue, cls: 'pill-1' },
    { label: 'Total Expense', value: kpis.expense, cls: 'pill-2' },
    { label: 'Net Profit', value: kpis.netProfit, cls: 'pill-3' },
    { label: 'Donated Value', value: kpis.donated, cls: 'pill-4' },
  ];

  return (
    <div className="rep">
      {error && <div className="rep-msg rep-err">{error}</div>}
      {noData && <div className="rep-msg">No data available for the selected period.</div>}

      <div className="rep-cards">
        {cards.map((c) => (
          <div className="rep-card" key={c.label}>
            <span className={`rep-pill ${c.cls}`}>{c.label}</span>
            <div className={`rep-num ${Number(c.value) < 0 ? 'neg' : ''}`}>
              Tk {fmt(c.value)}
            </div>
          </div>
        ))}
      </div>

      <div className="rep-grid">
        {/* Revenue by Category */}
        <div className="rep-card rep-panel">
          <h3>Revenue by Category</h3>
          {categories.length === 0 || totalRevenue === 0 ? (
            <p className="rep-empty">No data</p>
          ) : (
            <div className="donut-wrap">
              <div className="donut" style={{ background: `conic-gradient(${stops})` }}>
                <div className="donut-hole">Tk {lakh(totalRevenue)}</div>
              </div>
              <ul className="legend">
                {categories.map((c, i) => (
                  <li key={c.name}>
                    <i style={{ background: CAT_COLORS[i % CAT_COLORS.length] }} />
                    {c.name} <b>{c.value}%</b>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Top 5 Products */}
        <div className="rep-card rep-panel">
          <h3>Top 5 Products</h3>
          {products.length === 0 ? <p className="rep-empty">No data</p> : <Pyramid layers={products} />}
        </div>
      </div>

      <button className="rep-export" onClick={onExport} disabled={exporting}>
        {exporting ? 'Exporting...' : 'Export XLSX'}
      </button>
      {toast && <div className="rep-toast">{toast}</div>}
    </div>
  );
}