// DSH Web registers browser plugin factories through its module loader.
window.__ModuleLoader__.load({
  id: "zhihuman-dsh",
  factory: (require) => {
    const { createElement: h } = require("react");
    const url = new URL("detector/", __SITE__).href;
    const title = "人乎 · ZhiHuman";

    function Panel() {
      return h("section", { style: { display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "12px", gap: "8px" } },
        h("a", { href: url, target: "_blank", rel: "noreferrer" }, "在新标签页打开人乎"),
        h("iframe", { src: url, title, referrerPolicy: "no-referrer", allow: "webgpu", style: { border: 0, flex: 1, width: "100%" } }),
      );
    }

    function Icon() {
      return h("span", { "aria-hidden": true }, "人");
    }

    function apply(ctx) {
      const id = "zhihuman";
      ctx.slots.inject("main", () => ctx.slots.register({ name: "main", key: id }, Panel));
      ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({ name: "sidebar.panellist", id, label: title }, Icon));
    }

    return { inject: ["slots"], apply };
  },
});
