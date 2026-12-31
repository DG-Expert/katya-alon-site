/**
 * Article Q&A mail sender. A standalone Apps Script project: never add these files
 * to the workshop registration project.
 *
 * Script properties (set by the owner, never committed):
 *   AQA_MAIL_GAS_SECRET  shared HMAC secret, 32+ characters
 *   AQA_ARIEL_TO         internal recipient
 *   AQA_KATYA_TO         internal recipient
 * Properties starting with "m:" are the send ledger (no personal data). Do not edit them.
 *
 * Nothing here is logged.
 */
var MAX_SKEW_MS = 5 * 60 * 1000;
var NONCE_TTL_SECONDS = 660; // longer than the whole accepted timestamp window
var LEDGER_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
var MAILBOX = /^[^\s@<>()\[\]\\,;:"]+@[^\s@<>()\[\]\\,;:"]+\.[^\s@<>()\[\]\\,;:"]+$/;

function doPost(e) {
  var result;
  try {
    result = handle_(e && e.postData && e.postData.contents);
  } catch (error) {
    // Unknown status on purpose: the dispatcher treats it as unconfirmed.
    result = { status: 'error' };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

function rejected_(code) { return { status: 'rejected', code: code }; }
function mailbox_(value) { return typeof value === 'string' && value.length <= 254 && MAILBOX.test(value); }

function signatureMatches_(secret, value, signature) {
  var expected = Utilities.computeHmacSha256Signature(value, secret, Utilities.Charset.UTF_8)
    .map(function (byte) { return ((byte + 256) % 256).toString(16).padStart(2, '0'); }).join('');
  if (typeof signature !== 'string' || signature.length !== expected.length) return false;
  var difference = 0;
  for (var i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return difference === 0;
}

function handle_(contents) {
  var properties = PropertiesService.getScriptProperties();
  var secret = properties.getProperty('AQA_MAIL_GAS_SECRET') || '';
  if (secret.length < 32) return rejected_('not_configured');
  if (typeof contents !== 'string' || contents.length > 200000) return rejected_('bad_request');
  var envelope = JSON.parse(contents);
  if (typeof envelope.payload !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(envelope.nonce) || typeof envelope.ts !== 'number') return rejected_('bad_request');
  if (!signatureMatches_(secret, envelope.ts + '.' + envelope.nonce + '.' + envelope.payload, envelope.sig)) return rejected_('unauthorized');
  if (Math.abs(Date.now() - envelope.ts) > MAX_SKEW_MS) return rejected_('stale_timestamp');

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { status: 'busy' };
  try {
    var cache = CacheService.getScriptCache();
    if (cache.get('n:' + envelope.nonce)) return rejected_('replay');
    cache.put('n:' + envelope.nonce, '1', NONCE_TTL_SECONDS);

    var request = JSON.parse(envelope.payload);
    var internal = { ariel: properties.getProperty('AQA_ARIEL_TO'), katya: properties.getProperty('AQA_KATYA_TO') };
    if (!mailbox_(internal.ariel) || !mailbox_(internal.katya)) return rejected_('not_configured');
    if (request.action === 'check') return { status: 'ok', remaining: MailApp.getRemainingDailyQuota() };
    return send_(properties, internal, request);
  } finally {
    lock.releaseLock();
  }
}

function send_(properties, internal, request) {
  if (request.action !== 'send' || ['ariel', 'katya', 'visitor'].indexOf(request.recipient) < 0) return rejected_('bad_request');
  if (!/^[A-Za-z0-9:_-]{8,200}$/.test(request.key)) return rejected_('bad_request');
  if (typeof request.subject !== 'string' || !request.subject || request.subject.length > 300 || /[\r\n]/.test(request.subject)) return rejected_('bad_request');
  if (typeof request.html !== 'string' || !request.html || request.html.length > 100000) return rejected_('bad_request');
  // Internal addresses come only from script properties; the request cannot choose them.
  var to = request.recipient === 'visitor' ? request.to : internal[request.recipient];
  if (!mailbox_(to)) return rejected_('invalid_recipient');

  var key = 'm:' + request.key;
  var previous = properties.getProperty(key);
  if (previous) return { status: JSON.parse(previous).state === 'sent' ? 'sent' : 'uncertain' };
  if (MailApp.getRemainingDailyQuota() < 1) return { status: 'quota_deferred' };

  prune_(properties);
  var entry = function (state) { properties.setProperty(key, JSON.stringify({ state: state, at: Date.now() })); };
  // Written before sending: a crash from here on reads as "uncertain", never as "send again".
  entry('sending');
  try {
    MailApp.sendEmail({
      to: to,
      subject: request.subject,
      body: request.html.replace(/<[^>]*>/g, ' '),
      htmlBody: '<div dir="auto">' + request.html + '</div>',
      name: 'קטיה אלון'
    });
  } catch (error) {
    if (/too many times|quota|limit exceeded/i.test(String(error && error.message))) {
      properties.deleteProperty(key);
      return { status: 'quota_deferred' };
    }
    entry('uncertain');
    return { status: 'uncertain' };
  }
  entry('sent');
  return { status: 'sent' };
}

function prune_(properties) {
  var all = properties.getProperties();
  Object.keys(all).forEach(function (key) {
    if (key.indexOf('m:') === 0 && JSON.parse(all[key]).at < Date.now() - LEDGER_RETENTION_MS) properties.deleteProperty(key);
  });
}
