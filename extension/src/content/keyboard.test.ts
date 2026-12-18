import { describe, expect, it } from 'vitest';
import { decideShortcut, isEditableTarget, type ShortcutKeyEvent } from './keyboard';

function key(key: string, overrides: Partial<ShortcutKeyEvent> = {}): ShortcutKeyEvent {
  return { key, target: document.body, ...overrides };
}

describe('isEditableTarget', () => {
  it('detects form controls, contenteditable and textbox roles', () => {
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget(document.createElement('div'))).toBe(false);
    expect(isEditableTarget(document.createElement('input'))).toBe(true);
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true);
    expect(isEditableTarget(document.createElement('select'))).toBe(true);

    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    expect(isEditableTarget(editable)).toBe(true);

    const nested = document.createElement('span');
    editable.appendChild(nested);
    expect(isEditableTarget(nested)).toBe(true);

    const role = document.createElement('div');
    role.setAttribute('role', 'textbox');
    expect(isEditableTarget(role)).toBe(true);
  });
});

describe('decideShortcut', () => {
  it('maps speed shortcut keys', () => {
    expect(decideShortcut(key(']'))).toEqual({ kind: 'increase' });
    expect(decideShortcut(key('>'))).toEqual({ kind: 'increase' });
    expect(decideShortcut(key('['))).toEqual({ kind: 'decrease' });
    expect(decideShortcut(key('<'))).toEqual({ kind: 'decrease' });
    expect(decideShortcut(key('\\'))).toEqual({ kind: 'reset' });
  });

  it('ignores unrelated keys', () => {
    expect(decideShortcut(key('a'))).toBeNull();
    expect(decideShortcut(key(' '))).toBeNull();
    expect(decideShortcut(key('='))).toBeNull();
  });

  it('ignores modified keys', () => {
    expect(decideShortcut(key(']', { ctrlKey: true }))).toBeNull();
    expect(decideShortcut(key(']', { metaKey: true }))).toBeNull();
    expect(decideShortcut(key(']', { altKey: true }))).toBeNull();
    expect(decideShortcut(key(']', { shiftKey: true }))).toEqual({ kind: 'increase' });
  });

  it('ignores composing and already-handled events', () => {
    expect(decideShortcut(key(']', { isComposing: true }))).toBeNull();
    expect(decideShortcut(key(']', { defaultPrevented: true }))).toBeNull();
  });

  it('ignores editable targets and editable composed paths', () => {
    const input = document.createElement('input');
    expect(decideShortcut(key(']', { target: input }))).toBeNull();

    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const nested = document.createElement('span');
    editable.appendChild(nested);
    expect(decideShortcut(key(']', { target: nested }))).toBeNull();

    const pathEvent: ShortcutKeyEvent = {
      key: ']',
      target: document.body,
      composedPath: () => [document.body, input],
    };
    expect(decideShortcut(pathEvent)).toBeNull();
  });
});
