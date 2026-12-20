// Saves a Blob (or any data) as a file through a temporary link.
export const saveFile = (data, filename, type = 'application/json') => {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};

// Starting values for "Duplicate": same settings, a new name, and a blank address
// because two monitors of one user cannot share the same URL.
export const cloneValues = (service) => ({
  ...service,
  _id: undefined,
  name: `${service.name.slice(0, 52)} (copy)`,
  url: '',
});

// Reads an exported settings file: either the export object or a bare list of services.
export const parseImportFile = (text) => {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON');
  }
  const list = Array.isArray(parsed) ? parsed : parsed?.services;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('No services found in this file');
  }
  return list;
};
