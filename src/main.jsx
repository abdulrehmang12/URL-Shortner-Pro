import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { QRCodeCanvas } from 'qrcode.react';
import {
  BarChart3,
  CalendarDays,
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe2,
  Link as LinkIcon,
  MousePointerClick,
  Plus,
  QrCode,
  Sparkles,
  Trash2,
} from 'lucide-react';
import './styles.css';

const palette = ['#111111', '#333333', '#555555', '#777777', '#999999', '#b3b3b3', '#d1d1d1', '#ececec'];

const emptyAnalytics = {
  clicksOverTime: [],
  countries: [],
  referrers: [],
  devices: [],
  browsers: [],
  recentClicks: [],
};

const api = async (path, options = {}) => {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: 'Request failed.' }));
    throw new Error(error.message || 'Request failed.');
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
};

const formatDate = (value) =>
  new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(
    new Date(value),
  );

const formatShortDate = (value) =>
  new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value));

const getHostname = (value) => {
  try {
    return new URL(value).hostname.replace(/^www\./, '');
  } catch {
    return value;
  }
};

function App() {
  const [links, setLinks] = useState([]);
  const [selectedCode, setSelectedCode] = useState('');
  const [analytics, setAnalytics] = useState(emptyAnalytics);
  const [form, setForm] = useState({ destinationUrl: '', customCode: '', title: '' });
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [copied, setCopied] = useState('');
  const qrRef = useRef(null);

  const selectedLink = useMemo(
    () => links.find((link) => link.shortCode === selectedCode) || links[0],
    [links, selectedCode],
  );

  const totals = useMemo(() => {
    const clicks = links.reduce((sum, link) => sum + link.totalClicks, 0);
    const topLink = links.slice().sort((a, b) => b.totalClicks - a.totalClicks)[0];
    const countries = analytics.countries.length;
    return { clicks, topLink, countries };
  }, [links, analytics.countries.length]);

  useEffect(() => {
    const loadLinks = async () => {
      try {
        const data = await api('/api/links');
        setLinks(data.links);
        if (data.links[0]) {
          setSelectedCode(data.links[0].shortCode);
        }
      } catch (err) {
        setError(err.message);
      }
    };
    loadLinks();
  }, []);

  useEffect(() => {
    if (!selectedLink) {
      setAnalytics(emptyAnalytics);
      return;
    }

    const loadAnalytics = async () => {
      try {
        const data = await api(`/api/links/${selectedLink.shortCode}`);
        setAnalytics(data.analytics || emptyAnalytics);
      } catch (err) {
        setError(err.message);
      }
    };

    loadAnalytics();
  }, [selectedLink?.shortCode]);

  const submitLink = async (event) => {
    event.preventDefault();
    setError('');
    setToast('');
    setIsCreating(true);

    try {
      const data = await api('/api/links', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setLinks((current) => [data.link, ...current]);
      setSelectedCode(data.link.shortCode);
      setAnalytics(data.analytics || emptyAnalytics);
      setForm({ destinationUrl: '', customCode: '', title: '' });
      setToast('Short link created.');
    } catch (err) {
      setError(err.message);
    } finally {
      setIsCreating(false);
    }
  };

  const copyLink = async (shortUrl) => {
    await navigator.clipboard.writeText(shortUrl);
    setCopied(shortUrl);
    setTimeout(() => setCopied(''), 1400);
  };

  const deleteLink = async (shortCode) => {
    await api(`/api/links/${shortCode}`, { method: 'DELETE' });
    setLinks((current) => current.filter((link) => link.shortCode !== shortCode));
    setSelectedCode((current) => (current === shortCode ? '' : current));
    setToast('Short link deleted.');
  };

  const downloadQr = () => {
    const canvas = qrRef.current?.querySelector('canvas');
    if (!canvas || !selectedLink) return;

    const link = document.createElement('a');
    link.download = `${selectedLink.shortCode}-qr.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <main className="app-shell">
      <section className="workbench">
        <header className="topbar">
          <div className="brand-lockup">
            <span className="brand-mark">
              <Sparkles size={20} aria-hidden="true" />
            </span>
            <div>
              <p>LinkLoom</p>
              <span>Short links with live analytics</span>
            </div>
          </div>

          <div className="topbar-right">
            <span className="workspace-badge">
              <span aria-hidden="true" />
              Live workspace
            </span>
            <div className="status-strip" aria-live="polite">
              {error && <span className="status error">{error}</span>}
              {toast && <span className="status success">{toast}</span>}
            </div>
          </div>
        </header>

        <section className="create-panel" aria-label="Create short link">
          <div className="create-copy">
            <p>New short link</p>
            <span>Make a branded URL and start tracking clicks.</span>
          </div>
          <form onSubmit={submitLink} className="link-form">
            <label>
              <span>Destination URL</span>
              <input
                value={form.destinationUrl}
                onChange={(event) => setForm((current) => ({ ...current, destinationUrl: event.target.value }))}
                placeholder="https://example.com/campaign/spring-launch"
                required
              />
            </label>
            <label>
              <span>Custom slug</span>
              <input
                value={form.customCode}
                onChange={(event) => setForm((current) => ({ ...current, customCode: event.target.value }))}
                placeholder="spring-sale"
                maxLength={32}
              />
            </label>
            <label>
              <span>Title</span>
              <input
                value={form.title}
                onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                placeholder="Spring launch"
                maxLength={120}
              />
            </label>
            <button type="submit" className="primary-action" disabled={isCreating}>
              <Plus size={18} aria-hidden="true" />
              {isCreating ? 'Creating' : 'Create link'}
            </button>
          </form>
        </section>

        <section className="metric-grid" aria-label="Workspace metrics">
          <Metric icon={<LinkIcon size={20} />} label="Links" value={links.length} detail="Active short links" />
          <Metric icon={<MousePointerClick size={20} />} label="Clicks" value={totals.clicks} detail="All-time traffic" />
          <Metric
            icon={<BarChart3 size={20} />}
            label="Leader"
            value={totals.topLink?.shortCode || 'None'}
            detail={totals.topLink ? `${totals.topLink.totalClicks} clicks` : 'Create your first link'}
          />
          <Metric icon={<Globe2 size={20} />} label="Regions" value={totals.countries} detail="For selected link" />
        </section>

        <section className="content-grid">
          <aside className="link-list" aria-label="Short links">
            <div className="section-heading">
              <h1>Links</h1>
              <span>{links.length} total</span>
            </div>
            <div className="links-scroll">
              {links.length === 0 && <EmptyState />}
              {links.map((link) => (
                <button
                  type="button"
                  key={link.id}
                  className={`link-row ${selectedLink?.shortCode === link.shortCode ? 'active' : ''}`}
                  onClick={() => setSelectedCode(link.shortCode)}
                >
                  <span className="row-top">
                    <span className="row-title">{link.title}</span>
                    <span className="row-clicks">{link.totalClicks}</span>
                  </span>
                  <span className="row-url">{link.shortUrl}</span>
                  <span className="row-meta">{getHostname(link.destinationUrl)}</span>
                </button>
              ))}
            </div>
          </aside>

          <section className="analytics-space" aria-label="Analytics dashboard">
            {selectedLink ? (
              <>
                <LinkHero
                  link={selectedLink}
                  copied={copied === selectedLink.shortUrl}
                  onCopy={() => copyLink(selectedLink.shortUrl)}
                  onDelete={() => deleteLink(selectedLink.shortCode)}
                />

                <section className="charts-grid">
                  <ChartPanel
                    title="Clicks over time"
                    meta={`${analytics.clicksOverTime.length} active days`}
                    className="wide"
                    isEmpty={analytics.clicksOverTime.length === 0}
                  >
                    <ResponsiveContainer width="100%" height={260}>
                      <AreaChart data={analytics.clicksOverTime}>
                        <defs>
                          <linearGradient id="clickFill" x1="0" x2="0" y1="0" y2="1">
                            <stop offset="5%" stopColor="#111111" stopOpacity={0.18} />
                            <stop offset="95%" stopColor="#111111" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                        <XAxis dataKey="date" stroke="#737373" tickLine={false} />
                        <YAxis allowDecimals={false} stroke="#737373" tickLine={false} width={36} />
                        <Tooltip />
                        <Area type="monotone" dataKey="clicks" stroke="#111111" fill="url(#clickFill)" strokeWidth={3} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </ChartPanel>

                  <ChartPanel title="Top locations" meta="Countries" isEmpty={analytics.countries.length === 0}>
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={analytics.countries} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                        <XAxis type="number" allowDecimals={false} stroke="#737373" tickLine={false} />
                        <YAxis type="category" dataKey="country" width={72} stroke="#737373" tickLine={false} />
                        <Tooltip />
                        <Bar dataKey="clicks" radius={[0, 6, 6, 0]}>
                          {analytics.countries.map((_entry, index) => (
                            <Cell key={`country-${index}`} fill={palette[index % palette.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartPanel>

                  <ChartPanel title="Referrers" meta="Traffic sources" isEmpty={analytics.referrers.length === 0}>
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={analytics.referrers}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                        <XAxis dataKey="source" stroke="#737373" tickLine={false} />
                        <YAxis allowDecimals={false} stroke="#737373" tickLine={false} width={36} />
                        <Tooltip />
                        <Bar dataKey="clicks" fill="#111111" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartPanel>

                  <ChartPanel title="Device mix" meta="Visitor devices" isEmpty={analytics.devices.length === 0}>
                    <ResponsiveContainer width="100%" height={260}>
                      <PieChart>
                        <Pie
                          data={analytics.devices}
                          dataKey="clicks"
                          nameKey="device"
                          innerRadius={58}
                          outerRadius={92}
                          paddingAngle={3}
                        >
                          {analytics.devices.map((_entry, index) => (
                            <Cell key={`device-${index}`} fill={palette[index % palette.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </ChartPanel>
                </section>

                <section className="lower-grid">
                  <div className="qr-panel">
                    <div>
                      <h2>QR code</h2>
                      <p>{selectedLink.shortCode}</p>
                    </div>
                    <div className="qr-wrap" ref={qrRef}>
                      <QRCodeCanvas value={selectedLink.shortUrl} size={172} level="H" includeMargin />
                    </div>
                    <button type="button" className="secondary-action" onClick={downloadQr}>
                      <Download size={17} aria-hidden="true" />
                      Download PNG
                    </button>
                  </div>

                  <div className="table-panel">
                    <div className="section-heading">
                      <h2>Recent clicks</h2>
                      <span>{analytics.recentClicks.length} events</span>
                    </div>
                    <div className="click-table" role="table">
                      <div className="table-row head" role="row">
                        <span>Time</span>
                        <span>Location</span>
                        <span>Source</span>
                        <span>Device</span>
                      </div>
                      {analytics.recentClicks.map((click, index) => (
                        <div className="table-row" role="row" key={`${click.createdAt}-${index}`}>
                          <span>{formatDate(click.createdAt)}</span>
                          <span>{click.city}, {click.country}</span>
                          <span>{click.referrer}</span>
                          <span>{click.device}</span>
                        </div>
                      ))}
                      {analytics.recentClicks.length === 0 && (
                        <p className="muted-empty">Clicks will appear here after someone opens the short link.</p>
                      )}
                    </div>
                  </div>
                </section>
              </>
            ) : (
              <div className="first-run">
                <QrCode size={42} aria-hidden="true" />
                <h2>Create a short link to open the analytics dashboard.</h2>
              </div>
            )}
          </section>
        </section>
      </section>
    </main>
  );
}

function Metric({ icon, label, value, detail }) {
  return (
    <article className="metric-card">
      <span className="metric-icon">{icon}</span>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
        <span>{detail}</span>
      </div>
    </article>
  );
}

function LinkHero({ link, copied, onCopy, onDelete }) {
  return (
    <section className="link-hero">
      <div className="hero-copy">
        <span className="hero-kicker">Selected link</span>
        <h2>{link.title}</h2>
        <div className="hero-destination">
          <Globe2 size={16} aria-hidden="true" />
          <a href={link.destinationUrl} target="_blank" rel="noreferrer">
            {link.destinationUrl}
            <ExternalLink size={15} aria-hidden="true" />
          </a>
        </div>
        <div className="hero-chips" aria-label="Selected link details">
          <span>
            <LinkIcon size={14} aria-hidden="true" />
            {link.shortCode}
          </span>
          <span>
            <MousePointerClick size={14} aria-hidden="true" />
            {link.totalClicks} clicks
          </span>
          <span>
            <CalendarDays size={14} aria-hidden="true" />
            {formatShortDate(link.createdAt)}
          </span>
        </div>
      </div>
      <div className="hero-actions">
        <button type="button" className="copy-pill" onClick={onCopy}>
          {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
          {link.shortUrl}
        </button>
        <a className="icon-button" href={link.shortUrl} target="_blank" rel="noreferrer" aria-label="Open short link">
          <ExternalLink size={18} aria-hidden="true" />
        </a>
        <button type="button" className="icon-button danger" onClick={onDelete} aria-label="Delete short link">
          <Trash2 size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

function ChartPanel({ title, meta, className = '', isEmpty = false, children }) {
  return (
    <article className={`chart-panel ${className}`}>
      <div className="section-heading">
        <h2>{title}</h2>
        {meta && <span>{meta}</span>}
      </div>
      <div className="chart-frame">
        {isEmpty ? (
          <div className="chart-empty">
            <BarChart3 size={28} aria-hidden="true" />
            <p>No clicks yet</p>
          </div>
        ) : (
          children
        )}
      </div>
    </article>
  );
}

function EmptyState() {
  return (
    <div className="empty-list">
      <LinkIcon size={30} aria-hidden="true" />
      <p>No links yet</p>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
