// The collection's "turn it" viewer: every card opens full screen as a closet you can turn and open. The 3D part (spin3d.js) and the model load the first time somebody asks; until
// then, and wherever 3D can't run, the card's own picture stands in.

// what the button says, by catalog page: [to open, to shut]
const OPENS = {
  c04: ["Open the doors", "Close the doors"],
  c05: ["Open the doors", "Close the doors"],
  c06: ["Open the door and drawers", "Close everything"],
  c07: ["Open the doors and drawers", "Close everything"],
  c09: ["Pull out the hamper", "Push the hamper in"],
};

export function spinCards({ dialog, cards, reveal }) {
  const $ = (s) => dialog.querySelector(s);
  const host = $(".spin-stage"), still = $(".spin-still"), openBtn = $(".spin-open");
  const items = [...cards].map((li) => {
    const [pic, openPic] = li.querySelectorAll("img");
    const id = pic.getAttribute("src").match(/([^/]+)\.webp$/)[1];
    return {
      li, id, pic: pic.getAttribute("src"), openPic: openPic?.getAttribute("src") || null,
      seed: openPic ? `${id}-open` : id, // the same clothes and shelves as in its picture
      name: li.querySelector("h3").textContent, page: li.querySelector(".num").textContent,
      code: li.querySelector(".code").textContent, text: li.querySelector(".code + p").textContent,
    };
  });

  let at = 0, open = false, view = null, asked = 0, from = null;
  // where the closet may stand, in parts of the window: beside the words, or on an upright phone between the top and the words
  const wide = matchMedia("(min-width: 861px)"), low = matchMedia("(max-height: 520px)"), words = $(".spin-words");
  const area = () => {
    if (low.matches) return { x: 0.48, y: 0.05, w: 0.48, h: 0.9 };
    if (wide.matches) return { x: 0.36, y: 0.07, w: 0.6, h: 0.86 };
    return { x: 0.04, y: 0.1, w: 0.92, h: Math.max(0.2, Math.min(0.5, words.offsetTop / dialog.clientHeight - 0.12)) };
  };

  const setOpen = (on) => {
    const it = items[at];
    if (!it.openPic) return;
    open = on;
    openBtn.textContent = OPENS[it.id.slice(0, 3)][on ? 1 : 0];
    openBtn.setAttribute("aria-pressed", String(on));
    view?.open(on);
    still.src = on ? it.openPic : it.pic; // what shows if there is no 3D
  };

  async function show(i) {
    at = (i + items.length) % items.length;
    const it = items[at], mine = ++asked;
    $(".spin-page").textContent = it.page;
    $(".spin-name").textContent = it.name;
    $(".spin-code").textContent = it.code;
    $(".spin-text").textContent = it.text;
    $(".spin-count").textContent = `${at + 1} / ${items.length}`;
    openBtn.hidden = !it.openPic;
    still.src = it.pic;
    still.alt = it.name;
    setOpen(false);
    host.setAttribute("aria-label", `${it.name} in 3D. Left and right arrow keys turn it.`);
    host.classList.remove("live");
    try {
      if (!view) {
        const m = await import("./spin3d.js");
        view ||= m.spinner(host, area);
      }
      if (mine !== asked) return;
      view.hide();
      view.run(dialog.open);
      if (!(await view.show(it.id, it.seed, () => mine === asked))) return;
      view.open(open); // the button may have been pressed while it loaded
      host.classList.add("live");
      // the neighbours, so the arrows answer at once
      for (const k of [at + 1, at - 1]) { const n = items[(k + items.length) % items.length]; view.warm(n.id, n.seed); }
    } catch (e) {
      console.warn("The 3D view could not load; the picture stays.", e);
    }
  }

  items.forEach((it, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "turn-btn";
    b.innerHTML = "<span>Turn it in 3D</span>";
    b.setAttribute("aria-label", `Turn ${it.name} in 3D`);
    b.addEventListener("click", () => {
      from = b;
      dialog.showModal();
      show(i);
    });
    // a keyboard can reach a card that is still off to the side: bring it in
    b.addEventListener("focus", () => { if (b.matches(":focus-visible")) reveal(it.li); });
    it.li.appendChild(b);
  });

  openBtn.addEventListener("click", () => setOpen(!open));
  host.addEventListener("tap", () => setOpen(!open));
  $(".spin-prev").addEventListener("click", () => show(at - 1));
  $(".spin-next").addEventListener("click", () => show(at + 1));
  $(".spin-close").addEventListener("click", () => dialog.close());
  host.addEventListener("keydown", (e) => {
    const by = { ArrowLeft: -0.35, ArrowRight: 0.35 }[e.key];
    if (by) { e.preventDefault(); view?.nudge(by); }
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(!open); }
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return; // the event comes a moment late; it may be open again by now
    asked++;
    view?.run(false);
    from?.focus({ preventScroll: true });
  });
}
