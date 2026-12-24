// web-ext's Cheerio selectors still import isTag from domutils. Version 4
// removed that re-export, so provide it from the original DOM implementation.
export * from "domutils-v4";
export { isTag } from "domhandler";
