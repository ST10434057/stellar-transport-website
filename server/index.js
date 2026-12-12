import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import hpp from 'hpp';
import nodemailer from 'nodemailer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  appendFile,
  mkdir,
  readFile,
  readdir,
  rename,
  stat,
  unlink,
  writeFile
} from 'node:fs/promises';
import crypto from 'node:crypto';
import { createQuotePdf, pdfFileName } from './pdfQuote.js';

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 5000;
const isProduction = process.env.NODE_ENV === 'production';

// Client-approved quotation recipients. These are intentionally fixed for the current Stellar launch.
const QUOTE_EMAILS = 'sangi@stellartrans.co.za,valerio@stellartrans.co.za';
const PUBLIC_OFFICE_PHONE = process.env.PUBLIC_OFFICE_PHONE || '+27114529958';
const DATA_FILE = path.join(__dirname, 'data', 'quotes.jsonl');
const PDF_DIR = path.join(__dirname, 'data', 'quote-pdfs');
const PDF_LINK_TTL_HOURS = Math.min(Math.max(Number(process.env.PDF_LINK_TTL_HOURS) || 48, 1), 168);
const DATA_RETENTION_DAYS = Math.min(Math.max(Number(process.env.DATA_RETENTION_DAYS) || 30, 1), 365);
const MAX_STORED_PDFS = Math.min(Math.max(Number(process.env.MAX_STORED_PDFS) || 500, 20), 5000);
const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA';
const TURNSTILE_TEST_SECRET_KEY = '1x0000000000000000000000000000000AA';
const TURNSTILE_USE_TEST_KEYS = String(process.env.TURNSTILE_USE_TEST_KEYS || 'true').toLowerCase() === 'true';
const TURNSTILE_REQUIRED = String(process.env.TURNSTILE_REQUIRED || 'true').toLowerCase() !== 'false';
const ALLOW_QUICK_TUNNELS = String(process.env.ALLOW_QUICK_TUNNELS || (!isProduction ? 'true' : 'false')).toLowerCase() === 'true';

function configuredValue(value) {
  const normalized = String(value || '').trim();
  return Boolean(normalized) && !/^(PASTE_|YOUR_|CHANGE_|REPLACE_)/i.test(normalized);
}

function recipientList(value) {
  return [...new Set(String(value || '')
    .split(/[;,\n]/)
    .map(item => item.trim())
    .filter(Boolean))];
}

