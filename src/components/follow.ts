/** Scroll only the reading pane; scrollIntoView can also move the video/page. */
export function revealCurrent(container:HTMLElement|null,selector:string,center=false){
  if(!container||!container.getClientRects().length)return;
  const current=container.querySelector<HTMLElement>(selector);if(!current)return;
  const box=container.getBoundingClientRect(),item=current.getBoundingClientRect();
  if(!center&&item.top>=box.top&&item.bottom<=box.bottom)return;
  const target=container.scrollTop+item.top-box.top-(center?Math.max(0,(container.clientHeight-item.height)/2):item.top<box.top||item.height>=container.clientHeight?0:container.clientHeight-item.height);
  container.scrollTo({top:Math.max(0,target),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
