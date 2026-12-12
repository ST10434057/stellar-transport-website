import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import hpp from 'hpp';
import nodemailer from 'nodemailer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendFile, mkdir } from 'node:fs/promises';
import crypto from 'node:crypto';

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 5000;
const QUOTE_EMAIL = process.env.QUOTE_EMAIL || 'matteo.africangogo@gmail.com';
const QUOTE_PHONE = process.env.QUOTE_PHONE || '+27829757411';
const DATA_FILE = path.join(__dirname, 'data', 'quotes.jsonl');
const isProduction = process.env.NODE_ENV === 'production';
function configuredValue(value) {
  const normalized = String(value || '').trim();
  return Boolean(normalized) && !/^(PASTE_|YOUR_|CHANGE_|REPLACE_)/i.test(normalized);
}

const emailConfigured = Boolean(
  configuredValue(process.env.SMTP_HOST) &&
  configuredValue(process.env.SMTP_USER) &&
  configuredValue(process.env.SMTP_PASS)
);
const smsConfigured = Boolean(
  configuredValue(process.env.TWILIO_ACCOUNT_SID) &&
  configuredValue(process.env.TWILIO_AUTH_TOKEN) &&
  (configuredValue(process.env.TWILIO_FROM_NUMBER) || configuredValue(process.env.TWILIO_MESSAGING_SERVICE_SID))
);

if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
app.disable('x-powered-by');

const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map(value => value.trim())
  .filter(Boolean);

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: isProduction ? undefined : false
}));
app.use(hpp());
app.use(cors({
  origin(origin, callback) {
    const quickTunnelOrigin = !isProduction && /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/i.test(origin || '');
    if (!origin || allowedOrigins.includes(origin) || quickTunnelOrigin) return callback(null, true);
    return callback(new Error('Origin is not allowed.'));
  },
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type']
}));
app.use(express.json({ limit: '100kb', strict: true }));

const quoteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many quotation attempts were received. Please wait and try again, or use the direct WhatsApp option.' }
});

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
  return `<!doctype html><html><body style="margin:0;background:#f2f8fd;font-family:Arial,sans-serif;color:#102033"><div style="max-width:760px;margin:30px auto;background:#fff;border-top:6px solid #0756a4"><div style="padding:26px 28px;background:#031b34;color:#fff"><h1 style="margin:0 0 7px;font-size:24px">New Stellar Transport quote request</h1><p style="margin:0;color:#a9dcff">${escapeHtml(quote.reference)}</p></div><table style="width:100%;border-collapse:collapse">${rows}</table><div style="padding:22px 28px;color:#607086;font-size:12px">Reply directly to this email to contact ${escapeHtml(quote.name)}.</div></div></body></html>`;
}

async function saveQuote(quote) {
  await mkdir(path.dirname(DATA_FILE), { recursive: true });
  await appendFile(DATA_FILE, `${JSON.stringify(quote)}\n`, { encoding: 'utf8', mode: 0o600 });
}

async function sendQuoteEmail(quote) {
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return { sent: false, reason: 'SMTP is not configured' };

  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT) || 465,
    secure: String(SMTP_SECURE).toLowerCase() !== 'false',
    auth: { user: SMTP_USER, pass: String(SMTP_PASS).replace(/\s/g, '') },
    pool: true,
    maxConnections: 2,
    maxMessages: 50
  });

  await transporter.sendMail({
    from: SMTP_FROM || `Stellar Website <${SMTP_USER}>`,
    to: QUOTE_EMAIL,
    replyTo: quote.email,
    subject: `New Stellar quote request — ${quote.reference}`,
    text: quoteText(quote),
    html: quoteHtml(quote)
  });
  return { sent: true };
}


function quoteSms(quote) {
  return [
    `New Stellar quote ${quote.reference}`,
    `${quote.name}${quote.company ? ` (${quote.company})` : ''}`,
    `Tel: ${quote.phone}`,
    `Cargo: ${quote.cargo}${quote.quantity ? `, ${quote.quantity}` : ''}`,
    `Route: ${quote.pickup} -> ${quote.destination}`,
    `Hazardous: ${quote.hazardous}`,
    `Email: ${quote.email}`
  ].join('\n').slice(0, 1200);
}

