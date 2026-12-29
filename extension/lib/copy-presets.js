// Presets format the whole selection, independently of the saved per-file rules.
import { formatPath, hasDrive, hasHiddenControls, isShellFormat, isWindowsPath, toMarkdownLink } from "./paths.js";

export function copyPresets(entries) {
  const choices = [
    ["ai", "AI assistant"],
    ["agent", "Coding agent (@path)"],
    ["python", "Python / Jupyter"],
    ["markdown", "Markdown / Obsidian"],
    ["json", "JSON array"],
    ["plain", "Plain paths"],
    ["posix", "Terminal · POSIX shell"],
    ["powershell", "Terminal · PowerShell"],
  ];
  if (entries.every(({ path }) => isWindowsPath(path))) {
    choices.push(["cmd", "Terminal · Command Prompt"]);
    if (entries.every(({ path }) => hasDrive(path))) {
      choices.push(["wsl", "Terminal · WSL"], ["gitbash", "Terminal · Git Bash"]);
    }
  }
  return choices;
}

// Only the host already in the list. Never look up a download URL for a preset.
function sourceNote(website) {
  if (!website || !/^(?:[a-z0-9._-]+|\[[a-f0-9:]+\])$/i.test(website)) return "";
  return ` (${website})`;
}

export const acceptsWebsites = preset => preset === "ai" || preset === "markdown";

export function formatPreset(entries, preset, includeWebsites = false) {
  const paths = entries.map(({ path }) => path);
  if (!paths.length || paths.some(hasHiddenControls)) {
    throw new RangeError("Cannot preview paths with hidden characters.");
  }
  if (isShellFormat(preset)) return paths.map(path => formatPath(path, preset)).join(" ");
  switch (preset) {
    case "ai":
    case "markdown": {
      const lines = entries.map(({ path, website }) => {
        const file = preset === "ai" ? path : toMarkdownLink(path);
        return `- ${file}${includeWebsites ? sourceNote(website) : ""}`;
      });
      return (preset === "ai" ? "Reference files:\n" : "") + lines.join("\n");
    }
    case "agent":
      return paths.map(path => "@" + path).join("\n");
    case "python":
      return "paths = " + JSON.stringify(paths, null, 2);
    case "json":
      return JSON.stringify(paths, null, 2);
    case "plain":
      return paths.join("\n");
    default:
      throw new RangeError("Unknown copy preset.");
  }
}
