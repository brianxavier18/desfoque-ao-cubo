// Notificação flutuante padrão da família ao Cubo (pilha vertical compartilhada + Shadow DOM)
(function (global) {
  let hostEl = null;
  let toastEl = null;
  let hideTimer = null;

  function ensureStackContainer() {
    let stack = document.getElementById("ao-cubo-toast-stack");
    if (stack && stack.isConnected) return stack;

    stack = document.createElement("div");
    stack.id = "ao-cubo-toast-stack";
    stack.style.cssText = [
      "position: fixed",
      "bottom: 20px",
      "right: 20px",
      "display: flex",
      "flex-direction: column-reverse",
      "align-items: flex-end",
      "gap: 8px",
      "z-index: 2147483647",
      "pointer-events: none"
    ].join(";");
    document.body.appendChild(stack);
    return stack;
  }

  function ensureToast() {
    if (toastEl && hostEl && hostEl.isConnected) return toastEl;
    if (!document.body) return null;

    const stack = ensureStackContainer();

    hostEl = document.createElement("div");
    hostEl.className = "ao-cubo-toast-host";
    hostEl.style.display = "none";
    const shadow = hostEl.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
      .toast {
        position: static;
        background: #18181b;
        color: #f4f4f5;
        font-family: system-ui, -apple-system, sans-serif;
        font-size: 13px;
        padding: 9px 13px;
        border-radius: 8px;
        border: 1px solid rgba(255, 255, 255, 0.08);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
        display: flex;
        align-items: center;
        gap: 9px;
        opacity: 0;
        pointer-events: none;
        transform: translateY(8px);
        transition: opacity 0.18s ease, transform 0.18s ease;
      }
      .toast.visible {
        opacity: 1;
        pointer-events: auto;
        transform: translateY(0);
      }
      .badge {
        background: rgba(37, 99, 235, 0.22);
        color: #93c5fd;
        border: 1px solid rgba(59, 130, 246, 0.4);
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        padding: 2px 6px;
        border-radius: 999px;
      }
      button {
        background: #2563eb;
        color: #fff;
        border: none;
        padding: 5px 10px;
        border-radius: 5px;
        cursor: pointer;
        font-weight: 600;
        font-size: 12px;
      }
      button:hover {
        background: #1d4ed8;
      }
    `;

    toastEl = document.createElement("div");
    toastEl.className = "toast";

    shadow.appendChild(style);
    shadow.appendChild(toastEl);
    stack.appendChild(hostEl);
    return toastEl;
  }

  function hide() {
    clearTimeout(hideTimer);
    if (toastEl) toastEl.classList.remove("visible");
    if (hostEl) hostEl.style.display = "none";
  }

  function show(message, options = {}) {
    const el = ensureToast();
    if (!el || !hostEl) return;

    const { badge, actionLabel, onAction, durationMs = onAction ? 5000 : 2500 } = options;
    el.textContent = "";

    if (badge) {
      const badgeEl = document.createElement("span");
      badgeEl.className = "badge";
      badgeEl.textContent = badge;
      el.appendChild(badgeEl);
    }

    const span = document.createElement("span");
    span.textContent = message;
    el.appendChild(span);

    if (onAction && actionLabel) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = actionLabel;
      btn.onmousedown = (e) => e.preventDefault();
      btn.onclick = () => {
        hide();
        onAction();
      };
      el.appendChild(btn);
    }

    hostEl.style.display = "block";
    el.classList.add("visible");
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, durationMs);
  }

  global.AoCuboToast = { show, hide };
})(typeof window !== "undefined" ? window : globalThis);
