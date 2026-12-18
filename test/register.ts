// Loaded with `node --import` before every test file.
import { register } from "node:module";

register("./hooks.ts", import.meta.url);
