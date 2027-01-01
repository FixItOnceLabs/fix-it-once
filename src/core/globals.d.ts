// The one platform feature the core uses. It exists in browsers, Node and desktop webviews.
declare class TextDecoder {
  constructor(label?: string, options?: { fatal?: boolean })
  decode(input: Uint8Array): string
}
