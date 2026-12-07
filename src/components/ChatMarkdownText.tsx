import React, { useMemo } from 'react';
import { StyleSheet, Text, TextStyle, View } from 'react-native';
import { COLORS } from '../theme/colors';

type Props = {
  content: string;
  style?: TextStyle | TextStyle[];
  isUser?: boolean;
};

type InlinePiece =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'code'; value: string };

function parseInline(text: string): InlinePiece[] {
  const pieces: InlinePiece[] = [];
  const regex = /(\*\*[^*]+?\*\*|\*[^*]+?\*|`[^`]+?`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) {
      pieces.push({ type: 'text', value: text.slice(last, match.index) });
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      pieces.push({ type: 'bold', value: token.slice(2, -2) });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      pieces.push({ type: 'code', value: token.slice(1, -1) });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      pieces.push({ type: 'italic', value: token.slice(1, -1) });
    } else {
      pieces.push({ type: 'text', value: token });
    }
    last = match.index + token.length;
  }
  if (last < text.length) {
    pieces.push({ type: 'text', value: text.slice(last) });
  }
  return pieces.length > 0 ? pieces : [{ type: 'text', value: text }];
}

function stripBareJsonChunks(text: string): string {
  let out = text;
  const candidates: { start: number; end: number }[] = [];
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== '{' && out[i] !== '[') continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = i; j < out.length; j++) {
      const ch = out[j];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') {
        inStr = true;
        continue;
      }
      if (ch === '{' || ch === '[') depth++;
      if (ch === '}' || ch === ']') depth--;
      if (depth === 0) {
        candidates.push({ start: i, end: j + 1 });
        i = j;
        break;
      }
    }
  }

  for (let c = candidates.length - 1; c >= 0; c--) {
    const { start, end } = candidates[c];
    const slice = out.slice(start, end).trim();
    if (slice.length < 12) continue;
    try {
      const parsed = JSON.parse(slice);
      if (parsed && typeof parsed === 'object') {
        out = `${out.slice(0, start)}${out.slice(end)}`;
      }
    } catch {
      // mantém texto normal
    }
  }
  return out;
}

function cleanLooseMarkdown(raw: string): string {
  return stripBareJsonChunks(
    raw
      .replace(/\r\n/g, '\n')
      // Esconde fences/código que ainda vaze na bolha
      .replace(/```[\w-]*\s*[\s\S]*?```/g, '')
      .replace(/```[\w-]*\s*$/g, '')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/\*\*\s*$/gm, '')
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Renderiza markdown simples da Luna (**negrito**, listas, quebras)
 * sem biblioteca extra — evita mostrar asteriscos crus.
 */
export function ChatMarkdownText({ content, style, isUser }: Props) {
  const lines = useMemo(() => {
    const cleaned = cleanLooseMarkdown(content || '');
    return cleaned.split('\n');
  }, [content]);

  const color = isUser ? COLORS.black : COLORS.white;
  const muted = isUser ? '#3F3F46' : COLORS.textSecondary;

  return (
    <View style={styles.wrap}>
      {lines.map((line, idx) => {
        const bulletMatch = line.match(/^\s*([-*•]|\d+\.)\s+(.*)$/);
        const body = bulletMatch ? bulletMatch[2] : line;
        const isEmpty = body.trim().length === 0;
        const pieces = parseInline(body);

        if (isEmpty) {
          return <View key={`sp_${idx}`} style={styles.spacer} />;
        }

        return (
          <View
            key={`ln_${idx}`}
            style={[styles.line, bulletMatch ? styles.bulletLine : null]}
          >
            {bulletMatch ? (
              <Text style={[styles.bullet, { color: muted }]}>•</Text>
            ) : null}
            <Text style={[styles.text, { color }, style]}>
              {pieces.map((piece, pIdx) => {
                if (piece.type === 'bold') {
                  return (
                    <Text
                      key={pIdx}
                      style={[styles.bold, { color }]}
                    >
                      {piece.value}
                    </Text>
                  );
                }
                if (piece.type === 'italic') {
                  return (
                    <Text key={pIdx} style={[styles.italic, { color }]}>
                      {piece.value}
                    </Text>
                  );
                }
                if (piece.type === 'code') {
                  return (
                    <Text key={pIdx} style={styles.code}>
                      {piece.value}
                    </Text>
                  );
                }
                return <Text key={pIdx}>{piece.value}</Text>;
              })}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    gap: 4,
  },
  line: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  bulletLine: {
    paddingLeft: 2,
    gap: 8,
  },
  bullet: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '800',
    width: 12,
  },
  text: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    fontSize: 14.5,
    lineHeight: 21,
  },
  bold: {
    fontWeight: '800',
  },
  italic: {
    fontStyle: 'italic',
  },
  code: {
    fontFamily: 'monospace',
    backgroundColor: 'rgba(255,255,255,0.08)',
    color: COLORS.white,
  },
  spacer: {
    height: 6,
  },
});
