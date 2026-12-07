import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CLI_EXIT_CODES } from "@/main/bootstrap/cliResult";
import {
    awaitControlCommandResult,
    buildControlAdditionalData,
    createControlCommandResultRequest,
    resolveControlCommandResultRequest,
    writeControlCommandExecutionFailedResult,
    writeControlCommandInvalidArgumentResult,
    writeControlCommandResultToProcess,
    writeControlCommandSuccessResult,
} from "@/main/bootstrap/controlCommandResult";

describe("controlCommandResult", () => {
    const cleanupPaths = new Set<string>();

    afterEach(() => {
        for (const filePath of cleanupPaths) {
            if (fs.existsSync(filePath)) {
                fs.rmSync(filePath, { force: true });
            }
        }
        cleanupPaths.clear();
    });

    it("creates and resolves control result request metadata", () => {
        const request = createControlCommandResultRequest();
        cleanupPaths.add(request.resultFilePath);

        expect(request.requestId.length).toBeGreaterThan(0);
        expect(path.dirname(request.resultFilePath)).toBe(os.tmpdir());

        const resolved = resolveControlCommandResultRequest(
            buildControlAdditionalData(request)
        );
        expect(resolved).toEqual(request);
    });

    it("writes success result and reads it back", async () => {
        const request = createControlCommandResultRequest();
        cleanupPaths.add(request.resultFilePath);

        await writeControlCommandSuccessResult(request);
        const payload = await awaitControlCommandResult(request);

        expect(payload.exitCode).toBe(CLI_EXIT_CODES.SUCCESS);
        expect(payload.result.ok).toBe(true);
        expect(payload.result.code).toBe("CLI_CONTROL_OK");
    });

    it("writes invalid/execution errors with mapped exit codes", async () => {
        const invalidRequest = createControlCommandResultRequest();
        const executionRequest = createControlCommandResultRequest();
        cleanupPaths.add(invalidRequest.resultFilePath);
        cleanupPaths.add(executionRequest.resultFilePath);

        await writeControlCommandInvalidArgumentResult(
            invalidRequest,
            new Error("invalid option")
        );
        await writeControlCommandExecutionFailedResult(
            executionRequest,
            new Error("command failed")
        );

        const invalidPayload = await awaitControlCommandResult(invalidRequest);
        const executionPayload =
            await awaitControlCommandResult(executionRequest);

        expect(invalidPayload.exitCode).toBe(CLI_EXIT_CODES.INVALID_ARGUMENT);
        expect(invalidPayload.result.code).toBe("CLI_CONTROL_INVALID_ARGUMENT");
        expect(executionPayload.exitCode).toBe(CLI_EXIT_CODES.EXECUTION_FAILED);
        expect(executionPayload.result.code).toBe("CLI_CONTROL_EXECUTION_FAILED");
    });

    it("writes result to stdout/stderr by ok flag", async () => {
        const request = createControlCommandResultRequest();
        cleanupPaths.add(request.resultFilePath);
        await writeControlCommandSuccessResult(request);
        const payload = await awaitControlCommandResult(request);

        const stdoutSpy = vi
            .spyOn(process.stdout, "write")
            .mockImplementation(() => true);
        const stderrSpy = vi
            .spyOn(process.stderr, "write")
            .mockImplementation(() => true);

        writeControlCommandResultToProcess(payload);

        expect(stdoutSpy).toHaveBeenCalledOnce();
        expect(stderrSpy).not.toHaveBeenCalled();

        stdoutSpy.mockRestore();
        stderrSpy.mockRestore();
    });

    it("rejects spoofed or out-of-tmpdir result paths in resolveControlCommandResultRequest", () => {
        const requestId = "12345678-1234-4123-8123-1234567890ab";

        expect(
            resolveControlCommandResultRequest({
                controlResult: {
                    requestId,
                    resultFilePath: path.resolve("/etc/passwd"),
                },
            })
        ).toBeNull();

        expect(
            resolveControlCommandResultRequest({
                controlResult: {
                    requestId,
                    resultFilePath: path.join(
                        os.tmpdir(),
                        "..",
                        `iot-control-result-${requestId}.json`
                    ),
                },
            })
        ).toBeNull();

        expect(
            resolveControlCommandResultRequest({
                controlResult: {
                    requestId,
                    resultFilePath: path.join(os.tmpdir(), "arbitrary.json"),
                },
            })
        ).toBeNull();

        expect(
            resolveControlCommandResultRequest({
                controlResult: {
                    requestId: "../evil",
                    resultFilePath: path.join(
                        os.tmpdir(),
                        "iot-control-result-../evil.json"
                    ),
                },
            })
        ).toBeNull();

        expect(
            resolveControlCommandResultRequest({
                controlResult: {
                    requestId,
                    resultFilePath: `iot-control-result-${requestId}.json`,
                },
            })
        ).toBeNull();
    });

    it("rejects writing or awaiting with an invalid resultFilePath", async () => {
        const spoofedRequest = {
            requestId: "12345678-1234-4123-8123-1234567890ab",
            resultFilePath: path.join(os.tmpdir(), "not-allowed.json"),
        };

        await expect(
            writeControlCommandSuccessResult(spoofedRequest)
        ).rejects.toThrow("Invalid control command result request path.");

        await expect(
            awaitControlCommandResult(spoofedRequest, 50)
        ).rejects.toThrow("Invalid control command result request path.");
    });

    it("rejects writing when target result path is a symlink", async () => {
        const request = createControlCommandResultRequest();
        const decoyTarget = path.join(
            os.tmpdir(),
            `iot-control-decoy-${request.requestId}.txt`
        );
        cleanupPaths.add(request.resultFilePath);
        cleanupPaths.add(`${request.resultFilePath}.tmp`);
        cleanupPaths.add(decoyTarget);

        fs.writeFileSync(decoyTarget, "original", "utf8");
        fs.symlinkSync(decoyTarget, request.resultFilePath);

        await expect(writeControlCommandSuccessResult(request)).rejects.toThrow(
            "Invalid control command result target file."
        );
        expect(fs.readFileSync(decoyTarget, "utf8")).toBe("original");
    });
});
