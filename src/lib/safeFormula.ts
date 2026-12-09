type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '^' }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' };

const ALLOWED_MATH_FUNCTIONS: Record<string, (...args: number[]) => number> = {
  pow: Math.pow,
  sqrt: Math.sqrt,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  log: Math.log,
};

function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expression.length) {
    const ch = expression[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < expression.length && /[0-9.]/.test(expression[i])) {
        if (expression[i] === '.') dotCount++;
        if (dotCount > 1) throw new Error('Invalid number format');
        numStr += expression[i++];
      }
      const value = Number(numStr);
      if (!Number.isFinite(value)) throw new Error('Invalid numeric literal');
      tokens.push({ type: 'number', value });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expression.length && /[a-zA-Z0-9_.]/.test(expression[i])) {
        ident += expression[i++];
      }
      tokens.push({ type: 'ident', value: ident });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }

    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }

    throw new Error(`Unsupported character in formula: ${ch}`);
  }

  return tokens;
}

/**
 * Safely evaluates basic arithmetic and Math.* formula expressions without eval or Function.
 */
export function evaluateSafeFormula(
  formula: string,
  variables: Record<string, number>
): number | null {
  if (!formula || typeof formula !== 'string' || formula.length > 500) {
    return null;
  }

  try {
    const tokens = tokenize(formula);
    let pos = 0;

    const peek = (): Token | undefined => tokens[pos];
    const consume = (): Token | undefined => tokens[pos++];

    function parseExpression(): number {
      let left = parseTerm();
      while (true) {
        const tok = peek();
        if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
          consume();
          const right = parseTerm();
          left = tok.value === '+' ? left + right : left - right;
        } else {
          break;
        }
      }
      return left;
    }

    function parseTerm(): number {
      let left = parsePower();
      while (true) {
        const tok = peek();
        if (tok?.type === 'op' && (tok.value === '*' || tok.value === '/')) {
          consume();
          const right = parsePower();
          if (tok.value === '/') {
            left = right === 0 ? NaN : left / right;
          } else {
            left = left * right;
          }
        } else {
          break;
        }
      }
      return left;
    }

    function parsePower(): number {
      const base = parseUnary();
      const tok = peek();
      if (tok?.type === 'op' && tok.value === '^') {
        consume();
        const exponent = parsePower();
        return Math.pow(base, exponent);
      }
      return base;
    }

    function parseUnary(): number {
      const tok = peek();
      if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        consume();
        const val = parseUnary();
        return tok.value === '-' ? -val : val;
      }
      return parsePrimary();
    }

    function parsePrimary(): number {
      const tok = consume();
      if (!tok) throw new Error('Unexpected end of formula');

      if (tok.type === 'number') {
        return tok.value;
      }

      if (tok.type === 'paren' && tok.value === '(') {
        const val = parseExpression();
        const close = consume();
        if (close?.type !== 'paren' || close.value !== ')') {
          throw new Error('Missing closing parenthesis');
        }
        return val;
      }

      if (tok.type === 'ident') {
        const next = peek();
        if (next?.type === 'paren' && next.value === '(') {
          consume();
          const fnName = tok.value.startsWith('Math.') ? tok.value.slice(5) : tok.value;
          const fn = ALLOWED_MATH_FUNCTIONS[fnName];
          if (!fn) {
            throw new Error(`Unsupported function: ${tok.value}`);
          }
          const args: number[] = [];
          if (peek()?.type !== 'paren' || (peek() as { type: 'paren'; value: string })?.value !== ')') {
            args.push(parseExpression());
            while (peek()?.type === 'comma') {
              consume();
              args.push(parseExpression());
            }
          }
          const close = consume();
          if (close?.type !== 'paren' || close.value !== ')') {
            throw new Error('Missing closing parenthesis in function call');
          }
          return fn(...args);
        }

        if (tok.value === 'Math.PI' || tok.value === 'PI') return Math.PI;
        if (tok.value === 'Math.E' || tok.value === 'E') return Math.E;

        if (Object.prototype.hasOwnProperty.call(variables, tok.value)) {
          return Number(variables[tok.value]);
        }
        throw new Error(`Unknown variable: ${tok.value}`);
      }

      throw new Error('Unexpected token in formula');
    }

    const result = parseExpression();
    if (pos !== tokens.length || !Number.isFinite(result)) {
      return null;
    }
    return result;
  } catch {
    return null;
  }
}

/**
 * Validates a formula syntax and checks that every referenced identifier is either
 * a supported math constant/function or one of the declared input variable IDs.
 */
export function validateSafeFormula(
  formula: string,
  allowedVariables?: string[]
): { valid: boolean; error?: string; variables: string[] } {
  if (!formula || typeof formula !== 'string' || !formula.trim()) {
    return { valid: false, error: 'Formula expression is empty.', variables: [] };
  }
  if (formula.length > 500) {
    return { valid: false, error: 'Formula exceeds maximum length (500 characters).', variables: [] };
  }

  try {
    const tokens = tokenize(formula);
    const referencedVars = new Set<string>();
    let depth = 0;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.type === 'paren') {
        depth += tok.value === '(' ? 1 : -1;
        if (depth < 0) {
          return { valid: false, error: 'Unbalanced closing parenthesis.', variables: [] };
        }
      } else if (tok.type === 'ident') {
        const next = tokens[i + 1];
        if (next?.type === 'paren' && next.value === '(') {
          const fnName = tok.value.startsWith('Math.') ? tok.value.slice(5) : tok.value;
          if (!ALLOWED_MATH_FUNCTIONS[fnName]) {
            return {
              valid: false,
              error: `Unsupported function "${tok.value}". Allowed: ${Object.keys(ALLOWED_MATH_FUNCTIONS).join(', ')}.`,
              variables: [],
            };
          }
        } else if (tok.value !== 'Math.PI' && tok.value !== 'PI' && tok.value !== 'Math.E' && tok.value !== 'E') {
          referencedVars.add(tok.value);
          if (allowedVariables && !allowedVariables.includes(tok.value)) {
            return {
              valid: false,
              error: `Unknown variable "${tok.value}".`,
              variables: Array.from(referencedVars),
            };
          }
        }
      }
    }

    if (depth !== 0) {
      return { valid: false, error: 'Unclosed parenthesis in formula.', variables: Array.from(referencedVars) };
    }

    const probeVars: Record<string, number> = {};
    for (const v of referencedVars) {
      probeVars[v] = 1;
    }
    const check = evaluateSafeFormula(formula, probeVars);
    if (check === null && referencedVars.size === 0) {
      return { valid: false, error: 'Formula could not be evaluated.', variables: [] };
    }

    return { valid: true, variables: Array.from(referencedVars) };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid formula syntax.',
      variables: [],
    };
  }
}

