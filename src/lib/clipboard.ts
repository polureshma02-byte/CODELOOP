/**
 * Safe clipboard helpers and iframe Permissions-Policy guard.
 * Prevents uncaught NotAllowedError from Monaco's BrowserClipboardService
 * and Copy buttons when embedded inside iframes that block clipboard-read/write.
 */

let lastCopiedText = '';
let guardInstalled = false;

function legacyExecCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);

  const selection = document.getSelection();
  const prevRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

  textarea.select();
  textarea.setSelectionRange(0, text.length);

  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }

  document.body.removeChild(textarea);
  if (prevRange && selection) {
    selection.removeAllRanges();
    selection.addRange(prevRange);
  }
  return ok;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  lastCopiedText = text;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Blocked by Permissions-Policy inside iframe; fall through to execCommand fallback
    }
  }
  return legacyExecCopy(text);
}

export function installIframeClipboardGuard(): void {
  if (guardInstalled || typeof window === 'undefined') return;
  guardInstalled = true;

  const proto = typeof Clipboard !== 'undefined' ? Clipboard.prototype : null;
  if (!proto) return;

  try {
    const origReadText = proto.readText;
    if (typeof origReadText === 'function') {
      Object.defineProperty(proto, 'readText', {
        configurable: true,
        writable: true,
        value: async function safeReadText(this: Clipboard): Promise<string> {
          try {
            return await origReadText.call(this);
          } catch (err) {
            const name = err instanceof Error ? err.name : '';
            const msg = err instanceof Error ? err.message : String(err);
            if (name === 'NotAllowedError' || name === 'SecurityError' || /permissions policy|clipboard/i.test(msg)) {
              return lastCopiedText;
            }
            throw err;
          }
        },
      });
    }
  } catch {
    // Ignore if Clipboard.prototype.readText is non-configurable in a specific browser
  }

  try {
    const origWriteText = proto.writeText;
    if (typeof origWriteText === 'function') {
      Object.defineProperty(proto, 'writeText', {
        configurable: true,
        writable: true,
        value: async function safeWriteText(this: Clipboard, data: string): Promise<void> {
          lastCopiedText = data;
          try {
            await origWriteText.call(this, data);
          } catch (err) {
            const name = err instanceof Error ? err.name : '';
            const msg = err instanceof Error ? err.message : String(err);
            if (name === 'NotAllowedError' || name === 'SecurityError' || /permissions policy|clipboard/i.test(msg)) {
              legacyExecCopy(data);
              return;
            }
            throw err;
          }
        },
      });
    }
  } catch {
    // Ignore if Clipboard.prototype.writeText is non-configurable
  }
}
