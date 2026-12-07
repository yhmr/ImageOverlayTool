import fs from "fs/promises";
import path from "path";

const PROJECT_FILE_EXTENSION = ".iot";

const isAbsoluteFilesystemPath = (targetPath: string): boolean =>
    path.isAbsolute(targetPath) || path.win32.isAbsolute(targetPath);

const hasPathTraversalSegment = (targetPath: string): boolean =>
    targetPath.split(/[\\/]/).includes("..");

const hasProjectExtension = (targetPath: string): boolean =>
    path.extname(targetPath.replace(/\\/g, "/")).toLowerCase() ===
    PROJECT_FILE_EXTENSION;

/**
 * プロジェクトファイルパス(.iot)の基本構文を検証する
 */
export const validateProjectFilePathSyntax = (
    filePath: unknown
): string | null => {
    if (typeof filePath !== "string" || filePath.trim().length === 0) {
        return null;
    }
    if (filePath.includes("\0") || hasPathTraversalSegment(filePath)) {
        return null;
    }
    if (!isAbsoluteFilesystemPath(filePath)) {
        return null;
    }
    if (!hasProjectExtension(filePath)) {
        return null;
    }

    return filePath;
};

/**
 * project:save の保存先パスを検証する（絶対パス、.iot拡張子、トラバーサル禁止、既存シンボリックリンク/ディレクトリ検証）
 */
export const validateProjectSaveTargetPath = async (
    filePath: unknown
): Promise<string> => {
    const validatedPath = validateProjectFilePathSyntax(filePath);
    if (!validatedPath) {
        throw new Error("Invalid filePath for project:save");
    }

    let stat: Awaited<ReturnType<typeof fs.lstat>> | null = null;
    try {
        stat = await fs.lstat(validatedPath);
    } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
            throw error;
        }
    }

    if (stat) {
        if (stat.isDirectory()) {
            throw new Error("Invalid filePath for project:save");
        }
        if (stat.isSymbolicLink()) {
            let realPath: string;
            try {
                realPath = await fs.realpath(validatedPath);
            } catch {
                throw new Error("Invalid filePath for project:save");
            }
            if (!hasProjectExtension(realPath)) {
                throw new Error("Invalid filePath for project:save");
            }
            const realStat = await fs.stat(realPath);
            if (realStat.isDirectory()) {
                throw new Error("Invalid filePath for project:save");
            }
        }
    }

    return validatedPath;
};
