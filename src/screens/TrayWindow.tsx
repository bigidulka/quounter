import { useEffect } from "react";
import { getCurrentWindow, LogicalPosition } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { exit } from "@tauri-apps/plugin-process";
import { TrayMenu } from "../components/TrayMenu";

export function TrayWindow() {
  useEffect(() => {
    const currentWindow = getCurrentWindow();

    const unlistenBlur = currentWindow.onFocusChanged(({ payload: focused }) => {
      if (!focused) {
        currentWindow.hide();
      }
    });

    const unlistenPosition = listen<{ x: number; y: number }>("tray-position", async ({ payload }) => {
      const { x, y } = payload;
      
      const size = await currentWindow.innerSize();
      const scaleFactor = await currentWindow.scaleFactor();
      const logicalSize = size.toLogical(scaleFactor);
      
      const menuX = x - logicalSize.width / 2;
      const menuY = y;
      
      await currentWindow.setPosition(new LogicalPosition(menuX, menuY));
      await currentWindow.show();
      await currentWindow.setFocus();
    });

    return () => {
      unlistenBlur.then(fn => fn());
      unlistenPosition.then(fn => fn());
    };
  }, []);

  const handleOpenApp = async () => {
    const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    const mainWindow = await WebviewWindow.getByLabel("main");
    if (mainWindow) {
      await mainWindow.show();
      await mainWindow.setFocus();
    }
    await getCurrentWindow().hide();
  };

  const handleQuit = async () => {
    await exit(0);
  };

  return (
    <div className="bg-transparent">
      <TrayMenu
        onOpenApp={handleOpenApp}
        onQuit={handleQuit}
      />
    </div>
  );
}
