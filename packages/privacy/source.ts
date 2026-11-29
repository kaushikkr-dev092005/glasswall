import { GlassError, maxSegments, maxSource, numbered, type Source } from '../shared/protocol';

export type SourcePiece = { text: string; label: string; domPath?: number[] };

export function makeSource(kind: Source['kind'], pieces: SourcePiece[]): Source {
  const content = pieces.map((piece) => ({ ...piece, text: piece.text.trim() })).filter((piece) => piece.text);
  if (!content.length) throw new GlassError('unsupported_source');
  if (content.length > maxSegments || content.reduce((size, piece) => size + piece.text.length, 0) > maxSource) {
    throw new GlassError('source_too_large');
  }
  return { kind, anchors: content.map((piece, index) => ({ ...piece, id: numbered('A', index) })) };
}

export function lines(text: string, prefix = 'Line'): SourcePiece[] {
  return text.split(/\r?\n/).map((line, index) => ({ text: line, label: `${prefix} ${index + 1}` }));
}
