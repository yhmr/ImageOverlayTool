import fs from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetPath } = vi.hoisted(() => ({
    mockGetPath: vi.fn(),
}));

vi.mock("electron", () => ({
    ipcMain: {
        handle: vi.fn(),
    },
    dialog: {
        showSaveDialog: vi.fn(),
        showOpenDialog: vi.fn(),
    },
    BrowserWindow: {
        fromWebContents: vi.fn(),
    },
    app: {
        isPackaged: true,
        getPath: mockGetPath,
    },
}));

vi.mock("@/main/logger", () => ({
    default: {
        debug: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    },
}));

import { registerProjectHandlers } from "@/main/ipc/project";
import { ProjectRepository } from "@/main/repositories/ProjectRepository";
import type { ImageSet } from "@/shared/types/ImageSet";
import type { ProjectFile } from "@/shared/types/ProjectFile";
import { invokeIpcHandler } from "../../support/helpers/ipcTestHelper";
import { dialog, BrowserWindow } from "electron";

const createProject = (imagePath: string): ProjectFile<ImageSet> => ({
    version: "1.0.0",
    window: {
        width: 1280,
        height: 720,
        x: 10,
        y: 20,
        color: "#01020304",
    },
    settings: {
        unitFactor: 2,
        unit: "mm",
    },
    images: [
        {
            id: "img-1",
            path: imagePath,
            sourceType: "file",
            transparency: 0,
            rotation: 0,
            initAnchorPos: null,
            currentAnchorPos: null,
            visible: true,
        },
    ],
});

