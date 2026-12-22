/**
 * Safe recursive-descent arithmetic & trig evaluator for Custom Signal Input expressions.
 * Supports: t, pi, +, -, *, /, ^, parentheses, and sin, cos, tan, abs, sqrt, exp.
 * Never uses eval() or Function().
 */

type Token =
  | { type: 'num'; val: number }
  | { type: 'ident'; val: string }
  | { type: 'op'; val: string }
  | { type: 'paren'; val: '(' | ')' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      while (i < expr.length && ((expr[i] >= '0' && expr[i] <= '9') || expr[i] === '.')) {
        numStr += expr[i++];
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) {
        throw new Error(`Invalid number "${numStr}"`);
      }
      tokens.push({ type: 'num', val });
      continue;
    }
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      let ident = '';
      while (
        i < expr.length &&
        ((expr[i] >= 'a' && expr[i] <= 'z') ||
          (expr[i] >= 'A' && expr[i] <= 'Z') ||
          (expr[i] >= '0' && expr[i] <= '9') ||
          expr[i] === '_')
      ) {
        ident += expr[i++];
      }
      tokens.push({ type: 'ident', val: ident.toLowerCase() });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', val: ch });
      i++;
      continue;
    }
    throw new Error(`Unsupported character "${ch}" in expression`);
  }
  return tokens;
}

type Evaluator = (t: number) => number;

const ALLOWED_FNS: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  abs: Math.abs,
  sqrt: (v) => Math.sqrt(Math.max(0, v)),
  exp: (v) => Math.exp(Math.max(-30, Math.min(30, v))),
  sgn: (v) => (v > 0 ? 1 : v < 0 ? -1 : 0),
};

export function compileSignalExpression(rawExpr: string): Evaluator {
  const expr = rawExpr.trim();
  if (!expr) {
    return () => 0;
  }
  const tokens = tokenize(expr);
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token | undefined => tokens[pos++];

  function parseExpression(): Evaluator {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek()!.val === '+' || peek()!.val === '-')) {
      const op = (consume() as { type: 'op'; val: string }).val;
      const right = parseTerm();
      const prevLeft = left;
      left = op === '+' ? (t) => prevLeft(t) + right(t) : (t) => prevLeft(t) - right(t);
    }
    return left;
  }

  function parseTerm(): Evaluator {
    let left = parsePower();
    while (peek()?.type === 'op' && (peek()!.val === '*' || peek()!.val === '/')) {
      const op = (consume() as { type: 'op'; val: string }).val;
      const right = parsePower();
      const prevLeft = left;
      left =
        op === '*'
          ? (t) => prevLeft(t) * right(t)
          : (t) => {
              const denom = right(t);
              return Math.abs(denom) < 1e-12 ? 0 : prevLeft(t) / denom;
            };
    }
    return left;
  }

  function parsePower(): Evaluator {
    const base = parseUnary();
    if (peek()?.type === 'op' && peek()!.val === '^') {
      consume();
      const exp = parsePower();
      return (t) => Math.pow(base(t), exp(t));
    }
    return base;
  }

  function parseUnary(): Evaluator {
    if (peek()?.type === 'op' && peek()!.val === '-') {
      consume();
      const inner = parseUnary();
      return (t) => -inner(t);
    }
    if (peek()?.type === 'op' && peek()!.val === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): Evaluator {
    const tok = peek();
    if (!tok) {
      throw new Error('Unexpected end of expression');
    }
    if (tok.type === 'num') {
      consume();
      return () => tok.val;
    }
    if (tok.type === 'paren' && tok.val === '(') {
      consume();
      const inner = parseExpression();
      const close = consume();
      if (!close || close.type !== 'paren' || close.val !== ')') {
        throw new Error('Missing closing parenthesis');
      }
      return inner;
    }
    if (tok.type === 'ident') {
      consume();
      if (tok.val === 't') return (t) => t;
      if (tok.val === 'pi') return () => Math.PI;
      if (tok.val === 'e') return () => Math.E;

      const fn = ALLOWED_FNS[tok.val];
      if (!fn) {
        throw new Error(`Unknown identifier "${tok.val}"`);
      }
      const open = consume();
      if (!open || open.type !== 'paren' || open.val !== '(') {
        throw new Error(`Expected "(" after function "${tok.val}"`);
      }
      const arg = parseExpression();
      const close = consume();
      if (!close || close.type !== 'paren' || close.val !== ')') {
        throw new Error(`Missing closing ")" for function "${tok.val}"`);
      }
      return (t) => {
        const res = fn(arg(t));
        return Number.isFinite(res) ? res : 0;
      };
    }
    throw new Error('Unexpected token in expression');
  }

  const root = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing tokens in expression');
  }
  return root;
}