function integerSetting(value, fallback = 0) {
  const parsed = Number.parseInt(String(value || ''), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

const quoteEmailRecipients = recipientList(QUOTE_EMAILS);
const smsRecipients = recipientList(process.env.SMS_TO_NUMBERS || '+27836277211,+27836777066');
const allowedOrigins = recipientList(process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://localhost:5000');
const turnstileSiteKey = configuredValue(process.env.TURNSTILE_SITE_KEY)
  ? process.env.TURNSTILE_SITE_KEY.trim()
  : TURNSTILE_USE_TEST_KEYS ? TURNSTILE_TEST_SITE_KEY : '';
const turnstileSecretKey = configuredValue(process.env.TURNSTILE_SECRET_KEY)
  ? process.env.TURNSTILE_SECRET_KEY.trim()
  : TURNSTILE_USE_TEST_KEYS ? TURNSTILE_TEST_SECRET_KEY : '';
const turnstileEnabled = Boolean(turnstileSiteKey && turnstileSecretKey);
function smtpConfigurationProblems() {
  const problems = [];
  if (!configuredValue(process.env.SMTP_HOST)) problems.push('SMTP_HOST is missing');
  if (!configuredValue(process.env.SMTP_USER)) problems.push('SMTP_USER is missing');
  else if (!validEmail(String(process.env.SMTP_USER).trim())) problems.push('SMTP_USER must be the sending email address, not an App Password');
  if (!configuredValue(process.env.SMTP_PASS)) problems.push('SMTP_PASS is missing');
  if (!quoteEmailRecipients.length) problems.push('No quote email recipients are configured');
  return problems;
}

const emailConfigurationProblems = smtpConfigurationProblems();
const emailConfigured = emailConfigurationProblems.length === 0;
const smsConfigured = Boolean(
  configuredValue(process.env.TWILIO_ACCOUNT_SID) &&
  configuredValue(process.env.TWILIO_AUTH_TOKEN) &&
  (configuredValue(process.env.TWILIO_FROM_NUMBER) || configuredValue(process.env.TWILIO_MESSAGING_SERVICE_SID))
);

let mailTransporter;
let emailVerified = false;
let emailVerificationMessage = emailConfigured ? 'Verification pending' : 'SMTP is not configured';
const recentSubmissionFingerprints = new Map();

const trustProxyHops = integerSetting(process.env.TRUST_PROXY_HOPS, 0);
if (trustProxyHops > 0) app.set('trust proxy', trustProxyHops);
app.disable('x-powered-by');
app.set('query parser', 'simple');

function originHostname(value) {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return '';
  }
}

const exactAllowedHosts = new Set([
  'localhost',
  '127.0.0.1',
  ...allowedOrigins.map(originHostname),
  originHostname(process.env.PUBLIC_BASE_URL || '')
].filter(Boolean));

function isQuickTunnelHostname(hostname) {
  return /^[a-z0-9-]+\.trycloudflare\.com$/i.test(hostname || '');
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  try {
    const url = new URL(origin);
    return ALLOW_QUICK_TUNNELS && url.protocol === 'https:' && isQuickTunnelHostname(url.hostname);
  } catch {
    return false;
  }
}

function isAllowedHost(hostname) {
  const normalized = String(hostname || '').toLowerCase();
  return exactAllowedHosts.has(normalized) || (ALLOW_QUICK_TUNNELS && isQuickTunnelHostname(normalized));
}

const cspDirectives = {
  defaultSrc: ["'self'"],
  baseUri: ["'self'"],
  connectSrc: ["'self'", 'https://challenges.cloudflare.com'],
  fontSrc: ["'self'", 'data:'],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
  frameSrc: ["'self'", 'https://challenges.cloudflare.com'],
  imgSrc: ["'self'", 'data:', 'blob:'],
  objectSrc: ["'none'"],
  scriptSrc: ["'self'", 'https://challenges.cloudflare.com'],
  scriptSrcAttr: ["'none'"],
  styleSrc: ["'self'", "'unsafe-inline'", 'https://challenges.cloudflare.com'],
  upgradeInsecureRequests: isProduction ? [] : null
};

app.use(helmet({
  contentSecurityPolicy: { directives: cspDirectives },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'same-site' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  strictTransportSecurity: isProduction
    ? { maxAge: 15552000, includeSubDomains: true, preload: false }
    : false
}));
app.use(hpp());
app.use((req, res, next) => {
  if (!isAllowedHost(req.hostname)) return res.status(400).json({ message: 'Invalid website host.' });
  return next();
});
app.use(cors({
  origin(origin, callback) {
    if (isAllowedOrigin(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed.'));
  },
  methods: ['GET', 'HEAD', 'POST'],
  allowedHeaders: ['Content-Type', 'X-Admin-Key'],
  maxAge: 600
}));
app.use(express.json({ limit: '50kb', strict: true, type: 'application/json' }));
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: req => req.path === '/health',
  message: { message: 'Too many requests were received. Please wait and try again.' }
});

const quoteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many quotation attempts were received. Please wait 15 minutes, or contact the Stellar office directly.' }
});

app.use('/api', apiLimiter);

