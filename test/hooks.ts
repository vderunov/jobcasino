// Module hooks for `node --test`: lets tests import the app the way Next.js builds it.
// - `@/…` resolves to src/ (tsconfig paths)
// - `.tsx` is compiled with the TypeScript compiler (JSX + types), with inline source maps
//   so coverage points at the real lines; `.ts` is left to Node's own type stripping
// - `server-only` is an empty module (tests run on the "server")
// - CSS modules export their class names as written (`styles.title` is "title")
// - JSON loads as a default export, as the bundler does; so does next/image
// - a .jpg/.png import is { src, width, height }, like the bundler's static image import
import { readFile } from "node:fs/promises";
import type { LoadHook, ResolveHook } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const src = new URL("../src/", import.meta.url);

export const resolve: ResolveHook = (specifier, context, next) => {
  if (specifier === "server-only")
    return { url: "data:text/javascript,export {}", shortCircuit: true };
  if (specifier.startsWith("@/"))
    return next(new URL(specifier.slice(2), src).href, context);
  // `next` has no exports map: its entry points (next/link, next/navigation…) are CommonJS
  // files that ESM must name with the extension, as the bundler resolves them.
  if (/^next\/[\w-]+$/.test(specifier)) return next(`${specifier}.js`, context);
  return next(specifier, context);
};

const cssModule = `export default new Proxy({}, {
  get: (_, key) => (typeof key === "string" ? key : undefined),
});`;

// next/image is CommonJS with `exports.default`: the bundler hands that to a default import,
// Node would hand over the whole exports object.
const nextImage = (url: string) => `import { createRequire } from "node:module";
const image = createRequire(import.meta.url)(${JSON.stringify(fileURLToPath(url))});
export default image.default;
export const getImageProps = image.getImageProps;`;

/** Pixel size read from the file header, as the bundler does for static image imports. */
function imageSize(bytes: Buffer): { width: number; height: number } {
  if (bytes.readUInt32BE(0) === 0x89504e47)
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  // JPEG: walk the segments to the start-of-frame marker (C0-CF, minus C4, C8 and CC).
  let at = 2;
  while (at < bytes.length) {
    const marker = bytes[at + 1] as number;
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    )
      return {
        height: bytes.readUInt16BE(at + 5),
        width: bytes.readUInt16BE(at + 7),
      };
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  throw new Error("Unreadable image");
}

export const load: LoadHook = async (url, context, next) => {
  if (/\.(jpe?g|png)$/.test(url) && url.startsWith("file:")) {
    const file = fileURLToPath(url);
    const image = {
      src: `/_next/static/media/${file.split("/").at(-1)}`,
      ...imageSize(await readFile(file)),
    };
    return {
      format: "module",
      source: `export default ${JSON.stringify(image)};`,
      shortCircuit: true,
    };
  }
  if (/\/node_modules\/next\/image\.js$/.test(url))
    return { format: "module", source: nextImage(url), shortCircuit: true };
  if (url.endsWith(".module.css"))
    return { format: "module", source: cssModule, shortCircuit: true };
  if (url.endsWith(".css"))
    return { format: "module", source: "export {}", shortCircuit: true };
  if (url.endsWith(".json") && url.startsWith("file:")) {
    const json = await readFile(fileURLToPath(url), "utf8");
    return {
      format: "module",
      source: `export default ${json};`,
      shortCircuit: true,
    };
  }
  if (url.endsWith(".tsx")) {
    const file = fileURLToPath(url);
    // `void 0;` gives line 1 executable code: type-only imports compile to nothing, and lines
    // before the first mapped statement would count as uncovered. Columns of line 1 shift by 7.
    const source = `void 0;${await readFile(file, "utf8")}`;
    const { outputText } = ts.transpileModule(source, {
      fileName: file,
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        rewriteRelativeImportExtensions: false,
        verbatimModuleSyntax: false,
        inlineSourceMap: true,
        inlineSources: true,
      },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  }
  return next(url, context);
};
