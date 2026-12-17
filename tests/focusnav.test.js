import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveFocus } from '../src/ui/focusnav.js';

// Minimal element for focusnav: tag, attributes, children, focus.
class El {
  constructor(tag, attrs = {}, children = []) {
    this.tagName = tag;
    this.attrs = attrs;
    this.children = children;
    this.disabled = false;
  }
  getAttribute(name) {
    return this.attrs[name] ?? null;
  }
  getClientRects() {
    return [1];
  }
  focus() {
    globalThis.document.activeElement = this;
  }
}

globalThis.document = { activeElement: null };

test('moveFocus walks buttons and tabindex="0" rows, skips tabindex="-1" and plain divs', () => {
  const back = new El('button');
  const row1 = new El('div', { tabindex: '0' });
  const row2 = new El('div', { tabindex: '0' });
  const skipped = new El('div', { tabindex: '-1' });
  const root = new El('div', {}, [back, new El('div', {}, [row1, skipped, new El('div'), row2])]);

  document.activeElement = null;
  assert.equal(moveFocus(root, 'next'), back);
  assert.equal(moveFocus(root, 'next'), row1);
  assert.equal(moveFocus(root, 'next'), row2);
  assert.equal(moveFocus(root, 'next'), back); // wraps at the end
  assert.equal(moveFocus(root, 'prev'), row2); // and back from the start
});
