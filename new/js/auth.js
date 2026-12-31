// Who is at the designer: someone who signed in, or a guest.
// The screen in front of the designer asks. A guest designs, saves closets in this browser, keeps pictures and
// sends a closet to Artisan like anyone else; the prices and the PDF are for people who sign in. When a guest
// presses one of those, js/app.js opens the same sign-in card as a window (askSignIn) and goes on once they are in.
// DEMO ONLY: nothing leaves the browser and no account is created. Any email and any
// 6-digit code sign in. At launch the marked spots call a real sign-in service
// (for example Shopify customer accounts, or an email-code service), and the prices have to come from
// Artisan's website after it: as long as the price list is a file of this page, hiding it here only keeps
// it out of sight.

const USER_KEY = "artisan-closet-user";
const GUEST_KEY = "artisan-closet-guest"; // kept for this visit only (sessionStorage): the next one is asked again
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function currentUser() {
  try {
    const u = JSON.parse(localStorage.getItem(USER_KEY) || "null");
    return u && typeof u.email === "string" && EMAIL.test(u.email) ? u : null; // ignore anything that isn't a saved sign-in
  } catch { return null; }
}
function save(user) {
  try { localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch { /* private mode: signed in for this visit only */ }
}

let sessionUser = null, sessionGuest = false; // used when the browser won't keep anything
let here = null; // who this tab shows as signed in
export const signedIn = () => currentUser() || sessionUser;
// This tab is a guest's. Asked of the tab alone: someone may have signed in in another one since.
function guestTab() { try { return sessionGuest || sessionStorage.getItem(GUEST_KEY) === "1"; } catch { return sessionGuest; } }
export const isGuest = () => !signedIn() && guestTab();
function setGuest(on) {
  sessionGuest = on;
  try { if (on) sessionStorage.setItem(GUEST_KEY, "1"); else sessionStorage.removeItem(GUEST_KEY); } catch { /* private mode */ }
}

// While the screen is in front of it, the designer can't be reached by keyboard or screen reader.
const behind = (off) => document.querySelectorAll("body > header, body > main, body > .skip").forEach((el) => (el.inert = off));
let gate = null; // the sign-in card that is up, as the page's front screen or as a window
// What the page wants to hear about: onUser(user or null, how) when someone signs in or out (how: { guest, stay }, see
// enter), onGuest() when someone goes on as a guest (only where `guests` is set), onDesigns() when they pick "My designs"
// in the account menu, and beforeSignOut(signOut) when "Sign out" is pressed (answering false holds the sign-out back).
// `gate` ({ title, text }) are other words for the front screen; with `once` only for its first time.
let hooks = {};

export function initAuth(listeners = {}) {
  hooks = listeners;
  // The account menu closes on a click elsewhere, when the keyboard moves on, and on Escape.
  const shut = (refocus) => {
    const el = $("#account"), menu = el && $(".acct-menu", el);
    if (!menu || menu.hidden) return false;
    menu.hidden = true;
    $(".acct-btn", el).setAttribute("aria-expanded", "false");
    if (refocus) $(".acct-btn", el).focus();
    return true;
  };
  const elsewhere = (e) => { if (!$("#account")?.contains(e.target)) shut(); };
  document.addEventListener("click", elsewhere);
  document.addEventListener("focusin", elsewhere);
  // (before the page's own Escape handlers, so one press closes the menu and nothing else)
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && shut(true)) e.stopPropagation(); }, true);
  const user = (here = signedIn());
  renderAccount(user);
  if (!user && !(hooks.guests && isGuest())) showGate();
  // Signed in in another tab: then here too, or this one would go on keeping what is made in it for nobody. Signed out
  // there: here too, or their closets and prices would stay on show. With someone else signed in there already, the page
  // starts again as theirs.
  addEventListener("storage", (e) => {
    if (e.key !== USER_KEY && e.key !== null) return;
    const now = currentUser();
    if (!here) { if (now) enter(now, { stay: guestTab() }); return; }
    if (now?.email === here.email) return;
    const go = () => { leave(); if (currentUser()) location.reload(); };
    if (hooks.beforeSignOut?.(go) !== false) go();
  });
}

// Nobody is signed in in this tab any more.
function leave() {
  sessionUser = here = null;
  setGuest(false); // whoever comes next is asked again
  $("#sendForm")?.reset(); // the next person on this computer must not send as this one
  hooks.onUser?.(null, {});
  renderAccount(null);
  showGate();
}

