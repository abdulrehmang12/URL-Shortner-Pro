import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nanoid } from 'nanoid';
import geoip from 'geoip-lite';
import { UAParser } from 'ua-parser-js';
import Link from './models/Link.js';

dotenv.config();

const app = express();
const port = process.env.PORT || 5060;
const appBaseUrl = (process.env.APP_BASE_URL || `http://localhost:${port}`).replace(/\/$/, '');
const clientOrigin = process.env.CLIENT_ORIGIN || 'http://127.0.0.1:5173';
const redirectStatus = Number(process.env.REDIRECT_STATUS || 301);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.join(__dirname, '../dist');
let useMemoryStore = false;
const memoryLinks = [];

app.set('trust proxy', true);
app.use(cors({ origin: clientOrigin, credentials: true }));
app.use(express.json({ limit: '1mb' }));

const normalizeUrl = (value) => {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new Error('Only http and https URLs are supported.');
    }
    return url.toString();
  } catch {
    const url = new URL(`https://${value}`);
    return url.toString();
  }
};

const normalizeCode = (value = '') => value.trim().toLowerCase();

const isValidCode = (value) => /^[a-z0-9_-]{3,32}$/.test(value);

const buildPublicLink = (shortCode) => `${appBaseUrl}/${shortCode}`;

const summarizeLink = (link) => ({
  id: link._id || link.id,
  title: link.title,
  destinationUrl: link.destinationUrl,
  shortCode: link.shortCode,
  shortUrl: buildPublicLink(link.shortCode),
  totalClicks: link.totalClicks,
  createdAt: link.createdAt,
  updatedAt: link.updatedAt,
});

const emptyAnalytics = () => ({
  clicksOverTime: [],
  countries: [],
  referrers: [],
  devices: [],
  browsers: [],
  recentClicks: [],
});

const aggregateClicks = (clicks = []) => {
  const byDay = new Map();
  const byCountry = new Map();
  const byReferrer = new Map();
  const byDevice = new Map();
  const byBrowser = new Map();

  clicks.forEach((click) => {
    const date = click.createdAt.toISOString().slice(0, 10);
    byDay.set(date, (byDay.get(date) || 0) + 1);
    byCountry.set(click.country || 'Unknown', (byCountry.get(click.country || 'Unknown') || 0) + 1);
    byReferrer.set(click.referrer || 'Direct', (byReferrer.get(click.referrer || 'Direct') || 0) + 1);
    byDevice.set(click.device || 'Desktop', (byDevice.get(click.device || 'Desktop') || 0) + 1);
    byBrowser.set(click.browser || 'Unknown', (byBrowser.get(click.browser || 'Unknown') || 0) + 1);
  });

  const toSortedRows = (map, nameKey) =>
    [...map.entries()]
      .map(([name, clicks]) => ({ [nameKey]: name, clicks }))
      .sort((a, b) => b.clicks - a.clicks);

  return {
    clicksOverTime: [...byDay.entries()]
      .map(([date, clicks]) => ({ date, clicks }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    countries: toSortedRows(byCountry, 'country').slice(0, 8),
    referrers: toSortedRows(byReferrer, 'source').slice(0, 8),
    devices: toSortedRows(byDevice, 'device').slice(0, 8),
    browsers: toSortedRows(byBrowser, 'browser').slice(0, 8),
    recentClicks: clicks
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 10)
      .map((click) => ({
        createdAt: click.createdAt,
        country: click.country || 'Unknown',
        city: click.city || 'Unknown',
        referrer: click.referrer || 'Direct',
        browser: click.browser || 'Unknown',
        device: click.device || 'Desktop',
      })),
  };
};

const linkExists = async (shortCode) => {
  if (useMemoryStore) {
    return memoryLinks.some((link) => link.shortCode === shortCode);
  }

  return Link.exists({ shortCode });
};

const listLinks = async () => {
  if (useMemoryStore) {
    return memoryLinks.slice().sort((a, b) => b.createdAt - a.createdAt);
  }

  return Link.find().sort({ createdAt: -1 }).select('-clicks');
};

const findLink = async (shortCode) => {
  if (useMemoryStore) {
    return memoryLinks.find((link) => link.shortCode === shortCode) || null;
  }

  return Link.findOne({ shortCode });
};

const createLink = async ({ title, destinationUrl, shortCode }) => {
  if (useMemoryStore) {
    const now = new Date();
    const link = {
      id: nanoid(),
      title,
      destinationUrl,
      shortCode,
      totalClicks: 0,
      clicks: [],
      createdAt: now,
      updatedAt: now,
    };
    memoryLinks.push(link);
    return link;
  }

  return Link.create({ title, destinationUrl, shortCode });
};

const deleteLink = async (shortCode) => {
  if (useMemoryStore) {
    const index = memoryLinks.findIndex((link) => link.shortCode === shortCode);
    if (index === -1) {
      return null;
    }

    const [deleted] = memoryLinks.splice(index, 1);
    return deleted;
  }

  return Link.findOneAndDelete({ shortCode });
};

const saveClick = async (link, click) => {
  const storedClick = { createdAt: new Date(), ...click };
  link.totalClicks += 1;
  link.clicks.push(storedClick);
  link.updatedAt = new Date();

  if (!useMemoryStore) {
    await link.save();
  }
};

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', app: 'LinkLoom', store: useMemoryStore ? 'memory' : 'mongodb' });
});

