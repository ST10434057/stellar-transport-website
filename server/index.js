import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import hpp from 'hpp';
import nodemailer from 'nodemailer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import crypto from 'node:crypto';
import { createQuotePdf, pdfFileName } from './pdfQuote.js';

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 5000;
const QUOTE_EMAILS = process.env.QUOTE_EMAILS || 'sangi@stellartrans.co.za,valerio@stellartrans.co.za';
const PUBLIC_OFFICE_PHONE = process.env.PUBLIC_OFFICE_PHONE || '+27114529958';
const DATA_FILE = path.join(__dirname, 'data', 'quotes.jsonl');
const PDF_DIR = path.join(__dirname, 'data', 'quote-pdfs');
const isProduction = process.env.NODE_ENV === 'production';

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

const quoteEmailRecipients = recipientList(QUOTE_EMAILS);
const smsRecipients = recipientList(
  process.env.SMS_TO_NUMBERS ||
  '+27836277211,+27836777066'
);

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

let mailTransporter;
let emailVerified = false;
let emailVerificationMessage = emailConfigured ? 'Verification pending' : 'SMTP is not configured';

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
  methods: ['GET', 'HEAD', 'POST'],
  allowedHeaders: ['Content-Type']
}));
app.use(express.json({ limit: '100kb', strict: true }));

const quoteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many quotation attempts were received. Please wait and try again, or contact the Stellar office directly.' }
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
    console.error(`SMTP verification reason: ${emailVerificationMessage}`);
    console.error('For Gmail, use a 16-character Google App Password, not the normal Gmail password.');
  }
}

async function sendQuoteEmail(quote, pdfBuffer, filename) {
  const transporter = getMailTransporter();
  if (!transporter) return { sent: false, reason: 'SMTP is not configured' };

  const info = await transporter.sendMail({
    from: process.env.SMTP_FROM || `Stellar Website <${process.env.SMTP_USER}>`,
    to: quoteEmailRecipients,
    replyTo: quote.email,
    subject: `New Stellar quote request - ${quote.reference}`,
    text: `${quoteText(quote)}\n\nA formal PDF request record is attached.`,
    html: quoteHtml(quote),
    attachments: [{
      filename,
      content: pdfBuffer,
      contentType: 'application/pdf',
      contentDisposition: 'attachment'
    }]
  });

  return { sent: true, messageId: info.messageId, pdfAttached: true, recipientCount: quoteEmailRecipients.length };
}

function isPublicHttpUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  } catch {
    return false;
  }
}

function requestPublicBaseUrl(req) {
  const configured = clean(process.env.PUBLIC_BASE_URL, 400).replace(/\/$/, '');
  if (configured && isPublicHttpUrl(configured)) return configured;

  const origin = clean(req.get('origin'), 400).replace(/\/$/, '');
  if (origin && isPublicHttpUrl(origin)) return origin;

  const forwardedHost = clean(req.get('x-forwarded-host'), 300);
  const forwardedProto = clean(req.get('x-forwarded-proto'), 20) || 'https';
  const forwarded = forwardedHost ? `${forwardedProto}://${forwardedHost}` : '';
  return isPublicHttpUrl(forwarded) ? forwarded : '';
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
  if (pdfUrl) lines.push(`PDF: ${pdfUrl}`);
  else lines.push('PDF attached to the notification email.');
  return lines.join('\n').slice(0, 1500);
}

async function postTwilioMessage(parameters) {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN } = process.env;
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
  if (!response.ok) throw new Error(result.message || `Twilio returned HTTP ${response.status}`);
  return result;
}

function addTwilioSender(parameters) {
  if (configuredValue(process.env.TWILIO_MESSAGING_SERVICE_SID)) {
    parameters.set('MessagingServiceSid', process.env.TWILIO_MESSAGING_SERVICE_SID);
  } else {
    parameters.set('From', process.env.TWILIO_FROM_NUMBER);
  }
}

async function sendQuoteSmsToRecipient(quote, pdfUrl, to) {
  const baseParameters = new URLSearchParams({
    To: to,
    Body: quoteSms(quote, pdfUrl)
  });
  addTwilioSender(baseParameters);

  const attemptMedia = String(process.env.TWILIO_SEND_PDF_AS_MEDIA).toLowerCase() === 'true' && Boolean(pdfUrl);
  if (attemptMedia) {
    const mediaParameters = new URLSearchParams(baseParameters);
    mediaParameters.set('MediaUrl', pdfUrl);
    try {
      const result = await postTwilioMessage(mediaParameters);
      return { sent: true, to, sid: result.sid, pdfLinkIncluded: true, mediaAttached: true, mode: 'MMS/PDF media' };
    } catch (error) {
      console.error(`Twilio PDF media attempt failed for ${to}; retrying as SMS with a secure PDF link: ${error.message}`);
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
  const {
    TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN,
    TWILIO_FROM_NUMBER,
    TWILIO_MESSAGING_SERVICE_SID
  } = process.env;

  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || (!TWILIO_FROM_NUMBER && !TWILIO_MESSAGING_SERVICE_SID)) {
    return { sent: false, reason: 'Twilio SMS is not configured', pdfLinkIncluded: false, mediaAttached: false, recipientCount: smsRecipients.length, deliveredCount: 0 };
  }

  if (!smsRecipients.length) {
    return { sent: false, reason: 'No SMS recipients are configured', pdfLinkIncluded: false, mediaAttached: false, recipientCount: 0, deliveredCount: 0 };
  }

  const outcomes = await Promise.allSettled(
    smsRecipients.map(to => sendQuoteSmsToRecipient(quote, pdfUrl, to))
  );
  const delivered = outcomes
    .filter(outcome => outcome.status === 'fulfilled' && outcome.value.sent)
    .map(outcome => outcome.value);
  const failures = outcomes
    .filter(outcome => outcome.status === 'rejected')
    .map(outcome => outcome.reason?.message || 'Unknown SMS error');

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
      : delivered.length
        ? (pdfUrl ? 'SMS with PDF link' : 'SMS alert')
        : '',
    failures
  };
}