function clean(value, max = 1000) {
  return String(value ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .slice(0, max);
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(value) && value.length <= 180;
}

function validPhone(value) {
  return /^[+()\d\s-]{7,50}$/.test(value);
}

function validDate(value) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function createReference() {
  const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  return `ST-${date}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function quoteRows(quote) {
  return [
    ['Reference', quote.reference],
    ['Name', quote.name],
    ['Company', quote.company || 'Not supplied'],
    ['Email', quote.email],
    ['Phone', quote.phone],
    ['Product / cargo', quote.cargo],
    ['Approximate quantity', quote.quantity || 'Not supplied'],
    ['Hazardous cargo', quote.hazardous],
    ['Preferred service', quote.service || 'Not selected'],
    ['Frequency', quote.frequency || 'Not selected'],
    ['Collection point', quote.pickup],
    ['Delivery point', quote.destination],
    ['Collection date', quote.collectionDate || 'Not supplied'],
    ['Required delivery date', quote.deliveryDate || 'Not supplied'],
    ['Additional details', quote.details || 'None'],
    ['Submitted', quote.createdAt]
  ];
}

function quoteText(quote) {
  return quoteRows(quote).map(([label, value]) => `${label}: ${value}`).join('\n');
}

function quoteHtml(quote) {
  const rows = quoteRows(quote)
    .map(([label, value]) => `<tr><td style="padding:10px 12px;border-bottom:1px solid #dbe4ee;font-weight:700;color:#06417d;vertical-align:top">${escapeHtml(label)}</td><td style="padding:10px 12px;border-bottom:1px solid #dbe4ee;color:#26384d;white-space:pre-wrap">${escapeHtml(value)}</td></tr>`)
    .join('');
  return `<!doctype html><html><body style="margin:0;background:#f2f8fd;font-family:Arial,sans-serif;color:#102033"><div style="max-width:760px;margin:30px auto;background:#fff;border-top:6px solid #0756a4"><div style="padding:26px 28px;background:#031b34;color:#fff"><h1 style="margin:0 0 7px;font-size:24px">New Stellar Transport quote request</h1><p style="margin:0;color:#a9dcff">${escapeHtml(quote.reference)}</p></div><div style="padding:18px 28px;background:#eaf5fd;color:#06417d;font-weight:700">A formal PDF quote-request record is attached to this email.</div><table style="width:100%;border-collapse:collapse">${rows}</table><div style="padding:22px 28px;color:#607086;font-size:12px">Reply directly to this email to contact ${escapeHtml(quote.name)}. This is a request record, not a final commercial quotation.</div></div></body></html>`;
}

async function saveQuote(quote) {
  await mkdir(path.dirname(DATA_FILE), { recursive: true });
  await appendFile(DATA_FILE, `${JSON.stringify(quote)}\n`, { encoding: 'utf8', mode: 0o600 });
}

function getMailTransporter() {
  if (mailTransporter) return mailTransporter;
  if (!emailConfigured) return null;

  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS } = process.env;
  mailTransporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT) || 465,
    secure: String(SMTP_SECURE).toLowerCase() !== 'false',
    auth: { user: SMTP_USER, pass: String(SMTP_PASS).replace(/\s/g, '') },
    pool: true,
    maxConnections: 2,
    maxMessages: 50,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000
  });
  return mailTransporter;
}

async function verifyEmailConfiguration() {
  const transporter = getMailTransporter();
  if (!transporter) return;
  try {
    await transporter.verify();
    emailVerified = true;
    emailVerificationMessage = 'SMTP connection verified';
    console.log('Automatic quote email: CONFIGURED AND VERIFIED');
  } catch (error) {
    emailVerified = false;
    emailVerificationMessage = error.message || 'SMTP verification failed';
    console.error('Automatic quote email: CONFIGURED BUT VERIFICATION FAILED');
    console.error('For Gmail, create a new Google App Password and store it only in server/.env.');
  }
}

async function sendQuoteEmail(quote, pdfBuffer, filename) {
  const transporter = getMailTransporter();
  if (!transporter) {
    return {
      sent: false,
      allSent: false,
      reason: emailConfigurationProblems.join('; ') || 'SMTP is not configured',
      pdfAttached: false,
      recipientCount: quoteEmailRecipients.length,
      deliveredCount: 0,
      failures: []
    };
  }

  const baseMessage = {
    from: process.env.SMTP_FROM || `Stellar Website <${process.env.SMTP_USER}>`,
    replyTo: quote.email,
    subject: `New Stellar quote request - ${quote.reference}`,
    text: `${quoteText(quote)}

A formal PDF request record is attached.`,
    html: quoteHtml(quote),
    attachments: [{
      filename,
      content: pdfBuffer,
      contentType: 'application/pdf',
      contentDisposition: 'attachment'
    }]
  };

  // Send separately so a problem with one mailbox cannot prevent the other
  // authorised quotation recipient from receiving the request.
  const outcomes = await Promise.allSettled(
    quoteEmailRecipients.map(async recipient => {
      const info = await transporter.sendMail({ ...baseMessage, to: recipient });
      const rejected = Array.isArray(info.rejected) ? info.rejected : [];
      if (rejected.length) throw new Error(`SMTP rejected ${recipient}: ${rejected.join(', ')}`);
      return { recipient, messageId: info.messageId };
    })
  );

  const delivered = outcomes
    .filter(outcome => outcome.status === 'fulfilled')
    .map(outcome => outcome.value);
  const failures = outcomes
    .filter(outcome => outcome.status === 'rejected')
    .map((outcome, index) => outcome.reason?.message || `Email delivery ${index + 1} failed`);

  failures.forEach(reason => console.error('Quote email delivery failure:', reason));

  return {
    sent: delivered.length > 0,
    allSent: delivered.length === quoteEmailRecipients.length,
    pdfAttached: delivered.length > 0,
    recipientCount: quoteEmailRecipients.length,
    deliveredCount: delivered.length,
    deliveredRecipients: delivered.map(item => item.recipient),
    failures
  };
}

function isPublicHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  } catch {
    return false;
  }
}

function requestPublicBaseUrl(req) {
  const configured = clean(process.env.PUBLIC_BASE_URL, 400).replace(/\/$/, '');
  if (configured && isPublicHttpUrl(configured)) return configured;

  if (!ALLOW_QUICK_TUNNELS) return '';
  const origin = clean(req.get('origin'), 400).replace(/\/$/, '');
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' && isQuickTunnelHostname(url.hostname) ? origin : '';
  } catch {
    return '';
  }
}

function quoteSms(quote, pdfUrl) {
  const lines = [
    `New Stellar quote request ${quote.reference}`,
    `${quote.name}${quote.company ? ` (${quote.company})` : ''}`,
    `Tel: ${quote.phone}`,
    `Cargo: ${quote.cargo}${quote.quantity ? `, ${quote.quantity}` : ''}`,
    `Route: ${quote.pickup} -> ${quote.destination}`,
    `Hazardous: ${quote.hazardous}`
  ];
  if (pdfUrl) lines.push(`PDF (expires in ${PDF_LINK_TTL_HOURS}h): ${pdfUrl}`);
  else lines.push('PDF attached to the notification email.');
  return lines.join('\n').slice(0, 1500);
}

async function postTwilioMessage(parameters) {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN } = process.env;
  const credentials = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(TWILIO_ACCOUNT_SID)}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: parameters,
      signal: controller.signal
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || `Twilio returned HTTP ${response.status}`);
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

function addTwilioSender(parameters) {
  if (configuredValue(process.env.TWILIO_MESSAGING_SERVICE_SID)) {
    parameters.set('MessagingServiceSid', process.env.TWILIO_MESSAGING_SERVICE_SID);
  } else {
    parameters.set('From', process.env.TWILIO_FROM_NUMBER);
  }
}

async function sendQuoteSmsToRecipient(quote, pdfUrl, to) {
  const baseParameters = new URLSearchParams({ To: to, Body: quoteSms(quote, pdfUrl) });
  addTwilioSender(baseParameters);

  const attemptMedia = String(process.env.TWILIO_SEND_PDF_AS_MEDIA).toLowerCase() === 'true' && Boolean(pdfUrl);
  if (attemptMedia) {
    const mediaParameters = new URLSearchParams(baseParameters);
    mediaParameters.set('MediaUrl', pdfUrl);
    try {
      const result = await postTwilioMessage(mediaParameters);
      return { sent: true, to, sid: result.sid, pdfLinkIncluded: true, mediaAttached: true, mode: 'MMS/PDF media' };
    } catch (error) {
      console.error(`Twilio PDF media attempt failed for ${to}; retrying as SMS: ${error.message}`);
    }
  }

  const result = await postTwilioMessage(baseParameters);
  return {
    sent: true,
    to,
    sid: result.sid,
    pdfLinkIncluded: Boolean(pdfUrl),
    mediaAttached: false,
    mode: pdfUrl ? 'SMS with PDF link' : 'SMS alert'
  };
}

async function sendQuoteSms(quote, pdfUrl) {
  if (!smsConfigured) {
    return { sent: false, reason: 'Twilio SMS is not configured', pdfLinkIncluded: false, mediaAttached: false, recipientCount: smsRecipients.length, deliveredCount: 0 };
  }
  if (!smsRecipients.length) {
    return { sent: false, reason: 'No SMS recipients are configured', pdfLinkIncluded: false, mediaAttached: false, recipientCount: 0, deliveredCount: 0 };
  }

  const outcomes = await Promise.allSettled(smsRecipients.map(to => sendQuoteSmsToRecipient(quote, pdfUrl, to)));
  const delivered = outcomes.filter(outcome => outcome.status === 'fulfilled' && outcome.value.sent).map(outcome => outcome.value);
  const failures = outcomes.filter(outcome => outcome.status === 'rejected').map(outcome => outcome.reason?.message || 'Unknown SMS error');
  failures.forEach((reason, index) => console.error(`Quote SMS delivery failure ${index + 1}: ${reason}`));

  return {
    sent: delivered.length > 0,
    allSent: delivered.length === smsRecipients.length,
    recipientCount: smsRecipients.length,
    deliveredCount: delivered.length,
    pdfLinkIncluded: delivered.some(result => result.pdfLinkIncluded),
    mediaAttached: delivered.some(result => result.mediaAttached),
    mode: delivered.some(result => result.mediaAttached)
      ? 'MMS/PDF media'
      : delivered.length ? (pdfUrl ? 'SMS with PDF link' : 'SMS alert') : '',
    failures
  };
}

async function validateTurnstile(token, remoteIp) {
  if (!turnstileEnabled) {
    return TURNSTILE_REQUIRED
      ? { success: false, message: 'Human verification is not configured on the server.' }
      : { success: true, skipped: true };
  }
  if (!token) return { success: false, message: 'Please complete the human verification.' };

  // Cloudflare's documented dummy sitekey generates this token. Accept it only
  // when the server is explicitly using the documented test secret. This keeps
  // local rehearsals functional even when the Siteverify service is unreachable.
  const usingDocumentedTestKeys = turnstileSiteKey === TURNSTILE_TEST_SITE_KEY && turnstileSecretKey === TURNSTILE_TEST_SECRET_KEY;
  if (usingDocumentedTestKeys) {
    return token === 'XXXX.DUMMY.TOKEN.XXXX'
      ? { success: true, testMode: true }
      : { success: false, message: 'Human verification failed. Please refresh the form and try again.' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const parameters = new URLSearchParams({
      secret: turnstileSecretKey,
      response: token,
      idempotency_key: crypto.randomUUID()
    });
    if (remoteIp) parameters.set('remoteip', remoteIp);

    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: parameters,
      signal: controller.signal
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
      console.warn('Turnstile rejected a quote request:', result['error-codes'] || response.status);
      return { success: false, message: 'Human verification failed or expired. Please try again.' };
    }
    if (result.action && result.action !== 'quote_request') {
      console.warn('Turnstile action mismatch:', result.action);
      return { success: false, message: 'Human verification could not be confirmed.' };
    }
    return { success: true };
  } catch (error) {
    console.error('Turnstile verification error:', error.name === 'AbortError' ? 'timeout' : error.message);
    return { success: false, message: 'Human verification is temporarily unavailable. Please try again.' };
  } finally {
    clearTimeout(timeout);
  }
}

function validPdfToken(value) {
  return /^[a-f0-9]{48}$/i.test(value);
}

function validPdfFilename(value) {
  return /^STQ-[A-Za-z0-9]{1,20}\.pdf$/.test(value);
}

function pdfPath(token) {
  return path.join(PDF_DIR, `${token}.pdf`);
}

function pdfMetaPath(token) {
  return path.join(PDF_DIR, `${token}.json`);
}

async function writePdfRecord(token, filename, pdfBuffer, createdAt) {
  const expiresAt = new Date(new Date(createdAt).getTime() + PDF_LINK_TTL_HOURS * 60 * 60 * 1000).toISOString();
  await mkdir(PDF_DIR, { recursive: true });
  await writeFile(pdfPath(token), pdfBuffer, { mode: 0o600 });
  await writeFile(pdfMetaPath(token), JSON.stringify({ filename, createdAt, expiresAt }), { encoding: 'utf8', mode: 0o600 });
  return expiresAt;
}

async function removePdfRecord(token) {
  await Promise.allSettled([unlink(pdfPath(token)), unlink(pdfMetaPath(token))]);
}

async function cleanupStoredData() {
  const cutoff = Date.now() - DATA_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  await mkdir(PDF_DIR, { recursive: true });
  const entries = await readdir(PDF_DIR, { withFileTypes: true });
  const metadata = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const token = entry.name.slice(0, -5);
    if (!validPdfToken(token)) continue;
    try {
      const record = JSON.parse(await readFile(pdfMetaPath(token), 'utf8'));
      const created = Date.parse(record.createdAt || '');
      if (!Number.isFinite(created) || created < cutoff) {
        await removePdfRecord(token);
      } else {
        metadata.push({ token, created });
      }
    } catch {
      await removePdfRecord(token);
    }
  }

  metadata.sort((a, b) => b.created - a.created);
  for (const record of metadata.slice(MAX_STORED_PDFS)) await removePdfRecord(record.token);

  try {
    const raw = await readFile(DATA_FILE, 'utf8');
    const retained = raw.split('\n').filter(Boolean).filter(line => {
      try {
        const quote = JSON.parse(line);
        return Date.parse(quote.createdAt || '') >= cutoff;
      } catch {
        return false;
      }
    });
    const temporary = `${DATA_FILE}.tmp`;
    await writeFile(temporary, retained.length ? `${retained.join('\n')}\n` : '', { encoding: 'utf8', mode: 0o600 });
    await rename(temporary, DATA_FILE);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Quote-record cleanup failed:', error.message);
  }
}

function submissionFingerprint(req, quote) {
  const source = [req.ip, quote.email, quote.phone, quote.cargo, quote.pickup, quote.destination]
    .map(value => String(value || '').toLowerCase().trim())
    .join('|');
  return crypto.createHash('sha256').update(source).digest('hex');
}

function isDuplicateSubmission(fingerprint) {
  const now = Date.now();
  for (const [key, timestamp] of recentSubmissionFingerprints) {
    if (now - timestamp > 5 * 60 * 1000) recentSubmissionFingerprints.delete(key);
  }
  return recentSubmissionFingerprints.has(fingerprint);
}

function rememberSubmission(fingerprint) {
  recentSubmissionFingerprints.set(fingerprint, Date.now());
}

app.get('/api/config', (_req, res) => {
  res.json({
    turnstile: {
      enabled: turnstileEnabled,
      required: TURNSTILE_REQUIRED,
      siteKey: turnstileEnabled ? turnstileSiteKey : '',
      testMode: turnstileEnabled && turnstileSiteKey === TURNSTILE_TEST_SITE_KEY
    },
    privacyUrl: '/privacy.html'
  });
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'Stellar Transport' });
});

app.get('/api/admin/health', (req, res) => {
  const expected = clean(process.env.ADMIN_HEALTH_KEY, 200);
  const supplied = clean(req.get('x-admin-key'), 200);
  if (!configuredValue(expected) || !supplied || supplied.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
    return res.status(404).end();
  }
  return res.json({
    ok: true,
    service: 'Stellar Transport quote API',
    time: new Date().toISOString(),
    notifications: {
      emailConfigured,
      emailVerified,
      emailVerificationMessage,
      smsConfigured,
      emailRecipientCount: quoteEmailRecipients.length,
      smsRecipientCount: smsRecipients.length,
      pdfGeneration: true
    },
    security: {
      turnstileEnabled,
      turnstileTestMode: turnstileSiteKey === TURNSTILE_TEST_SITE_KEY,
      pdfLinkTtlHours: PDF_LINK_TTL_HOURS,
      dataRetentionDays: DATA_RETENTION_DAYS,
      allowQuickTunnels: ALLOW_QUICK_TUNNELS,
      trustProxyHops
    }
  });
});

app.get('/api/quote-pdfs/:token/:filename', async (req, res) => {
  const token = clean(req.params.token, 80);
  const filename = clean(req.params.filename, 80);
  if (!validPdfToken(token) || !validPdfFilename(filename)) return res.status(404).end();

  try {
    const metadata = JSON.parse(await readFile(pdfMetaPath(token), 'utf8'));
    if (metadata.filename !== filename) return res.status(404).end();
    if (Date.now() > Date.parse(metadata.expiresAt || '')) {
      await removePdfRecord(token);
      return res.status(410).type('text/plain').send('This secure PDF link has expired. Please contact Stellar Transport if another copy is required.');
    }
    await stat(pdfPath(token));
  } catch {
    return res.status(404).end();
  }

  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${filename}"`,
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
    Expires: '0',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox"
  });
  return res.sendFile(pdfPath(token), error => {
    if (error && !res.headersSent) res.status(error.statusCode === 404 ? 404 : 500).end();
  });
});

