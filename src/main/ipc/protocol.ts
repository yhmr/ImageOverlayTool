// src/main/protocol.ts
import fs from "fs/promises";
import path from "path";
import { protocol, net } from "electron";
import { pathToFileURL } from "url";
import log from "../logger";

export const ALLOWED_LOCAL_FILE_EXTENSIONS = new Set([
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".gif",
    ".svg",
    ".bmp",
    ".avif",
    ".tif",
    ".tiff",
]);

const SVG_SECURITY_HEADERS: Record<string, string> = {
    "Content-Type": "image/svg+xml",
    "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    "X-Content-Type-Options": "nosniff",
};

const getNormalizedExtension = (filePath: string): string =>
    path.extname(filePath.replace(/\\/g, "/")).toLowerCase();

export const isAllowedLocalFileExtension = (filePath: string): boolean =>
    ALLOWED_LOCAL_FILE_EXTENSIONS.has(getNormalizedExtension(filePath));

const applySvgSecurityHeaders = (response: Response): Response => {
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(SVG_SECURITY_HEADERS)) {
        headers.set(key, value);
    }

    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
    });
};

const resolveLocalFilePathFromUrl = (requestUrl: string): string | null => {
    try {
        const url = new URL(requestUrl);

        if (url.protocol !== "local-file:") {
            return null;
        }

        if (process.platform !== "win32") {
            // POSIXでは host を許可しない（local-file:///abs/path のみ許可）
            if (url.host.length > 0) {
                return null;
            }

            const resolvedPath = decodeURIComponent(url.pathname);
            if (resolvedPath.includes("\0")) {
                return null;
            }
            const normalizedPath = path.normalize(resolvedPath);
            return path.isAbsolute(normalizedPath) ? normalizedPath : null;
        }

        let resolvedPath = decodeURIComponent(`${url.host}${url.pathname}`);
        if (resolvedPath.includes("\0")) {
            return null;
        }

        // URL pathname starts with "/" on Windows absolute paths
        if (/^\/[a-zA-Z]:\//.test(resolvedPath)) {
            resolvedPath = resolvedPath.slice(1);
        } else if (/^[a-zA-Z]\//.test(resolvedPath)) {
            resolvedPath =
                resolvedPath.charAt(0).toUpperCase() +
                ":" +
                resolvedPath.slice(1);
        }

        const normalizedPath = path.normalize(resolvedPath);
        if (!path.isAbsolute(normalizedPath)) {
            return null;
        }

        return normalizedPath;
    } catch {
        return null;
    }
};

/**
 * カスタムプロトコルの登録
 */
export function registerLocalResourceProtocol() {
    // 1. 特権スキームの登録（app.whenReadyの前に呼ぶ必要があるため別関数にする）
    protocol.registerSchemesAsPrivileged([
        {
            scheme: "local-file",
            privileges: {
                standard: true,
                secure: true,
                supportFetchAPI: false,
                bypassCSP: false,
            },
        },
    ]);
}

/**
 * プロトコルのハンドリング設定
 */
export function setupProtocolHandler() {
    protocol.handle("local-file", async (request) => {
        if (request.method !== "GET") {
            return new Response("Method Not Allowed", { status: 405 });
        }

        const localPath = resolveLocalFilePathFromUrl(request.url);
        if (!localPath) {
            return new Response("Bad Request", { status: 400 });
        }

        if (!isAllowedLocalFileExtension(localPath)) {
            return new Response("Forbidden", { status: 403 });
        }

        try {
            const realPath = await fs.realpath(localPath);
            const realExtension = getNormalizedExtension(realPath);
            if (!ALLOWED_LOCAL_FILE_EXTENSIONS.has(realExtension)) {
                return new Response("Forbidden", { status: 403 });
            }

            const stat = await fs.stat(realPath);
            if (!stat.isFile()) {
                return new Response("Not Found", { status: 404 });
            }

            const finalFileUrl = pathToFileURL(realPath).toString();
            const response = await net.fetch(finalFileUrl);
            if (realExtension === ".svg") {
                return applySvgSecurityHeaders(response);
            }

            return response;
        } catch (e) {
            log.error("Protocol error:", e);
            return new Response("Not Found", { status: 404 });
        }
    });
}
