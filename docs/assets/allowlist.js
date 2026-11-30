// Filter the allowlist page by text and type. Without JavaScript every entry is simply shown.
(() => {
  const q = document.getElementById("q"), t = document.getElementById("t");
  const shown = document.getElementById("shown"), none = document.getElementById("none");
  const items = [...document.querySelectorAll(".entry")];
  function apply() {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean), type = t.value;
    let n = 0;
    for (const el of items) {
      const ok = (!type || el.dataset.type === type) && words.every((w) => el.dataset.search.includes(w));
      el.hidden = !ok; if (ok) n++;
    }
    shown.textContent = words.length || type ? `显示 ${n} / ${items.length} 条` : "";
    none.hidden = n > 0;
  }
  q.addEventListener("input", apply);
  t.addEventListener("change", apply);
  const params = new URLSearchParams(location.search);
  if (params.has("q")) q.value = params.get("q");
  apply();
})();
