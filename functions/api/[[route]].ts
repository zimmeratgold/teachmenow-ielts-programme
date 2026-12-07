import { handle } from "hono/cloudflare-pages";
import { apiApp } from "../lib/app";

export const onRequest = handle(apiApp);
