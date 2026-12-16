// Tiny DOM utilities, including a keyed list reconciler that reuses unchanged nodes
// (keeps images loaded and scroll position stable when lists re-render).
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const tpl = document.createElement('template');
export function fromHtml(html) {
  tpl.innerHTML = html.trim();
  return tpl.content.firstElementChild;
}

/** items: [{ key, html }]. Nodes whose html is unchanged are kept; others are replaced in place. */
export function patchList(container, items) {
  const existing = new Map();
  for (const node of container.children) if (node.dataset.key) existing.set(node.dataset.key, node);
  let cursor = container.firstElementChild;
  while (cursor && !cursor.dataset.key) cursor = cursor.nextElementSibling; // skip unkeyed header nodes
  for (const { key, html } of items) {
    let node = existing.get(key);
    if (node && node._html === html) {
      existing.delete(key);
    } else {
      if (node) {
        existing.delete(key);
        if (cursor === node) cursor = node.nextElementSibling;
        node.remove();
      }
      node = fromHtml(html);
      node.dataset.key = key;
      node._html = html;
    }
    if (node === cursor) cursor = cursor.nextElementSibling;
    else container.insertBefore(node, cursor);
  }
  existing.forEach(node => node.remove());
}

export function delegate(root, type, selector, handler) {
  root.addEventListener(type, event => {
    const target = event.target.closest(selector);
    if (target && root.contains(target)) handler(event, target);
  });
}