function validPdfToken(value) {
  return /^[a-f0-9]{48}$/i.test(value);
}

function validPdfFilename(value) {
  return /^STQ-[A-Za-z0-9]{1,12}\.pdf$/.test(value);
}

app.get('/api/health', (_req, res) => {
  res.json({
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
    }
  });
});

app.get('/api/quote-pdfs/:token/:filename', async (req, res) => {
  const token = clean(req.params.token, 80);
  const filename = clean(req.params.filename, 40);
  if (!validPdfToken(token) || !validPdfFilename(filename)) return res.status(404).end();

  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${filename}"`,
    'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff'
  });
  return res.sendFile(path.join(PDF_DIR, `${token}.pdf`), error => {
    if (error && !res.headersSent) res.status(error.statusCode === 404 ? 404 : 500).end();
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

    const pdfBuffer = createQuotePdf(quote);
    const pdfToken = crypto.randomBytes(24).toString('hex');
    const pdfName = pdfFileName(quote.reference);
    await mkdir(PDF_DIR, { recursive: true });
    await writeFile(path.join(PDF_DIR, `${pdfToken}.pdf`), pdfBuffer, { mode: 0o600 });

    const publicBaseUrl = requestPublicBaseUrl(req);
    const pdfUrl = publicBaseUrl
      ? `${publicBaseUrl}/api/quote-pdfs/${pdfToken}/${encodeURIComponent(pdfName)}`
      : '';

    quote.pdf = {
      fileName: pdfName,
      token: pdfToken,
      publicUrlCreated: Boolean(pdfUrl)
    };
    await saveQuote(quote);

    const [emailOutcome, smsOutcome] = await Promise.allSettled([
      sendQuoteEmail(quote, pdfBuffer, pdfName),
      sendQuoteSms(quote, pdfUrl)
    ]);

    const emailResult = emailOutcome.status === 'fulfilled'
      ? emailOutcome.value
      : { sent: false, reason: emailOutcome.reason?.message || 'Email failed', pdfAttached: false };
    const smsResult = smsOutcome.status === 'fulfilled'
      ? smsOutcome.value
      : { sent: false, reason: smsOutcome.reason?.message || 'SMS failed', pdfLinkIncluded: false, mediaAttached: false, recipientCount: smsRecipients.length, deliveredCount: 0 };

    if (emailOutcome.status === 'rejected') console.error('Quote email failed:', emailResult.reason);
    if (smsOutcome.status === 'rejected') console.error('Quote SMS failed:', smsResult.reason);

    const text = encodeURIComponent(`Hello Stellar Transport, I submitted quote request ${quote.reference}.\n\n${quoteText(quote)}`);
    const subject = encodeURIComponent(`Stellar Transport quote request - ${quote.reference}`);

    let message = 'Your request has been securely recorded and its PDF record was generated.';
    if (emailResult.sent && smsResult.sent) {
      const smsAudience = smsResult.allSent
        ? 'both designated managers'
        : `${smsResult.deliveredCount} of ${smsResult.recipientCount} designated managers`;
      message = smsResult.mediaAttached
        ? `Your request was recorded. A formal PDF was emailed to the Stellar quotation team and sent as media to ${smsAudience}.`
        : `Your request was recorded. A formal PDF was emailed to the Stellar quotation team, and an SMS containing its secure PDF link was sent to ${smsAudience}.`;
    } else if (emailResult.sent) {
      message = 'Your request was recorded, and a formal PDF containing all supplied details was emailed automatically to the Stellar team.';
    } else if (smsResult.sent) {
      message = 'Your request was recorded, and an SMS notification containing the PDF link was sent automatically to the Stellar team.';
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
      emailSent: Boolean(emailResult.sent),
      pdfEmailAttached: Boolean(emailResult.pdfAttached),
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
  console.log(`Automatic PDF quote generation: ENABLED`);
  console.log(`Quote PDF email recipients configured: ${quoteEmailRecipients.length}`);
  console.log(`Automatic quote email: ${emailConfigured ? 'CONFIGURED - verifying connection...' : 'NOT CONFIGURED (see NOTIFICATION-SETUP.md)'}`);
  console.log(`Quote SMS recipients configured: ${smsRecipients.length}`);
  console.log(`Automatic quote SMS/PDF link: ${smsConfigured ? 'CONFIGURED' : 'NOT CONFIGURED (optional; see NOTIFICATION-SETUP.md)'}`);
  if (emailConfigured) verifyEmailConfiguration();
});