describe("Main integration: project IPC round-trip", () => {
    let tempRootDir: string;
    let userDataDir: string;
    let projectFilePath: string;

    beforeEach(async () => {
        vi.clearAllMocks();

        tempRootDir = await fs.mkdtemp(path.join(os.tmpdir(), "iot-int-"));
        userDataDir = path.join(tempRootDir, "user-data");
        projectFilePath = path.join(tempRootDir, "project-roundtrip.iot");
        mockGetPath.mockReturnValue(userDataDir);

        registerProjectHandlers(new ProjectRepository());
    });

    afterEach(async () => {
        await fs.rm(tempRootDir, { recursive: true, force: true });
    });

    it("persists project file via project:saveAs", async () => {
        const project = createProject("C:/images/sample.png");
        vi.mocked(dialog.showSaveDialog).mockResolvedValue({
            canceled: false,
            filePath: projectFilePath,
        } as Electron.SaveDialogReturnValue);

        const savedPath = await invokeIpcHandler(
            "project:saveAs",
            { sender: {} },
            project
        );

        expect(savedPath).toBe(projectFilePath);
        const savedRaw = await fs.readFile(projectFilePath, "utf8");
        const saved = JSON.parse(savedRaw) as ProjectFile<ImageSet>;
        expect(saved).toEqual(project);
    });

    it("loads project file via project:load", async () => {
        const project = createProject("C:/images/sample.png");
        vi.mocked(dialog.showOpenDialog).mockResolvedValue({
            canceled: false,
            filePaths: [projectFilePath],
        } as Electron.OpenDialogReturnValue);
        await fs.writeFile(
            projectFilePath,
            JSON.stringify(project, null, 2),
            "utf8"
        );
        const loaded = await invokeIpcHandler("project:load", { sender: {} });

        expect(loaded).toEqual({
            project,
            filePath: projectFilePath,
        });
    });

    it("materializes cache image path via project:materializeCacheImages", async () => {
        const managedCacheDir = path.join(userDataDir, "clipboard-cache");
        await fs.mkdir(managedCacheDir, { recursive: true });
        const managedCachePath = path.join(managedCacheDir, "clipboard.png");
        await fs.writeFile(managedCachePath, Buffer.from("managed"));

        const projectFilePath = path.join(tempRootDir, "project", "saved.iot");
        const replacements = await invokeIpcHandler(
            "project:materializeCacheImages",
            {},
            {
                projectFilePath,
                cacheImagePaths: [managedCachePath],
            }
        );

        const materializedPath = path.join(
            tempRootDir,
            "project",
            "assets",
            "clipboard.png"
        );
        expect(replacements).toEqual({
            [managedCachePath]: materializedPath,
        });
        await expect(fs.readFile(materializedPath, "utf8")).resolves.toBe(
            "managed"
        );
    });

    it("deletes only managed cache files via project:save payload", async () => {
        const managedCacheDir = path.join(userDataDir, "clipboard-cache");
        const unmanagedDir = path.join(tempRootDir, "external-cache");
        await fs.mkdir(managedCacheDir, { recursive: true });
        await fs.mkdir(unmanagedDir, { recursive: true });

        const managedCachePath = path.join(managedCacheDir, "clipboard.png");
        const unmanagedCachePath = path.join(unmanagedDir, "clipboard.png");
        await fs.writeFile(managedCachePath, Buffer.from("managed"));
        await fs.writeFile(unmanagedCachePath, Buffer.from("unmanaged"));

        const projectFilePath = path.join(tempRootDir, "project", "saved.iot");
        const materializedPath = path.join(
            tempRootDir,
            "project",
            "assets",
            "clipboard.png"
        );
        await fs.mkdir(path.dirname(materializedPath), { recursive: true });
        await fs.writeFile(materializedPath, Buffer.from("materialized"));

        const saveResult = await invokeIpcHandler("project:save", {}, {
            filePath: projectFilePath,
            project: createProject(materializedPath),
            cacheImagePathsToDelete: [managedCachePath, unmanagedCachePath],
        });

        expect(saveResult).toBe(true);
        await expect(fs.access(managedCachePath)).rejects.toThrow();
        await expect(fs.readFile(unmanagedCachePath, "utf8")).resolves.toBe(
            "unmanaged"
        );
    });

    it("loads saved project via project:loadFromPath", async () => {
        const projectFilePath = path.join(tempRootDir, "project", "saved.iot");
        const materializedPath = path.join(
            tempRootDir,
            "project",
            "assets",
            "clipboard.png"
        );
        await fs.mkdir(path.dirname(materializedPath), { recursive: true });
        await fs.writeFile(materializedPath, Buffer.from("materialized"));
        await invokeIpcHandler("project:save", {}, {
            filePath: projectFilePath,
            project: createProject(materializedPath),
        });

        const loadedFromPath = await invokeIpcHandler(
            "project:loadFromPath",
            {},
            projectFilePath
        );

        expect(loadedFromPath).toEqual({
            project: createProject(materializedPath),
            filePath: projectFilePath,
        });
    });

    it("loads legacy project via project:loadFromPath and applies migration defaults", async () => {
        const legacyProjectPath = path.join(tempRootDir, "project", "legacy.iot");
        await fs.mkdir(path.dirname(legacyProjectPath), { recursive: true });

        const legacyProject = {
            window: {
                width: "invalid",
                height: 640,
                x: 32,
                y: "invalid",
                color: "",
            },
            settings: {
                unitFactor: -1,
                unit: "cm",
            },
            images: [
                {
                    path: "C:/legacy/sample.png",
                    sourceType: "cache",
                    transparency: 120,
                    rotation: "invalid",
                },
            ],
        };

        await fs.writeFile(
            legacyProjectPath,
            JSON.stringify(legacyProject, null, 2),
            "utf8"
        );

        const loadedFromPath = await invokeIpcHandler(
            "project:loadFromPath",
            {},
            legacyProjectPath
        );

        expect(loadedFromPath).not.toBeNull();
        expect(loadedFromPath).toMatchObject({
            filePath: legacyProjectPath,
            project: {
                version: "1.0.0",
                window: {
                    width: 800,
                    height: 640,
                    x: 32,
                    y: 0,
                    color: "#00000000",
                },
                settings: {
                    unitFactor: 0.0001,
                    unit: "um",
                },
                images: [
                    expect.objectContaining({
                        path: "C:/legacy/sample.png",
                        sourceType: "cache",
                        transparency: 100,
                        rotation: 0,
                    }),
                ],
            },
        });
    });
});

