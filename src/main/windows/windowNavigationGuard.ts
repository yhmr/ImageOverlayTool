import { BrowserWindow, shell } from "electron";
import log from "../logger";

export interface WindowNavigationGuardOptions {
    allowedUrl: string;
    allowExternalHttpOpen?: boolean;
}

/**
 * 外部ブラウザで開くことを許可する HTTP/HTTPS URL か判定する
 */
export const isExternalHttpUrl = (value: string): boolean => {
    try {
        const parsed = new URL(value);
        return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
        return false;
    }
};

/**
 * ウィンドウ自身の許可された遷移先 URL か判定する
 */
export const isAllowedNavigationUrl = (
    navigationUrl: string,
    allowedUrl: string
): boolean => {
    try {
        const target = new URL(navigationUrl);
        const allowed = new URL(allowedUrl);

        if (allowed.protocol === "file:") {
            if (target.protocol !== "file:") {
                return false;
            }
            if (target.host !== allowed.host) {
                return false;
            }
            const targetPath = decodeURIComponent(target.pathname);
            const allowedPath = decodeURIComponent(allowed.pathname);
            return process.platform === "win32"
                ? targetPath.toLowerCase() === allowedPath.toLowerCase()
                : targetPath === allowedPath;
        }

        if (allowed.protocol === "http:" || allowed.protocol === "https:") {
            return (
                target.origin === allowed.origin &&
                target.pathname.startsWith(allowed.pathname)
            );
        }

        return false;
    } catch {
        return false;
    }
};

/**
 * BrowserWindow に setWindowOpenHandler（デフォルト deny）と will-navigate ガードを設定する
 */
export const attachWindowNavigationGuards = (
    window: BrowserWindow,
    options: WindowNavigationGuardOptions
): void => {
    window.webContents.setWindowOpenHandler((details) => {
        if (options.allowExternalHttpOpen && isExternalHttpUrl(details.url)) {
            void Promise.resolve(shell.openExternal(details.url)).catch(
                (error) => {
                    log.warn(
                        `Failed to open external URL: ${details.url}`,
                        error
                    );
                }
            );
            return { action: "deny" };
        }

        log.warn(`Blocked window.open request: ${details.url}`);
        return { action: "deny" };
    });

    window.webContents.on("will-navigate", (event, navigationUrl) => {
        if (!isAllowedNavigationUrl(navigationUrl, options.allowedUrl)) {
            log.warn(`Blocked navigation attempt: ${navigationUrl}`);
            event.preventDefault();
        }
    });
};
