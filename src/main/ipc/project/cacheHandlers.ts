import { ipcMain } from "electron";
import { projectIpcContracts } from "../../../shared/ipc/contracts/project";
import log from "../../logger";
import { validateProjectFilePathSyntax } from "./pathValidation";
import type { ProjectHandlerContext } from "./types";

/**
 * クリップボードからペーストされた一時的な画像キャッシュを、
 * プロジェクト保存時に正式な画像ファイルとして実体化(コピー/移動)するためのIPCハンドラーを登録します。
 *
 * @param context ハンドラー間で共有するコンテキスト(プロジェクトサービスなど)
 */
export const registerProjectCacheHandlers = (
    context: ProjectHandlerContext
): void => {
    ipcMain.handle(
        projectIpcContracts.materializeCacheImages.channel,
        async (
            _event,
            payload: { projectFilePath: string; cacheImagePaths: string[] }
        ) => {
            log.debug("[IPC] project:materializeCacheImages called");

            const projectFilePath = payload?.projectFilePath;
            const cacheImagePaths = payload?.cacheImagePaths;

            const validatedProjectFilePath =
                validateProjectFilePathSyntax(projectFilePath);
            if (!validatedProjectFilePath || !Array.isArray(cacheImagePaths)) {
                throw new Error(
                    "Invalid payload for project:materializeCacheImages"
                );
            }

            try {
                const replacements =
                    await context.projectService.materializeCacheImages(
                        validatedProjectFilePath,
                        cacheImagePaths
                    );
                log.info("[IPC] project:materializeCacheImages completed", {
                    count: Object.keys(replacements).length,
                });
                return replacements;
            } catch (error) {
                log.error(
                    "[IPC] project:materializeCacheImages failed:",
                    error
                );
                throw error;
            }
        }
    );
};
