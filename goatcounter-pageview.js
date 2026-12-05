export function countPageview() {
  const counter = window.goatcounter;
  const getData = counter.get_data;

  // count.js includes location.search separately from the configured path.
  counter.get_data = options => {
    const data = getData(options);
    delete data.q;
    return data;
  };

  function countWhenVisible() {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', countWhenVisible);
    if (navigator.onLine) counter.count();
  }

  function countWhenReady() {
    document.addEventListener('visibilitychange', countWhenVisible);
    countWhenVisible();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', countWhenReady, { once: true });
  } else {
    countWhenReady();
  }
}
