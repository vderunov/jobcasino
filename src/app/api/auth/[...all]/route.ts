import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/shared/auth/auth.ts";

export const { GET, POST } = toNextJsHandler(auth);
