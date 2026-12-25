// The privacy policy page: Google Play checks that it exists, names the app and covers these points.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8');
const text = html
  .replace(/<style>[\s\S]*?<\/style>/, '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ');

test('privacy: labelled as a privacy policy and names the app and the developer', () => {
  assert.match(html, /<title>[^<]*Abyss Gazer[^<]*Privacy Policy[^<]*<\/title>|<title>[^<]*Privacy Policy[^<]*Abyss Gazer[^<]*<\/title>/);
  assert.match(html, /<h1>[^<]*Privacy Policy[^<]*<\/h1>/);
  assert.ok(text.includes('lukinhasoking129'));
});

test('privacy: a contact address that opens an e-mail', () => {
  assert.ok(html.includes('href="mailto:suporteabyssgazer@gmail.com"'));
  assert.ok(text.includes('suporteabyssgazer@gmail.com'));
});

test('privacy: names each kind of data the ad service collects, and why', () => {
  for (const part of ['IP address', 'general location', 'advertising ID', 'app set ID', 'crash logs', 'taps', 'fraud', 'encrypted']) {
    assert.ok(text.includes(part), part);
  }
});

test('privacy: covers purchases, what stays on the device, retention, deletion, choices and age', () => {
  for (const part of ['Google Play', 'Remove Ads', 'order number', 'never see your card', 'Privacy options', 'uninstall', '12 months', 'under 13', 'GitHub']) {
    assert.ok(text.includes(part), part);
  }
});

test('privacy: links to how Google uses the data, and every outside link is https', () => {
  assert.ok(html.includes('https://policies.google.com/technologies/partner-sites'));
  for (const [, href] of html.matchAll(/href="([^"]+)"/g)) assert.match(href, /^(https:\/\/|mailto:|#|\.\/|assets\/)/, href);
});

test('privacy: the page loads nothing from outside and runs no script', () => {
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /<(img|iframe|link)[^>]+(src|href)="https?:/i);
});
