// Detectores de dados sensíveis brasileiros + segredos/tokens + termos personalizados
// Funciona no navegador (window.DesfoqueDetectors) e em Node.js (module.exports)
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.DesfoqueDetectors = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  const ALL_TYPES = ["cpf", "cnpj", "brl", "email", "phone", "pix", "secrets"];
  const PIX_CONTEXT_RE = /(?:pix|chave|copia|evp|aleat)/i;
  const CPF_CONTEXT_RE = /\bcpf\b/i;
  const CNPJ_CONTEXT_RE = /\bcnpj\b/i;

  function isValidCPF(raw) {
    const digits = String(raw).replace(/\D/g, "");
    if (digits.length !== 11) return false;
    if (/^(\d)\1{10}$/.test(digits)) return false;

    let sum = 0;
    for (let i = 0; i < 9; i++) {
      sum += Number(digits[i]) * (10 - i);
    }
    let rem = (sum * 10) % 11;
    if (rem === 10) rem = 0;
    if (rem !== Number(digits[9])) return false;

    sum = 0;
    for (let i = 0; i < 10; i++) {
      sum += Number(digits[i]) * (11 - i);
    }
    rem = (sum * 10) % 11;
    if (rem === 10) rem = 0;
    return rem === Number(digits[10]);
  }

  function isValidCNPJ(raw) {
    const digits = String(raw).replace(/\D/g, "");
    if (digits.length !== 14) return false;
    if (/^(\d)\1{13}$/.test(digits)) return false;

    const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

    let sum = 0;
    for (let i = 0; i < 12; i++) {
      sum += Number(digits[i]) * weights1[i];
    }
    let d1 = sum % 11;
    d1 = d1 < 2 ? 0 : 11 - d1;
    if (d1 !== Number(digits[12])) return false;

    sum = 0;
    for (let i = 0; i < 13; i++) {
      sum += Number(digits[i]) * weights2[i];
    }
    let d2 = sum % 11;
    d2 = d2 < 2 ? 0 : 11 - d2;
    return d2 === Number(digits[13]);
  }

  function hasContextBefore(text, index, options, contextRe, maxChars) {
    const lookback = text.slice(Math.max(0, index - maxChars), index);
    if (contextRe.test(lookback)) return true;
    if (index < maxChars && typeof options.contextPrefix === "string") {
      return contextRe.test(options.contextPrefix.slice(-maxChars));
    }
    return false;
  }

  function hasPixContext(text, index, options) {
    if (options.requirePixContext === false) return true;
    return hasContextBefore(text, index, options, PIX_CONTEXT_RE, 60);
  }

  function validateIdWithBoundary(validatorFn, contextRe) {
    return (value, text, index, options) => {
      if (!validatorFn(value)) return false;
      const nextChar = text[index + value.length] || "";
      if (/[A-Za-z]/.test(nextChar)) {
        return hasContextBefore(text, index, options, contextRe, 30);
      }
      return true;
    };
  }

  const PATTERNS = [
    {
      type: "secrets",
      regex: /(?<![A-Za-z0-9_])(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{20,}|Bearer\s+[A-Za-z0-9._-]{20,})(?![A-Za-z0-9_])/g
    },
    {
      type: "pix",
      regex: /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi,
      validate: (_value, text, index, options) => hasPixContext(text, index, options)
    },
    {
      type: "email",
      regex: /(?<![A-Za-z0-9._%+-])[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?![A-Za-z0-9])/g
    },
    {
      type: "cnpj",
      regex: /(?<![A-Za-z0-9])\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}(?!\d)/g,
      validate: validateIdWithBoundary(isValidCNPJ, CNPJ_CONTEXT_RE)
    },
    {
      type: "cpf",
      regex: /(?<![A-Za-z0-9])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/g,
      validate: validateIdWithBoundary(isValidCPF, CPF_CONTEXT_RE)
    },
    {
      type: "brl",
      regex: /(?<![A-Za-z0-9])R\$\s*-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?(?![A-Za-z0-9])/g
    },
    {
      type: "phone",
      regex: /(?<![A-Za-z0-9./-])(?:(?:\+55\s?)?\([1-9]{2}\)\s?(?:9\d{4}|\d{4})[-\s]?\d{4}|\+55\s?[1-9]{2}\s?(?:9\d{4}|\d{4})[-\s]?\d{4}|[1-9]{2}\s(?:9\d{4}|\d{4})-\d{4})(?![A-Za-z0-9-])/g
    }
  ];

  function normalizeEnabledTypes(enabledTypes) {
    if (!enabledTypes) return new Set(ALL_TYPES);
    if (Array.isArray(enabledTypes)) return new Set(enabledTypes);
    if (enabledTypes instanceof Set) return enabledTypes;
    if (typeof enabledTypes === "object") {
      return new Set(Object.keys(enabledTypes).filter((k) => Boolean(enabledTypes[k])));
    }
    return new Set(ALL_TYPES);
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function collectCustomTermMatches(text, customTerms, candidates) {
    if (!Array.isArray(customTerms) || customTerms.length === 0) return;

    const cleanTerms = customTerms
      .map((t) => (typeof t === "string" ? t.trim() : ""))
      .filter((t) => t.length >= 2)
      .sort((a, b) => b.length - a.length);

    if (cleanTerms.length === 0) return;

    const pattern = cleanTerms.map(escapeRegExp).join("|");
    const re = new RegExp(
      `(?<![A-Za-zÀ-ÖØ-öø-ÿ0-9])(?:${pattern})(?![A-Za-zÀ-ÖØ-öø-ÿ0-9])`,
      "gi"
    );

    let m;
    while ((m = re.exec(text)) !== null) {
      candidates.push({
        type: "custom",
        start: m.index,
        end: m.index + m[0].length,
        value: m[0]
      });
    }
  }

  function findSensitiveMatches(text, enabledTypes, options = {}) {
    if (!text || typeof text !== "string") return [];
    const active = normalizeEnabledTypes(enabledTypes);

    const candidates = [];
    if (active.size > 0) {
      for (const rule of PATTERNS) {
        if (!active.has(rule.type)) continue;
        const re = new RegExp(rule.regex.source, rule.regex.flags);
        let m;
        while ((m = re.exec(text)) !== null) {
          const value = m[0];
          if (rule.validate && !rule.validate(value, text, m.index, options)) continue;
          candidates.push({
            type: rule.type,
            start: m.index,
            end: m.index + value.length,
            value
          });
        }
      }
    }

    collectCustomTermMatches(text, options.customTerms, candidates);

    candidates.sort((a, b) => a.start - b.start || b.end - a.end);

    const result = [];
    let lastEnd = -1;
    for (const item of candidates) {
      if (item.start < lastEnd) continue;
      result.push(item);
      lastEnd = item.end;
    }
    return result;
  }

  return {
    ALL_TYPES,
    isValidCPF,
    isValidCNPJ,
    findSensitiveMatches
  };
});
