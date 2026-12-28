// The text pages the store asks for or links to: privacy policy, terms of use and how to delete data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const wordsOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const PAGES = ['privacy.html', 'terms.html', 'delete-data.html'];
const has = (page, parts) => {
  const text = wordsOf(read(page));
  for (const part of parts) assert.ok(text.includes(part), `${page}: ${part}`);
};

for (const page of PAGES) {
  test(`${page}: names the game and the developer, and gives a contact that opens an email`, () => {
    const html = read(page);
    assert.match(html, /<title>[^<]*Abyss Gazer<\/title>/);
    assert.match(html, /<h1>[^<]*Abyss Gazer[^<]*<\/h1>/);
    has(page, ['Tilted Crown', 'tiltedcrowngames@gmail.com', 'Last updated:']);
    assert.ok(html.includes('href="mailto:tiltedcrowngames@gmail.com"'));
  });

  test(`${page}: runs no script, loads nothing from outside, and its links lead somewhere`, () => {
    const html = read(page);
    assert.doesNotMatch(html, /<script/i);
    assert.doesNotMatch(html, /<(img|iframe|link)[^>]+(src|href)="https?:/i);
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      if (/^(https:\/\/|mailto:)/.test(href) || href === './') continue;
      assert.ok(existsSync(new URL(`../${href}`, import.meta.url)), href);
    }
  });
}

test('privacy: labelled as a privacy policy', () => {
  assert.match(read('privacy.html'), /<h1>[^<]*Privacy Policy<\/h1>/);
});

test('privacy: names each kind of data the ad service collects, and why', () => {
  has('privacy.html', ['IP address', 'general location', 'advertising ID', 'app set ID', 'crash logs', 'taps', 'fraud', 'encrypted']);
  assert.ok(read('privacy.html').includes('https://policies.google.com/technologies/partner-sites'));
});

test('privacy: covers the save in the account, purchases, retention, deletion, choices and age', () => {
  has('privacy.html', ['Google Play Games', 'player ID', 'never used for ads', 'Remove Ads', 'order number', 'never see your card', 'Privacy options', 'uninstall', '12 months', 'under 13', 'GitHub']);
  assert.ok(read('privacy.html').includes('href="./delete-data.html"'));
});

test('terms: ads, the purchase, refunds, restoring it, the save, and the rights the law keeps', () => {
  has('terms.html', ['one payment, not a subscription', 'refund', 'Restore Purchases', 'cannot recover it', '13 and over', 'All rights reserved', 'rights that the law gives you']);
  assert.doesNotMatch(read('terms.html'), /\bMIT\b/);
});

test('delete data: the steps use the names of the buttons, and it says what stays', async () => {
  const buttons = readFileSync(new URL('../src/ui/savedata.js', import.meta.url), 'utf8');
  for (const name of ['Delete all my progress', 'Delete from my account']) {
    has('delete-data.html', [name]);
    assert.ok(buttons.includes(`'${name}'`), name);
  }
  has('delete-data.html', ['Settings', 'Save data', 'What is deleted and what stays', '12 months']);
});