function renderAccount(user) {
  const el = $("#account");
  if (!el) return;
  el.hidden = !user && !hooks.guests;
  if (el.hidden) { el.innerHTML = ""; return; }
  if (!user) {
    el.innerHTML = `<button class="signin-btn" type="button" title="Sign in to see prices and download your PDF"><svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20c.6-3.8 3.5-5.8 7.2-5.8s6.6 2 7.2 5.8"/></svg><span>Sign in</span></button>`;
    $(".signin-btn", el).onclick = () => askSignIn();
    return;
  }
  el.innerHTML = `<button class="acct-btn" type="button" aria-haspopup="true" aria-expanded="false" aria-label="Account: ${esc(user.email)}" title="${esc(user.email)}"><i>${esc(user.email[0].toUpperCase())}</i><span>${esc(user.email)}</span></button>
    <div class="acct-menu" hidden><p>Signed in as<br><b>${esc(user.email)}</b></p>${hooks.onDesigns ? `<button type="button" class="btn ghost sm" data-designs>My designs</button>` : ""}<button type="button" class="btn ghost sm" data-signout>Sign out</button></div>`;
  const menu = $(".acct-menu", el);
  $(".acct-btn", el).onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; e.currentTarget.setAttribute("aria-expanded", !menu.hidden); };
  if (hooks.onDesigns) $("[data-designs]", el).onclick = () => { menu.hidden = true; $(".acct-btn", el).setAttribute("aria-expanded", "false"); hooks.onDesigns?.(); };
  const signOut = () => {
    // Leaving comes first, so that their closets are in their list by the time another tab hears of this and puts its own there.
    try { leave(); } finally { try { localStorage.removeItem(USER_KEY); } catch { /* ignore */ } }
  };
  // The designer may be holding work it has no room to keep. It then answers false, says so on a
  // screen that can still be read, and calls `signOut` itself later if the customer wants to go anyway.
  $("[data-signout]", el).onclick = () => {
    if (hooks.beforeSignOut?.(signOut) !== false) return signOut();
    menu.hidden = true;
    $(".acct-btn", el).setAttribute("aria-expanded", "false");
  };
  // fill in the send form for them
  const email = $('#sendForm [name="email"]');
  if (email && !email.value) email.value = user.email;
}

// ---- the sign-in card ----------------------------------------------------------------------------
const FRONT = {
  title: "Design your closet",
  text: "Sign in to see prices, download your plans as a PDF and keep your closets in your account. New here? The same steps create your account.",
};
// In front of the page, before anything else.
function showGate() {
  document.body.classList.add("gated");
  behind(true);
  card({ ...FRONT, ...hooks.gate, front: true });
  if (hooks.gate?.once) hooks.gate = null; // after a sign-out the screen greets the next person
}
// The same card as a window over the designer, for something that is only there after signing in (`title` and `text` say
// what). It can be put away. `then` runs once they are in; `stay`: what they came for is about the closet on the screen.
export function askSignIn({ title = "Sign in", text = FRONT.text, stay = false, then = null } = {}) { card({ title, text, stay, then }); }

