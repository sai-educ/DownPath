import { getFileType } from "./file-types.js";

function createSpan(className) {
  const span = document.createElement("span");
  span.className = className;
  return span;
}

function createTypeLabel(name) {
  const { label, kind } = getFileType(name);
  if (kind === "markdown") {
    return createSpan("markdown");
  }
  const type = createSpan("type");
  type.dataset.kind = kind;
  type.textContent = label;
  return type;
}

// Shows the website's icon with the file type in its corner, or only the file
// type when there is no website icon.
export function createFileIcon({ name, websiteIcon }) {
  const icon = createSpan("icon");
  icon.setAttribute("aria-hidden", "true");
  const typeLabel = createTypeLabel(name);

  if (!websiteIcon) {
    icon.append(typeLabel);
    return icon;
  }
  const site = document.createElement("img");
  site.className = "site";
  site.alt = "";
  site.src = websiteIcon;
  const badge = createSpan("badge");
  badge.append(typeLabel);
  icon.append(site, badge);
  return icon;
}