app.get('/api/links', async (_req, res, next) => {
  try {
    const links = await listLinks();
    res.json({ links: links.map(summarizeLink) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/links', async (req, res, next) => {
  try {
    const destinationUrl = normalizeUrl(req.body.destinationUrl || req.body.url || '');
    const title = String(req.body.title || '').trim() || new URL(destinationUrl).hostname;
    let shortCode = normalizeCode(req.body.customCode);

    if (shortCode && !isValidCode(shortCode)) {
      return res.status(400).json({
        message: 'Custom links need 3-32 characters and may use letters, numbers, hyphens, or underscores.',
      });
    }

    if (!shortCode) {
      shortCode = nanoid(7).toLowerCase();
      while (await linkExists(shortCode)) {
        shortCode = nanoid(7).toLowerCase();
      }
    }

    const existing = await linkExists(shortCode);
    if (existing) {
      return res.status(409).json({ message: 'That short link is already taken.' });
    }

    const link = await createLink({ title, destinationUrl, shortCode });
    res.status(201).json({ link: summarizeLink(link), analytics: emptyAnalytics() });
  } catch (error) {
    if (error instanceof TypeError) {
      return res.status(400).json({ message: 'Please enter a valid http or https URL.' });
    }
    next(error);
  }
});

app.get('/api/links/:shortCode', async (req, res, next) => {
  try {
    const link = await findLink(normalizeCode(req.params.shortCode));
    if (!link) {
      return res.status(404).json({ message: 'Short link not found.' });
    }

    res.json({ link: summarizeLink(link), analytics: aggregateClicks(link.clicks) });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/links/:shortCode', async (req, res, next) => {
  try {
    const link = await deleteLink(normalizeCode(req.params.shortCode));
    if (!link) {
      return res.status(404).json({ message: 'Short link not found.' });
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.use(express.static(distPath));

app.get('/', (_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

app.get('/:shortCode', async (req, res, next) => {
  try {
    const shortCode = normalizeCode(req.params.shortCode);
    const link = await findLink(shortCode);

    if (!link) {
      return res.status(404).sendFile(path.join(__dirname, '../public/not-found.html'));
    }

    const parser = new UAParser(req.get('user-agent') || '');
    const userAgent = parser.getResult();
    const ip = req.ip?.replace('::ffff:', '') || req.socket.remoteAddress || '';
    const geo = geoip.lookup(ip) || {};
    let referrerHost = 'Direct';
    try {
      referrerHost = req.get('referer') ? new URL(req.get('referer')).hostname : 'Direct';
    } catch {
      referrerHost = 'Unknown';
    }

    await saveClick(link, {
      ipAddress: ip,
      userAgent: req.get('user-agent') || '',
      referrer: referrerHost,
      country: geo.country || 'Unknown',
      city: geo.city || 'Unknown',
      browser: userAgent.browser.name || 'Unknown',
      os: userAgent.os.name || 'Unknown',
      device: userAgent.device.type || 'Desktop',
    });

    res.redirect(redirectStatus, link.destinationUrl);
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ message: 'Something went wrong on the server.' });
});

const connect = async () => {
  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/linkloom';
  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 2500 });
    console.log(`MongoDB connected`);
  } catch (error) {
    if (process.env.NODE_ENV === 'production' || process.env.ALLOW_MEMORY_FALLBACK === 'false') {
      throw error;
    }

    useMemoryStore = true;
    console.warn(`MongoDB unavailable, using development memory store: ${error.message}`);
  }

  app.listen(port, () => {
    console.log(`LinkLoom API running at ${appBaseUrl}`);
  });
};

connect().catch((error) => {
  console.error('Failed to start LinkLoom:', error.message);
  process.exit(1);
});