async function sendQuoteSms(quote) {
  const {
    TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN,
    TWILIO_FROM_NUMBER,
    TWILIO_MESSAGING_SERVICE_SID,
    SMS_TO_NUMBER
  } = process.env;

  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || (!TWILIO_FROM_NUMBER && !TWILIO_MESSAGING_SERVICE_SID)) {
    return { sent: false, reason: 'Twilio SMS is not configured' };
  }

  const parameters = new URLSearchParams({
    To: SMS_TO_NUMBER || QUOTE_PHONE,
    Body: quoteSms(quote)
  });

  if (TWILIO_MESSAGING_SERVICE_SID) {
    parameters.set('MessagingServiceSid', TWILIO_MESSAGING_SERVICE_SID);
  } else {
    parameters.set('From', TWILIO_FROM_NUMBER);
  }

  const credentials = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64');
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(TWILIO_ACCOUNT_SID)}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: parameters
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.message || `Twilio returned HTTP ${response.status}`);
  }
  return { sent: true, sid: result.sid };
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'Stellar Transport quote API',
    time: new Date().toISOString(),
    notifications: { emailConfigured, smsConfigured }
  });
});

app.post('/api/quotes', quoteLimiter, async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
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

    await saveQuote(quote);

    const [emailOutcome, smsOutcome] = await Promise.allSettled([
      sendQuoteEmail(quote),
      sendQuoteSms(quote)
    ]);

    const emailResult = emailOutcome.status === 'fulfilled'
      ? emailOutcome.value
      : { sent: false, reason: emailOutcome.reason?.message || 'Email failed' };
    const smsResult = smsOutcome.status === 'fulfilled'
      ? smsOutcome.value
      : { sent: false, reason: smsOutcome.reason?.message || 'SMS failed' };

    if (emailOutcome.status === 'rejected') console.error('Quote email failed:', emailResult.reason);
    if (smsOutcome.status === 'rejected') console.error('Quote SMS failed:', smsResult.reason);

    const text = encodeURIComponent(`Hello Stellar Transport, I submitted quote request ${quote.reference}.\n\n${quoteText(quote)}`);
    const subject = encodeURIComponent(`Stellar Transport quote request — ${quote.reference}`);

    let message = 'Your request has been securely recorded.';
    if (emailResult.sent && smsResult.sent) {
      message = 'Your request has been recorded, and the Stellar team received both an automatic email and SMS alert.';
    } else if (emailResult.sent) {
      message = 'Your request has been recorded, and the full quotation details were emailed automatically to the Stellar team.';
    } else if (smsResult.sent) {
      message = 'Your request has been recorded, and an SMS alert was sent automatically to the Stellar team.';
    } else if (emailConfigured || smsConfigured) {
      message = 'Your request has been securely recorded, but one or more automatic notifications could not be delivered. The Stellar team should check the server notification settings.';
    } else {
      message = 'Your request has been securely recorded. Automatic email and SMS notifications are not configured yet, so please also use the WhatsApp or email option below.';
    }

    return res.status(201).json({
      message,
      reference: quote.reference,
      emailSent: Boolean(emailResult.sent),
      smsSent: Boolean(smsResult.sent),
      emailConfigured,
      smsConfigured,
      whatsappUrl: `https://wa.me/${QUOTE_PHONE.replace(/\D/g, '')}?text=${text}`,
      emailUrl: `mailto:${QUOTE_EMAIL}?subject=${subject}&body=${text}`
    });
  } catch (error) {
    console.error('Quote request error:', error);
    return res.status(500).json({ message: 'The quote request could not be saved. Please use the direct WhatsApp or email option.' });
  }
});

const clientDist = path.resolve(__dirname, '../client/dist');
app.use(express.static(clientDist, { maxAge: isProduction ? '7d' : 0, etag: true }));
app.get('/{*splat}', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(clientDist, 'index.html'), error => error && next(error));
});

app.use((error, _req, res, _next) => {
  console.error(error.message);
  res.status(500).json({ message: 'Unexpected server error.' });
});

app.listen(PORT, () => {
  console.log(`Stellar Transport server running at http://localhost:${PORT}`);
  console.log(`Automatic quote email: ${emailConfigured ? 'CONFIGURED' : 'NOT CONFIGURED (see NOTIFICATION-SETUP.md)'}`);
  console.log(`Automatic quote SMS: ${smsConfigured ? 'CONFIGURED' : 'NOT CONFIGURED (optional; see NOTIFICATION-SETUP.md)'}`);
});
