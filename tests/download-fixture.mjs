// Model Firefox's inclusive time cursor and sorting before the result limit.
export function fakeBrowser(items) {
  const requests = [];
  const search = async ({ state, orderBy, limit, exists, filenameRegex, startedBefore, startedAfter, fileSize, id }) => {
    const re = filenameRegex && new RegExp(filenameRegex, "i");
    const rows = items
      .filter((item) => item.state === state && (id === undefined || item.id === id))
      .filter((item) => !startedAfter || Date.parse(item.startTime) >= Date.parse(startedAfter))
      .filter((item) => exists === undefined || item.exists === exists)
      .filter((item) => fileSize === undefined || item.fileSize === fileSize)
      .filter((item) => !startedBefore || Date.parse(item.startTime) <= Date.parse(startedBefore))
      .filter((item) => !re || re.test(item.filename))
      .sort((a, b) => {
        for (const field of orderBy) {
          const key = field.replace(/^-/, "");
          if (a[key] !== b[key]) return (a[key] < b[key] ? -1 : 1) * (field === key ? 1 : -1);
        }
        return 0;
      })
      .slice(0, limit);
    requests.push({ limit, count: rows.length });
    return rows;
  };
  return {
    requests,
    extension: { inIncognitoContext: false },
    downloads: { search },
    permissions: { contains: async () => true },
    storage: { session: { get: async () => ({ "icon:news.example": "data:image/png;base64,AAAA" }) } },
  };
}