app.post('/api/quotes', quoteLimiter, async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    if (clean(body.website, 100)) return res.status(200).json({ message: 'Thank you.' });

    const quote = {
      id: crypto.randomUUID(),
      reference: createReference(),
      name: clean(body.name, 120),
      company: clean(body.company, 160),
      email: clean(body.email, 180).toLowerCase(),
      phone: clean(body.phone, 50),
      cargo: clean(body.cargo, 300),
      quantity: clean(body.quantity, 100),
      hazardous: clean(body.hazardous, 30),
      service: clean(body.service, 100),
      frequency: clean(body.frequency, 100),
      pickup: clean(body.pickup, 240),
      destination: clean(body.destination, 240),
      collectionDate: clean(body.collectionDate, 30),
      deliveryDate: clean(body.deliveryDate, 30),
      details: clean(body.details, 2500),
      consent: body.consent === true,
      createdAt: new Date().toISOString(),
      status: 'new',
      source: 'website'
    };

    const missing = [
      ['name', quote.name],
      ['email', quote.email],
      ['phone', quote.phone],
      ['product / cargo', quote.cargo],
      ['hazardous cargo selection', quote.hazardous],
      ['collection point', quote.pickup],
      ['delivery point', quote.destination]
    ].filter(([, value]) => !value).map(([label]) => label);

    if (missing.length) return res.status(400).json({ message: `Please complete: ${missing.join(', ')}.` });
    if (!quote.consent) return res.status(400).json({ message: 'Please confirm that Stellar Transport may contact you about the quotation.' });
    if (!validEmail(quote.email)) return res.status(400).json({ message: 'Please provide a valid email address.' });
    if (!validPhone(quote.phone)) return res.status(400).json({ message: 'Please provide a valid phone number.' });
    if (!['Yes', 'No', 'Not sure'].includes(quote.hazardous)) return res.status(400).json({ message: 'Please select whether the cargo is hazardous.' });
    if (!validDate(quote.collectionDate) || !validDate(quote.deliveryDate)) return res.status(400).json({ message: 'Please provide valid collection and delivery dates.' });
    if (quote.collectionDate && quote.deliveryDate && quote.deliveryDate < quote.collectionDate) return res.status(400).json({ message: 'The required delivery date cannot be before the collection date.' });

    const turnstileResult = await validateTurnstile(clean(body.turnstileToken, 3000), req.ip);
    if (!turnstileResult.success) return res.status(400).json({ message: turnstileResult.message, code: 'TURNSTILE_FAILED' });

    const fingerprint = submissionFingerprint(req, quote);
    if (isDuplicateSubmission(fingerprint)) {
      return res.status(409).json({ message: 'This quotation request appears to have already been submitted. Please wait a few minutes before trying again.' });
    }

    const pdfBuffer = createQuotePdf(quote);
    const pdfToken = crypto.randomBytes(24).toString('hex');
    const pdfName = pdfFileName(quote.reference);
    const pdfExpiresAt = await writePdfRecord(pdfToken, pdfName, pdfBuffer, quote.createdAt);

    const publicBaseUrl = requestPublicBaseUrl(req);
    const pdfUrl = publicBaseUrl
      ? `${publicBaseUrl}/api/quote-pdfs/${pdfToken}/${encodeURIComponent(pdfName)}`
      : '';

    quote.pdf = {
      fileName: pdfName,
      tokenHash: crypto.createHash('sha256').update(pdfToken).digest('hex'),
      linkExpiresAt: pdfExpiresAt,
      publicUrlCreated: Boolean(pdfUrl)
    };
    await saveQuote(quote);
    rememberSubmission(fingerprint);

    const [emailOutcome, smsOutcome] = await Promise.allSettled([
      sendQuoteEmail(quote, pdfBuffer, pdfName),
      sendQuoteSms(quote, pdfUrl)
    ]);

    const emailResult = emailOutcome.status === 'fulfilled'
      ? emailOutcome.value
      : { sent: false, allSent: false, reason: emailOutcome.reason?.message || 'Email failed', pdfAttached: false, recipientCount: quoteEmailRecipients.length, deliveredCount: 0, failures: [] };
    const smsResult = smsOutcome.status === 'fulfilled'
      ? smsOutcome.value
      : { sent: false, reason: smsOutcome.reason?.message || 'SMS failed', pdfLinkIncluded: false, mediaAttached: false, recipientCount: smsRecipients.length, deliveredCount: 0 };

    if (emailOutcome.status === 'rejected') console.error('Quote email failed:', emailResult.reason);
    if (smsOutcome.status === 'rejected') console.error('Quote SMS failed:', smsResult.reason);

    const text = encodeURIComponent(`Hello Stellar Transport, I submitted quote request ${quote.reference}.\n\n${quoteText(quote)}`);
    const subject = encodeURIComponent(`Stellar Transport quote request - ${quote.reference}`);

    let message = 'Your request has been securely recorded and its PDF record was generated.';
    if (emailResult.sent && smsResult.sent) {
      const smsAudience = smsResult.allSent ? 'both designated managers' : `${smsResult.deliveredCount} of ${smsResult.recipientCount} designated managers`;
      const emailAudience = emailResult.allSent ? 'both quotation email recipients' : `${emailResult.deliveredCount} of ${emailResult.recipientCount} quotation email recipients`;
      message = smsResult.mediaAttached
        ? `Your request was recorded. A formal PDF was emailed to ${emailAudience} and sent as media to ${smsAudience}.`
        : `Your request was recorded. A formal PDF was emailed to ${emailAudience}, and an SMS containing its time-limited PDF link was sent to ${smsAudience}.`;
    } else if (emailResult.sent) {
      const emailAudience = emailResult.allSent ? 'both quotation recipients' : `${emailResult.deliveredCount} of ${emailResult.recipientCount} quotation recipients`;
      message = `Your request was recorded, and a formal PDF containing all supplied details was emailed automatically to ${emailAudience}.`;
    } else if (smsResult.sent) {
      message = 'Your request was recorded, and an SMS notification containing a time-limited PDF link was sent automatically to the Stellar team.';
    } else if (emailConfigured || smsConfigured) {
      message = 'Your request and PDF were saved, but one or more automatic notifications could not be delivered. The Stellar team should check the server notification settings.';
    } else {
      message = 'Your request and PDF were saved. Automatic email and SMS are not configured yet, so please contact the Stellar office by telephone or email.';
    }

    return res.status(201).json({
      message,
      reference: quote.reference,
      pdfGenerated: true,
      pdfUrl,
      pdfLinkExpiresAt: pdfExpiresAt,
      emailSent: Boolean(emailResult.sent),
      pdfEmailAttached: Boolean(emailResult.pdfAttached),
      emailRecipientCount: emailResult.recipientCount || quoteEmailRecipients.length,
      emailDeliveredCount: emailResult.deliveredCount || 0,
      smsSent: Boolean(smsResult.sent),
      pdfSmsLinkSent: Boolean(smsResult.pdfLinkIncluded),
      pdfSmsMediaSent: Boolean(smsResult.mediaAttached),
      smsMode: smsResult.mode || '',
      smsRecipientCount: smsResult.recipientCount || 0,
      smsDeliveredCount: smsResult.deliveredCount || 0,
      emailConfigured,
      emailVerified,
      smsConfigured,
      callUrl: `tel:${PUBLIC_OFFICE_PHONE}`,
      emailUrl: `mailto:${quoteEmailRecipients.join(',')}?subject=${subject}&body=${text}`
    });
  } catch (error) {
    console.error('Quote request error:', error);
    return res.status(500).json({ message: 'The quote request could not be saved. Please contact the Stellar office by telephone or email.' });
  }
});

