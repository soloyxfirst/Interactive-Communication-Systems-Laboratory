import React, { useMemo } from 'react';
import katex from 'katex';

interface MathTexProps {
  /** LaTeX expression string (or plain math string when autoConvert=true). */
  math: string;
  /** Render centered block equation if true; inline otherwise. */
  display?: boolean;
  /** Apply lightweight plain-equation → LaTeX normalization before rendering. */
  autoConvert?: boolean;
  className?: string;
}

/**
 * Converts legacy plain-text engineering formulas (e.g. `s_AM(t) = A_c[1 + μ m(t)]cos(2π f_c t)`)
 * into valid KaTeX LaTeX so every equation renders with authentic math typography.
 */
export function toLatex(raw: string): string {
  if (!raw) return '';
  // If already contains explicit LaTeX commands, return largely intact
  if (/\\(frac|int|sum|sqrt|cos|sin|omega|pi|mu|Delta|phi|Phi|hat|text|begin|left|right|cdot|times|leq|geq|approx|pm)/.test(raw)) {
    return raw;
  }

  let s = raw.trim();

  // Unicode symbol conversions to LaTeX commands
  const replacements: Array<[RegExp, string]> = [
    [/ω/g, '\\omega '],
    [/μ/g, '\\mu '],
    [/π/g, '\\pi '],
    [/Δ/g, '\\Delta '],
    [/Φ/g, '\\Phi '],
    [/φ/g, '\\phi '],
    [/θ/g, '\\theta '],
    [/β/g, '\\beta '],
    [/α/g, '\\alpha '],
    [/σ/g, '\\sigma '],
    [/τ/g, '\\tau '],
    [/λ/g, '\\lambda '],
    [/η/g, '\\eta '],
    [/ε/g, '\\varepsilon '],
    [/∞/g, '\\infty '],
    [/∑/g, '\\sum '],
    [/∫/g, '\\int '],
    [/√/g, '\\sqrt '],
    [/≤/g, '\\le '],
    [/≥/g, '\\ge '],
    [/≠/g, '\\neq '],
    [/≈/g, '\\approx '],
    [/±/g, '\\pm '],
    [/×/g, '\\times '],
    [/·/g, '\\cdot '],
    [/→/g, '\\rightarrow '],
    [/⇒/g, '\\Rightarrow '],
    [/∠/g, '\\angle '],
    [/°/g, '^\\circ '],
    [/²/g, '^2'],
    [/³/g, '^3'],
    [/m̂/g, '\\hat{m}'],
    [/r̂/g, '\\hat{r}'],
    [/ŝ/g, '\\hat{s}'],
    [/(\d+)\s*dB/g, '$1\\,\\text{dB}'],
    [/(\d+)\s*Hz/g, '$1\\,\\text{Hz}'],
    [/\blog10\b/g, '\\log_{10}'],
    [/\bcos\(/g, '\\cos('],
    [/\bsin\(/g, '\\sin('],
    [/\btan\(/g, '\\tan('],
    [/\blog\(/g, '\\log('],
    [/\bln\(/g, '\\ln('],
    [/\bsinc\(/g, '\\operatorname{sinc}('],
    [/\bsgn\(/g, '\\operatorname{sgn}('],
    [/\bRect\b/g, '\\operatorname{rect}'],
    [/\bLPF\b/g, '\\text{LPF}'],
    [/\bBPF\b/g, '\\text{BPF}'],
    [/\bDAC\b/g, '\\text{DAC}'],
    [/\bADC\b/g, '\\text{ADC}'],
    [/\bSQNR\b/g, '\\text{SQNR}'],
    [/\bSNR\b/g, '\\text{SNR}'],
    [/\bBER\b/g, '\\text{BER}'],
    [/\bSER\b/g, '\\text{SER}'],
    [/\bFSPL\b/g, '\\text{FSPL}'],
    [/\bBW\b/g, '\\text{BW}'],
  ];

  for (const [pattern, target] of replacements) {
    s = s.replace(pattern, target);
  }

  // Wrap multi-character subscripts like s_AM, m_raw, f_mark, c_carrier, omega_c0
  s = s.replace(/([A-Za-z}\\]])_([A-Za-z0-9]{2,})\b/g, (_m, lead: string, sub: string) => {
    const isShortSym = /^(c0|c1|c|m|s|b|n|p|r|t|k|0|1|2|pk|rms|TX|RX|AM|FM|PM|RF|IF|LO|DC|AC|IN|OUT|LPF|BPF|SSB|VSB|DSB|ASK|FSK|PSK|BPSK|QPSK|DPSK|QAM|BFSK|max|min|avg|sens|eff|in|out|raw|mod|tx|rx|err|ref|mark|space|opt|eq|noise|sig|tot)$/i.test(sub);
    if (isShortSym && /^[A-Z]{2,}$/.test(sub)) {
      return `${lead}_{\\text{${sub}}}`;
    }
    return `${lead}_{${sub}}`;
  });

  // Clean up any accidental double backslashes before trig commands
  s = s.replace(/\\\\(cos|sin|tan|log|ln)/g, '\\$1');

  return s;
}

export const MathTex: React.FC<MathTexProps> = ({
  math,
  display = false,
  autoConvert = false,
  className = '',
}) => {
  const html = useMemo(() => {
    const expr = autoConvert ? toLatex(math) : math;
    try {
      return katex.renderToString(expr, {
        displayMode: display,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
      });
    } catch {
      return '';
    }
  }, [math, display, autoConvert]);

  if (!html) {
    return <span className={`font-mono ${className}`}>{math}</span>;
  }

  return display ? (
    <div
      className={`katex-display-wrap overflow-x-auto ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  ) : (
    <span
      className={`inline-block align-middle ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
