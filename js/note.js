/* Contact extras: the optional note form, and a short visit reference on outgoing mail subjects
   so a mail can be matched to the visit it came from. Nothing here runs unless the visitor acts. */
(function () {
  var SITE = document.documentElement.getAttribute("data-site") || "tm";
  var API = "https://nguyen-le-portfolio.vercel.app/api/v?msg=" + SITE;
  function get(store, k) { try { return window[store].getItem(k) || ""; } catch (e) { return ""; } }
  var sid = function () { return get("sessionStorage", "tm_sid"); };

  // mailto links: add "(ref abc123)" to the subject at click time
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href^="mailto:"]') : null;
    var id = sid();
    if (!a || !id || a.getAttribute("data-ref")) return;
    var href = a.getAttribute("href"), m = href.match(/[?&]subject=([^&]*)/);
    var subj = (m ? decodeURIComponent(m[1]) : "Hello from your portfolio") + " (ref " + id + ")";
    href = m ? href.replace(m[0], m[0].charAt(0) + "subject=" + encodeURIComponent(subj)) : href + (href.indexOf("?") < 0 ? "?" : "&") + "subject=" + encodeURIComponent(subj);
    a.setAttribute("href", href);
    a.setAttribute("data-ref", "1");
  }, true);

  var form = document.getElementById("note-form");
  if (!form || !window.fetch) return;
  var status = document.getElementById("note-status"), btn = form.querySelector("button[type=submit]");
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var f = form.elements;
    var body = { name: f.name.value.trim(), contact: f.contact.value.trim(), note: f.note.value.trim(), sub: f.sub.checked ? 1 : 0,
      hp: f.website.value, sid: sid(), vid: get("localStorage", "tm_vid") };
    if (!body.name && !body.contact && !body.note) { status.textContent = "Write a line first."; f.note.focus(); return; }
    if (body.sub && body.contact.indexOf("@") < 1) { status.textContent = "Add an email address so the update can reach you."; f.contact.focus(); return; }
    btn.disabled = true;
    status.textContent = "Sending…";
    fetch(API, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(body) })
      .then(function (r) {
        if (!r.ok) throw new Error(r.status);
        form.reset();
        status.textContent = "Sent. Thank you.";
      })
      .catch(function () { status.textContent = "Could not send. Please use the email address above."; })
      .then(function () { btn.disabled = false; });
  });
})();
