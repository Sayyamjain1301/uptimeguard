// Reads ?page and ?limit (already validated) and builds the paging info.
const parsePagination = (query, defaultLimit = 20) => {
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || defaultLimit;
  return { page, limit, skip: (page - 1) * limit };
};

const buildMeta = ({ page, limit }, total) => ({
  page,
  limit,
  total,
  pages: Math.max(1, Math.ceil(total / limit)),
});

module.exports = { parsePagination, buildMeta };
