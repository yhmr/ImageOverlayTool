/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";

import { WindowResizeHandles } from "@/renderer/main-window/components/WindowResizeHandles";
import { IpcServiceProvider } from "@/renderer/providers/IpcServiceProvider";
import { MockIPCService } from "../../../support/mocks/MockIPCService";

const setUserAgent = (userAgent: string) => {
    Object.defineProperty(window.navigator, "userAgent", {
        value: userAgent,
        configurable: true,
    });
};

describe("WindowResizeHandles", () => {
    const originalUserAgent = window.navigator.userAgent;

    afterEach(() => {
        setUserAgent(originalUserAgent);
        vi.restoreAllMocks();
    });

    it("renders auxiliary frame border on non-Windows OS when showFrameBorder is true without resize buttons", () => {
        setUserAgent(
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0.0.0"
        );
        const service = new MockIPCService();

        render(
            <IpcServiceProvider service={service}>
                <WindowResizeHandles showFrameBorder />
            </IpcServiceProvider>
        );

        expect(screen.getByTestId("main.window.frame.border")).toBeTruthy();
        expect(screen.queryByTestId("main.window.resize.n")).toBeNull();
        expect(screen.queryByTestId("main.window.resize.se")).toBeNull();
    });

    it("renders nothing on non-Windows OS when showFrameBorder is false", () => {
        setUserAgent(
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"
        );
        const service = new MockIPCService();

        const { container } = render(
            <IpcServiceProvider service={service}>
                <WindowResizeHandles showFrameBorder={false} />
            </IpcServiceProvider>
        );

        expect(container.firstChild).toBeNull();
    });

    it("renders both frame border and resize handles on Windows when showFrameBorder is true", () => {
        setUserAgent(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        );
        const service = new MockIPCService();

        render(
            <IpcServiceProvider service={service}>
                <WindowResizeHandles showFrameBorder />
            </IpcServiceProvider>
        );

        expect(screen.getByTestId("main.window.frame.border")).toBeTruthy();
        expect(screen.getByTestId("main.window.resize.n")).toBeTruthy();
        expect(screen.getByTestId("main.window.resize.s")).toBeTruthy();
        expect(screen.getByTestId("main.window.resize.e")).toBeTruthy();
        expect(screen.getByTestId("main.window.resize.w")).toBeTruthy();
        expect(screen.getByTestId("main.window.resize.ne")).toBeTruthy();
        expect(screen.getByTestId("main.window.resize.nw")).toBeTruthy();
        expect(screen.getByTestId("main.window.resize.se")).toBeTruthy();
        expect(screen.getByTestId("main.window.resize.sw")).toBeTruthy();
    });

    it("renders resize handles without frame border on Windows when showFrameBorder is false", () => {
        setUserAgent(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        );
        const service = new MockIPCService();

        render(
            <IpcServiceProvider service={service}>
                <WindowResizeHandles showFrameBorder={false} />
            </IpcServiceProvider>
        );

        expect(screen.queryByTestId("main.window.frame.border")).toBeNull();
        expect(screen.getByTestId("main.window.resize.n")).toBeTruthy();
    });
});
