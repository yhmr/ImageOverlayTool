import { describe, it, expect } from "vitest";
import {
    toLocalFileUrl,
    fromLocalFileUrl,
} from "@/shared/utils/localFileUrl";

describe("localFileUrl", () => {
    describe("toLocalFileUrl", () => {
        it("converts forward-slash path to local-file:// URL", () => {
            expect(toLocalFileUrl("C:/tmp/image.png")).toBe(
                "local-file://C:/tmp/image.png"
            );
        });

        it("converts backslash path to local-file:// URL with forward slashes", () => {
            expect(toLocalFileUrl("C:\\tmp\\image.png")).toBe(
                "local-file://C:/tmp/image.png"
            );
        });

        it("handles empty path", () => {
            expect(toLocalFileUrl("")).toBe("local-file://");
        });

        it("percent-encodes special characters (#, ?, %, spaces, unicode) while preserving separators and drive letters", () => {
            expect(toLocalFileUrl("/tmp/my #1 photo?v=2 (50%).png")).toBe(
                "local-file:///tmp/my%20%231%20photo%3Fv%3D2%20(50%25).png"
            );
            expect(
                toLocalFileUrl("C:\\Users\\test\\#1?a=b 50%\\写真.png")
            ).toBe(
                "local-file://C:/Users/test/%231%3Fa%3Db%2050%25/%E5%86%99%E7%9C%9F.png"
            );
        });
    });

    describe("fromLocalFileUrl", () => {
        it("parses local-file:// URL with drive letter", () => {
            expect(fromLocalFileUrl("local-file://C:/tmp/image.png")).toBe(
                "C:/tmp/image.png"
            );
        });

        it("parses local-file:// URL with leading slash before drive letter", () => {
            expect(fromLocalFileUrl("local-file:///C:/tmp/image.png")).toBe(
                "C:/tmp/image.png"
            );
        });

        it("parses local-file:// URL with colonless drive letter", () => {
            expect(fromLocalFileUrl("local-file://C/tmp/image.png")).toBe(
                "C:/tmp/image.png"
            );
        });

        it("returns null for non local-file:// strings", () => {
            expect(fromLocalFileUrl("https://example.com")).toBeNull();
            expect(fromLocalFileUrl("file:///C:/tmp/image.png")).toBeNull();
            expect(fromLocalFileUrl("C:/tmp/image.png")).toBeNull();
        });

        it("returns null for empty or non-string input", () => {
            expect(fromLocalFileUrl("")).toBeNull();
            expect(fromLocalFileUrl(null as unknown as string)).toBeNull();
            expect(fromLocalFileUrl(undefined as unknown as string)).toBeNull();
        });

        it("round-trips with toLocalFileUrl for forward-slash paths", () => {
            const original = "C:/Users/test/images/photo.png";
            expect(fromLocalFileUrl(toLocalFileUrl(original))).toBe(original);
        });

        it("round-trips special characters (#, ?, %, spaces, unicode) with toLocalFileUrl", () => {
            const posixOriginal = "/tmp/my #1 photo?v=2 (50%)/写真.png";
            expect(fromLocalFileUrl(toLocalFileUrl(posixOriginal))).toBe(
                posixOriginal
            );

            const windowsOriginal = "C:/Users/test/#1?a=b 50%/写真.png";
            expect(fromLocalFileUrl(toLocalFileUrl(windowsOriginal))).toBe(
                windowsOriginal
            );
        });

        it("returns null when decoded URL contains null byte", () => {
            expect(fromLocalFileUrl("local-file:///tmp/a%00.png")).toBeNull();
        });
    });
});