describe("Main integration: project IPC dialog branches", () => {
    let tempRootDir: string;
    let userDataDir: string;

    beforeEach(async () => {
        vi.clearAllMocks();

        tempRootDir = await fs.mkdtemp(path.join(os.tmpdir(), "iot-int-"));
        userDataDir = path.join(tempRootDir, "user-data");
        mockGetPath.mockReturnValue(userDataDir);

        vi.mocked(BrowserWindow.fromWebContents).mockReturnValue(null);

        registerProjectHandlers(new ProjectRepository());
    });

    afterEach(async () => {
        await fs.rm(tempRootDir, { recursive: true, force: true });
    });

    it("returns null from project:pickSavePath when save dialog is canceled", async () => {
        vi.mocked(dialog.showSaveDialog).mockResolvedValue({
            canceled: true,
        } as Electron.SaveDialogReturnValue);

        const selectedPath = await invokeIpcHandler("project:pickSavePath", {
            sender: {},
        });

        expect(selectedPath).toBeNull();
    });

    it("returns null from project:load when open dialog is canceled", async () => {
        vi.mocked(dialog.showOpenDialog).mockResolvedValue({
            canceled: true,
            filePaths: [],
        } as Electron.OpenDialogReturnValue);

        const loaded = await invokeIpcHandler("project:load", { sender: {} });

        expect(loaded).toBeNull();
    });

    it("rejects invalid payload in project:save", async () => {
        await expect(
            invokeIpcHandler("project:save", {}, {
                filePath: path.join(tempRootDir, "invalid.iot"),
                project: createProject("C:/images/sample.png"),
                cacheImagePathsToDelete: {} as unknown,
            })
        ).rejects.toThrow("Invalid payload for project:save");
    });

    it("returns null from project:saveAs when save dialog is canceled", async () => {
        const project = createProject("C:/images/sample.png");
        vi.mocked(dialog.showSaveDialog).mockResolvedValue({
            canceled: true,
        } as Electron.SaveDialogReturnValue);

        const savedPath = await invokeIpcHandler(
            "project:saveAs",
            { sender: {} },
            project
        );

        expect(savedPath).toBeNull();
    });

    it("returns null from project:loadFromPath when target file does not exist", async () => {
        const missingPath = path.join(tempRootDir, "missing.iot");

        const loaded = await invokeIpcHandler(
            "project:loadFromPath",
            {},
            missingPath
        );

        expect(loaded).toBeNull();
    });

    it("rejects invalid payload in project:materializeCacheImages", async () => {
        await expect(
            invokeIpcHandler("project:materializeCacheImages", {}, {
                projectFilePath: "",
                cacheImagePaths: "invalid",
            })
        ).rejects.toThrow("Invalid payload for project:materializeCacheImages");
    });

    it("saves project via project:saveAs in non-test mode", async () => {
        const savePath = path.join(tempRootDir, "save-as.iot");
        const project = createProject("C:/images/sample.png");
        vi.mocked(dialog.showSaveDialog).mockResolvedValue({
            canceled: false,
            filePath: savePath,
        } as Electron.SaveDialogReturnValue);

        const savedPath = await invokeIpcHandler(
            "project:saveAs",
            { sender: {} },
            project
        );

        expect(savedPath).toBe(savePath);
        const savedRaw = await fs.readFile(savePath, "utf8");
        expect(JSON.parse(savedRaw)).toEqual(project);
    });

    it("rejects project:save when target is a symlink to a non-.iot file or a directory", async () => {
        const targetTxt = path.join(tempRootDir, "outside.txt");
        await fs.writeFile(targetTxt, "keep-me", "utf8");

        const symlinkIot = path.join(tempRootDir, "evil.iot");
        await fs.symlink(targetTxt, symlinkIot);

        await expect(
            invokeIpcHandler("project:save", {}, {
                filePath: symlinkIot,
                project: createProject("C:/images/sample.png"),
            })
        ).rejects.toThrow("Invalid filePath for project:save");
        await expect(fs.readFile(targetTxt, "utf8")).resolves.toBe("keep-me");

        const dirIot = path.join(tempRootDir, "dir.iot");
        await fs.mkdir(dirIot, { recursive: true });

        await expect(
            invokeIpcHandler("project:save", {}, {
                filePath: dirIot,
                project: createProject("C:/images/sample.png"),
            })
        ).rejects.toThrow("Invalid filePath for project:save");
    });
});


