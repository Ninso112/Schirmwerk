import { showToast } from '../hooks/useToast.js';

/** Legt einen gewürfelten Namen in die Zwischenablage und sagt es an. */
export async function kopiereName(name, t) {
  try {
    await navigator.clipboard.writeText(name);
    showToast(t('namesCopied', { name }), 'success');
  } catch {
    // Ohne Zwischenablage wenigstens zeigen, was gewürfelt wurde.
    showToast(name, 'info');
  }
}
