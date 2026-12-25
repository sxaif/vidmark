export function isEditableTarget(target: EventTarget | null): boolean {
  if (typeof target !== 'object' || target === null) {
    return false;
  }
  const element = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  if (element.isContentEditable === true) {
    return true;
  }
  const tag = element.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'option') {
    return true;
  }
  const role = element.getAttribute?.('role')?.toLowerCase();
  if (role === 'textbox' || role === 'searchbox' || role === 'combobox') {
    return true;
  }
  if (typeof element.closest === 'function') {
    const editable = element.closest(
      '[contenteditable=""], [contenteditable="true" i], [contenteditable="plaintext-only" i]',
    );
    if (editable) {
      return true;
    }
  }
  return false;
}

export interface ShortcutKeyEvent {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
  defaultPrevented?: boolean;
  target: EventTarget | null;
  composedPath?: () => EventTarget[];
}

export type ShortcutKind = 'increase' | 'decrease' | 'reset' | 'show-overlay';

export interface ShortcutDecision {
  kind: ShortcutKind;
}

export function decideShortcut(event: ShortcutKeyEvent): ShortcutDecision | null {
  if (event.defaultPrevented || event.isComposing) {
    return null;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return null;
  }
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
  if (path.some((target) => isEditableTarget(target ?? null))) {
    return null;
  }
  if (isEditableTarget(event.target)) {
    return null;
  }
  if (event.key === ']') {
    return { kind: 'increase' };
  }
  if (event.key === '[') {
    return { kind: 'decrease' };
  }
  if (event.key === '\\') {
    return { kind: 'reset' };
  }
  if (!event.shiftKey && event.key.toLowerCase() === 'v') {
    return { kind: 'show-overlay' };
  }
  return null;
}