function card({ title, text, front = false, stay = false, then = null }) {
  const old = gate;
  gate = null;
  old?.remove();
  const guests = front && !!hooks.guests, own = (gate = document.createElement("dialog"));
  own.className = `signin-gate${front ? " front" : ""}`;
  own.setAttribute("aria-labelledby", "signinTitle");
  own.innerHTML = `<div class="signin-card" tabindex="-1">
    ${front ? "" : `<button type="button" class="icon-btn signin-x" data-later title="Close" aria-label="Close"><svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`}
    <div class="signin-brand">artisan.<span>Closet Designer</span>${hooks.guests ? `<i class="beta">Beta version</i>` : ""}</div>
    <div class="signin-step" data-step="email">
      <h2 id="signinTitle">${esc(title)}</h2>
      <p>${esc(text)}</p>
      <form data-form="email" novalidate>
        <label>Email<input name="email" type="email" autocomplete="email" placeholder="you@example.com" required></label>
        <p class="signin-err" role="alert" hidden></p>
        <button class="btn primary wide-btn">Email me a sign-in code</button>
      </form>
      <button type="button" class="btn ghost wide-btn" data-google>Continue with Google</button>
      ${guests ? `<div class="or"><span>or</span></div>
      <button type="button" class="btn ghost wide-btn" data-guest>Continue as guest</button>
      <p class="signin-note">No account needed to design. You can sign in later, when you want the prices or the PDF.</p>` : ""}
    </div>
    <div class="signin-step" data-step="code" hidden>
      <h2>Check your email</h2>
      <p>We sent a 6-digit code to <b data-to></b>. It expires in 10 minutes.</p>
      <form data-form="code" novalidate>
        <label>Sign-in code<input name="code" inputmode="numeric" autocomplete="one-time-code" placeholder="123456" required></label>
        <p class="signin-err" role="alert" hidden></p>
        <button class="btn primary wide-btn">Sign in</button>
      </form>
      <p class="signin-links"><button type="button" class="link" data-back>Use a different email</button> · <button type="button" class="link" data-resend>Send a new code</button></p>
    </div>
    <p class="signin-demo">Demo sign-in: nothing is sent and no account is created. Any email and any 6-digit code work.</p>
  </div>`;
  document.body.append(own);
  // Escape puts the window away. In front of the designer it means going on as a guest; where there are no guests
  // (the statistics) the screen stays. (A browser closes a dialog on a second Escape whatever the page says.)
  own.addEventListener("cancel", (e) => { if (front && !guests) e.preventDefault(); });
  own.addEventListener("close", () => { if (gate !== own) return; if (guests) goAsGuest(); else if (front) own.showModal(); else { gate = null; own.remove(); } });
  own.showModal();

  const step = (name) => own.querySelectorAll(".signin-step").forEach((s) => (s.hidden = s.dataset.step !== name));
  // (`news`: a word that isn't about a mistake, so it isn't red)
  const err = (form, msg, news = false) => { const p = $(".signin-err", form); p.hidden = !msg; p.textContent = msg || ""; p.classList.toggle("news", news); };
  let email = "";

  const emailForm = $('[data-form="email"]', own), codeForm = $('[data-form="code"]', own);
  emailForm.onsubmit = (e) => {
    e.preventDefault();
    email = emailForm.email.value.trim();
    if (!EMAIL.test(email)) return err(emailForm, "Enter a valid email address.");
    err(emailForm, "");
    err(codeForm, ""); // a message about the last email or the last code doesn't belong to this one
    // LAUNCH: ask the sign-in service to email a code to `email` here.
    $("[data-to]", own).textContent = email;
    step("code");
    codeForm.code.value = "";
    codeForm.code.focus();
  };
  codeForm.onsubmit = (e) => {
    e.preventDefault();
    const code = codeForm.code.value.replace(/\D/g, "");
    if (code.length !== 6) return err(codeForm, "Enter the 6 digits from the email.");
    err(codeForm, "");
    // LAUNCH: check the code with the sign-in service here.
    finish({ email, via: "email" }, stay, then);
  };
  $("[data-back]", own).onclick = () => { step("email"); emailForm.email.focus(); };
  $("[data-resend]", own).onclick = () => { err(codeForm, `A new code was sent to ${email}.`, true); codeForm.code.value = ""; codeForm.code.focus(); };
  $("[data-google]", own).onclick = () => {
    // LAUNCH: open the Google sign-in window here. The demo asks for an email instead.
    step("email");
    err(emailForm, "Google sign-in is connected at launch. In this demo, enter any email.");
    emailForm.email.focus();
  };
  if (guests) $("[data-guest]", own).onclick = goAsGuest;
  if (!front) $("[data-later]", own).onclick = () => own.close();
  // On a computer the email box has the keyboard. On a phone that would bring the keys up over half of the card.
  if (matchMedia("(pointer: coarse)").matches) $(".signin-card", own).focus({ preventScroll: true });
  else emailForm.email.focus({ preventScroll: true });
}

// The card goes, and so does what it held back.
function clear() {
  const own = gate;
  gate = null;
  if (own?.open) own.close();
  own?.remove();
  document.body.classList.remove("gated");
  behind(false);
}

function goAsGuest() {
  setGuest(true);
  clear();
  renderAccount(null);
  hooks.onGuest?.();
}

// `u` is signed in in this tab from here on. `stay`: what they came for is about the closet on the screen.
function enter(u, { stay = false } = {}) {
  const guest = guestTab(); // they had been designing as one
  sessionUser = here = u;
  setGuest(false);
  clear();
  renderAccount(u);
  hooks.onUser?.(u, { guest, stay });
}
function finish(user, stay, then) {
  const u = { ...user, at: new Date().toISOString() }, front = gate?.classList.contains("front");
  enter(u, { stay });
  save(u); // after their closets are in their list: another tab hears of this at once and takes the list as it is then
  then?.(u);
  // what the window was opened with is often gone by now ("Sign in", "See price"), and the keyboard would be nowhere
  if (!front && (!document.activeElement || document.activeElement === document.body)) $("#account .acct-btn")?.focus({ preventScroll: true });
}
