export function showToast(message, type = 'info') {
  window.dispatchEvent(new CustomEvent('sw:toast', { detail: { message, type, id: Date.now() + Math.random() } }));
}

export default function useToast() {
  return { showToast };
}
