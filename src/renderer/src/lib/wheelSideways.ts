// wheelSideways.ts — for a row that scrolls sideways (tags, pinned snippets):
// turns the ordinary mouse wheel into sideways scrolling, and tells the
// stylesheet on which side more of it is hidden (.scroll-x in base.css).

export function wheelSideways(el: HTMLElement): () => void {
  const update = () => {
    const more = [el.scrollLeft > 1 && 'left', el.scrollLeft + el.clientWidth < el.scrollWidth - 1 && 'right'].filter(Boolean).join(' ');
    if (el.dataset.more !== more) el.dataset.more = more;
  };
  const onWheel = (e: WheelEvent) => {
    if (e.deltaX || !e.deltaY || el.scrollWidth <= el.clientWidth) return;
    e.preventDefault();
    el.scrollLeft += e.deltaY;
  };
  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('scroll', update, { passive: true });
  const resized = new ResizeObserver(update);
  resized.observe(el);
  const changed = new MutationObserver(update);
  changed.observe(el, { childList: true, subtree: true, characterData: true });
  update();
  return () => {
    el.removeEventListener('wheel', onWheel);
    el.removeEventListener('scroll', update);
    resized.disconnect();
    changed.disconnect();
  };
}