const clientDist = path.resolve(__dirname, '../client/dist');
app.use(express.static(clientDist, {
  etag: true,
  maxAge: isProduction ? '7d' : 0,
  immutable: isProduction,
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) res.set('Cache-Control', 'no-store');
  }
}));
app.get('/{*splat}', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(clientDist, 'index.html'), error => error && next(error));
});

app.use((error, _req, res, _next) => {
  console.error('Unhandled request error:', error.message);
  res.status(500).json({ message: 'Unexpected server error.' });
});

const server = app.listen(PORT, () => {
  console.log(`Stellar Transport server running at http://localhost:${PORT}`);
  console.log('Automatic PDF quote generation: ENABLED');
  console.log(`PDF links expire after: ${PDF_LINK_TTL_HOURS} hours`);
  console.log(`Quote data retention: ${DATA_RETENTION_DAYS} days`);
  console.log(`Turnstile: ${turnstileEnabled ? (turnstileSiteKey === TURNSTILE_TEST_SITE_KEY ? 'TEST MODE - replace with real keys before launch' : 'CONFIGURED') : TURNSTILE_REQUIRED ? 'REQUIRED BUT NOT CONFIGURED' : 'DISABLED'}`);
  console.log(`Quote PDF email recipients configured: ${quoteEmailRecipients.length}`);
  console.log(`Automatic quote email: ${emailConfigured ? 'CONFIGURED - verifying connection...' : 'NOT CONFIGURED'}`);
  if (!emailConfigured) emailConfigurationProblems.forEach(problem => console.error(`Email setup: ${problem}`));
  console.log(`Quote SMS recipients configured: ${smsRecipients.length}`);
  console.log(`Automatic quote SMS/PDF link: ${smsConfigured ? 'CONFIGURED' : 'NOT CONFIGURED (optional)'}`);
  if (ALLOW_QUICK_TUNNELS) console.warn('Quick Tunnel compatibility is enabled for prototype review. Disable it for the permanent domain.');
  if (emailConfigured) verifyEmailConfiguration();
  cleanupStoredData().catch(error => console.error('Startup data cleanup failed:', error.message));
});

server.requestTimeout = 30_000;
server.headersTimeout = 35_000;
server.keepAliveTimeout = 5_000;

const cleanupTimer = setInterval(() => {
  cleanupStoredData().catch(error => console.error('Scheduled data cleanup failed:', error.message));
}, 6 * 60 * 60 * 1000);
cleanupTimer.unref();

async function shutdown(signal) {
  console.log(`${signal} received. Closing Stellar Transport server...`);
  clearInterval(cleanupTimer);
  server.close(async () => {
    if (mailTransporter) await mailTransporter.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
