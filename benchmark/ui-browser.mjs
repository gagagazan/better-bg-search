import {chromium, webkit} from "playwright";

// Only portable UI checks use this. Throttled measurements stay on CDP.
export function uiBrowser({scrollbars = false} = {}) {
  switch (process.env.BBGS_BROWSER) {
    case "webkit": return webkit.launch();
    case "chromium":
    case undefined: return chromium.launch({
      executablePath:process.env.CHROMIUM_EXECUTABLE || undefined,
      ignoreDefaultArgs:scrollbars ? ["--hide-scrollbars"] : undefined,
    });
    default: throw new Error("BBGS_BROWSER 须为 chromium 或 webkit");
  }
}
